import { coherentDraftRequest, COHERENT_DRAFT_PROMPT_VERSION } from './coherent-draft';
import { semanticDraftSchema } from './semantic-claims';
import {
  generateSemanticNarrative,
  verifySemanticCheckpoint,
  semanticReviewSchema,
} from './semantic-narrative';
import { memberContextWritingView } from './member-context-writing-view';
import {
  quotedSentenceRepair,
  applySentenceRepair,
  removeRejectedSentence,
} from './sentence-repair';
import { sourceStartsWithPreparation } from './utility-prose-task';
import { narrativeRepairEvidence } from './narrative-repair-evidence';
import { calculationWritingView, hasDistinctCalculationInputs } from './calculation-writing-view';
import { monetaryEntryContext } from './monetary-entry-context';
import { decisionCriterionWritingView } from './decision-criterion-writing-view';
import { paidCriticTruncation } from './critic-completion-recovery';
import { normalizeExactHeading } from './plain-text-representation';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import type { GenerationMetadata, TextGenerationProvider } from '@budgettrellis/ai';
import { ProviderResponseError, StructuredOutputError } from '@budgettrellis/ai';
import type { ContentPlan } from './content-plan';
import { ContentPlanError, planHash } from './plan-contract';
import {
  compileArticleSkeleton,
  paragraphNarrativeView,
  assembleArticleSkeleton,
  NARRATIVE_SOURCE_REVIEW_CONTRACT,
  narrativeBatchSchema,
  type NarrativeContent,
  type ArticleSkeleton,
  type NarrativeSlot,
} from './article-skeleton';
import { packageOperationInstructions, packageProseIssues } from './content-package';
import { reviewNarrativeBatch, type NarrativeBatchReview } from './narrative-slots';
import { narrativeRepetitionIssues } from './narrative-semantics';
import { blocksToPlainText } from './blocks';
import { sourceNarrativePrompt, plainSlotNarrativePrompt } from './narrative-prompt';
import {
  SOURCE_REVIEW_6_PROMPT,
  SOURCE_REVIEW_7_PROMPT,
  SOURCE_REVIEW_8_PROMPT,
  SOURCE_REVIEW_9_PROMPT,
  SOURCE_REVIEW_10_PROMPT,
  SOURCE_REVIEW_11_PROMPT,
  SOURCE_REVIEW_12_PROMPT,
  SOURCE_REVIEW_13_PROMPT,
  SOURCE_REVIEW_14_PROMPT,
  SOURCE_REVIEW_15_PROMPT,
  SOURCE_REVIEW_16_PROMPT,
  SOURCE_REVIEW_17_PROMPT,
  SOURCE_REVIEW_PARAGRAPH_PROMPT,
  SOURCE_REVIEW_EXPLANATION_PROMPT,
  SOURCE_REVIEW_READER_FRAME_PROMPT,
  SOURCE_REVIEW_OPERATION_FOCUS_PROMPT,
  SOURCE_REVIEW_ENTRY_CONTEXT_PROMPT,
  SOURCE_REVIEW_CALCULATION_FOCUS_PROMPT,
  SOURCE_REVIEW_SUPPORTING_CONTEXT_PROMPT,
  SOURCE_REVIEW_EXAMPLE_CONTEXT_PROMPT,
  SOURCE_REVIEW_RECORD_SCOPE_PROMPT,
  SOURCE_REVIEW_FIELD_USE_PROMPT,
  SOURCE_REVIEW_FINANCIAL_PERMISSION_PROMPT,
  OPTIONAL_PERSONAL_CONTEXT_REVIEW,
} from './source-review-prompt';

const MAX_SLOT_ATTEMPTS = NARRATIVE_SOURCE_REVIEW_CONTRACT.maxSlotAttempts;
const slotAttemptLimit = (version: string) => (version.endsWith('@3') ? MAX_SLOT_ATTEMPTS : 2);
const failureSchema = z.record(
  z.object({ boundary: z.enum(['SCHEMA', 'NARRATIVE']), reasons: z.array(z.string()) }).strict(),
);
/** Prompt-only redaction, never a modification of the sealed plan or article.
 * Headings/goals may reference checked amounts even when the calculation
 * block is withheld. Those values are not permissions to recompute in prose. */
function qualitativeContext(text: string) {
  return text.replace(/[$€£]?\s*\d[\d,.]*(?:\s*%)?/g, ' [code-owned quantity]');
}
/** Every slot, including a local retry away from the insertion section,
 * needs the same retained factual boundary. Otherwise a repair sees a
 * duplication error but no source to distinguish application from copying. */
function narrativeSourceContext(o: ContentPlan['objects'][number]) {
  return {
    objectId: o.id,
    name: qualitativeContext(o.name),
    block:
      o.block.type === 'example'
        ? {
            type: 'example',
            formulaKind: o.block.check?.kind,
            inputFields: Object.keys(o.block.check?.inputs ?? {}),
            checkedResultFields: Object.keys(o.block.check?.expect ?? {}),
            explanation: 'Code displays the verified calculation. Explain its use qualitatively.',
            fields: qualitativeContext(o.block.body + ' ' + (o.block.result ?? '')),
          }
        : o.block,
  };
}
/** Prompt view only; the exact sealed source and critic evidence stay untouched. */
function qualitativeSourceView(value: unknown): unknown {
  if (typeof value === 'string') return qualitativeContext(value);
  if (Array.isArray(value)) return value.map(qualitativeSourceView);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, qualitativeSourceView(v)]));
  return value;
}

/** Limit the writing view to its literal task, while the critic and assembled
 * article retain every exact sealed object. A projection is never a plan. */
export function focusedWritingSource(
  o: ContentPlan['objects'][number],
  slot: ReturnType<typeof compileArticleSkeleton>['slots'][number],
  kind?: string,
  definitionUse = false,
  focusedTrackerField = false,
  preparationScopeOnly = false,
) {
  const context = narrativeSourceContext(o);
  const b = o.block;
  if (
    preparationScopeOnly &&
    slot.readerPhase === 'BEFORE_OBJECT' &&
    !slot.sourceFocus &&
    b.type === 'list' &&
    sourceStartsWithPreparation(kind ?? '', [b], true, true)
  )
    return {
      ...context,
      block: { ...b, items: [] },
      writingScope:
        'This paragraph chooses the personal occasion or scope for using the object. Its checks and record gathering are displayed by code in the next section. Do not execute, preview or impose an order on those actions here.',
    };
  if (definitionUse && kind === 'REFERENCE' && b.type === 'table') {
    if (slot.readerPhase === 'BEFORE_OBJECT')
      return { ...context, block: { termLabels: b.rows.map((row) => row[0]) } };
    const rows =
      slot.sourceFocus?.objectId === o.id
        ? b.rows.filter((row) => row.filter(Boolean).join(' — ') === slot.sourceFocus!.entry)
        : b.rows;
    return { ...context, block: { ...b, rows } };
  }
  if (kind === 'REFERENCE' && b.type === 'table')
    return {
      ...context,
      block: {
        type: 'table',
        columns: b.columns,
        rows: [],
        writingScope: 'Select the term the reader needs; code displays all terms and definitions.',
      },
    };
  if (
    focusedTrackerField &&
    kind === 'TRACKER' &&
    b.type === 'table' &&
    slot.sectionIndex === 1 &&
    slot.sourceFocus?.objectId === o.id
  ) {
    const fieldIndex = b.columns.indexOf(slot.sourceFocus.entry);
    if (fieldIndex > 0)
      return {
        ...context,
        block: {
          ...b,
          columns: [b.columns[0]!, b.columns[fieldIndex]!],
          rows: b.rows.map((row) => [row[0]!, row[fieldIndex]!]),
        },
        writingScope:
          'Explain only this exact field in its named period. The complete tracker is already displayed. Other fields and completed-entry notes belong to other paragraphs.',
      };
  }
  if (slot.readerPhase === 'BEFORE_OBJECT' && kind === 'TRACKER' && b.type === 'table') {
    const indices = b.columns
      .map((label, index) => ({ label, index }))
      .filter(({ label }) => !/^(?:notes?|context|comments?|memo)$/i.test(label.trim()))
      .map(({ index }) => index);
    return {
      ...context,
      block: {
        type: b.type,
        columns: indices.map((index) => b.columns[index]!),
        rows: b.rows.map((row) => indices.map((index) => row[index]!)),
      },
      writingScope:
        'Gather the entry information; add new contextual notes only after recording it.',
    };
  }
  if (slot.sourceFocus?.objectId !== o.id) return context;
  if (b.type === 'list')
    return {
      ...context,
      block: { ...b, items: b.items.filter((item) => item === slot.sourceFocus!.entry) },
      writingScope: 'One exact source action for this paragraph; code displays the entire object.',
    };
  if (b.type === 'table' && kind !== 'TRACKER' && kind !== 'DECISION_RULE')
    return {
      ...context,
      block: {
        ...b,
        rows: b.rows.filter((row) => row.filter(Boolean).join(' — ') === slot.sourceFocus!.entry),
      },
      writingScope: 'One exact row for this paragraph; code displays the entire object.',
    };
  return context;
}
const checkpointSchema = z
  .object({
    version: z.enum(['narrative-checkpoint@1', 'narrative-checkpoint@2', 'narrative-checkpoint@3']),
    skeletonId: z.string(),
    planIdentity: z.string(),
    valid: z.record(z.array(z.string())),
    pendingReview: z.record(z.array(z.string())).optional(),
    rejected: z.record(z.array(z.string().max(1800)).max(3)).optional(),
    attempts: z.record(z.number().int().min(0).max(MAX_SLOT_ATTEMPTS)),
    failed: failureSchema,
    sourceEdits: z
      .array(
        z
          .object({
            slotId: z.string(),
            sourceReviewCallId: z.string(),
            reason: z.enum(['REPETITION', 'UNSUPPORTED_CLAIM']),
            quote: z.string().min(1).max(1100),
            removedSentence: z.string().min(1).max(1800),
            before: z.string().min(1).max(1800),
            after: z.string().min(1).max(1800),
          })
          .strict(),
      )
      .max(24)
      .optional(),
    calls: z
      .array(
        z
          .object({
            id: z.string(),
            slotIds: z.array(z.string()).min(1),
            kind: z.literal('SOURCE_REVIEW').optional(),
            reviewedCopy: z.record(z.string().length(64)).optional(),
            status: z.enum(['IN_FLIGHT', 'RETURNED', 'FAILED']),
            jsonParsed: z.boolean().optional(),
            textReturned: z.literal(true).optional(),
            rawText: z.string().max(20000).optional(),
            draftProse: z.array(z.string().max(1800)).min(1).max(32).optional(),
            semanticDraft: semanticDraftSchema.optional(),
            semanticReview: semanticReviewSchema.optional(),
            failures: failureSchema.optional(),
            // Metadata is provider-owned accounting evidence, never prompt/config.
            meta: z
              .custom<GenerationMetadata>((m) => {
                if (!m || typeof m !== 'object') return false;
                const r = m as Record<string, unknown>;
                return ['provider', 'model', 'promptVersion', 'timestamp'].every(
                  (k) => typeof r[k] === 'string',
                );
              })
              .optional(),
          })
          .strict(),
      )
      .max(64),
  })
  .strict();
export type NarrativeCheckpoint = z.infer<typeof checkpointSchema>;

export interface NarrativeWriterOptions {
  checkpoint?: unknown;
  /** Persist a copy before paid work and immediately after each response.
   * The worker must CAS this against its current lease and brief identity. */
  onCheckpoint?: (checkpoint: NarrativeCheckpoint) => Promise<void>;
}

export class NarrativeRecoveryError extends ContentPlanError {
  constructor(
    message: string,
    readonly checkpoint: NarrativeCheckpoint,
  ) {
    super(message);
    this.name = 'NarrativeRecoveryError';
  }
}

/** Retain the earliest valid slots when a cross-slot violation emerges.
 * This uses the same prose guard as final article QA, without altering it. */
function reviewCombined(
  plan: ContentPlan,
  narrative: NarrativeContent,
  ids: readonly string[],
  preserved: NarrativeContent = {},
) {
  const accepted: NarrativeContent = structuredClone(preserved);
  const failed: NarrativeBatchReview['failed'] = {};
  const slots = [
    'plain-slot@13',
    'plain-slot@14',
    'plain-slot@15',
    'plain-slot@16',
    'plain-slot@17',
    'plain-slot@18',
    'plain-slot@19',
    'plain-slot@20',
    'plain-slot@21',
    'plain-slot@22',
    'plain-slot@23',
    'plain-slot@24',
    'plain-slot@25',
    'plain-slot@26',
    'plain-slot@27',
    'plain-slot@28',
    'plain-slot@29',
    'plain-slot@30',
    'plain-slot@31',
    'plain-slot@32',
    'plain-slot@33',
    'plain-slot@34',
    'plain-slot@35',
  ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
    ? compileArticleSkeleton(plan).slots
    : undefined;
  for (const id of ids) {
    if (accepted[id]) continue;
    const paragraphs = narrative[id];
    if (!paragraphs) continue;
    const proposed = { ...accepted, [id]: paragraphs };
    const reasons = packageProseIssues(
      Object.values(slots ? paragraphNarrativeView(slots, proposed) : proposed)
        .flat()
        .map((text) => ({ type: 'paragraph', text })),
      plan,
    );
    const sentences = Object.values(proposed)
      .flat()
      .flatMap((p) =>
        p
          .normalize('NFKC')
          .toLowerCase()
          .split(/(?<=[.!?])\s+/)
          .map((s) =>
            s
              .replace(/[’‘]/g, "'")
              .replace(/\s+/g, ' ')
              .trim()
              .replace(/[.!?]+$/, ''),
          )
          .filter((s) => s.length >= 80),
      );
    if (new Set(sentences).size !== sentences.length)
      reasons.push('Narrative repeats a complete explanatory sentence across its slots.');
    if (
      ['article-skeleton@2', 'article-skeleton@3'].includes(
        plan.briefSnapshot.contentPackage?.authoringVersion ?? '',
      )
    )
      reasons.push(...narrativeRepetitionIssues(accepted, paragraphs));
    if (reasons.length) failed[id] = { boundary: 'NARRATIVE', reasons: [...new Set(reasons)] };
    else accepted[id] = paragraphs;
  }
  return { valid: accepted, failed };
}

export function readNarrativeCheckpoint(raw: unknown, plan: ContentPlan): NarrativeCheckpoint {
  const skeleton = compileArticleSkeleton(plan);
  // Evidence sections may legitimately use their sealed slot budget beyond
  // the historical paragraph limit. Retain rejected copy exactly under that
  // same budget, rather than failing recovery while storing its history.
  const schema =
    plan.briefSnapshot.contentPackage?.narrativeComposition === 'evidence-first@1'
      ? checkpointSchema
          .extend({
            rejected: z
              .record(
                z
                  .array(z.string().max(Math.max(...skeleton.slots.map((s) => s.maxCharacters))))
                  .max(3),
              )
              .optional(),
          })
          .superRefine((state, ctx) => {
            for (const [id, paragraphs] of Object.entries(state.rejected ?? {})) {
              const slot = skeleton.slots.find((s) => s.id === id);
              // Ordinary slot-identity verification below rejects unknowns.
              if (!slot) continue;
              paragraphs.forEach((text, i) => {
                if (text.length > slot.maxCharacters)
                  ctx.addIssue({
                    code: z.ZodIssueCode.too_big,
                    type: 'string',
                    maximum: slot.maxCharacters,
                    inclusive: true,
                    exact: false,
                    path: ['rejected', id, i],
                    message: `Rejected paragraph exceeds its sealed slot budget of ${slot.maxCharacters} characters.`,
                  });
              });
            }
          })
      : checkpointSchema;
  const state = schema.parse(raw);
  if (skeleton.version.replace('article-skeleton', 'narrative-checkpoint') !== state.version)
    throw new ContentPlanError('Narrative checkpoint authoring contract changed.');
  if (state.skeletonId !== skeleton.id || state.planIdentity !== skeleton.planIdentity)
    throw new ContentPlanError('Narrative checkpoint is stale or belongs to another sealed plan.');
  if (
    ['semantic-claims@1', 'evidence-first@1'].includes(
      plan.briefSnapshot.contentPackage?.narrativeComposition ?? '',
    )
  ) {
    verifySemanticCheckpoint(state, plan, skeleton);
    return state;
  }
  if (state.calls.some((c) => c.semanticDraft || c.semanticReview))
    throw new ContentPlanError(
      'Semantic receipts do not belong to a historical narrative contract.',
    );
  const ids = skeleton.slots.map((s) => s.id),
    expected = new Set(ids);
  const jointEnabled =
    plan.briefSnapshot.contentPackage?.narrativeComposition === 'coherent-draft@1';
  const isJointCall = (c: NarrativeCheckpoint['calls'][number]) =>
    jointEnabled &&
    c.id === planHash({ skeleton: skeleton.id, ordinal: 0 }) &&
    !c.kind &&
    c.slotIds.length === ids.length &&
    ids.every((id, i) => c.slotIds[i] === id);

  if (
    [
      ...Object.keys(state.valid),
      ...Object.keys(state.pendingReview ?? {}),
      ...Object.keys(state.rejected ?? {}),
      ...Object.keys(state.attempts),
      ...Object.keys(state.failed),
      ...state.calls.flatMap((c) => c.slotIds),
    ].some((id) => !expected.has(id))
  )
    throw new ContentPlanError('Narrative checkpoint contains an unknown slot identity.');
  if (
    new Set(state.calls.map((c) => c.id)).size !== state.calls.length ||
    state.calls.some(
      (c) =>
        new Set(c.slotIds).size !== c.slotIds.length ||
        Object.keys(c.failures ?? {}).some((id) => !c.slotIds.includes(id)) ||
        (c.kind
          ? state.version !== 'narrative-checkpoint@3' ||
            (c.meta && c.meta.promptVersion !== skeleton.reviewContract?.promptVersion) ||
            !c.reviewedCopy ||
            Object.keys(c.reviewedCopy).length !== c.slotIds.length ||
            c.slotIds.some((id) => !c.reviewedCopy?.[id])
          : Boolean(c.reviewedCopy)) ||
        (c.status === 'RETURNED' && (!c.meta || c.jsonParsed === false)) ||
        (!c.kind &&
          c.status === 'RETURNED' &&
          Boolean(plan.briefSnapshot.contentPackage?.narrativeOutput) &&
          !c.textReturned &&
          !isJointCall(c)) ||
        (isJointCall(c) &&
          ((c.meta && c.meta.promptVersion !== COHERENT_DRAFT_PROMPT_VERSION) ||
            c.textReturned ||
            (c.status === 'RETURNED' &&
              (c.jsonParsed !== true || !c.draftProse || c.draftProse.length !== ids.length)))) ||
        (c.draftProse !== undefined && !isJointCall(c)) ||
        (c.textReturned &&
          (c.kind ||
            c.status !== 'RETURNED' ||
            c.jsonParsed !== undefined ||
            !plan.briefSnapshot.contentPackage?.narrativeOutput ||
            c.meta?.promptVersion !==
              `article-narrative-${plan.briefSnapshot.contentPackage.narrativeOutput}`)) ||
        (c.rawText !== undefined &&
          (![
            'plain-slot@5',
            'plain-slot@6',
            'plain-slot@7',
            'plain-slot@8',
            'plain-slot@9',
            'plain-slot@10',
            'plain-slot@11',
            'plain-slot@12',
            'plain-slot@13',
            'plain-slot@14',
            'plain-slot@15',
            'plain-slot@16',
            'plain-slot@17',
            'plain-slot@18',
            'plain-slot@19',
            'plain-slot@20',
            'plain-slot@21',
            'plain-slot@22',
            'plain-slot@23',
            'plain-slot@24',
            'plain-slot@25',
            'plain-slot@26',
            'plain-slot@27',
            'plain-slot@28',
            'plain-slot@29',
            'plain-slot@30',
            'plain-slot@31',
            'plain-slot@32',
            'plain-slot@33',
            'plain-slot@34',
            'plain-slot@35',
          ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') ||
            !c.textReturned ||
            c.slotIds.length !== 1)) ||
        (c.textReturned &&
          [
            'plain-slot@5',
            'plain-slot@6',
            'plain-slot@7',
            'plain-slot@8',
            'plain-slot@9',
            'plain-slot@10',
            'plain-slot@11',
            'plain-slot@12',
            'plain-slot@13',
            'plain-slot@14',
            'plain-slot@15',
            'plain-slot@16',
            'plain-slot@17',
            'plain-slot@18',
            'plain-slot@19',
            'plain-slot@20',
            'plain-slot@21',
            'plain-slot@22',
            'plain-slot@23',
            'plain-slot@24',
            'plain-slot@25',
            'plain-slot@26',
            'plain-slot@27',
            'plain-slot@28',
            'plain-slot@29',
            'plain-slot@30',
            'plain-slot@31',
            'plain-slot@32',
            'plain-slot@33',
            'plain-slot@34',
            'plain-slot@35',
          ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
          c.rawText === undefined) ||
        (c.status === 'IN_FLIGHT' && (c.meta || c.jsonParsed !== undefined)) ||
        (c.status === 'FAILED' && c.jsonParsed === true),
    )
  )
    throw new ContentPlanError('Narrative checkpoint has inconsistent call evidence.');
  if (state.calls.some((c, ordinal) => c.id !== planHash({ skeleton: skeleton.id, ordinal })))
    throw new ContentPlanError('Narrative call identity changed or belongs to another skeleton.');
  const editCounts = new Map<string, number>();
  const editIdentities = new Set<string>();
  for (const edit of state.sourceEdits ?? []) {
    const receipt = state.calls.find((c) => c.id === edit.sourceReviewCallId);
    const proven = receipt?.failures?.[edit.slotId]?.reasons;
    const reconstructed = proven && removeRejectedSentence(edit.before, proven);
    const identity = `${edit.slotId}:${edit.sourceReviewCallId}:${planHash([edit.before])}`;
    const count = (editCounts.get(edit.slotId) ?? 0) + 1;
    if (
      plan.briefSnapshot.contentPackage?.narrativeOutput !== 'plain-slot@35' ||
      !expected.has(edit.slotId) ||
      count > 3 ||
      editIdentities.has(identity) ||
      receipt?.kind !== 'SOURCE_REVIEW' ||
      receipt.status !== 'RETURNED' ||
      receipt.jsonParsed !== true ||
      receipt.meta?.promptVersion !== skeleton.reviewContract?.promptVersion ||
      receipt.reviewedCopy?.[edit.slotId] !== planHash([edit.before]) ||
      !reconstructed ||
      reconstructed.after !== edit.after ||
      reconstructed.quote !== edit.quote ||
      reconstructed.removedSentence !== edit.removedSentence ||
      reconstructed.reason !== edit.reason
    )
      throw new ContentPlanError('Narrative source edit lacks exact rejected-copy evidence.');
    editCounts.set(edit.slotId, count);
    editIdentities.add(identity);
  }
  for (const id of ids) {
    if ((state.attempts[id] ?? 0) > slotAttemptLimit(skeleton.version))
      throw new ContentPlanError('Narrative checkpoint exceeds its contract attempt bound.');
    if (
      (state.attempts[id] ?? 0) !==
      state.calls.filter((c) => !c.kind && c.slotIds.includes(id)).length
    )
      throw new ContentPlanError('Narrative checkpoint attempt accounting changed.');
    if (
      state.valid[id] &&
      state.version === 'narrative-checkpoint@3' &&
      !state.calls.some(
        (c) =>
          c.kind === 'SOURCE_REVIEW' &&
          c.meta?.promptVersion === skeleton.reviewContract?.promptVersion &&
          c.status === 'RETURNED' &&
          !c.failures?.[id] &&
          c.reviewedCopy?.[id] === planHash(state.valid[id]),
      )
    )
      throw new ContentPlanError('Validated narrative lacks a matching completed source review.');
    if (state.valid[id] && (state.failed[id] || !(state.attempts[id] ?? 0)))
      throw new ContentPlanError('Narrative checkpoint has inconsistent validated work.');
  }
  if (state.pendingReview) {
    if (
      state.version !== 'narrative-checkpoint@3' ||
      Object.keys(state.pendingReview).some(
        (id) => state.valid[id] || state.failed[id] || !(state.attempts[id] ?? 0),
      )
    )
      throw new ContentPlanError('Pending source review contains inconsistent work.');
    const pendingSlots = skeleton.slots.filter((s) => state.pendingReview?.[s.id]);
    const pending = reviewNarrativeBatch(
      { slots: pendingSlots.map((s) => ({ id: s.id, paragraphs: state.pendingReview![s.id] })) },
      pendingSlots,
      plan,
      state.valid,
    );
    const combined = reviewCombined(plan, pending.valid, ids, state.valid);
    if (Object.keys(pending.failed).length || Object.keys(combined.failed).length)
      throw new ContentPlanError('Pending narrative no longer passes its source-bound contract.');
  }
  const requested = skeleton.slots.filter((s) => state.valid[s.id]);
  if (requested.length) {
    const reviewed = reviewNarrativeBatch(
      {
        slots: requested.map((s) => ({
          id: s.id,
          paragraphs: state.valid[s.id],
        })),
      },
      requested,
      plan,
    );
    const combined = reviewCombined(plan, reviewed.valid, ids);
    if (Object.keys(reviewed.failed).length || Object.keys(combined.failed).length)
      throw new ContentPlanError('Persisted narrative no longer passes its source-bound contract.');
  }
  return structuredClone(state);
}

const sourceIssueSchema = z
  .object({
    kind: z.enum([
      'UNSUPPORTED_CLAIM',
      'DECISION_SEMANTICS',
      'SOURCE_SCOPE',
      'REPETITION',
      'MISSING_PURPOSE',
      'CANONICAL_DUPLICATION',
    ]),
    quote: z.string().min(1).max(1100),
    reason: z.string().min(12).max(800),
  })
  .strict();

/** Semantic review cannot supply prose or mutate the sealed source. A verdict
 * must quote its exact candidate. Invalid verdicts retry only the critic. */
async function sourceReview(
  provider: TextGenerationProvider,
  plan: ContentPlan,
  skeleton: ReturnType<typeof compileArticleSkeleton>,
  candidates: NarrativeContent,
  state: NarrativeCheckpoint,
  save: () => Promise<void>,
): Promise<NarrativeBatchReview['failed']> {
  const ids = Object.keys(candidates);
  const receipt = [...state.calls]
    .reverse()
    .find(
      (c) =>
        c.kind === 'SOURCE_REVIEW' &&
        c.status === 'RETURNED' &&
        c.slotIds.length === ids.length &&
        ids.every((id) => c.reviewedCopy?.[id] === planHash(candidates[id])),
    );
  if (receipt) return structuredClone(receipt.failures ?? {});
  const priorAttempts = state.calls.filter(
    (c) =>
      c.kind === 'SOURCE_REVIEW' &&
      c.slotIds.length === ids.length &&
      ids.every((id) => c.reviewedCopy?.[id] === planHash(candidates[id])),
  ).length;
  const schema = z
    .object({ issues: z.array(sourceIssueSchema.nullable()).length(ids.length) })
    .strict();
  let previousError = '';
  const completionRecovery = [
    'plain-slot@21',
    'plain-slot@22',
    'plain-slot@23',
    'plain-slot@24',
    'plain-slot@25',
    'plain-slot@26',
    'plain-slot@27',
    'plain-slot@28',
    'plain-slot@29',
    'plain-slot@30',
    'plain-slot@31',
    'plain-slot@32',
    'plain-slot@33',
    'plain-slot@34',
    'plain-slot@35',
  ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
  let truncatedMeta = completionRecovery
    ? state.calls.find(
        (c) =>
          c.kind === 'SOURCE_REVIEW' &&
          c.status === 'FAILED' &&
          c.meta?.criticCompletionFailure === 'LENGTH_TRUNCATED' &&
          c.slotIds.length === ids.length &&
          ids.every((id) => c.reviewedCopy?.[id] === planHash(candidates[id])),
      )?.meta
    : undefined;
  for (let attempt = priorAttempts; attempt < 2; attempt++) {
    if (state.calls.length >= 64)
      throw new NarrativeRecoveryError('Narrative call bound exhausted.', state);
    const callIndex = state.calls.length;
    const call = {
      id: planHash({ skeleton: skeleton.id, ordinal: callIndex }),
      kind: 'SOURCE_REVIEW' as const,
      slotIds: ids,
      reviewedCopy: Object.fromEntries(ids.map((id) => [id, planHash(candidates[id])])),
      status: 'IN_FLIGHT' as const,
    };
    state.calls.push(call);
    await save();
    let result;
    try {
      result = await provider.generateStructured<unknown>({
        task: 'article.source-review',
        promptVersion: skeleton.reviewContract!.promptVersion,
        temperature: 0,
        thinkingBudget:
          !truncatedMeta &&
          [
            'plain-slot@13',
            'plain-slot@19',
            'plain-slot@20',
            'plain-slot@21',
            'plain-slot@22',
            'plain-slot@23',
            'plain-slot@24',
            'plain-slot@25',
            'plain-slot@26',
            'plain-slot@27',
            'plain-slot@28',
            'plain-slot@29',
            'plain-slot@30',
            'plain-slot@31',
            'plain-slot@32',
            'plain-slot@33',
            'plain-slot@34',
            'plain-slot@35',
          ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
            ? 1024
            : NARRATIVE_SOURCE_REVIEW_CONTRACT.requestThinkingBudget,
        ...(!truncatedMeta &&
        [
          'plain-slot@13',
          'plain-slot@19',
          'plain-slot@20',
          'plain-slot@21',
          'plain-slot@22',
          'plain-slot@23',
          'plain-slot@24',
          'plain-slot@25',
          'plain-slot@26',
          'plain-slot@27',
          'plain-slot@28',
          'plain-slot@29',
          'plain-slot@30',
          'plain-slot@31',
          'plain-slot@32',
          'plain-slot@33',
          'plain-slot@34',
          'plain-slot@35',
        ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
          ? { thinkingEffort: 'low' as const }
          : {}),
        maxOutputTokens: [
          'plain-slot@19',
          'plain-slot@20',
          'plain-slot@21',
          'plain-slot@22',
          'plain-slot@23',
          'plain-slot@24',
          'plain-slot@25',
          'plain-slot@26',
          'plain-slot@27',
          'plain-slot@28',
          'plain-slot@29',
          'plain-slot@30',
          'plain-slot@31',
          'plain-slot@32',
          'plain-slot@33',
          'plain-slot@34',
          'plain-slot@35',
        ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
          ? 8192
          : plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@13'
            ? 4096
            : [
                  'plain-slot@4',
                  'plain-slot@5',
                  'plain-slot@6',
                  'plain-slot@7',
                  'plain-slot@8',
                  'plain-slot@9',
                  'plain-slot@10',
                  'plain-slot@11',
                  'plain-slot@12',
                  'plain-slot@13',
                  'plain-slot@14',
                  'plain-slot@15',
                  'plain-slot@16',
                  'plain-slot@17',
                  'plain-slot@18',
                  'plain-slot@19',
                  'plain-slot@20',
                  'plain-slot@21',
                  'plain-slot@22',
                  'plain-slot@23',
                  'plain-slot@24',
                  'plain-slot@25',
                  'plain-slot@26',
                  'plain-slot@27',
                  'plain-slot@28',
                  'plain-slot@29',
                  'plain-slot@30',
                  'plain-slot@31',
                  'plain-slot@32',
                  'plain-slot@33',
                  'plain-slot@34',
                  'plain-slot@35',
                ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
              ? 1200
              : 6500,
        schemaHint: zodToJsonSchema(schema, { $refStrategy: 'none' }),
        variables: { reviewSlotCount: ids.length },
        system: ['plain-slot@34', 'plain-slot@35'].includes(
          plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
        )
          ? SOURCE_REVIEW_FINANCIAL_PERMISSION_PROMPT
          : ['plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(
                plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
              )
            ? SOURCE_REVIEW_FIELD_USE_PROMPT
            : ['plain-slot@32', 'plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(
                  plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
                )
              ? SOURCE_REVIEW_RECORD_SCOPE_PROMPT
              : [
                    'plain-slot@28',
                    'plain-slot@29',
                    'plain-slot@30',
                    'plain-slot@31',
                    'plain-slot@32',
                    'plain-slot@33',
                    'plain-slot@34',
                    'plain-slot@35',
                  ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
                ? SOURCE_REVIEW_EXAMPLE_CONTEXT_PROMPT
                : [
                      'plain-slot@27',
                      'plain-slot@28',
                      'plain-slot@29',
                      'plain-slot@30',
                      'plain-slot@31',
                      'plain-slot@32',
                      'plain-slot@33',
                      'plain-slot@34',
                      'plain-slot@35',
                    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
                  ? SOURCE_REVIEW_SUPPORTING_CONTEXT_PROMPT
                  : [
                        'plain-slot@26',
                        'plain-slot@27',
                        'plain-slot@28',
                        'plain-slot@29',
                        'plain-slot@30',
                        'plain-slot@31',
                        'plain-slot@32',
                        'plain-slot@33',
                        'plain-slot@34',
                        'plain-slot@35',
                      ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
                    ? SOURCE_REVIEW_CALCULATION_FOCUS_PROMPT
                    : [
                          'plain-slot@25',
                          'plain-slot@26',
                          'plain-slot@27',
                          'plain-slot@28',
                          'plain-slot@29',
                          'plain-slot@30',
                          'plain-slot@31',
                          'plain-slot@32',
                          'plain-slot@33',
                          'plain-slot@34',
                          'plain-slot@35',
                        ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
                      ? SOURCE_REVIEW_ENTRY_CONTEXT_PROMPT
                      : plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@23'
                        ? SOURCE_REVIEW_OPERATION_FOCUS_PROMPT
                        : [
                              'plain-slot@22',
                              'plain-slot@23',
                              'plain-slot@24',
                              'plain-slot@25',
                              'plain-slot@26',
                              'plain-slot@27',
                              'plain-slot@28',
                              'plain-slot@29',
                              'plain-slot@30',
                              'plain-slot@31',
                              'plain-slot@32',
                              'plain-slot@33',
                              'plain-slot@34',
                              'plain-slot@35',
                            ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
                          ? SOURCE_REVIEW_READER_FRAME_PROMPT
                          : [
                                'plain-slot@20',
                                'plain-slot@21',
                                'plain-slot@22',
                                'plain-slot@23',
                                'plain-slot@24',
                                'plain-slot@25',
                                'plain-slot@26',
                                'plain-slot@27',
                                'plain-slot@28',
                                'plain-slot@29',
                                'plain-slot@30',
                                'plain-slot@31',
                                'plain-slot@32',
                                'plain-slot@33',
                                'plain-slot@34',
                                'plain-slot@35',
                              ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
                            ? SOURCE_REVIEW_EXPLANATION_PROMPT
                            : [
                                  'plain-slot@19',
                                  'plain-slot@20',
                                  'plain-slot@21',
                                  'plain-slot@22',
                                  'plain-slot@23',
                                  'plain-slot@24',
                                  'plain-slot@25',
                                  'plain-slot@26',
                                  'plain-slot@27',
                                  'plain-slot@28',
                                  'plain-slot@29',
                                  'plain-slot@30',
                                  'plain-slot@31',
                                  'plain-slot@32',
                                  'plain-slot@33',
                                  'plain-slot@34',
                                  'plain-slot@35',
                                ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
                              ? SOURCE_REVIEW_PARAGRAPH_PROMPT
                              : [
                                    'plain-slot@17',
                                    'plain-slot@18',
                                    'plain-slot@19',
                                    'plain-slot@20',
                                    'plain-slot@21',
                                    'plain-slot@22',
                                    'plain-slot@23',
                                    'plain-slot@24',
                                    'plain-slot@25',
                                    'plain-slot@26',
                                    'plain-slot@27',
                                    'plain-slot@28',
                                    'plain-slot@29',
                                    'plain-slot@30',
                                    'plain-slot@31',
                                    'plain-slot@32',
                                    'plain-slot@33',
                                    'plain-slot@34',
                                    'plain-slot@35',
                                  ].includes(
                                    plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
                                  )
                                ? SOURCE_REVIEW_17_PROMPT + OPTIONAL_PERSONAL_CONTEXT_REVIEW
                                : plan.briefSnapshot.contentPackage?.narrativeOutput ===
                                    'plain-slot@16'
                                  ? SOURCE_REVIEW_16_PROMPT
                                  : ['plain-slot@14', 'plain-slot@15'].includes(
                                        plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
                                      )
                                    ? SOURCE_REVIEW_15_PROMPT
                                    : ['plain-slot@11', 'plain-slot@12', 'plain-slot@13'].includes(
                                          plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
                                        )
                                      ? SOURCE_REVIEW_14_PROMPT
                                      : plan.briefSnapshot.contentPackage?.narrativeOutput ===
                                          'plain-slot@10'
                                        ? SOURCE_REVIEW_13_PROMPT
                                        : plan.briefSnapshot.contentPackage?.narrativeOutput ===
                                            'plain-slot@9'
                                          ? SOURCE_REVIEW_12_PROMPT
                                          : plan.briefSnapshot.contentPackage?.narrativeOutput ===
                                              'plain-slot@8'
                                            ? SOURCE_REVIEW_11_PROMPT
                                            : [
                                                  'plain-slot@7',
                                                  'plain-slot@8',
                                                  'plain-slot@9',
                                                  'plain-slot@10',
                                                  'plain-slot@11',
                                                  'plain-slot@12',
                                                  'plain-slot@13',
                                                  'plain-slot@14',
                                                  'plain-slot@15',
                                                  'plain-slot@16',
                                                  'plain-slot@17',
                                                  'plain-slot@18',
                                                  'plain-slot@19',
                                                  'plain-slot@20',
                                                  'plain-slot@21',
                                                  'plain-slot@22',
                                                  'plain-slot@23',
                                                  'plain-slot@24',
                                                  'plain-slot@25',
                                                  'plain-slot@26',
                                                  'plain-slot@27',
                                                  'plain-slot@28',
                                                  'plain-slot@29',
                                                  'plain-slot@30',
                                                  'plain-slot@31',
                                                  'plain-slot@32',
                                                  'plain-slot@33',
                                                  'plain-slot@34',
                                                  'plain-slot@35',
                                                ].includes(
                                                  plan.briefSnapshot.contentPackage
                                                    ?.narrativeOutput ?? '',
                                                )
                                              ? SOURCE_REVIEW_10_PROMPT
                                              : [
                                                    'plain-slot@6',
                                                    'plain-slot@7',
                                                    'plain-slot@8',
                                                    'plain-slot@9',
                                                    'plain-slot@10',
                                                    'plain-slot@11',
                                                    'plain-slot@12',
                                                    'plain-slot@13',
                                                    'plain-slot@14',
                                                    'plain-slot@15',
                                                    'plain-slot@16',
                                                    'plain-slot@17',
                                                    'plain-slot@18',
                                                    'plain-slot@19',
                                                    'plain-slot@20',
                                                    'plain-slot@21',
                                                    'plain-slot@22',
                                                    'plain-slot@23',
                                                    'plain-slot@24',
                                                    'plain-slot@25',
                                                    'plain-slot@26',
                                                    'plain-slot@27',
                                                    'plain-slot@28',
                                                    'plain-slot@29',
                                                    'plain-slot@30',
                                                    'plain-slot@31',
                                                    'plain-slot@32',
                                                    'plain-slot@33',
                                                    'plain-slot@34',
                                                    'plain-slot@35',
                                                  ].includes(
                                                    plan.briefSnapshot.contentPackage
                                                      ?.narrativeOutput ?? '',
                                                  )
                                                ? SOURCE_REVIEW_9_PROMPT
                                                : plan.briefSnapshot.contentPackage
                                                      ?.narrativeOutput === 'plain-slot@5'
                                                  ? SOURCE_REVIEW_8_PROMPT
                                                  : plan.briefSnapshot.contentPackage
                                                        ?.narrativeOutput === 'plain-slot@4'
                                                    ? SOURCE_REVIEW_7_PROMPT
                                                    : plan.briefSnapshot.contentPackage
                                                          ?.narrativeOutput === 'plain-slot@3'
                                                      ? SOURCE_REVIEW_6_PROMPT
                                                      : `${plan.briefSnapshot.contentPackage?.narrativeOutput ? 'Fresh paragraph review: conditional reader-controlled suggestions such as checking a receipt IF the reader has one do not assert that the receipt exists, nor that it is a prerequisite. Reject a newly asserted prerequisite, source feature or benefit. Reject reader-copy padding about what printed rows do not limit, permission to extend personal copies, and absent object features as MISSING_PURPOSE. Source-owned structural counts are not invented factual quantities; repetition of them can still be CANONICAL_DUPLICATION. ' : ''}Return one valid JSON object. Review each new narrative paragraph against the exact sealed sources and its section purpose. Return only {"issues":[null or {"kind":"UNSUPPORTED_CLAIM|DECISION_SEMANTICS|SOURCE_SCOPE|REPETITION|MISSING_PURPOSE|CANONICAL_DUPLICATION","quote":"exact substring from that candidate","reason":"specific mismatch with source"}]} in candidate order. Exactly one entry per candidate. Null means acceptable. Do not rewrite copy, emit source objects, or invent evidence. Quote must appear literally in the corresponding candidate. Reject unsupported factual, causal, comparative, behavioral, legal or service-feature claims. Names and blank fields establish no benefits or constraints. Reject changed quantifiers, periods, totals, decision mapping, treatment of unknown inputs as false, and invented definitions of labels. Reject pure enumeration of the complete canonical set, or a chronological recap that just rewords every source step; code already inserts that object exactly. Distinguish duplication from useful application: explaining how a reader can verify their own record for a named member adds use rather than another canonical set, even when several members are discussed. Such application must remain optional and add no unowned properties, facts, branch rules or restrictions. Do not reject source-anchored interpretation or personal-record application merely because it names a member. Reject a rephrased complete list that contributes no distinct explanation or action. Reject redundant exposition across preserved and new paragraphs or a paragraph that does not address its purpose. Reader-controlled optional actions to check personal records are allowed when they add no asserted fact, restriction or competing rule. Ordinary transitions and explanations of visibly stated fields are allowed. A reader may optionally add rows or notes to their own personal copy of a blank form. This is a reader-controlled recording action, not a claim that the displayed source includes extra fields, provides a service feature, or permits changing canonical source cells. Do not reject that personal-copy action as unowned scope. Structural limits visible in the supplied source are allowed: a printed routine cannot supply a missing personal record, and a blank field provides no verified input. These observations describe the object, not legal or financial consequences. The finite visible source also supports saying an absent member is not among its displayed rows; do not misclassify a literal description of source scope as an invented factual claim. An irrelevant or repetitive limitation can still fail the paragraph purpose or repetition check. Do not reject such a limitation merely because the source does not explicitly repeat it. Worked examples are static article blocks, not interactive calculators. Reject claims that the displayed example accepts reader inputs or returns their live result; an explicitly separate reader-owned calculator or spreadsheet is optional personal application. Reject narration that lists every comparison dimension or retells every ordered action, even if it appends a generic warning. Reject invented completion/gating rules for canonical actions, including refusing to mark an item after a comparison unless the source explicitly owns that condition. Narrative must not paraphrase default-row mappings: describe verifying inputs and reading the caption, leaving unknowns unresolved before deciding. Do not require narrative to duplicate canonical members or calculations: code inserts those exactly. Numerical source fields are withheld from prose intentionally. Review only candidate prose, not the supplied sealed source. Distinguish a missing source fact from a useful request to verify it. Select the first material issue; if none, null.`,
        prompt: JSON.stringify({
          title: [
            'plain-slot@7',
            'plain-slot@8',
            'plain-slot@9',
            'plain-slot@10',
            'plain-slot@11',
            'plain-slot@12',
            'plain-slot@13',
            'plain-slot@14',
            'plain-slot@15',
            'plain-slot@16',
            'plain-slot@17',
            'plain-slot@18',
            'plain-slot@19',
            'plain-slot@20',
            'plain-slot@21',
            'plain-slot@22',
            'plain-slot@23',
            'plain-slot@24',
            'plain-slot@25',
            'plain-slot@26',
            'plain-slot@27',
            'plain-slot@28',
            'plain-slot@29',
            'plain-slot@30',
            'plain-slot@31',
            'plain-slot@32',
            'plain-slot@33',
            'plain-slot@34',
            'plain-slot@35',
          ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
            ? skeleton.title
            : qualitativeContext(skeleton.title),
          readerIntent: [
            'plain-slot@7',
            'plain-slot@8',
            'plain-slot@9',
            'plain-slot@10',
            'plain-slot@11',
            'plain-slot@12',
            'plain-slot@13',
            'plain-slot@14',
            'plain-slot@15',
            'plain-slot@16',
            'plain-slot@17',
            'plain-slot@18',
            'plain-slot@19',
            'plain-slot@20',
            'plain-slot@21',
            'plain-slot@22',
            'plain-slot@23',
            'plain-slot@24',
            'plain-slot@25',
            'plain-slot@26',
            'plain-slot@27',
            'plain-slot@28',
            'plain-slot@29',
            'plain-slot@30',
            'plain-slot@31',
            'plain-slot@32',
            'plain-slot@33',
            'plain-slot@34',
            'plain-slot@35',
          ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
            ? plan.briefSnapshot.contentPackage?.readerIntent
            : qualitativeContext(plan.briefSnapshot.contentPackage?.readerIntent ?? ''),
          canonicalSources: plan.objects.map((object) =>
            [
              'plain-slot@7',
              'plain-slot@8',
              'plain-slot@9',
              'plain-slot@10',
              'plain-slot@11',
              'plain-slot@12',
              'plain-slot@13',
              'plain-slot@14',
              'plain-slot@15',
              'plain-slot@16',
              'plain-slot@17',
              'plain-slot@18',
              'plain-slot@19',
              'plain-slot@20',
              'plain-slot@21',
              'plain-slot@22',
              'plain-slot@23',
              'plain-slot@24',
              'plain-slot@25',
              'plain-slot@26',
              'plain-slot@27',
              'plain-slot@28',
              'plain-slot@29',
              'plain-slot@30',
              'plain-slot@31',
              'plain-slot@32',
              'plain-slot@33',
              'plain-slot@34',
              'plain-slot@35',
            ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
              ? { objectId: object.id, name: object.name, block: object.block }
              : narrativeSourceContext(object),
          ),
          preservedNarrative: [
            ...skeleton.sections.flatMap((s) =>
              s.readerIntroduction ? [s.readerIntroduction] : [],
            ),
            ...Object.values(state.valid).flat(),
          ],
          ...([
            'plain-slot@19',
            'plain-slot@20',
            'plain-slot@21',
            'plain-slot@22',
            'plain-slot@23',
            'plain-slot@24',
            'plain-slot@25',
            'plain-slot@26',
            'plain-slot@27',
            'plain-slot@28',
            'plain-slot@29',
            'plain-slot@30',
            'plain-slot@31',
            'plain-slot@32',
            'plain-slot@33',
            'plain-slot@34',
            'plain-slot@35',
          ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
            ? {
                acceptedParagraphs: Object.entries(state.valid).map(([id, copy]) => {
                  const acceptedSlot = skeleton.slots.find((s) => s.id === id)!;
                  return {
                    id,
                    heading:
                      acceptedSlot.sectionIndex == null
                        ? null
                        : skeleton.sections[acceptedSlot.sectionIndex]!.heading,
                    purpose: acceptedSlot.readerOperation ?? acceptedSlot.purpose,
                    copy,
                  };
                }),
              }
            : {}),
          candidates: ids.map((id, responsePosition) => {
            const slot = skeleton.slots.find((s) => s.id === id)!;
            return {
              purpose: [
                'plain-slot@17',
                'plain-slot@18',
                'plain-slot@19',
                'plain-slot@20',
                'plain-slot@21',
                'plain-slot@22',
                'plain-slot@23',
                'plain-slot@24',
                'plain-slot@25',
                'plain-slot@26',
                'plain-slot@27',
                'plain-slot@28',
                'plain-slot@29',
                'plain-slot@30',
                'plain-slot@31',
                'plain-slot@32',
                'plain-slot@33',
                'plain-slot@34',
                'plain-slot@35',
              ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
                ? (slot.readerOperation ?? slot.purpose)
                : slot.purpose,
              responsePosition,
              ...(![
                'plain-slot@17',
                'plain-slot@18',
                'plain-slot@19',
                'plain-slot@20',
                'plain-slot@21',
                'plain-slot@22',
                'plain-slot@23',
                'plain-slot@24',
                'plain-slot@25',
                'plain-slot@26',
                'plain-slot@27',
                'plain-slot@28',
                'plain-slot@29',
                'plain-slot@30',
                'plain-slot@31',
                'plain-slot@32',
                'plain-slot@33',
                'plain-slot@34',
                'plain-slot@35',
              ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
                ? {
                    planningTask: slot.planningTask
                      ? qualitativeContext(slot.planningTask)
                      : undefined,
                  }
                : {}),
              heading:
                slot.sectionIndex == null ? null : skeleton.sections[slot.sectionIndex]!.heading,
              periodSource: slot.periodSource,
              sourceFocus: slot.sourceFocus,
              ...(slot.prosePart
                ? { prosePart: slot.prosePart, paragraphSlotId: slot.paragraphSlotId }
                : {}),
              ...([
                'plain-slot@7',
                'plain-slot@8',
                'plain-slot@9',
                'plain-slot@10',
                'plain-slot@11',
                'plain-slot@12',
                'plain-slot@13',
                'plain-slot@14',
                'plain-slot@15',
                'plain-slot@16',
                'plain-slot@17',
                'plain-slot@18',
                'plain-slot@19',
                'plain-slot@20',
                'plain-slot@21',
                'plain-slot@22',
                'plain-slot@23',
                'plain-slot@24',
                'plain-slot@25',
                'plain-slot@26',
                'plain-slot@27',
                'plain-slot@28',
                'plain-slot@29',
                'plain-slot@30',
                'plain-slot@31',
                'plain-slot@32',
                'plain-slot@33',
                'plain-slot@34',
                'plain-slot@35',
              ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
                ? { sourceUseContext: slot.sourceUseContext }
                : {}),
              readerOperation: slot.readerOperation,
              ...([
                'plain-slot@8',
                'plain-slot@17',
                'plain-slot@18',
                'plain-slot@19',
                'plain-slot@20',
                'plain-slot@21',
                'plain-slot@22',
                'plain-slot@23',
                'plain-slot@24',
                'plain-slot@25',
                'plain-slot@26',
                'plain-slot@27',
                'plain-slot@28',
                'plain-slot@29',
                'plain-slot@30',
                'plain-slot@31',
                'plain-slot@32',
                'plain-slot@33',
                'plain-slot@34',
                'plain-slot@35',
              ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
                ? { readerPhase: slot.readerPhase }
                : {}),
              prose: candidates[id]!.join(' '),
            };
          }),
          responseRules: `Return exactly ${ids.length} issues entries in candidate order, including null for EVERY acceptable paragraph. Never omit acceptable positions or compact the array to failures only. This exact count also applies on a schema retry.`,
          responseShape: { issues: ids.map(() => null) },
          previousError,
        }),
      });
    } catch (error) {
      const paidTruncation = completionRecovery ? paidCriticTruncation(error) : undefined;
      state.calls[callIndex] = {
        ...call,
        status: 'FAILED',
        ...(error instanceof StructuredOutputError
          ? { jsonParsed: false, meta: error.output.meta }
          : error instanceof ProviderResponseError && error.metadata
            ? {
                meta: {
                  ...error.metadata,
                  ...(paidTruncation
                    ? { criticCompletionFailure: 'LENGTH_TRUNCATED' as const }
                    : {}),
                },
              }
            : {}),
      };
      await save();
      if (paidTruncation && !truncatedMeta && attempt === 0) {
        truncatedMeta = paidTruncation;
        continue;
      }
      if (!(error instanceof StructuredOutputError)) throw error;
      previousError =
        'Return only the requested JSON value with exactly one issue entry per candidate.';
      continue;
    }
    if (truncatedMeta)
      result.meta = {
        ...result.meta,
        completionRecovery: { used: true, reason: 'LENGTH_TRUNCATED', firstMeta: truncatedMeta },
      };
    const parsed = schema.safeParse(result.data);
    const quotesMatch =
      parsed.success &&
      parsed.data.issues.every(
        (issue, i) => !issue || candidates[ids[i]!]!.join(' ').includes(issue.quote),
      );
    if (!parsed.success || !quotesMatch) {
      previousError =
        `Return exactly ${ids.length} issue entries; do not omit null positions. ` +
        'Verdict shape/count or quoted candidate substring was invalid. Quote only exact text from the corresponding candidate; return null if acceptable.';
      state.calls[callIndex] = { ...call, status: 'FAILED', jsonParsed: false, meta: result.meta };
      await save();
      continue;
    }
    const failed: NarrativeBatchReview['failed'] = {};
    parsed.data.issues.forEach((issue, i) => {
      if (issue)
        failed[ids[i]!] = {
          boundary: 'NARRATIVE',
          reasons: [`Source review ${issue.kind}: "${issue.quote}" — ${issue.reason}`],
        };
    });
    state.calls[callIndex] = {
      ...call,
      status: 'RETURNED',
      jsonParsed: true,
      meta: result.meta,
      failures: structuredClone(failed),
    };
    await save();
    return failed;
  }
  throw new NarrativeRecoveryError(
    'Bounded source-review schema recovery exhausted; no unreviewed copy may be accepted.',
    state,
  );
}

/** One coherent batch, followed only by the failed slots. Successful work is
 * immutable across retries; every slot has the same lifetime attempt bound. */
export async function generateSkeletonNarrative(
  provider: TextGenerationProvider,
  plan: ContentPlan,
  options: NarrativeWriterOptions = {},
): Promise<{
  skeleton: ArticleSkeleton;
  narrative: NarrativeContent;
  checkpoint: NarrativeCheckpoint;
}> {
  if (
    ['semantic-claims@1', 'evidence-first@1'].includes(
      plan.briefSnapshot.contentPackage?.narrativeComposition ?? '',
    )
  )
    return generateSemanticNarrative(provider, plan, options);
  const skeleton = compileArticleSkeleton(plan);
  let state: NarrativeCheckpoint = options.checkpoint
    ? readNarrativeCheckpoint(options.checkpoint, plan)
    : {
        version: skeleton.version.replace(
          'article-skeleton',
          'narrative-checkpoint',
        ) as NarrativeCheckpoint['version'],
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
      'Provider call outcome is unresolved; refuse duplicate spend on resume.',
      state,
    );
  while (true) {
    if (state.pendingReview && Object.keys(state.pendingReview).length) {
      const failures = await sourceReview(
        provider,
        plan,
        skeleton,
        state.pendingReview,
        state,
        save,
      );
      for (const [id, paragraphs] of Object.entries(state.pendingReview)) {
        if (failures[id]) {
          state.failed[id] = failures[id]!;
          (state.rejected ??= {})[id] = paragraphs;
        } else {
          state.valid[id] = paragraphs;
          delete state.failed[id];
          if (state.rejected) delete state.rejected[id];
        }
      }
      const locallyEdited = Object.entries(state.pendingReview).some(([id, paragraphs]) =>
        state.sourceEdits?.some(
          (edit) => edit.slotId === id && planHash([edit.after]) === planHash(paragraphs),
        ),
      );
      const write = [...state.calls].reverse().find((c) => !c.kind);
      if (write && !locallyEdited) Object.assign((write.failures ??= {}), failures);
      delete state.pendingReview;
      await save();
      state = readNarrativeCheckpoint(state, plan);
    }
    if (plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@35') {
      let queuedEdit = false;
      for (const slot of skeleton.slots) {
        const paragraphs = state.rejected?.[slot.id];
        if (
          state.valid[slot.id] ||
          !state.failed[slot.id] ||
          paragraphs?.length !== 1 ||
          (state.sourceEdits?.length ?? 0) >= 24 ||
          (state.sourceEdits?.filter((edit) => edit.slotId === slot.id).length ?? 0) >= 3
        )
          continue;
        const receipt = [...state.calls]
          .reverse()
          .find(
            (c) =>
              c.kind === 'SOURCE_REVIEW' &&
              c.status === 'RETURNED' &&
              c.jsonParsed === true &&
              c.meta?.promptVersion === skeleton.reviewContract?.promptVersion &&
              c.reviewedCopy?.[slot.id] === planHash(paragraphs) &&
              c.failures?.[slot.id],
          );
        if (!receipt) continue;
        const edit = removeRejectedSentence(paragraphs[0]!, receipt.failures![slot.id]!.reasons);
        if (
          !edit ||
          state.sourceEdits?.some(
            (e) =>
              e.slotId === slot.id &&
              e.sourceReviewCallId === receipt.id &&
              e.before === edit.before,
          )
        )
          continue;
        const reviewed = reviewNarrativeBatch(
          { slots: [{ id: slot.id, paragraphs: [edit.after] }] },
          [slot],
          plan,
          state.valid,
        );
        const combined = reviewCombined(plan, reviewed.valid, [slot.id], state.valid);
        if (Object.keys(reviewed.failed).length || Object.keys(combined.failed).length) continue;
        (state.sourceEdits ??= []).push({
          ...edit,
          slotId: slot.id,
          sourceReviewCallId: receipt.id,
        });
        state.pendingReview = { [slot.id]: [edit.after] };
        delete state.failed[slot.id];
        await save();
        state = readNarrativeCheckpoint(state, plan);
        queuedEdit = true;
        break;
      }
      if (queuedEdit) continue;
    }
    const plain = Boolean(plan.briefSnapshot.contentPackage?.narrativeOutput);
    const plain31 = [
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
    const plain30 = [
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
    const plain29 = [
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
    const plain26 = [
      'plain-slot@26',
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
    const plain25 = [
      'plain-slot@25',
      'plain-slot@26',
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
    const plain24 = [
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
    const plain23 = [
      'plain-slot@23',
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
    const plain20 = [
      'plain-slot@20',
      'plain-slot@21',
      'plain-slot@22',
      'plain-slot@23',
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
    const plain19 = [
      'plain-slot@19',
      'plain-slot@20',
      'plain-slot@21',
      'plain-slot@22',
      'plain-slot@23',
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
    const plain17 = [
      'plain-slot@17',
      'plain-slot@18',
      'plain-slot@19',
      'plain-slot@20',
      'plain-slot@21',
      'plain-slot@22',
      'plain-slot@23',
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
    const plain16 =
      plain17 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@16';
    const plain15 =
      plain16 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@15';
    const plain14 =
      plain15 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@14';
    const plain13 =
      plain14 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@13';
    const plain12 =
      plain13 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@12';
    const plain11 =
      plain12 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@11';
    const plain10 =
      plain11 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@10';
    const plain9 = plain10 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@9';
    const plain8 = plain9 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@8';
    const plain7 = [
      'plain-slot@7',
      'plain-slot@8',
      'plain-slot@9',
      'plain-slot@10',
      'plain-slot@11',
      'plain-slot@12',
      'plain-slot@13',
      'plain-slot@14',
      'plain-slot@15',
      'plain-slot@16',
      'plain-slot@17',
      'plain-slot@18',
      'plain-slot@19',
      'plain-slot@20',
      'plain-slot@21',
      'plain-slot@22',
      'plain-slot@23',
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
    const plain6 = [
      'plain-slot@6',
      'plain-slot@7',
      'plain-slot@8',
      'plain-slot@9',
      'plain-slot@10',
      'plain-slot@11',
      'plain-slot@12',
      'plain-slot@13',
      'plain-slot@14',
      'plain-slot@15',
      'plain-slot@16',
      'plain-slot@17',
      'plain-slot@18',
      'plain-slot@19',
      'plain-slot@20',
      'plain-slot@21',
      'plain-slot@22',
      'plain-slot@23',
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
    const plain5 = plain6 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@5';
    const plain4 = plain5 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@4';
    const plain3 = plain4 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@3';
    const plain2 = plain3 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@2';
    const unresolved = skeleton.slots.filter((s) => !state.valid[s.id]);
    const jointDraft: boolean =
      plan.briefSnapshot.contentPackage?.narrativeComposition === 'coherent-draft@1' &&
      state.calls.length === 0;
    const missing: NarrativeSlot[] = jointDraft
      ? unresolved
      : plain
        ? unresolved.slice(0, 1)
        : unresolved;
    if (!missing.length) {
      const words =
        skeleton.minimumWords == null
          ? Infinity
          : blocksToPlainText(assembleArticleSkeleton(skeleton, plan, state.valid))
              .split(/\s+/)
              .filter(Boolean).length;
      if (words >= (skeleton.minimumWords ?? 0))
        return { skeleton, narrative: structuredClone(state.valid), checkpoint: state };
      // Document-level length recovery spends only on one bounded prose slot.
      // All other accepted copy, source blocks and paid receipts remain intact.
      const repair = [...skeleton.slots]
        .reverse()
        .find(
          (s) =>
            s.sectionIndex != null &&
            (state.attempts[s.id] ?? 0) < slotAttemptLimit(skeleton.version),
        );
      if (!repair)
        throw new NarrativeRecoveryError(
          'Article remains below the publication word floor after bounded paragraph recovery.',
          state,
        );
      const reason = `Article has ${words} words (minimum ${skeleton.minimumWords}). Add at least ${skeleton.minimumWords! - words + 10} useful words to this paragraph, within its character budget, by explaining a concrete source-supported application detail. Preserve the other paragraphs. No recap, invented claims or quota filler.`;
      (state.rejected ??= {})[repair.id] = state.valid[repair.id]!;
      delete state.valid[repair.id];
      state.failed[repair.id] = { boundary: 'NARRATIVE', reasons: [reason] };
      await save();
      state = readNarrativeCheckpoint(state, plan);
      continue;
    }
    if (missing.some((s) => (state.attempts[s.id] ?? 0) >= slotAttemptLimit(skeleton.version)))
      throw new NarrativeRecoveryError(
        'Bounded narrative recovery exhausted for unresolved slots.',
        state,
      );
    const retry = state.calls.length > 0;
    const modern = skeleton.version !== 'article-skeleton@1';
    // Position and identity are code-owned. A provider returns one prose string
    // per requested slot; no repeated IDs, section keys or paragraph envelopes.
    const payloadSchema = z
      .object({ prose: z.array(z.string().min(40).max(1100)).length(missing.length) })
      .strict();
    const contract = zodToJsonSchema(modern ? payloadSchema : narrativeBatchSchema(missing), {
      $refStrategy: 'none',
    });
    const focusedLabels = (slot: (typeof missing)[number]) => {
      if (
        plan.briefSnapshot.contentPackage?.narrativeOutput !== 'plain-slot@35' ||
        plan.readerPromise?.kind !== 'TRACKER' ||
        slot.sectionIndex !== 1 ||
        !slot.sourceFocus
      )
        return;
      const block = plan.objects.find((o) => o.id === slot.sourceFocus!.objectId)?.block;
      if (block?.type !== 'table' || !block.columns.includes(slot.sourceFocus.entry)) return;
      return new Set([block.columns[0]!, slot.sourceFocus.entry]);
    };
    const slotContext = missing.map((slot) => ({
      ...slot,
      ...(plain7 &&
      state.failed[slot.id]?.reasons.some((reason) => reason.startsWith('Article has '))
        ? (() => {
            const previous = state.rejected?.[slot.id] ?? [];
            const previousWords = previous.join(' ').split(/\s+/).filter(Boolean).length;
            const assembledWords = blocksToPlainText(
              assembleArticleSkeleton(skeleton, plan, { ...state.valid, [slot.id]: previous }),
            )
              .split(/\s+/)
              .filter(Boolean).length;
            const minimumReplacementWords =
              previousWords + Math.max(0, (skeleton.minimumWords ?? 0) - assembledWords) + 10;
            return {
              targetWords: minimumReplacementWords + 10,
              minimumReplacementWords,
              previousWords,
            };
          })()
        : {}),
      purpose:
        plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@35'
          ? qualitativeContext(slot.readerOperation ?? slot.purpose)
          : plain12
            ? slot.sectionIndex == null
              ? 'Situate the reader’s actual task.'
              : slot.sectionIndex === 0
                ? 'Locate the personal information needed for the guide.'
                : 'Develop the completed personal result or context.'
            : qualitativeContext(slot.purpose),
      ...(slot.sourceFocus
        ? {
            sourceFocus: {
              ...slot.sourceFocus,
              objectId: slot.sourceFocus.objectId,
              entry: qualitativeContext(slot.sourceFocus.entry),
            },
          }
        : {}),
      ...(slot.sourceUseContext
        ? {
            sourceUseContext: plain11
              ? {
                  mode: slot.sourceUseContext.mode,
                  ...(plain25
                    ? {
                        monetaryEntries: monetaryEntryContext(plan).filter(
                          (entry) =>
                            !focusedLabels(slot) ||
                            (entry.objectId === slot.sourceFocus?.objectId &&
                              focusedLabels(slot)!.has(entry.entry)),
                        ),
                      }
                    : {}),
                  ...(slot.sectionIndex !== null
                    ? {
                        temporalFieldLabels: slot.sourceUseContext.temporalFieldLabels.map(
                          (field) => ({ ...field, label: qualitativeContext(field.label) }),
                        ),
                        ...(['WORKSHEET', 'TRACKER'].includes(plan.readerPromise?.kind ?? '') &&
                        'fieldRoles' in slot.sourceUseContext
                          ? {
                              fieldLabels: slot.sourceUseContext.fieldRoles
                                .filter(
                                  (field) =>
                                    !focusedLabels(slot) ||
                                    (field.objectId === slot.sourceFocus?.objectId &&
                                      focusedLabels(slot)!.has(field.label)),
                                )
                                .map((field) => qualitativeContext(field.label)),
                            }
                          : {}),
                      }
                    : {}),
                }
              : {
                  ...slot.sourceUseContext,
                  ...('fieldRoles' in slot.sourceUseContext
                    ? {
                        fieldRoles: slot.sourceUseContext.fieldRoles.map((field) => ({
                          ...field,
                          label: qualitativeContext(field.label),
                        })),
                      }
                    : {}),
                  temporalFieldLabels: slot.sourceUseContext.temporalFieldLabels.map((field) => ({
                    ...field,
                    label: qualitativeContext(field.label),
                  })),
                },
          }
        : {}),
      ...(!plain12 && slot.planningTask
        ? { planningTask: qualitativeContext(slot.planningTask) }
        : {}),
      ...(slot.periodSource
        ? {
            periodSource: {
              objectId: slot.periodSource.objectId,
              entry: qualitativeContext(slot.periodSource.entry),
            },
          }
        : {}),
      ...(plain10
        ? {
            otherSectionTasks: skeleton.sections
              .filter((s) => s.index !== slot.sectionIndex)
              .map((s) => qualitativeContext(s.heading)),
          }
        : {}),
      heading:
        slot.sectionIndex == null
          ? null
          : qualitativeContext(skeleton.sections[slot.sectionIndex]!.heading),
      neighboringSources: plan.objects
        .filter((o) => slot.neighboringObjectIds.includes(o.id))
        .map((object) =>
          plain8
            ? (() => {
                const focused =
                  plain30 && slot.sectionIndex != null
                    ? memberContextWritingView(plan, slot.sectionIndex)
                    : undefined;
                const context =
                  focused?.objectId === object.id
                    ? focused
                    : focusedWritingSource(
                        object,
                        slot,
                        plan.readerPromise?.kind,
                        plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@35' &&
                          plain20,
                        plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@35' &&
                          plain23,
                        ['plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(
                          plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
                        ),
                      );
                return { ...context, block: qualitativeSourceView(context.block) };
              })()
            : narrativeSourceContext(object),
        ),
      ...(plain12 && slot.readerOperation
        ? {
            readerOperation: qualitativeContext(slot.readerOperation)
              .replace(/reader-owned/g, 'personal')
              .replace(/code-written/g, 'displayed'),
          }
        : {}),
      ...(slot.readerProtocol ? { readerProtocol: slot.readerProtocol } : {}),
      previousFailure: state.failed[slot.id]?.reasons ?? [],
      ...(plain29 && state.failed[slot.id]
        ? {
            repairEvidence: qualitativeSourceView(
              narrativeRepairEvidence(
                plan,
                state.valid,
                state.rejected?.[slot.id] ?? [],
                state.failed[slot.id]?.reasons ?? [],
              ),
            ),
          }
        : {}),
      ...(modern
        ? { rejectedNarrative: (state.rejected?.[slot.id] ?? []).map(qualitativeContext) }
        : {}),
    }));
    const call = {
      id: planHash({ skeleton: skeleton.id, ordinal: state.calls.length }),
      slotIds: missing.map((s) => s.id),
      status: 'IN_FLIGHT' as const,
    };
    for (const slot of missing) state.attempts[slot.id] = (state.attempts[slot.id] ?? 0) + 1;
    if (state.calls.length >= 64)
      throw new NarrativeRecoveryError('Narrative call bound exhausted.', state);
    const writeCallIndex = state.calls.length;
    state.calls.push(call);
    await save(); // If CAS fails, no provider call can start.
    let result;
    let rawText: string | undefined;
    const sentenceRepair =
      ['plain-slot@34', 'plain-slot@35'].includes(
        plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
      ) && state.rejected?.[missing[0]!.id]?.length === 1
        ? quotedSentenceRepair(
            state.rejected[missing[0]!.id]![0]!,
            state.failed[missing[0]!.id]?.reasons ?? [],
          )
        : undefined;
    try {
      const request = {
        task: 'article.from-plan',
        promptVersion: plain
          ? `article-narrative-${plan.briefSnapshot.contentPackage!.narrativeOutput}`
          : skeleton.version === 'article-skeleton@3'
            ? retry
              ? 'article-narrative-slots-repair@3'
              : 'article-narrative-slots@3'
            : modern
              ? retry
                ? 'article-narrative-slots-repair@2'
                : 'article-narrative-slots@2'
              : retry
                ? 'article-narrative-slots-repair@1'
                : 'article-narrative-slots@1',
        temperature: 0.3,
        ...(skeleton.version === 'article-skeleton@3'
          ? { thinkingBudget: NARRATIVE_SOURCE_REVIEW_CONTRACT.requestThinkingBudget }
          : {}),
        maxOutputTokens: plain6 ? Math.ceil(missing[0]!.maxCharacters / 2.5) : plain4 ? 650 : 6500,
        ...(plain ? {} : { schemaHint: contract }),
        variables: {
          slots: slotContext,
          topicTitle: qualitativeContext(plan.topicTitle),
          ...(modern ? { responseContract: plain ? 'plain-paragraph@1' : 'ordered-prose@2' } : {}),
        },
        system: plain
          ? (plain30 &&
            (!plain31 ||
              (missing[0]!.sectionIndex === 2 &&
                ['COUNTED_LIST', 'CATEGORY_SET'].includes(plan.readerPromise?.kind ?? '')))
              ? 'APPLICATION FOCUS: The central explanation and application share one source member. Application assumes the reader has used that suggestion; develop why that completed item matters to their actual task, where they intend to keep it, or a question a recipient actually needs. Do not file, classify, locate or inspect the same entry again. Its source examples remain optional.\n'
              : '') +
            (plain29
              ? 'REPAIR EVIDENCE: repeatedSentences and repeatedOpenings quote the exact rejected spans beside fixed earlier prose. Remove the repeated sentence or restart the opening from this section’s actual task; merely substituting synonyms or another member retains the defect. Return one complete replacement paragraph. Do not repeat scope/payment caveats already explained in a neighbor. For completed-entry context, develop the reader’s actual reason, purpose, location or recipient question rather than classify the item again. Every truth and source rule still applies.\n'
              : '') +
            plainSlotNarrativePrompt(plan, missing[0]!.sectionIndex, missing[0]!.prosePart) +
            (plain19
              ? `\nALLOCATION: Aim for about ${slotContext[0]!.minimumReplacementWords ?? slotContext[0]!.targetWords} useful words within ${missing[0]!.maxCharacters} characters. This is one coherent paragraph, not separate main and question units. Explain the section's one operation; leave other operations to their sections. A shortfall in one paragraph is not itself an article verdict; do not pad.`
              : plain12 && missing[0]!.sectionIndex != null
                ? `${plain13 ? `\nPROSE TASK: ${missing[0]!.prosePart === 'MAIN' ? 'Explain only the main phase task with practical specifics. Leave the clarifying question and recipient context to the later short unit.' : 'Add one useful clarifying or recipient question and the actual context needed to answer it. Build on the accepted main explanation rather than repeating it. Do not repeat gathering, the source action or an earlier contextual example.'} This is reader prose, so never mention units or assembly.` : ''}\nDELIVERY LENGTH: Return ${(slotContext[0]!.minimumWords ?? slotContext[0]!.targetWords!) + (plain16 ? 10 : plain15 ? 15 : 0)}–${slotContext[0]!.targetWords! + (plain16 ? 15 : plain15 ? 30 : 20)} useful words within ${missing[0]!.maxCharacters} characters. Develop this one task in ${plain13 ? 'clear sentences' : 'about five to seven clear sentences'}. ${plain15 ? 'Include practical specifics belonging only to this prose task' : 'Include practical specifics and optional questions grounded in its personal context'}; a short restatement will fail. Do not meet length with repetition, permission rules or unsupported facts.`
                : '')
          : skeleton.version === 'article-skeleton@3'
            ? sourceNarrativePrompt(plan)
            : `${modern ? 'RESPONSE CONTRACT OVERRIDE: Return only {"prose":["one plain paragraph per requested slot, in its supplied order"]}. No IDs or paragraph arrays. Write one compact paragraph per slot, normally 60–100 words. Decision prose must explain verifying inputs and reading the source table; never restate, paraphrase or invent any condition-to-outcome mapping, even an apparently obvious one. Source instructions establish all/every/only qualifiers and periods; preserve them. A blank form is a reader-owned record: its printed field layout does not limit transaction count or forbid adding rows to the reader’s own copy. Do not assert that a form has or lacks legal effect. Never infer causes, behavioral benefits, efficiency, eligibility or thresholds from labels or from missing source information. Each section has one distinct use; do not repeat caveats or recap the entire procedure. A source limitation is worth stating once, not in every section. Describe optional personal actions as optional, never as established facts or new decision rules.\n' : ''}${modern ? 'Write useful educational prose. Return only the prose array envelope shown above.' : 'Write useful educational budgeting prose for the requested narrative slots. Return ONE valid JSON object with ONLY the top-level key "slots". Its value is an array of objects with ONLY "id" and "paragraphs". Each paragraphs value is an array of plain-text strings.'} Return the JSON value, not a JSON schema, response_format, type=json_object wrapper, Markdown fence, preamble or commentary. Begin with { and end with }.
Code owns the article title, ordered section headings, exact canonical objects, calculations and internal links. Return only requested narrative payloads. No headings, lists, tables, Markdown, HTML, links, document keys or source-object copies.
The article must read naturally and be useful on its own. Answer each section's distinct purpose. Explain practical use, application or limitations of its neighboring source without repeating its complete members, inventing a competing rule, or changing conditions. Write reader-controlled actions; do not claim what most people do, typical results, financial guarantees, legal requirements or features of banks/apps. No new factual content or unsupported generalizations. Do not explain an unverified cause, diagnose why an unexpected result occurred, or introduce financial priority rules such as protecting or funding a category first. Names, blank fields and labels do not establish those claims. If the source does not answer a factual question, explain which personal record the reader can check, without guessing its answer.
A name-only list establishes names, not properties: it cannot establish durability, cushioning, safety, suitability, costs, performance, or benefits. Explain how the reader records or verifies their own requirements instead of supplying those missing facts. Table cells establish only their exact stated comparisons. Unordered lists are independent checks or categories: do not impose a sequence. A periodSource is the exact action for this section; apply that action, never another stage or a conflicting planning note. Section headings and source actions take precedence over explanation goals.
Never expose construction instructions in reader copy: do not say inserted list/table/source, code-owned object, narrative slot, or canonical utility. Refer naturally to the checklist, table, schedule or other reader-facing object.
Do not assert what planners, households or budgets tend to do, label something a common mistake, or promise to prevent missed expenses or save time. State actions the reader can choose and the information those actions record. An outcome label does not prove a service feature or billing policy. Never define Pause as stopping payment unless the verified account terms establish it. Missing or uncertain evidence remains unknown: never mark it as no, unused or not fitting a condition just to force a decision. The inserted source owns all condition-to-outcome mappings; prose must not add a default or competing rule.
Keep quantitative narrative qualitative, including numbers written as words. Code inserts every checked amount, threshold and calculation. Numerical context in headings/goals is deliberately withheld as [code-owned quantity]; this is an internal prompt marker, never reader copy. Do not restate numbers, invent examples, recompute, round, change cadence or turn an input into a result. Any goal describing a numerical display or arithmetic is fulfilled by the code-inserted calculation, not by your prose. Explain reading or using it qualitatively; do not derive a complement, intermediate result or additional formula. Describe only operation supported by the exact supplied source.
${modern ? 'Use a direct opening of about 40–60 words. Each section normally needs 60–100 words in one paragraph. Respect the supplied complete-copy character budgets; write less when the source is fully explained.' : 'Use a brief direct opening. Aim for useful, concise explanation rather than quota padding: around 80–140 words per section where needed.'} Avoid repeated openings, recap loops, SEO stuffing and generic encouragement. Paragraphs within a section may explain before and after its code-inserted utility: code inserts the utility after the first paragraph. A planningTask identifies the distinct requested use, not factual evidence. Serve its supported reader action, and skip any unsupported premise rather than justifying it. A repeated slot repair must fit the preserved prose; never rewrite an accepted neighboring slot. When rejectedNarrative is supplied, replace the offending claim or repetition in that paragraph. Do not add a disclaimer while retaining the failed assertion.
${packageOperationInstructions(plan)}`,
        prompt: JSON.stringify({
          title: qualitativeContext(skeleton.title),
          readerIntent: qualitativeContext(plan.briefSnapshot.contentPackage?.readerIntent ?? ''),
          outline: skeleton.sections.map((s) => qualitativeContext(s.heading)),
          ...(plain19
            ? {
                acceptedParagraphs: Object.entries(state.valid).map(([id, copy]) => {
                  const acceptedSlot = skeleton.slots.find((s) => s.id === id)!;
                  return {
                    id,
                    heading:
                      acceptedSlot.sectionIndex == null
                        ? null
                        : skeleton.sections[acceptedSlot.sectionIndex]!.heading,
                    purpose: acceptedSlot.readerOperation ?? acceptedSlot.purpose,
                    copy,
                  };
                }),
                otherSectionTasks: skeleton.slots
                  .filter((s) => s.id !== missing[0]!.id)
                  .map((s) => ({
                    id: s.id,
                    heading:
                      s.sectionIndex == null ? null : skeleton.sections[s.sectionIndex]!.heading,
                    purpose: s.readerOperation ?? s.purpose,
                  })),
              }
            : {}),
          ...(plain2
            ? { requestedParagraph: slotContext[0] }
            : {
                requestedSlots: modern
                  ? slotContext.map(({ id: _id, ...context }, responsePosition) => ({
                      ...context,
                      responsePosition,
                    }))
                  : slotContext,
              }),
          // Read-only explanatory context, never permission to emit source
          // blocks or reconstruct their members in prose.
          canonicalSources: (plain4 && missing[0]!.sectionIndex == null ? [] : plan.objects).map(
            (o) => {
              const criterionView =
                plain24 &&
                plan.readerPromise?.kind === 'DECISION_RULE' &&
                missing[0]!.sectionIndex != null
                  ? decisionCriterionWritingView(plan, missing[0]!.sectionIndex)
                  : undefined;
              const calculationView =
                plain26 &&
                plan.readerPromise?.kind === 'CALCULATION' &&
                hasDistinctCalculationInputs(plan) &&
                missing[0]!.sectionIndex != null
                  ? calculationWritingView(plan, missing[0]!.sectionIndex)
                  : undefined;
              const memberView =
                plain30 && missing[0]!.sectionIndex != null
                  ? memberContextWritingView(plan, missing[0]!.sectionIndex)
                  : undefined;
              const context =
                memberView?.objectId === o.id
                  ? memberView
                  : calculationView?.objectId === o.id
                    ? calculationView
                    : criterionView?.objectId === o.id
                      ? criterionView
                      : plain7
                        ? focusedWritingSource(
                            o,
                            missing[0]!,
                            plan.readerPromise?.kind,
                            plain20,
                            plain23,
                            ['plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(
                              plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
                            ),
                          )
                        : narrativeSourceContext(o);
              return plain2 ? { ...context, block: qualitativeSourceView(context.block) } : context;
            },
          ),
          ...(plain2
            ? {
                readOnlyAcceptedNeighbors: Object.values(state.valid).flat(),
                responseRules:
                  'Return only one NEW paragraph for requestedParagraph. Do not copy readOnlyAcceptedNeighbors or codeWrittenParagraphs. All printed quantities stay in the code-owned object, never in this prose.',
              }
            : { preservedNarrative: modern ? Object.values(state.valid).flat() : state.valid }),
          ...(skeleton.sections.some((s) => s.readerIntroduction)
            ? {
                codeWrittenParagraphs: skeleton.sections.flatMap((s) =>
                  s.readerIntroduction
                    ? [
                        {
                          heading: plain8 ? qualitativeContext(s.heading) : s.heading,
                          text: plain8
                            ? qualitativeContext(s.readerIntroduction)
                            : s.readerIntroduction,
                        },
                      ]
                    : [],
                ),
              }
            : {}),
          ...(modern && !plain
            ? {
                responseRules: `Return exactly ${missing.length} prose strings, one per requestedSlots entry, in order. Do not return preserved context or source members. This count also applies to a local repair.`,
              }
            : {}),
          ...(!plain
            ? {
                responseShape: modern
                  ? { prose: missing.map(() => 'Your plain narrative paragraph.') }
                  : {
                      slots: missing.map((s) => ({
                        id: s.id,
                        paragraphs: ['Your plain narrative paragraph.'],
                      })),
                    },
              }
            : {}),
        }),
      };
      if (jointDraft) {
        const oldPrompt = JSON.parse(request.prompt);
        result = await provider.generateStructured<unknown>(
          coherentDraftRequest(
            slotContext,
            qualitativeContext(skeleton.title),
            oldPrompt.codeWrittenParagraphs ?? [],
          ),
        );
      } else if (plain) {
        if (sentenceRepair) {
          request.system = `Write one complete replacement sentence for requestedRepair.sentence. Return only that sentence, without a heading, quotation wrapper, JSON or newline. Code preserves every other draft sentence and reviews the whole assembled paragraph afterward. Repair the specific quoted defect, not a different sentence. Keep all exact source roles, qualifications, negation and scope. Add no numerical fact, default, financial rule, ownership inference, causal benefit or asserted document feature. Optional personal checks remain conditional. Do not repeat an accepted neighboring paragraph or narrate these private instructions. This section’s reader task is: ${missing[0]!.readerOperation ?? missing[0]!.purpose}`;
          request.maxOutputTokens = 220;
          request.variables.responseContract = 'plain-sentence-repair@1';
          const data = JSON.parse(request.prompt);
          delete data.requestedParagraph.targetWords;
          delete data.requestedParagraph.minimumReplacementWords;
          request.prompt = JSON.stringify({
            ...data,
            requestedRepair: sentenceRepair,
            responseRules:
              'Return only one complete replacement sentence. All surrounding text is preserved verbatim and the entire paragraph remains subject to normal QA.',
          });
        }
        const response = await provider.generateText(request);
        rawText = response.data;
        result = {
          ...response,
          data: {
            prose: [
              sentenceRepair
                ? (applySentenceRepair(sentenceRepair, response.data) ?? null)
                : response.data,
            ],
          },
        };
        // The paid raw text is retained in the call receipt before normalization.
      } else result = await provider.generateStructured<unknown>(request);
    } catch (error) {
      state.calls[state.calls.length - 1]!.status = 'FAILED';
      if (error instanceof StructuredOutputError) {
        const failures = Object.fromEntries(
          missing.map((s) => [
            s.id,
            {
              boundary: 'SCHEMA' as const,
              reasons: [
                'Completed provider response is not valid JSON. Return only the requested JSON value, with balanced arrays/objects and escaped paragraph strings.',
              ],
            },
          ]),
        );
        state.calls[state.calls.length - 1] = {
          ...call,
          status: 'FAILED',
          jsonParsed: false,
          meta: error.output.meta,
          failures,
        };
        Object.assign(state.failed, failures);
        await save();
        // Application-level schema recovery on the same configured route,
        // not provider fallback. It consumes the existing lifetime bound.
        continue;
      }
      if (error instanceof ProviderResponseError && error.metadata)
        state.calls[state.calls.length - 1]!.meta = error.metadata;
      await save();
      throw error;
    }
    state.calls[state.calls.length - 1] = {
      ...call,
      status: 'RETURNED',
      ...(jointDraft
        ? {
            jsonParsed: true,
            draftProse: z
              .object({ prose: z.array(z.string().max(1800)).length(missing.length) })
              .safeParse(result.data).success
              ? (result.data as { prose: string[] }).prose
              : missing.map(() => ''),
          }
        : plain
          ? {
              textReturned: true as const,
              ...(plain5 ? { rawText } : {}),
            }
          : { jsonParsed: true }),
      meta: result.meta,
    };
    const payload = modern
      ? z
          .object({ prose: z.array(z.unknown()).length(missing.length) })
          .strict()
          .safeParse(result.data)
      : null;
    const normalized = modern
      ? payload?.success
        ? {
            slots: missing.map((s, i) => ({
              id: s.id,
              paragraphs: [
                plain5 && typeof payload.data.prose[i] === 'string'
                  ? normalizeExactHeading(
                      payload.data.prose[i],
                      s.sectionIndex == null ? null : skeleton.sections[s.sectionIndex]!.heading,
                    )
                  : payload.data.prose[i]!,
              ],
            })),
          }
        : result.data
      : result.data;
    const reviewed =
      modern && !payload?.success
        ? {
            valid: {},
            failed: Object.fromEntries(
              missing.map((s) => [
                s.id,
                {
                  boundary: 'SCHEMA' as const,
                  reasons: [
                    'Return exactly one plain prose string per requested slot, in order, under the sole prose key.',
                  ],
                },
              ]),
            ),
          }
        : reviewNarrativeBatch(normalized, missing, plan, state.valid);
    const combined = reviewCombined(
      plan,
      reviewed.valid,
      skeleton.slots.map((s) => s.id),
      state.valid,
    );
    // Never silently evict a previously checkpointed success on a later repair.
    // Review new slots against all preserved slots before admitting them.
    const newlyFailed = { ...reviewed.failed, ...combined.failed };
    state.calls[writeCallIndex]!.failures = structuredClone(newlyFailed);
    if (skeleton.version === 'article-skeleton@3') {
      state.pendingReview = Object.fromEntries(
        missing
          .filter((s) => reviewed.valid[s.id] && !newlyFailed[s.id])
          .map((s) => [s.id, reviewed.valid[s.id]!]),
      );
      for (const id of Object.keys(state.pendingReview)) delete state.failed[id];
    }
    for (const slot of missing) {
      const id = slot.id;
      if (newlyFailed[id]) {
        state.failed[id] = newlyFailed[id]!;
        if (modern && payload?.success) {
          const text = payload.data.prose[missing.findIndex((s) => s.id === id)];
          if (typeof text === 'string' && text.length <= 1800) (state.rejected ??= {})[id] = [text];
        }
      } else if (reviewed.valid[id] && skeleton.version !== 'article-skeleton@3') {
        state.valid[id] = reviewed.valid[id]!;
        delete state.failed[id];
        if (state.rejected) delete state.rejected[id];
      }
    }
    await save();
    state = readNarrativeCheckpoint(state, plan);
  }
}
