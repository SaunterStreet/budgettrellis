import { describe, expect, it } from 'vitest';
import { finalBatchReadiness, type BatchMemberRow } from './batch-readiness';

/**
 * Regression (2026-09-24): a successor batch stamped photoRequired must be
 * judged by its ACTUAL final rows — metadata alone can never satisfy the
 * invariant, and within-batch QA PASS can never mask a missing PHOTO.
 */

function member(
  id: string,
  over: Partial<BatchMemberRow> & { meta?: Record<string, unknown> } = {},
): BatchMemberRow {
  return {
    id,
    status: 'RENDERED',
    templateKey: `v4.golden.v1.r${id}`,
    generationMeta: {
      batch: { passed: true, violations: [] },
      mediaTreatment: 'CODE',
      ...(over.meta ?? {}),
    },
    ...(over as Partial<BatchMemberRow>),
  };
}

const required = { photoRequired: { required: true, satisfied: true } };

describe('finalBatchReadiness — the authoritative completion boundary', () => {
  it('6 CODE / 0 PHOTO with photoRequired → NOT complete even when metadata claims satisfied=true', () => {
    const members = Array.from({ length: 6 }, (_, i) => member(`c${i}`, { meta: required }));
    const r = finalBatchReadiness(members);
    expect(r.photoCount).toBe(0);
    expect(r.photoRequirementMet).toBe(false);
    expect(r.complete).toBe(false);
    expect(r.label).toBe('BATCH INCOMPLETE — PHOTO REQUIRED');
  });

  it('5 CODE + 1 PHOTO (actual row) → complete', () => {
    const members = [
      ...Array.from({ length: 5 }, (_, i) => member(`c${i}`, { meta: required })),
      member('p1', { meta: { mediaTreatment: 'PHOTO', ...required } }),
    ];
    const r = finalBatchReadiness(members);
    expect(r.photoCount).toBe(1);
    expect(r.complete).toBe(true);
    expect(r.label).toBe('HARD BATCH QA PASS');
  });

  it('4 CODE + 2 PHOTO → complete', () => {
    const members = [
      ...Array.from({ length: 4 }, (_, i) => member(`c${i}`, { meta: required })),
      member('p1', { meta: { mediaTreatment: 'PHOTO', ...required } }),
      member('p2', { meta: { mediaTreatment: 'PHOTO', ...required } }),
    ];
    expect(finalBatchReadiness(members).complete).toBe(true);
    expect(finalBatchReadiness(members).photoCount).toBe(2);
  });

  it('PHOTO failure after preliminary CODE QA invalidates the persisted batch stamp', () => {
    const members = Array.from({ length: 6 }, (_, i) =>
      member(`c${i}`, {
        meta: {
          photoRequired: { required: true, satisfied: false, reason: 'Runway failed' },
          batch: { passed: false, violations: ['PHOTO_REQUIRED: Runway failed'] },
        },
      }),
    );
    const r = finalBatchReadiness(members);
    expect(r.persistedQaPassed).toBe(false);
    expect(r.complete).toBe(false);
  });

  it('persisted batch.passed=false alone → BATCH QA FAIL even with PHOTO present', () => {
    const members = [
      member('p1', { meta: { mediaTreatment: 'PHOTO', ...required } }),
      ...Array.from({ length: 5 }, (_, i) =>
        member(`c${i}`, { meta: { ...required, batch: { passed: false, violations: ['x'] } } }),
      ),
    ];
    expect(finalBatchReadiness(members).label).toBe('BATCH QA FAIL');
  });

  it('no photoRequired stamp → normal within-batch semantics (CODE-only batch may pass)', () => {
    const members = Array.from({ length: 6 }, (_, i) => member(`c${i}`));
    const r = finalBatchReadiness(members);
    expect(r.photoRequired).toBe(false);
    expect(r.complete).toBe(true);
  });

  it('superseded/rejected rows are excluded from the final cohort counts', () => {
    const members = [
      member('p1', { meta: { mediaTreatment: 'PHOTO', ...required } }),
      ...Array.from({ length: 4 }, (_, i) => member(`c${i}`, { meta: required })),
      member('s1', { status: 'SUPERSEDED', meta: { mediaTreatment: 'PHOTO' } }),
      member('r1', { status: 'REJECTED', meta: { mediaTreatment: 'PHOTO' } }),
    ];
    const r = finalBatchReadiness(members);
    expect(r.photoCount).toBe(1); // only the LIVE PHOTO member counts
    expect(r.complete).toBe(true);
  });

  it('retry/cache path cannot bypass: metadata satisfied + PHOTO row only in HISTORY does not count', () => {
    const members = [
      ...Array.from({ length: 6 }, (_, i) => member(`c${i}`, { meta: required })),
      member('old-photo', { status: 'SUPERSEDED', meta: { mediaTreatment: 'PHOTO', ...required } }),
    ];
    const r = finalBatchReadiness(members);
    expect(r.photoRequirementMet).toBe(false);
    expect(r.complete).toBe(false);
  });

  it('distinct structural families counted from rows (palette ignored)', () => {
    const members = [
      member('a', { templateKey: 'v4.golden.v1.step_sequence', meta: required }),
      member('b', { templateKey: 'v4.golden.v1.step_sequence', meta: required }), // same family, different palette
      member('p', {
        templateKey: 'v4.golden.v1.paycheck_plan',
        meta: { mediaTreatment: 'PHOTO', ...required },
      }),
    ];
    expect(finalBatchReadiness(members).distinctFamilies).toBe(2);
  });
});

describe('PHOTO/CODE counts — ONE authoritative final-media cohort (2026-09-25 Studio inconsistency)', () => {
  it('counts PHOTO from the persisted mediaTreatment, not the concept plan fingerprint (planning intent)', () => {
    // The exact Batch 4 contradiction: header said 1 PHOTO (persisted row),
    // diversity summary said 0 PHOTO (concept fingerprint said CODE).
    const members = [
      ...Array.from({ length: 5 }, (_, i) =>
        member(`c${i}`, {
          meta: { concept: { fingerprint: { mediaTreatment: 'CODE' } }, ...required },
        }),
      ),
      member('p1', {
        meta: {
          mediaTreatment: 'PHOTO', // final persisted media is PHOTO
          concept: { fingerprint: { mediaTreatment: 'CODE' } }, // planning intent said CODE
          ...required,
        },
      }),
    ];
    const r = finalBatchReadiness(members);
    expect(r.photoCount).toBe(1);
    expect(r.codeCount).toBe(5);
  });

  it('planning-intent PHOTO never counts until the final persisted media is PHOTO', () => {
    const members = [
      ...Array.from({ length: 5 }, (_, i) => member(`c${i}`, { meta: required })),
      member('wannabe', {
        meta: {
          mediaTreatment: 'CODE', // final persisted media stayed CODE
          concept: { fingerprint: { mediaTreatment: 'PHOTO' } }, // intent was PHOTO
          ...required,
        },
      }),
    ];
    expect(finalBatchReadiness(members).photoCount).toBe(0);
  });

  it('a superseded PHOTO parent never counts toward the current cohort', () => {
    const members = [
      ...Array.from({ length: 6 }, (_, i) =>
        member(`c${i}`, {
          meta: { concept: { fingerprint: { mediaTreatment: 'PHOTO' } }, ...required },
        }),
      ),
      member('parent-photo', {
        status: 'SUPERSEDED',
        meta: { mediaTreatment: 'PHOTO', ...required },
      }),
    ];
    expect(finalBatchReadiness(members).photoCount).toBe(0);
  });
});
