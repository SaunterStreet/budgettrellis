import { describe, expect, it } from 'vitest';
import {
  artifactCohortMetadata,
  artifactSelectionSummarySchema,
  creativeJobContract,
  readArtifactSelectionSummary,
} from './artifact-workflow';
const summary = (selected: number) => ({
  version: 'artifact-selection@1' as const,
  outcome: selected ? ('SELECTED_FOR_REVIEW' as const) : ('NO_QUALIFIED_OUTPUT' as const),
  considered: 12,
  rendered: 6,
  selected,
  maxFinals: 3,
  rejected: [],
});
describe('artifact workflow transition', () => {
  it.each([1, 2, 3])(
    '%i qualified outputs is a completed selection, not an incomplete six',
    (selected) => {
      expect(artifactCohortMetadata(summary(selected))).toMatchObject({
        batchRequestedCount: selected,
        batchCompletedCount: selected,
      });
    },
  );
  it('zero qualified candidates leaves the old cohort intact', () =>
    expect(artifactCohortMetadata(summary(0))).toBeNull());
  it('preserves existing exact-six job semantics', () =>
    expect(creativeJobContract({ operation: 'V4_BATCH', count: 6 })).toEqual({
      mode: 'EXACT_BATCH',
      count: 6,
    }));
  it('requires explicit bounded selection mode without exact count', () => {
    expect(
      creativeJobContract({
        selectionMode: 'ARTIFACT_SELECTION',
        maxFinals: 3,
        candidateBudget: 12,
      }).mode,
    ).toBe('ARTIFACT_SELECTION');
    expect(() =>
      creativeJobContract({
        selectionMode: 'ARTIFACT_SELECTION',
        count: 6,
        maxFinals: 3,
        candidateBudget: 12,
      }),
    ).toThrow();
    expect(() =>
      creativeJobContract({
        selectionMode: 'ARTIFACT_SELECTION',
        maxFinals: 4,
        candidateBudget: 100,
      }),
    ).toThrow();
    expect(() => creativeJobContract({ selectionMode: 'UNKNOWN' })).toThrow();
  });
  it('rejects invented counts and false zero-output success', () => {
    expect(artifactSelectionSummarySchema.safeParse(summary(4)).success).toBe(false);
    expect(artifactSelectionSummarySchema.safeParse({ ...summary(3), rendered: 2 }).success).toBe(
      false,
    );
    expect(
      artifactSelectionSummarySchema.safeParse({ ...summary(0), outcome: 'SELECTED_FOR_REVIEW' })
        .success,
    ).toBe(false);
  });
  it('does not reinterpret historical metadata as selection', () => {
    expect(readArtifactSelectionSummary({ batchRequestedCount: 6 })).toBeNull();
    expect(readArtifactSelectionSummary({ artifactSelection: summary(2) })?.selected).toBe(2);
  });
});

// The existing batch-readiness authority already supports genuinely small
// cohorts. Metadata is not permission to bypass any failed hard-QA stamp.
import { finalBatchReadiness } from './batch-readiness';
describe('small-cohort compatibility with existing readiness', () => {
  it.each([1, 2, 3])('accepts %i genuinely accepted rows without filling six', (selected) => {
    const metadata = artifactCohortMetadata(summary(selected));
    const rows = Array.from({ length: selected }, (_, i) => ({
      id: `a${i}`,
      status: 'RENDERED',
      templateKey: `artifact-${i}`,
      generationMeta: { ...metadata, batch: { passed: true }, mediaTreatment: 'CODE' },
    }));
    expect(finalBatchReadiness(rows).complete).toBe(true);
    rows[0]!.generationMeta.batch.passed = false;
    expect(finalBatchReadiness(rows).complete).toBe(false);
  });
});

import { artifactRuntimePayloadSchema } from './artifact-workflow';
describe('certified runtime bounds', () => {
  const payload = {
    operation: 'ARTIFACT_BATCH',
    selectionMode: 'ARTIFACT_SELECTION',
    maxFinals: 3,
    candidateBudget: 12,
    articleId: 'article',
    articleIdentity: 'a'.repeat(64),
    __jobId: 'job',
  };
  it('accepts the explicit fixed production runner bounds', () =>
    expect(artifactRuntimePayloadSchema.safeParse(payload).success).toBe(true));
  it('explicit portfolio mode has its own bounds while old summaries and jobs retain historical limits', () => {
    expect(
      creativeJobContract({
        selectionMode: 'ARTIFACT_PORTFOLIO',
        maxFinals: 8,
        candidateBudget: 12,
      }).mode,
    ).toBe('ARTIFACT_PORTFOLIO');
    expect(
      artifactRuntimePayloadSchema.safeParse({
        ...payload,
        selectionMode: 'ARTIFACT_PORTFOLIO',
        maxFinals: 8,
      }).success,
    ).toBe(true);
    expect(artifactSelectionSummarySchema.safeParse(summary(8)).success).toBe(false);
    expect(
      artifactRuntimePayloadSchema.safeParse({
        ...payload,
        selectionMode: 'ARTIFACT_PORTFOLIO',
        maxFinals: 9,
      }).success,
    ).toBe(false);
    expect(() =>
      creativeJobContract({
        selectionMode: 'ARTIFACT_PORTFOLIO',
        maxFinals: 8,
        candidateBudget: 12,
        count: 6,
      }),
    ).toThrow();
  });
  it.each([{ maxFinals: 1 }, { maxFinals: 6 }, { candidateBudget: 3 }, { count: 6 }])(
    'rejects unsupported requested bounds %o rather than silently exceeding them',
    (changes) =>
      expect(artifactRuntimePayloadSchema.safeParse({ ...payload, ...changes }).success).toBe(
        false,
      ),
  );
});
