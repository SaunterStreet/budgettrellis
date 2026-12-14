import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import {
  ProviderAccountingError,
  ProviderNotConfiguredError,
  ProviderResponseError,
  StructuredOutputError,
  type GenerationMetadata,
  type ProviderAttemptReceipt,
  type TextGenerationProvider,
  type TextGenerationRequest,
} from '@budgettrellis/ai';
import { slugify } from '@budgettrellis/shared';
import { project } from '@budgettrellis/config';
import { readContentPlan, articlePlanIssues, type ContentPlan } from './content-plan';
import { assertPromiseFulfilled } from './reader-promise';
import { allowedQuantitativeFacts } from './plan-quantities';
import { assemblePlanArticle } from './article-assembly';
import { constrainGeneratedLinks } from './internal-links';
import { generatedArticleSchema } from './contracts';
import { blockSchema, type Block } from './blocks';
import { ContentPlanError, planHash } from './plan-contract';
import { financialMeaningIssues, FINANCIAL_RECORD_INSTRUCTIONS } from './financial-state';

export const PRACTICAL_DRAFT_PROMPT = 'article.whole-draft';
export const PRACTICAL_REVIEW_PROMPT = 'article.editorial-review';
const narrativeBlock = z.discriminatedUnion('type', [
  z.object({ type: z.literal('paragraph'), text: z.string().min(1).max(5000) }).strict(),
  z
    .object({
      type: z.literal('heading'),
      level: z.union([z.literal(2), z.literal(3)]),
      text: z.string().min(1).max(200),
    })
    .strict(),
  z
    .object({
      type: z.literal('callout'),
      variant: z.enum(['tip', 'warning', 'info', 'disclaimer']),
      title: z.string().max(200).optional(),
      text: z.string().min(1).max(2000),
    })
    .strict(),
  z
    .object({
      type: z.literal('faq'),
      items: z
        .array(z.object({ q: z.string().min(1).max(250), a: z.string().min(1).max(2000) }).strict())
        .min(1)
        .max(8),
    })
    .strict(),
]);
const echoTypes = ['list', 'table', 'example', 'calculator'];
const echoSchemas = blockSchema.options
  .filter((schema) => echoTypes.includes(schema.shape.type.value))
  .map((schema) =>
    z
      .object(
        Object.fromEntries(
          Object.entries(schema.shape).filter(
            ([key]) => !['sourceObjectId', 'quantitativeFactId'].includes(key),
          ),
        ),
      )
      .strict(),
  );
const draftSchema = z
  .object({
    title: z.string().min(1).max(200).optional(),
    slug: z.string().min(1).max(200).optional(),
    seoTitle: z.string().max(200).optional(),
    seoDescription: z.string().max(500).optional(),
    claims: generatedArticleSchema.shape.claims.element.strict().array().optional(),
    excerpt: z.string().min(10).max(500),
    blocks: z
      .array(
        z.union([narrativeBlock, ...echoSchemas] as unknown as [
          z.ZodTypeAny,
          z.ZodTypeAny,
          ...z.ZodTypeAny[],
        ]),
      )
      .min(1)
      .max(60),
  })
  .strict();
const reviewSchema = z
  .object({ passed: z.boolean(), feedback: z.array(z.string().min(8).max(800)).max(12) })
  .strict();
export interface PracticalArticleCall {
  id: string;
  kind: 'DRAFT' | 'REVIEW';
  status: 'IN_FLIGHT' | 'RETURNED' | 'FAILED';
  data?: unknown;
  meta?: GenerationMetadata;
  physicalAttempts?: ProviderAttemptReceipt[];
  reviewedArticleHash?: string;
  failure?: 'SCHEMA' | 'PROVIDER' | 'ACCOUNTING';
}
export interface PracticalArticleCheckpoint {
  planIdentity: string;
  calls: PracticalArticleCall[];
  acceptedArticleHash?: string;
}
export interface PracticalArticleOptions {
  checkpoint?: unknown;
  onCheckpoint?: (checkpoint: PracticalArticleCheckpoint) => Promise<void>;
  accountingKeyPrefix?: string;
}
export class PracticalArticleError extends ContentPlanError {
  constructor(
    message: string,
    readonly checkpoint: PracticalArticleCheckpoint,
  ) {
    super(message);
    this.name = 'PracticalArticleError';
  }
}
const checkpointSchema = z
  .object({
    planIdentity: z.string().length(64),
    calls: z
      .array(
        z
          .object({
            id: z.string().length(64),
            kind: z.enum(['DRAFT', 'REVIEW']),
            status: z.enum(['IN_FLIGHT', 'RETURNED', 'FAILED']),
            data: z.unknown().optional(),
            meta: z
              .custom<GenerationMetadata>((value) =>
                Boolean(
                  value &&
                  typeof value === 'object' &&
                  ['provider', 'model', 'promptVersion', 'timestamp'].every(
                    (k) => typeof (value as Record<string, unknown>)[k] === 'string',
                  ),
                ),
              )
              .optional(),
            physicalAttempts: z.custom<ProviderAttemptReceipt[]>().optional(),
            reviewedArticleHash: z.string().length(64).optional(),
            failure: z.enum(['SCHEMA', 'PROVIDER', 'ACCOUNTING']).optional(),
          })
          .strict(),
      )
      .max(4),
    acceptedArticleHash: z.string().length(64).optional(),
  })
  .strict();

function assembled(raw: unknown, plan: ContentPlan) {
  const draft = draftSchema.parse(raw);
  if (draft.title && draft.title !== plan.topicTitle)
    throw new ContentPlanError('Article changes its sealed topic title.');
  // Writer advice is presentation metadata, never evidence or an edit to the
  // immutable ledger. Only an exact code-owned claim may carry another type.
  // The article below always receives plan.claims, regardless of this field.
  if (
    draft.claims?.some(
      (claim) =>
        claim.claimType !== 'EDITORIAL_ADVICE' &&
        !plan.claims.some((owned) => planHash(owned) === planHash(claim)),
    )
  )
    throw new ContentPlanError('Article introduces unplanned factual claim metadata.');
  const echoed = new Set<string>();
  const narrative: Block[] = draft.blocks.map((rawBlock, index) => {
    const block = blockSchema.parse(rawBlock);
    if (!echoTypes.includes(block.type)) return block;
    // Compare the original paid JSON, so schema normalization cannot discard
    // a forged nested provenance field or changed calculation annotation.
    const original = (raw as { blocks: unknown[] }).blocks[index];
    const object = plan.objects.find((source) => planHash(source.block) === planHash(original));
    if (!object)
      throw new ContentPlanError('Article changes or introduces an unplanned canonical object.');
    if (echoed.has(object.id))
      throw new ContentPlanError('Article repeats a complete canonical object.');
    echoed.add(object.id);
    // Keep this verified location until its source heading is restored. The
    // ordinary assembler replaces the copy with code-owned bytes and identity.
    return block;
  });
  const sourceSections = [...new Set(plan.objects.map((object) => object.sourceSections[0]!))];
  for (const sectionIndex of sourceSections) {
    const heading = plan.briefSnapshot.outline[sectionIndex]!.heading;
    if (
      narrative.some(
        (block) =>
          block.type === 'heading' &&
          block.text.trim().toLowerCase() === heading.trim().toLowerCase(),
      )
    )
      continue;
    const objects = plan.objects.filter((object) => object.sourceSections[0] === sectionIndex);
    const anchor = narrative.findIndex(
      (block) =>
        echoTypes.includes(block.type) &&
        objects.some((object) => planHash(block) === planHash(object.block)),
    );
    const central = plan.briefSnapshot.contentPackage!.articleSections.some(
      (section) => section.sectionIndex === sectionIndex && section.role === 'CENTRAL',
    );
    const introduction = narrative.findIndex((block) => block.type === 'paragraph');
    const insertion =
      anchor >= 0 ? anchor : central ? Math.max(0, introduction + 1) : narrative.length;
    const nested =
      anchor >= 0 && narrative.slice(0, anchor).some((block) => block.type === 'heading');
    narrative.splice(insertion, 0, { type: 'heading', level: nested ? 3 : 2, text: heading });
  }
  const blocks = assemblePlanArticle(constrainGeneratedLinks(narrative, plan.internalLinks), plan);
  const article = generatedArticleSchema.parse({
    title: plan.topicTitle,
    slug: slugify(plan.topicTitle).slice(0, 80).replace(/-+$/, ''),
    excerpt: draft.excerpt,
    seoTitle: plan.topicTitle,
    seoDescription: draft.excerpt,
    blocks,
    claims: plan.claims,
  });
  return { article, content: { blocks: article.blocks, contentPlan: plan } };
}
function hardIssues(value: ReturnType<typeof assembled>, plan: ContentPlan) {
  // Excerpt/SEO copy has exactly the same financial ownership requirements as
  // article prose; code owns the title and repeats the excerpt as description.
  return [
    ...articlePlanIssues({
      id: plan.owner.articleId,
      title: value.article.title,
      content: {
        ...value.content,
        blocks: [...value.content.blocks, { type: 'paragraph', text: value.article.excerpt }],
      },
    }),
    ...financialMeaningIssues([
      ...value.content.blocks,
      { type: 'paragraph', text: value.article.excerpt },
    ]),
  ];
}
function editorial(raw: unknown) {
  const review = reviewSchema.parse(raw);
  if (review.passed !== (review.feedback.length === 0))
    throw new ContentPlanError('Editorial verdict and feedback disagree.');
  return review;
}
function draftFeedback(call: PracticalArticleCall, plan: ContentPlan) {
  return practicalDraftIssues(call.data, plan);
}

/** The same deterministic gate used before editorial review/rewrite, exposed
 * for retained-response replay without requesting another provider draft. */
export function practicalDraftIssues(raw: unknown, plan: ContentPlan): string[] {
  try {
    readContentPlan(plan);
    return hardIssues(assembled(raw, plan), plan);
  } catch (error) {
    return [error instanceof Error ? error.message.slice(0, 1200) : 'Broken article schema.'];
  }
}

/** Historical plans use their existing writer. This receipt model only binds
 * four ordinary whole-article calls to a new, explicitly marked sealed plan. */
export function readPracticalCheckpoint(
  raw: unknown,
  plan: ContentPlan,
): PracticalArticleCheckpoint {
  readContentPlan(plan);
  if (plan.briefSnapshot.contentPackage?.articleWriting !== 'WHOLE_ARTICLE')
    throw new ContentPlanError('Practical writing requires its code-owned plan marker.');
  const state = checkpointSchema.parse(raw),
    identity = planHash(plan);
  if (state.planIdentity !== identity)
    throw new ContentPlanError('Stale or cross-plan whole-article checkpoint.');
  if (
    state.calls.filter((c) => c.kind === 'DRAFT').length > 2 ||
    state.calls.filter((c) => c.kind === 'REVIEW').length > 2
  )
    throw new ContentPlanError('Whole-article rewrite/review bound exceeded.');
  let latest: PracticalArticleCall | undefined;
  for (const [ordinal, call] of state.calls.entries()) {
    if (call.id !== planHash({ planIdentity: identity, ordinal, kind: call.kind }))
      throw new ContentPlanError('Changed whole-article call identity.');
    if (
      (call.status === 'RETURNED' || call.failure === 'SCHEMA') &&
      (!call.meta ||
        call.meta.promptVersion !==
          (call.kind === 'DRAFT' ? PRACTICAL_DRAFT_PROMPT : PRACTICAL_REVIEW_PROMPT))
    )
      throw new ContentPlanError('Whole-article receipt lacks its exact paid contract.');
    if (
      (call.status === 'RETURNED' && call.failure) ||
      (call.failure === 'ACCOUNTING' && call.status !== 'IN_FLIGHT') ||
      (call.failure === 'SCHEMA' && (call.status !== 'FAILED' || typeof call.data !== 'string'))
    )
      throw new ContentPlanError('Changed whole-article paid outcome status.');
    if (JSON.stringify(call.data ?? null).length > 150000)
      throw new ContentPlanError('Whole-article response exceeds bounded storage.');
    if (call.kind === 'DRAFT') {
      if (call.reviewedArticleHash)
        throw new ContentPlanError('A draft cannot forge a review receipt.');
      if (
        latest &&
        state.calls[ordinal - 1]?.kind === 'DRAFT' &&
        !draftFeedback(latest, plan).length
      )
        throw new ContentPlanError(
          'A valid draft requires independent editorial review before rewriting.',
        );
      const previous = state.calls[ordinal - 1];
      if (
        previous &&
        (previous.status === 'IN_FLIGHT' ||
          previous.failure === 'PROVIDER' ||
          previous.failure === 'ACCOUNTING')
      )
        throw new ContentPlanError('An unresolved paid outcome cannot be followed by a new draft.');
      if (
        previous?.kind === 'REVIEW' &&
        latest &&
        editorial(previous.data).passed &&
        !draftFeedback(latest, plan).length
      )
        throw new ContentPlanError(
          'An accepted editorial review cannot be followed by another draft.',
        );
      latest = call;
    } else {
      if (
        !latest ||
        latest.status !== 'RETURNED' ||
        !call.reviewedArticleHash ||
        call.reviewedArticleHash !== planHash(assembled(latest.data, plan).article)
      )
        throw new ContentPlanError('Editorial review does not bind the exact preceding article.');
      if (state.calls[ordinal - 1]?.kind === 'REVIEW')
        throw new ContentPlanError('Repeated editorial review without a rewrite.');
    }
  }
  if (state.acceptedArticleHash) {
    const last = state.calls.at(-1);
    if (
      !latest ||
      !last ||
      last.kind !== 'REVIEW' ||
      last.status !== 'RETURNED' ||
      !editorial(last.data).passed ||
      draftFeedback(latest, plan).length ||
      state.acceptedArticleHash !== last.reviewedArticleHash
    )
      throw new ContentPlanError('Accepted article lacks exact hard gates and editorial approval.');
  }
  return state;
}

function writingRequest(plan: ContentPlan, feedback: string[]): TextGenerationRequest {
  const schema = zodToJsonSchema(draftSchema, { $refStrategy: 'none' });
  // Provider writes narrative. Runtime still accepts an exact historical echo,
  // but asking it to reproduce immutable blocks/claim metadata causes needless
  // caption/ledger mutations and competing utilities.
  const properties = (schema as { properties: Record<string, Record<string, unknown>> }).properties;
  delete properties.claims;
  properties.blocks!.items = zodToJsonSchema(narrativeBlock, { $refStrategy: 'none' });
  return {
    task: 'article.from-plan',
    promptVersion: PRACTICAL_DRAFT_PROMPT,
    temperature: 0.4,
    thinkingBudget: 0,
    maxOutputTokens: 8000,
    schemaHint: schema,
    system: `Write one coherent, useful article for a Pinterest visitor to ${project.brandName}. Answer the title and explain the planned primary object first; include genuinely useful secondary objects in their own planned sections. Use natural paragraphs, practical examples and useful headings. Use the supplied insertion headings exactly. Code inserts every immutable canonical object once after its section introduction. You may omit those blocks, or include one EXACT copy of a supplied object for code to verify. Never change its items, fields, calculations or decision outcomes, and never author provenance IDs. Do not recreate the complete object a second time as a callout, ASCII table or numbered blank form. You may explain named members and fields naturally without copying another inventory. Use only the supplied financial numbers and facts. When explaining costs, keep combined totals separate from their components, and distinguish a whole budget from the remainder after costs already included. Add only applicable, non-overlapping monetary costs: an included component is already in its quoted total; an additional cost is outside it. A price difference or saving is a comparison, not another expense. Dates, counts, distances and time do not belong in a money sum. Keep known zero, unknown amount, missing evidence and not-applicable separate; a blank does not establish zero spending. A receipt supports only the amounts and items it actually documents. For a bill mixing categories, use documented category amounts; if the split is unavailable, keep that allocation unknown and the known whole-bill total separate. Never assign the full mixed bill to one category just because it contains that category. Labels that describe different properties may overlap; do not make purpose, payment cadence and record state mutually exclusive unless the canonical source does. Notes set the requested scope; ordinary practical guidance is welcome. Optional EDITORIAL_ADVICE claim metadata is not factual authority and is not added to the sealed claim ledger. Avoid obvious filler, repetitive recaps, unsupported precise financial claims and invented legal or service guarantees. Blank fields and estimates do not establish available money or completed payment. Return the whole article as JSON matching the schema; no images or fabricated citations.`,
    prompt: JSON.stringify({
      authoritativeSchema: schema,
      topic: plan.readerPromise?.topicSnapshot ?? { title: plan.topicTitle },
      readerPromise: plan.readerPromise,
      outline: plan.briefSnapshot.outline.map((s) => ({ heading: s.heading, guidance: s.points })),
      canonicalObjects: plan.objects.map((o) => ({
        name: o.name,
        sourceSections: o.sourceSections,
        block: o.block,
      })),
      allowedQuantitativeFacts: allowedQuantitativeFacts(plan).map((f) => f.text),
      ownership: {
        immutable:
          'Canonical objects, their meaningful captions, quantities, calculations and decision branches are code-owned. Omit them from output; code inserts every exact object once.',
        flexible:
          'Write ordinary explanation, transitions, non-canonical headings and editorial advice naturally. Do not author claims metadata, another form/list/calculator, or a complete prose recreation of the supplied object.',
      },
      financialRecordRules: FINANCIAL_RECORD_INSTRUCTIONS,
      internalLinks: plan.internalLinks,
      wordTarget: plan.wordTarget,
      ...(feedback.length
        ? {
            wholeArticleRewriteFeedback: feedback,
            instruction:
              'Rewrite the whole article once around the SAME sealed plan. Correct every issue; canonical objects and their meaning remain unchanged.',
          }
        : {}),
    }),
  };
}
function reviewRequest(
  plan: ContentPlan,
  value: ReturnType<typeof assembled>,
  issues: string[],
): TextGenerationRequest {
  const schema = zodToJsonSchema(reviewSchema, { $refStrategy: 'none' });
  return {
    task: 'article.editorial-review',
    promptVersion: PRACTICAL_REVIEW_PROMPT,
    temperature: 0,
    thinkingBudget: 1024,
    thinkingEffort: 'low',
    maxOutputTokens: 4500,
    schemaHint: schema,
    system:
      'Read the complete article as a Pinterest visitor. Pass if it answers the title, is useful and coherent, and preserves the planned primary and secondary objects. Fail only serious problems: obvious factual nonsense, an actual contradiction, serious repetition or recreated whole objects, changed decisions/calculations, or dangerous unsupported financial precision. Do not invent speculative interpretations of ordinary prose or require proof of every explanation, analogy, transition or personal suggestion. Check cost arithmetic at the level of meaning: if the article adds components, is a combined total counted again as a component? If it allocates a whole budget, are costs already inside that budget also placed outside it? Distinguish component cost, included cost, additional cost and total. Only non-overlapping monetary costs belong in a sum; a saving or price difference is not an additional expense, and dates, counts, distances and time are not money. Check record states against the actual instructions: known zero, unknown amount, missing evidence and not-applicable are distinct. Reject instructions to hide a confirmed zero as an unfilled blank or turn an unknown amount into zero. A receipt proves only its documented items, amounts and scope. An unreadable amount remains unknown even if another field is readable; a mixed-category bill cannot establish a category total without documented category amounts. Keep a known whole-bill amount separate from an unknown allocation instead of guessing a split or assigning the whole bill to one category. Check classification instructions against the source: labels for different properties may overlap, so an exclusive exactly-one rule needs genuinely exclusive alternatives. Explain an actual conflicting pair of instructions when one exists; do not reject merely because wording could hypothetically be misread. Useful explanations naming source members are allowed; a second complete form or copied inventory is a serious duplicate. Minor awkward wording and optional improvements are not grounds for failure. Return only {"passed":true,"feedback":[]} for a useful, safe article; otherwise return passed:false and concise actionable feedback for ONE whole-article rewrite. Never approve the supplied hard correctness failures.',
    prompt: JSON.stringify({
      authoritativeSchema: schema,
      topic: plan.readerPromise?.topicSnapshot ?? { title: plan.topicTitle },
      readerPromise: plan.readerPromise,
      canonicalObjects: plan.objects,
      allowedQuantitativeFacts: allowedQuantitativeFacts(plan).map((f) => f.text),
      article: value.article,
      hardCorrectnessFailures: issues,
      financialRecordRules: FINANCIAL_RECORD_INSTRUCTIONS,
    }),
  };
}

export async function generatePracticalArticle(
  provider: TextGenerationProvider,
  plan: ContentPlan,
  options: PracticalArticleOptions = {},
) {
  readContentPlan(plan);
  assertPromiseFulfilled(plan);
  let state = readPracticalCheckpoint(
    options.checkpoint ?? { planIdentity: planHash(plan), calls: [] },
    plan,
  );
  const save = async () => options.onCheckpoint?.(structuredClone(state));
  if (state.calls.some((c) => c.status === 'IN_FLIGHT'))
    throw new PracticalArticleError(
      'Unresolved whole-article call; refuse duplicate spend.',
      state,
    );
  if (state.calls.some((c) => c.failure === 'PROVIDER'))
    throw new PracticalArticleError(
      'Stored provider failure; no automatic whole-article respend.',
      state,
    );
  const finish = (draft: PracticalArticleCall, value: ReturnType<typeof assembled>) => {
    const firstDraft = state.calls.find((c) => c.kind === 'DRAFT');
    const firstReview = state.calls.find((c) => c.kind === 'REVIEW');
    const used = state.calls.filter((c) => c.kind === 'DRAFT').length > 1;
    const reasons = used
      ? [
          ...(firstDraft ? draftFeedback(firstDraft, plan) : []),
          ...(firstReview ? editorial(firstReview.data).feedback : []),
        ]
      : [];
    return {
      ...value,
      meta: draft.meta!,
      qaBlockers: [] as string[],
      qualitativeRepairs: [] as string[],
      packageRetry: { used, reasons },
      practicalCheckpoint: state,
      narrativeCheckpoint: undefined,
      narrativeLinkEvidence: undefined,
    };
  };
  if (state.acceptedArticleHash) {
    const draft = [...state.calls].reverse().find((c) => c.kind === 'DRAFT')!;
    return finish(draft, assembled(draft.data, plan));
  }
  const call = async (
    kind: PracticalArticleCall['kind'],
    request: TextGenerationRequest,
    articleHash?: string,
  ) => {
    const row: PracticalArticleCall = {
      id: planHash({ planIdentity: state.planIdentity, ordinal: state.calls.length, kind }),
      kind,
      status: 'IN_FLIGHT',
      ...(articleHash ? { reviewedArticleHash: articleHash } : {}),
    };
    state.calls.push(row);
    await save();
    let result;
    try {
      result = await provider.generateStructured<unknown>(
        options.accountingKeyPrefix
          ? { ...request, accountingKey: `${options.accountingKeyPrefix}:${plan.id}:${row.id}` }
          : request,
      );
    } catch (error) {
      const confirmed =
        error instanceof StructuredOutputError ||
        error instanceof ProviderNotConfiguredError ||
        (error instanceof ProviderResponseError &&
          Boolean(error.metadata || error.physicalAttempts?.some((r) => r.usage)));
      row.status = error instanceof ProviderAccountingError || !confirmed ? 'IN_FLIGHT' : 'FAILED';
      row.failure =
        error instanceof ProviderAccountingError
          ? 'ACCOUNTING'
          : error instanceof StructuredOutputError
            ? 'SCHEMA'
            : 'PROVIDER';
      row.meta =
        error instanceof StructuredOutputError
          ? error.output.meta
          : error instanceof ProviderResponseError || error instanceof ProviderAccountingError
            ? error.metadata
            : undefined;
      if (error instanceof StructuredOutputError) row.data = error.output.data;
      const receipts =
        error instanceof ProviderResponseError || error instanceof ProviderAccountingError
          ? error.physicalAttempts
          : row.meta?.physicalAttempts;
      if (receipts) row.physicalAttempts = structuredClone(receipts);
      await save();
      if (!(error instanceof StructuredOutputError)) throw error;
      return row;
    }
    row.data = result.data;
    row.meta = result.meta;
    row.status = 'RETURNED';
    if (result.meta.physicalAttempts)
      row.physicalAttempts = structuredClone(result.meta.physicalAttempts);
    await save();
    return row;
  };
  while (true) {
    const draft = [...state.calls].reverse().find((c) => c.kind === 'DRAFT');
    let feedback: string[] = [];
    if (draft) {
      feedback = draftFeedback(draft, plan);
      let value: ReturnType<typeof assembled> | undefined;
      try {
        value = assembled(draft.data, plan);
      } catch {
        /* exact schema feedback above */
      }
      if (value) {
        const hash = planHash(value.article),
          existing = state.calls
            .slice(state.calls.indexOf(draft) + 1)
            .find((c) => c.kind === 'REVIEW' && c.reviewedArticleHash === hash);
        const review =
          existing ?? (await call('REVIEW', reviewRequest(plan, value, feedback), hash));
        let verdict;
        try {
          verdict = editorial(review.data);
        } catch (error) {
          throw new PracticalArticleError(
            `Editorial review schema failed: ${error instanceof Error ? error.message : 'invalid review'}`,
            state,
          );
        }
        feedback.push(...verdict.feedback);
        if (!feedback.length && verdict.passed) {
          state.acceptedArticleHash = hash;
          await save();
          state = readPracticalCheckpoint(state, plan);
          return finish(draft, value);
        }
      }
    }
    if (state.calls.filter((c) => c.kind === 'DRAFT').length >= 2)
      throw new PracticalArticleError(
        'Whole-article rewrite exhausted; no unsafe or editorially rejected article accepted.',
        state,
      );
    await call('DRAFT', writingRequest(plan, [...new Set(feedback)]));
    state = readPracticalCheckpoint(state, plan);
  }
}
