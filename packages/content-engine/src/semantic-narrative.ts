import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import {
  ProviderResponseError,
  StructuredOutputError,
  type TextGenerationProvider,
  type TextGenerationRequest,
} from '@budgettrellis/ai';
import type { ContentPlan } from './content-plan';
import { planHash, ContentPlanError } from './plan-contract';
import {
  compileArticleSkeleton,
  assembleArticleSkeleton,
  slotTextIssues,
  type ArticleSkeleton,
  type NarrativeContent,
} from './article-skeleton';
import { reviewNarrativeBatch } from './narrative-slots';
import { packageProseIssues } from './content-package';
import { verifyEvidencePacket } from './evidence';
import {
  readNarrativeCheckpoint,
  NarrativeRecoveryError,
  type NarrativeCheckpoint,
  type NarrativeWriterOptions,
} from './narrative-writer';
import {
  verifySemanticClaims,
  validateSemanticDraft,
  semanticDraftSchema,
  type SemanticDraft,
  type SemanticClaimGraph,
  type SemanticClaim,
} from './semantic-claims';

export const SEMANTIC_WRITER_PROMPT = 'article-semantic-realization@1';
export const SEMANTIC_REVIEW_PROMPT = 'article-semantic-review@1';
export const EVIDENCE_WRITER_PROMPT = 'article-evidence-realization@1';
export const EVIDENCE_REVIEW_PROMPT = 'article-evidence-review@1';
const EVIDENCE_WRITER_INSTRUCTIONS = `Write one coherent, useful article from the supplied verified knowledge and exact canonical utility. The article should be worth reading beyond its worksheet or Pin. Explain the supported distinctions and mechanisms, connect them to this reader's task, then develop a distinct application. Code inserts complete headings, utility and arithmetic; the prose adds understanding rather than another inventory.
Use the section's evidence views as the positive space of allowed meaning. EVIDENCED_RELATION owns the exact entity/relation/object, scope, condition, financial role and recommendation strength in binding.exact.claim, backed by the quoted primary-source excerpt. Structural claims describe this displayed object; personal claims allow reader-controlled choices and questions. Preserve unknown states and full decision maps. Useful qualitative reader-owned situations are welcome; a scenario cannot fabricate record contents, available money, benefits or a source-supported recommendation.
Return ordered paragraphs with complete sentences {text,claimIds,personalAction}. Cite exact authorized claim IDs supporting each substantive clause. personalAction is null or QUESTION, NOTE, PREFERENCE, INSPECT_PRESENT_RECORD or ASK_SOURCE_OWNER. No invented quantities: code owns checked numeric facts. Keep the prose natural and specific, without internal validation language, repetitive preparation, generic record caveats, SEO stuffing or field-label recaps. Repair only requested sections; accepted neighboring prose is immutable.`;

/** Small section-specific views; the complete immutable graph remains the
 * verification authority. Source corpus text is not sent to prose writing. */
function sectionEvidence(graph: SemanticClaimGraph, index: number | null): SemanticClaim[] {
  const facts = graph.claims.filter((c) => c.relation === 'EVIDENCED_RELATION');
  const score = (c: SemanticClaim) => {
    const claim = (c.binding.exact as { claim: { modality: string } }).claim;
    const desired =
      index === null || index === 0
        ? ['DEFINITION', 'FACT', 'QUALIFIED_FACT']
        : ['RECOMMENDATION', 'QUALIFIED_FACT', 'PERSONAL_OPTIONAL'];
    return desired.includes(claim.modality) ? 1 : 0;
  };
  return facts
    .map((c, i) => ({ c, i, rank: score(c) }))
    .sort((a, b) => b.rank - a.rank || a.i - b.i)
    .slice(0, index === null ? 2 : 6)
    .map((r) => r.c);
}
export const semanticReviewSchema = z
  .object({
    paragraphs: z
      .array(
        z
          .object({
            id: z.string(),
            sentences: z
              .array(
                z
                  .object({
                    sentenceId: z.string().length(64),
                    supported: z.boolean(),
                    assessment: z
                      .enum([
                        'SUPPORTED',
                        'READER_OWNED_OR_CONDITIONAL',
                        'UNSUPPORTED',
                        'CONTRADICTORY',
                        'OVERSTATED',
                      ])
                      .optional(),
                    reason: z.string().min(8).max(500).nullable(),
                  })
                  .strict(),
              )
              .min(1)
              .max(12),
            qualityIssue: z.string().min(8).max(500).nullable(),
          })
          .strict(),
      )
      .min(1)
      .max(32),
  })
  .strict();
type SemanticReview = z.infer<typeof semanticReviewSchema>;
export const evidenceReviewSchema = semanticReviewSchema
  .extend({
    paragraphs: z
      .array(
        semanticReviewSchema.shape.paragraphs.element
          .extend({
            sentences: z
              .array(
                semanticReviewSchema.shape.paragraphs.element.shape.sentences.element
                  .extend({
                    assessment:
                      semanticReviewSchema.shape.paragraphs.element.shape.sentences.element.shape.assessment.unwrap(),
                  })
                  .strict(),
              )
              .min(1)
              .max(12),
          })
          .strict(),
      )
      .min(1)
      .max(32),
  })
  .strict();
type Failure = NarrativeCheckpoint['failed'][string];
const sentenceId = (
  graphId: string,
  slot: string,
  index: number,
  sentence: SemanticDraft['paragraphs'][number]['sentences'][number],
) => planHash({ graphId, slot, index, sentence });
const prose = (draft: SemanticDraft) =>
  Object.fromEntries(
    draft.paragraphs.map((p) => [p.id, [p.sentences.map((s) => s.text).join(' ')]]),
  );
const failure = (reason: string, boundary: Failure['boundary'] = 'NARRATIVE'): Failure => ({
  boundary,
  reasons: [reason],
});

export function checkSemanticReview(
  raw: unknown,
  draft: SemanticDraft,
  graphId: string,
  evidenceMode = false,
): SemanticReview {
  const review = semanticReviewSchema.parse(raw);
  if (review.paragraphs.length !== draft.paragraphs.length)
    throw new ContentPlanError('Semantic review omitted a paragraph.');
  review.paragraphs.forEach((p, i) => {
    const expected = draft.paragraphs[i]!;
    if (
      evidenceMode &&
      p.sentences.some(
        (s) =>
          !s.assessment ||
          s.supported !== ['SUPPORTED', 'READER_OWNED_OR_CONDITIONAL'].includes(s.assessment),
      )
    )
      throw new ContentPlanError(
        'Evidence review must classify every sentence consistently with its support verdict.',
      );
    if (
      p.id !== expected.id ||
      p.sentences.length !== expected.sentences.length ||
      p.sentences.some(
        (s, j) =>
          s.sentenceId !== sentenceId(graphId, p.id, j, expected.sentences[j]!) ||
          (!s.supported && s.reason == null),
      )
    )
      throw new ContentPlanError(
        'Semantic review must cover every complete current sentence exactly once in order.',
      );
  });
  return review;
}
function reviewFailures(review: SemanticReview): NarrativeCheckpoint['failed'] {
  return Object.fromEntries(
    review.paragraphs.flatMap((p) => {
      const reasons = [
        ...p.sentences.filter((s) => !s.supported).map((s) => s.reason!),
        ...(p.qualityIssue ? [p.qualityIssue] : []),
      ];
      return reasons.length ? [[p.id, { boundary: 'NARRATIVE' as const, reasons }]] : [];
    }),
  );
}

export function semanticReviewRequest(
  graph: SemanticClaimGraph,
  draft: SemanticDraft,
  canonicalObjects: ContentPlan['objects'],
  acceptedNeighbors: NarrativeContent = {},
): TextGenerationRequest {
  const evidenceMode = graph.claims.some((c) => c.relation === 'EVIDENCED_RELATION');
  const responseSchema = evidenceMode ? evidenceReviewSchema : semanticReviewSchema;
  return {
    task: 'article.source-review',
    promptVersion: evidenceMode ? EVIDENCE_REVIEW_PROMPT : SEMANTIC_REVIEW_PROMPT,
    temperature: 0,
    thinkingBudget: 1024,
    thinkingEffort: 'low',
    maxOutputTokens: 5000,
    schemaHint: zodToJsonSchema(responseSchema, { $refStrategy: 'none' }),
    variables: { claimGraphId: graph.id },
    system: `${evidenceMode ? 'Independently assess each complete sentence using its exact research-backed relation and retained excerpt, or its canonical/calculation/personal claim. Classify assessment as SUPPORTED, READER_OWNED_OR_CONDITIONAL, UNSUPPORTED, CONTRADICTORY or OVERSTATED. supported is true only for the first two. A conditional fact still needs evidence: reader ownership cannot hide a factual capability or consequence. An EVIDENCED_RELATION grants only the exact relation, scope, condition, financial role and modality in binding.exact.claim, with its exact primary-source excerpts. Preserve recommendation strength and source jurisdiction. ' : ''}Certify each COMPLETE sentence against its cited SEALED semantic claims. Return the supplied review shape, with an explicit supported verdict for EVERY sentence. Entailment, not topical relevance, is required. A cited noun does not authorize a new predicate. Structural claims concern this displayed utility only, never the assumed capabilities of an external bank statement, receipt, spreadsheet or app. An owner field does not map owners to every row. Populated fields do not establish agreement. Preserve ALL source qualifications, actors, global scope, conditions, negation and cumulative financial roles. Planned/expected/recorded is not available/paid. A record's existence does not establish its contents. Unknown is not No. Decision outcomes apply only to the exact confirmed state map; no new default, branch or permission.
Personal questions/notes/preferences/checks are permitted ONLY as reader-controlled acts. Modal or conditional wording cannot launder an unsupported factual consequence, capability, prerequisite or restriction. A hypothetical may supply reader-owned context, not new facts about source objects. Mark supported=false when uncertain or any clause exceeds the claims. Supply a concise reason for every unsupported sentence. Separately flag paragraph qualityIssue for pure object/field restatement, filler, duplicate explanation/application, internal authoring language, fake authority, unnecessary caveats or unnatural copy. Never accept unsupported copy because it sounds useful.`,
    prompt: JSON.stringify({
      authoritativeResponseSchema: zodToJsonSchema(responseSchema, { $refStrategy: 'none' }),
      claimGraph: evidenceMode
        ? {
            id: graph.id,
            sourceIdentity: graph.sourceIdentity,
            rules: graph.rules,
            citedClaimViews: graph.claims.filter((c) =>
              draft.paragraphs.some((p) => p.sentences.some((s) => s.claimIds.includes(c.id))),
            ),
          }
        : graph,
      completeCanonicalObjects: canonicalObjects,
      paragraphs: draft.paragraphs.map((p) => ({
        ...p,
        sentences: p.sentences.map((s, i) => ({
          ...s,
          sentenceId: sentenceId(graph.id, p.id, i, s),
        })),
      })),
      acceptedNeighborParagraphs: acceptedNeighbors,
      reviewShape: {
        paragraphs: draft.paragraphs.map((p) => ({
          id: p.id,
          sentences: p.sentences.map((s, i) => ({
            sentenceId: sentenceId(graph.id, p.id, i, s),
            supported: true,
            ...(evidenceMode ? { assessment: 'SUPPORTED' } : {}),
            reason: null,
          })),
          qualityIssue: null,
        })),
      },
    }),
  };
}

/** Reuse the existing paid-call/CAS lifecycle, with stronger sentence evidence.
 * Every accepted byte must have a returned writer receipt and a successful
 * review receipt for that exact byte sequence and sealed graph. */
export function verifySemanticCheckpoint(
  state: NarrativeCheckpoint,
  plan: ContentPlan,
  skeleton: ArticleSkeleton,
): void {
  const graph = verifySemanticClaims(plan.briefSnapshot),
    evidenceMode = plan.briefSnapshot.contentPackage?.narrativeComposition === 'evidence-first@1',
    ids = new Set(skeleton.slots.map((s) => s.id));
  if (state.version !== 'narrative-checkpoint@3' || state.sourceEdits?.length)
    throw new ContentPlanError('Invalid semantic checkpoint contract.');
  if (new Set(state.calls.map((c) => c.id)).size !== state.calls.length)
    throw new ContentPlanError('Duplicate semantic receipt.');
  for (const [i, c] of state.calls.entries()) {
    if (
      c.id !== planHash({ skeleton: skeleton.id, ordinal: i }) ||
      new Set(c.slotIds).size !== c.slotIds.length ||
      c.slotIds.some((id) => !ids.has(id))
    )
      throw new ContentPlanError('Changed semantic call identity or paragraph order.');
    if (
      c.meta &&
      c.meta.promptVersion !==
        (c.kind
          ? evidenceMode
            ? EVIDENCE_REVIEW_PROMPT
            : SEMANTIC_REVIEW_PROMPT
          : evidenceMode
            ? EVIDENCE_WRITER_PROMPT
            : SEMANTIC_WRITER_PROMPT)
    )
      throw new ContentPlanError('Changed semantic provider receipt contract.');
    if (c.status === 'RETURNED' && (!c.meta || c.jsonParsed !== true))
      throw new ContentPlanError('Semantic response lacks paid structured receipt.');
    if (!c.kind && c.status === 'RETURNED') {
      if (
        !c.semanticDraft ||
        c.semanticReview ||
        c.reviewedCopy ||
        c.textReturned ||
        c.rawText ||
        c.draftProse
      )
        throw new ContentPlanError('Semantic draft receipt lacks its complete sentence bindings.');
      validateSemanticDraft(c.semanticDraft, graph, c.slotIds);
    }
    if (c.kind && c.status === 'RETURNED') {
      if (
        !c.semanticReview ||
        !c.reviewedCopy ||
        c.semanticDraft ||
        c.textReturned ||
        c.rawText ||
        c.draftProse
      )
        throw new ContentPlanError(
          'Semantic review receipt lacks exact reviewed sentence evidence.',
        );
      const write = state.calls
        .slice(0, i)
        .reverse()
        .find(
          (w) =>
            w.semanticDraft &&
            c.slotIds.every((id) =>
              w.semanticDraft!.paragraphs.some(
                (p) =>
                  p.id === id && planHash(prose({ paragraphs: [p] })[id]) === c.reviewedCopy![id],
              ),
            ),
        );
      if (!write?.semanticDraft)
        throw new ContentPlanError('Semantic review has no matching preceding draft.');
      const draft = {
        paragraphs: c.slotIds.map((id) =>
          write.semanticDraft!.paragraphs.find((p) => p.id === id)!,
        ),
      };
      const failures = reviewFailures(
        checkSemanticReview(c.semanticReview, draft, graph.id, evidenceMode),
      );
      if (planHash(failures) !== planHash(c.failures ?? {}))
        throw new ContentPlanError('Changed semantic review verdict.');
    }
  }
  for (const id of new Set([
    ...Object.keys(state.valid),
    ...Object.keys(state.pendingReview ?? {}),
    ...Object.keys(state.failed),
    ...Object.keys(state.attempts),
    ...Object.keys(state.rejected ?? {}),
  ])) {
    if (!ids.has(id)) throw new ContentPlanError('Unknown semantic paragraph.');
    const attempts = state.calls.filter((c) => !c.kind && c.slotIds.includes(id)).length;
    if ((state.attempts[id] ?? 0) !== attempts)
      throw new ContentPlanError('Changed semantic lifetime attempt count.');
    const copy = state.valid[id] ?? state.pendingReview?.[id];
    if (!copy) continue;
    if (
      !state.calls.some(
        (c) =>
          !c.kind &&
          c.status === 'RETURNED' &&
          c.semanticDraft?.paragraphs.some(
            (p) => p.id === id && planHash(prose({ paragraphs: [p] })[id]) === planHash(copy),
          ),
      )
    )
      throw new ContentPlanError('Semantic paragraph differs from its writer evidence.');
    if (
      state.valid[id] &&
      !state.calls.some(
        (c) =>
          c.kind === 'SOURCE_REVIEW' &&
          c.status === 'RETURNED' &&
          c.reviewedCopy?.[id] === planHash(copy) &&
          !c.failures?.[id],
      )
    )
      throw new ContentPlanError('Semantic paragraph has no successful exact sentence review.');
  }
}

export async function generateSemanticNarrative(
  provider: TextGenerationProvider,
  plan: ContentPlan,
  options: NarrativeWriterOptions = {},
): Promise<{
  skeleton: ArticleSkeleton;
  narrative: NarrativeContent;
  checkpoint: NarrativeCheckpoint;
}> {
  const graph = verifySemanticClaims(plan.briefSnapshot),
    skeleton = compileArticleSkeleton(plan),
    evidenceMode = plan.briefSnapshot.contentPackage?.narrativeComposition === 'evidence-first@1';
  let state: NarrativeCheckpoint = options.checkpoint
    ? readNarrativeCheckpoint(options.checkpoint, plan)
    : {
        version: 'narrative-checkpoint@3',
        skeletonId: skeleton.id,
        planIdentity: skeleton.planIdentity,
        valid: {},
        attempts: {},
        failed: {},
        calls: [],
      };
  const save = async () => {
    await options.onCheckpoint?.(structuredClone(state));
  };
  if (state.calls.some((c) => c.status === 'IN_FLIGHT'))
    throw new NarrativeRecoveryError(
      'Unresolved semantic provider response; refuse duplicate spend.',
      state,
    );
  const start = async (ids: string[], kind?: 'SOURCE_REVIEW') => {
    // Historical seals and completed replay remain readable. Only a new paid
    // draft or critic call must use evidence that is still fresh right now.
    if (evidenceMode) {
      const pkg = plan.briefSnapshot.contentPackage!;
      verifyEvidencePacket(
        pkg.evidencePacket,
        { promiseId: pkg.promiseId, topicInputHash: pkg.topicInputHash },
        { freshAt: new Date().toISOString() },
      );
    }
    if (state.calls.length >= 24)
      throw new NarrativeRecoveryError('Semantic paid-call bound exhausted.', state);
    const c: NarrativeCheckpoint['calls'][number] = {
      id: planHash({ skeleton: skeleton.id, ordinal: state.calls.length }),
      slotIds: ids,
      status: 'IN_FLIGHT',
      ...(kind
        ? {
            kind,
            reviewedCopy: Object.fromEntries(
              ids.map((id) => [id, planHash(state.pendingReview![id])]),
            ),
          }
        : {}),
    };
    state.calls.push(c);
    await save();
    return c;
  };
  const recordError = async (c: NarrativeCheckpoint['calls'][number], e: unknown) => {
    c.status = 'FAILED';
    if (e instanceof StructuredOutputError) c.meta = e.output.meta;
    else if (e instanceof ProviderResponseError && e.metadata) c.meta = e.metadata;
    await save();
  };
  while (true) {
    if (state.pendingReview && Object.keys(state.pendingReview).length) {
      const ids = Object.keys(state.pendingReview),
        previous = state.calls.filter(
          (c) =>
            c.kind &&
            ids.every((id) => c.reviewedCopy?.[id] === planHash(state.pendingReview![id])),
        );
      if (previous.length >= 2)
        throw new NarrativeRecoveryError(
          'Semantic review schema bound exhausted; unreviewed copy rejected.',
          state,
        );
      const write = [...state.calls]
        .reverse()
        .find(
          (c) =>
            c.semanticDraft &&
            ids.every((id) => c.semanticDraft!.paragraphs.some((p) => p.id === id)),
        );
      if (!write?.semanticDraft)
        throw new NarrativeRecoveryError('Missing semantic sentence evidence.', state);
      const draft = {
        paragraphs: ids.map((id) => write.semanticDraft!.paragraphs.find((p) => p.id === id)!),
      };
      const c = await start(ids, 'SOURCE_REVIEW');
      let result;
      try {
        result = await provider.generateStructured<unknown>(
          semanticReviewRequest(graph, draft, plan.objects, state.valid),
        );
        c.meta = result.meta;
        c.jsonParsed = true;
        const review = checkSemanticReview(result.data, draft, graph.id, evidenceMode);
        c.semanticReview = review;
        c.failures = reviewFailures(review);
        c.status = 'RETURNED';
      } catch (e) {
        await recordError(c, e);
        if (e instanceof StructuredOutputError || (result && !(e instanceof ProviderResponseError)))
          continue;
        throw e;
      }
      for (const id of ids) {
        if (c.failures?.[id]) {
          state.failed[id] = c.failures[id]!;
          (state.rejected ??= {})[id] = state.pendingReview[id]!;
        } else {
          state.valid[id] = state.pendingReview[id]!;
          delete state.failed[id];
          if (state.rejected) delete state.rejected[id];
        }
      }
      delete state.pendingReview;
      await save();
      state = readNarrativeCheckpoint(state, plan);
    }
    const missing = skeleton.slots.filter((s) => !state.valid[s.id]);
    if (!missing.length) {
      assembleArticleSkeleton(skeleton, plan, state.valid);
      return { skeleton, narrative: state.valid, checkpoint: state };
    }
    if (missing.some((s) => (state.attempts[s.id] ?? 0) >= 3))
      throw new NarrativeRecoveryError(
        'Semantic local repair exhausted; no unsupported article accepted.',
        state,
      );
    // First coherent batch; every later call changes one rejected paragraph.
    const requested = state.calls.length ? missing.slice(0, 1) : missing,
      ids = requested.map((s) => s.id);
    requested.forEach((s) => (state.attempts[s.id] = (state.attempts[s.id] ?? 0) + 1));
    const c = await start(ids);
    let result;
    try {
      result = await provider.generateStructured<unknown>({
        task: 'article.from-plan',
        promptVersion: evidenceMode ? EVIDENCE_WRITER_PROMPT : SEMANTIC_WRITER_PROMPT,
        temperature: 0.3,
        thinkingBudget: 1024,
        thinkingEffort: 'low',
        maxOutputTokens: 6500,
        schemaHint: zodToJsonSchema(semanticDraftSchema, { $refStrategy: 'none' }),
        variables: { responseContract: 'semantic-sentences@1', claimGraphId: graph.id },
        system: evidenceMode
          ? EVIDENCE_WRITER_INSTRUCTIONS
          : `Write natural prose for one coherent useful article using ONLY the authorized semantic claims. Return ordered paragraphs {id,sentences:[{text,claimIds,personalAction}]}. personalAction must be null or exactly QUESTION, NOTE, PREFERENCE, INSPECT_PRESENT_RECORD or ASK_SOURCE_OWNER; never put a description or instruction in this enum. Each text is a complete plain sentence. Every substantive clause must be supported by its exact claim IDs or be a reader-owned question, note, preference, inspection or clarification request concerning those claims. Mark personalAction only for such optional reader acts; it never permits an invented capability or factual result. No new relation between source nouns. Claims about the displayed worksheet/reference concern only that displayed object. Bare cost or contribution does not imply paid/available funds. Keep expected, planned, recorded, received, spent and paid distinct. Follow complete source scope and exact decision semantics. Unknown is unresolved, never No. External records can be inspected for information; their contents/features must not be assumed.
Code displays all headings and complete canonical objects/calculations. Explain a concrete way to use the utility rather than repeat its inventory. Develop one coherent article: preparation, useful explanation, a distinct personal application. Use qualitative reader-controlled situations where they add understanding. No invented numbers, monetary amounts, percentages, causes, popularity, benefits or permissions. No restated full field set, generic filler, internal validation language, chat requests or repetitive caveats. Accepted neighboring prose is immutable. Repair only requested paragraphs. All sentences are independently reviewed; unsupported or weak text is rejected.`,
        prompt: JSON.stringify({
          authoritativeResponseSchema: zodToJsonSchema(semanticDraftSchema, {
            $refStrategy: 'none',
          }),
          title: skeleton.title,
          claimGraph: evidenceMode
            ? {
                id: graph.id,
                sourceIdentity: graph.sourceIdentity,
                rules: graph.rules,
                authorizedClaimViews: graph.claims,
              }
            : graph,
          requestedParagraphs: requested.map((s) => ({
            id: s.id,
            phase: s.readerPhase,
            purpose: evidenceMode ? s.purpose : (s.readerOperation ?? s.purpose),
            ...(evidenceMode ? { sectionEvidence: sectionEvidence(graph, s.sectionIndex) } : {}),
            targetWords: s.targetWords,
            maxCharacters: s.maxCharacters,
          })),
          completeCanonicalObjects: plan.objects,
          codeWrittenParagraphs: skeleton.sections.flatMap((s) =>
            s.readerIntroduction ? [s.readerIntroduction] : [],
          ),
          acceptedNeighbors: state.valid,
          rejected: state.rejected,
          repairReasons: state.failed,
          responseShape: {
            paragraphs: requested.map((s) => ({
              id: s.id,
              sentences: [
                {
                  text: 'A useful complete sentence.',
                  claimIds: ['Exact allowed claim ID'],
                  personalAction: null,
                },
              ],
            })),
          },
        }),
      });
      c.meta = result.meta;
      c.jsonParsed = true;
      const draft = validateSemanticDraft(result.data, graph, ids);
      c.semanticDraft = draft;
      c.status = 'RETURNED';
      const text = prose(draft),
        review = evidenceMode
          ? {
              valid: {},
              failed: Object.fromEntries(
                requested.flatMap((slot) => {
                  const reasons = slotTextIssues(slot, text[slot.id]!);
                  return reasons.length
                    ? [[slot.id, { boundary: 'NARRATIVE' as const, reasons }]]
                    : [];
                }),
              ),
            }
          : reviewNarrativeBatch(
              { slots: ids.map((id) => ({ id, paragraphs: text[id] })) },
              requested,
              plan,
              state.valid,
            );
      state.pendingReview = {};
      for (const id of ids) {
        const combined = { ...state.valid, ...state.pendingReview, [id]: text[id]! };
        const problems = packageProseIssues(
          Object.values(combined)
            .flat()
            .map((t) => ({ type: 'paragraph' as const, text: t })),
          plan,
        );
        const failed =
          review.failed[id] ??
          (problems.length ? { boundary: 'NARRATIVE' as const, reasons: problems } : undefined);
        if (failed) {
          state.failed[id] = failed;
          (c.failures ??= {})[id] = failed;
          (state.rejected ??= {})[id] = text[id]!;
        } else {
          state.pendingReview[id] = text[id]!;
          delete state.failed[id];
        }
      }
    } catch (e) {
      await recordError(c, e);
      if (e instanceof StructuredOutputError || (result && !(e instanceof ProviderResponseError))) {
        for (const id of ids) {
          const f = failure(
            e instanceof Error ? e.message : 'Invalid semantic sentence response.',
            'SCHEMA',
          );
          state.failed[id] = f;
          (c.failures ??= {})[id] = f;
        }
        delete state.pendingReview;
        await save();
        continue;
      }
      throw e;
    }
    await save();
    state = readNarrativeCheckpoint(state, plan);
  }
}
