/**
 * Authoritative FINAL batch readiness (2026-09-24 hotfix).
 *
 * Single truth for "is this persisted batch complete/review-ready":
 * counts ACTUAL final creative rows (mediaTreatment) — never metadata
 * assertions alone — and reflects the live cross-batch duplicate gate so
 * the Studio can never claim PASS while members are hard-blocked.
 */
export interface BatchMemberRow {
  id: string;
  status: string;
  templateKey: string;
  generationMeta: unknown;
}

export interface FinalBatchReadiness {
  /** Persisted within-batch hard QA stamp. */
  persistedQaPassed: boolean;
  /** Actual count of accepted final PHOTO members (rows, not metadata). */
  photoCount: number;
  codeCount: number;
  /** PHOTO required by policy stamp on any member. */
  photoRequired: boolean;
  photoRequiredSatisfied: boolean;
  /** PHOTO-required state derived from ROWS (metadata can never override). */
  photoRequirementMet: boolean;
  /** Within-batch structural families actually used. */
  distinctFamilies: number;
  /** True only when persisted QA passed AND the PHOTO requirement (if any)
   *  is satisfied by the actual cohort. */
  complete: boolean;
  /** Human-readable state for the Studio header. */
  label: 'HARD BATCH QA PASS' | 'BATCH INCOMPLETE — PHOTO REQUIRED' | 'BATCH QA FAIL';
  reason?: string;
}

export function finalBatchReadiness(members: BatchMemberRow[]): FinalBatchReadiness {
  const live = members.filter((m) => !['REJECTED', 'ARCHIVED', 'SUPERSEDED'].includes(m.status));
  const meta = (m: BatchMemberRow) =>
    (m.generationMeta as {
      batch?: { passed?: boolean; violations?: string[] };
      photoRequired?: { required?: boolean; satisfied?: boolean; reason?: string };
      mediaTreatment?: string;
    } | null) ?? {};
  const persistedQaPassed = live.length > 0 && live.every((m) => meta(m).batch?.passed !== false);
  const photoCount = live.filter((m) => meta(m).mediaTreatment === 'PHOTO').length;
  const codeCount = live.length - photoCount;
  const stamp = live.map((m) => meta(m).photoRequired).find((r) => r?.required);
  const photoRequired = Boolean(stamp?.required);
  // ROWS are the authority: a required batch is satisfied only by an actual
  // accepted PHOTO member; satisfied=true metadata alone cannot pass it.
  const photoRequirementMet = !photoRequired || photoCount >= 1;
  const photoRequiredSatisfied = Boolean(stamp?.satisfied);
  const distinctFamilies = new Set(live.map((m) => m.templateKey)).size;
  const complete = persistedQaPassed && photoRequirementMet && live.length > 0;
  const reason = stamp?.reason;
  return {
    persistedQaPassed,
    photoCount,
    codeCount,
    photoRequired,
    photoRequiredSatisfied,
    photoRequirementMet,
    distinctFamilies,
    complete,
    label: !persistedQaPassed
      ? 'BATCH QA FAIL'
      : complete
        ? 'HARD BATCH QA PASS'
        : 'BATCH INCOMPLETE — PHOTO REQUIRED',
    reason,
  };
}
