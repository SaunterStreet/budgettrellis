import { z } from 'zod';
import { promiseKindSchema } from '@budgettrellis/content-engine';

/** Explicit opt-in. Missing mode retains the historical exact-count contract. */
export const artifactSelectionRequestSchema = z
  .object({
    selectionMode: z.literal('ARTIFACT_SELECTION'),
    maxFinals: z.number().int().min(1).max(3),
    candidateBudget: z.number().int().min(1).max(12),
  })
  .strict()
  .refine((value) => value.candidateBudget >= value.maxFinals, {
    message: 'Candidate budget must cover the maximum selection.',
  });
export type ArtifactSelectionRequest = z.infer<typeof artifactSelectionRequestSchema>;

const rejectionSchema = z
  .object({
    candidateId: z.string().min(1).max(120),
    reason: z.string().min(1).max(400),
  })
  .strict();
const legacySelectionSummarySchema = z
  .object({
    version: z.literal('artifact-selection@1'),
    readerPromise: z
      .object({
        promiseId: z.string().length(64),
        gateApplied: z.boolean().optional(),
        kind: promiseKindSchema,
        subject: z.string(),
        cardinality: z.number().int().positive().nullable(),
        planState: z.enum(['FULFILLED', 'PARTIAL', 'MISSING']),
        articleState: z.enum(['FULFILLED', 'PARTIAL', 'MISSING']),
        centralObjectIds: z.array(z.string()),
        selectedObjectIds: z.array(z.string()),
        reasons: z.array(z.string()).max(8),
        zeroReason: z
          .enum(['PROMISE_BLOCKER', 'PRESENTATION_ZERO', 'ARTIFACT_OPTIONAL'])
          .nullable(),
      })
      .strict()
      .optional(),
    outcome: z.enum(['SELECTED_FOR_REVIEW', 'NO_QUALIFIED_OUTPUT']),
    /** Closed-loop terminal state: a zero is never opaque. */
    terminalState: z
      .enum([
        'SUCCESS',
        'HISTORY_OCCUPIED',
        'RECOVERABLE_ZERO',
        'CONTENT_UTILITY_INSUFFICIENT',
        'HARD_BLOCK',
        'ARTIFACT_POOR',
      ])
      .optional(),
    /** Operator-facing escalation copy for zero outcomes. */
    escalation: z.string().max(280).optional(),
    /** Selection funnel — persisted so "0 recommended" is never opaque. */
    funnel: z
      .object({
        canonicalUtilities: z.number().int().min(0),
        interpretations: z.number().int().min(0),
        presentationAttempts: z.number().int().min(0),
        /** Bounded presentation-recovery attempts after a presentation-only failure. */
        presentationRetries: z.number().int().min(0).optional(),
        rendered: z.number().int().min(0),
        qaPassed: z.number().int().min(0),
        historyRejected: z.number().int().min(0),
        truthRejected: z.number().int().min(0),
        visualRejected: z.number().int().min(0),
        recommended: z.number().int().min(0),
      })
      .optional(),
    considered: z.number().int().min(0).max(12),
    /** DISTINCT semantic candidates that reached the renderer. A presentation
     * retry is an ATTEMPT (funnel.presentationAttempts/presentationRetries),
     * never a new candidate — so rendered ≤ considered always holds. */
    rendered: z.number().int().min(0).max(12),
    selected: z.number().int().min(0).max(3),
    maxFinals: z.number().int().min(1).max(3),
    rejected: z.array(rejectionSchema).max(12),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.selected > value.rendered ||
      value.rendered > value.considered ||
      value.selected > value.maxFinals
    )
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid candidate funnel counts.' });
    if ((value.outcome === 'NO_QUALIFIED_OUTPUT') !== (value.selected === 0))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Outcome must match the actual qualified selection.',
      });
    if (new Set(value.rejected.map((r) => r.candidateId)).size !== value.rejected.length)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Rejections must identify distinct candidates.',
      });
  });
/** New portfolio accounting counts material presentations, rather than old
 * semantic interpretations. Historical summaries retain their exact bounds. */
const portfolioSelectionSummarySchema = legacySelectionSummarySchema
  .innerType()
  .extend({
    version: z.literal('artifact-portfolio@1'),
    selected: z.number().int().min(0).max(8),
    maxFinals: z.literal(8),
    portfolio: z
      .object({
        utilityId: z.string().nullable(),
        utilityLabel: z.string(),
        centralObjectIds: z.array(z.string()),
        compatiblePresentations: z.number().int().min(0),
        materiallyDistinct: z.number().int().min(0).max(8),
        structurallyPossible: z.boolean(),
        primaryCandidates: z.number().int().min(0).max(8).optional(),
        secondaryCandidates: z.number().int().min(0).max(8).optional(),
        secondaryUtilityIds: z.array(z.string()).max(3).optional(),
        secondaryObjectIds: z.array(z.string()).max(3).optional(),
        opportunities: z
          .array(
            z
              .object({
                utilityId: z.string(),
                utilityRole: z.enum(['PRIMARY', 'SECONDARY']),
                sourceObjectIds: z.array(z.string()).min(1),
                presentations: z
                  .array(z.object({ topology: z.string(), materialKey: z.string() }).strict())
                  .max(40),
              })
              .strict(),
          )
          .max(4)
          .optional(),
      })
      .strict(),
  })
  .superRefine((value, ctx) => {
    if (
      value.selected > value.rendered ||
      value.rendered > value.considered ||
      value.selected > value.maxFinals ||
      (value.outcome === 'NO_QUALIFIED_OUTPUT') !== (value.selected === 0) ||
      value.portfolio.materiallyDistinct !== value.selected ||
      new Set(value.rejected.map((r) => r.candidateId)).size !== value.rejected.length ||
      (value.portfolio.primaryCandidates !== undefined &&
        (value.portfolio.primaryCandidates + (value.portfolio.secondaryCandidates ?? 0) !==
          value.selected ||
          (value.selected > 0 && value.portfolio.primaryCandidates < 1)))
    )
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid portfolio funnel counts.' });
  });
export const artifactSelectionSummarySchema = z.union([
  legacySelectionSummarySchema,
  portfolioSelectionSummarySchema,
]);
export type ArtifactSelectionSummary = z.infer<typeof artifactSelectionSummarySchema>;

/** Compact JSON only: no image bytes, article text or transient candidate specs. */
export function readArtifactSelectionSummary(payload: unknown): ArtifactSelectionSummary | null {
  const parsed = artifactSelectionSummarySchema.safeParse(
    (payload as { artifactSelection?: unknown } | null)?.artifactSelection,
  );
  return parsed.success ? parsed.data : null;
}

export function creativeJobContract(payload: unknown):
  | { mode: 'EXACT_BATCH'; count: number }
  | ({ mode: 'ARTIFACT_SELECTION' } & ArtifactSelectionRequest)
  | {
      mode: 'ARTIFACT_PORTFOLIO';
      selectionMode: 'ARTIFACT_PORTFOLIO';
      maxFinals: 8;
      candidateBudget: 12;
    } {
  const value = z
    .object({
      selectionMode: z.string().optional(),
      count: z.number().int().min(1).max(8).optional(),
    })
    .passthrough()
    .parse(payload);
  if (value.selectionMode === undefined) return { mode: 'EXACT_BATCH', count: value.count ?? 6 };
  if (value.selectionMode === 'ARTIFACT_PORTFOLIO') {
    const request = z
      .object({
        selectionMode: z.literal('ARTIFACT_PORTFOLIO'),
        maxFinals: z.literal(8),
        candidateBudget: z.literal(12),
        count: z.never().optional(),
      })
      .parse(value);
    return {
      mode: 'ARTIFACT_PORTFOLIO',
      selectionMode: request.selectionMode,
      maxFinals: request.maxFinals,
      candidateBudget: request.candidateBudget,
    };
  }
  const request = artifactSelectionRequestSchema.parse({
    selectionMode: value.selectionMode,
    maxFinals: value.maxFinals,
    candidateBudget: value.candidateBudget,
  });
  if (value.count !== undefined)
    throw new Error('Artifact selection uses maxFinals, not an exact count.');
  return { mode: 'ARTIFACT_SELECTION', ...request };
}

/** A one/two/three-final selection is complete; the maximum is never a quota.
 * Zero qualified outputs creates no new cohort and leaves existing review intact.
 * This metadata is NOT an approval or hard-QA authority. */
export function artifactCohortMetadata(summary: ArtifactSelectionSummary) {
  const checked = artifactSelectionSummarySchema.parse(summary);
  if (checked.selected === 0) return null;
  return {
    selectionMode:
      checked.version === 'artifact-portfolio@1'
        ? ('ARTIFACT_PORTFOLIO' as const)
        : ('ARTIFACT_SELECTION' as const),
    artifactSelection: checked,
    batchRequestedCount: checked.selected,
    batchCompletedCount: checked.selected,
  };
}

/** Current certified production runner is intentionally fixed at these bounds.
 * The general planning contract above is not a promise that runtime supports
 * arbitrary operator limits. Unknown/lower limits must not be silently ignored. */
const legacyRuntimePayloadSchema = z.object({
  operation: z.literal('ARTIFACT_BATCH'),
  selectionMode: z.literal('ARTIFACT_SELECTION'),
  maxFinals: z.literal(3),
  candidateBudget: z.literal(12),
  count: z.never().optional(),
  articleId: z.string().min(1),
  articleIdentity: z.string().length(64),
  parentArticleJobId: z.string().min(1).max(100).optional(),
  __jobId: z.string().min(1),
});

export const artifactRuntimePayloadSchema = z.union([
  legacyRuntimePayloadSchema,
  legacyRuntimePayloadSchema.extend({
    selectionMode: z.literal('ARTIFACT_PORTFOLIO'),
    maxFinals: z.literal(8),
    candidateBudget: z.literal(12),
  }),
]);
