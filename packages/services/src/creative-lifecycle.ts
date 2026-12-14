/**
 * Creative lifecycle V3: rejection memory, rework successors with lineage,
 * and the server-enforced approval state machine.
 *
 * Semantics (Phase 2):
 * - REJECTED  = "this artifact is not publishable" — NOT "this idea is
 *   banned forever". Rows persist permanently as learning data.
 * - SUPERSEDED = replaced by a rework successor; lineage in generationMeta.
 * - APPROVED   = human-approved AND every deterministic gate green at
 *   approval time (stale QA can never approve).
 * - PUBLISHED  = derived: an APPROVED creative with a Pin.
 * - NOT_SELECTED = acceptable option passed over for taste; no rejection learning.
 *
 * V3.1 uses bounded deterministic CODE candidates and worker rendering;
 * no parent is replaced before current-batch and perceptual QA pass.
 */
import { getDb } from '@budgettrellis/database';
import { creativeHash } from '@budgettrellis/creative-engine';
import { getStorage } from '@budgettrellis/shared';
import { specFromRow, type StoredRejection } from './creative-guard';

export const REJECTION_REASONS = [
  'WEAK_HOOK',
  'TOO_SPARSE',
  'TOO_GENERIC',
  'TOO_BUSY',
  'BAD_IMAGE',
  'BAD_HEADLINE',
  'NOT_USEFUL',
  'TOO_SIMILAR',
  'WRONG_VISUAL',
  'OTHER',
] as const;
export type RejectionReason = (typeof REJECTION_REASONS)[number];

export type { StoredRejection };

export type ReworkMode = 'HOOK' | 'COPY' | 'LAYOUT' | 'VISUAL' | 'FULL_REWORK';

// ---------------------------------------------------------------------------
// Rejection memory (Phase 3-4)
// ---------------------------------------------------------------------------

/** Reject a creative, persisting the operator's reason + optional note. */
export async function rejectCreative(
  creativeId: string,
  input: { reason?: string; note?: string } = {},
): Promise<void> {
  const db = getDb();
  const reason = (REJECTION_REASONS as readonly string[]).includes(input.reason ?? '')
    ? (input.reason as RejectionReason)
    : 'OTHER';
  const rejection: StoredRejection = {
    reason,
    ...(input.note && input.note.trim() ? { note: input.note.trim().slice(0, 300) } : {}),
    at: new Date().toISOString(),
  };
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Creative" WHERE id = ${creativeId} FOR UPDATE`;
    const current = await tx.creative.findUniqueOrThrow({ where: { id: creativeId } });
    await tx.creative.update({
      where: { id: creativeId },
      data: {
        status: 'REJECTED',
        generationMeta: {
          ...((current.generationMeta as object) ?? {}),
          rejection: { ...rejection },
        },
      },
    });
  });
}

/** Preference among good options, never a rejection or automatic approval.
 * The operator must review the current row. Existing content, QA, hash and
 * public identity survive unchanged; late render/rework cannot revive it. */
export async function setCreativeSelection(
  creativeId: string,
  selection: 'NOT_SELECTED' | 'RECONSIDER',
  expectedUpdatedAt: string,
): Promise<void> {
  const expected = new Date(expectedUpdatedAt);
  if (!expectedUpdatedAt || !Number.isFinite(expected.getTime()))
    throw new Error('STALE_STATE: reload the candidate before changing selection');
  const db = getDb();
  const candidate = await db.creative.findUniqueOrThrow({
    where: { id: creativeId },
    include: { mediaAsset: true },
  });
  if (!candidate.articleId) throw new Error('Candidate article is missing');
  const previousStatus = selection === 'NOT_SELECTED' ? 'RENDERED' : 'NOT_SELECTED';
  const targetStatus = selection === 'NOT_SELECTED' ? 'NOT_SELECTED' : 'RENDERED';
  if (candidate.status === targetStatus) return;
  if (candidate.status !== previousStatus)
    throw new Error(`Cannot change selection from ${candidate.status}`);
  if (candidate.updatedAt.getTime() !== expected.getTime())
    throw new Error('STALE_STATE: candidate changed; reload and review');
  const fileExists =
    Boolean(candidate.mediaAsset?.storageKey) &&
    (await getStorage().exists(candidate.mediaAsset!.storageKey));
  const { validateCreativePublishSafety } = await import('./creative-readiness');
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`creative-batch:${candidate.articleId}`}))`;
    await tx.$queryRaw`SELECT id FROM "Article" WHERE id=${candidate.articleId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Creative" WHERE "articleId"=${candidate.articleId} ORDER BY id FOR UPDATE`;
    const current = await tx.creative.findUniqueOrThrow({ where: { id: creativeId } });
    if (
      current.status !== previousStatus ||
      current.articleId !== candidate.articleId ||
      current.updatedAt.getTime() !== expected.getTime()
    )
      throw new Error('STALE_STATE: candidate changed; reload and review');
    const safety = await validateCreativePublishSafety(creativeId, true, {
      db: tx,
      renderFileExists: (key) => fileExists && key === candidate.mediaAsset?.storageKey,
      ...(selection === 'RECONSIDER' ? { reviewStatus: 'NOT_SELECTED' as const } : {}),
    });
    if (!safety.ready) throw new Error(`Cannot change selection: ${safety.issues.join('; ')}`);
    const generationMeta = {
      ...((current.generationMeta as Record<string, unknown> | null) ?? {}),
      humanSelection: { state: selection, at: new Date().toISOString() },
    };
    const changed = await tx.creative.updateMany({
      where: { id: creativeId, status: previousStatus, updatedAt: expected },
      data: { status: targetStatus, generationMeta },
    });
    if (changed.count !== 1) throw new Error('STALE_STATE: candidate changed; reload and review');
  });
}

// ---------------------------------------------------------------------------
// Rework (Phase 5) — a rework always creates a SUCCESSOR creative
// ---------------------------------------------------------------------------

export interface ReworkResult {
  ok: boolean;
  reason?: string;
  creativeId?: string;
  mode?: ReworkMode;
  detail?: string;
}

/** Worker execution only: bounded, rendered and validated before atomic replacement. */
export async function reworkCreative(creativeId: string, mode: ReworkMode): Promise<ReworkResult> {
  const { executeConstrainedRework } = await import('./creative-rework');
  return executeConstrainedRework(creativeId, mode);
}

// ---------------------------------------------------------------------------
// Preview plan (Phase 21) — keep the Studio page payload tiny
// ---------------------------------------------------------------------------

export type PreviewPlan = 'png' | 'html' | 'placeholder';

/**
 * Admin previews prefer the STORED render PNG (a few hundred KB via
 * /api/creatives/:id/png) over re-embedding the self-contained render HTML
 * (whose Runway backgrounds are multi-MB base64 data URIs — the 24 MB Studio
 * page). Live HTML preview stays for unrendered CODE creatives only.
 */
export function previewPlanFor(creative: {
  mediaAssetId?: string | null;
  generationMeta?: unknown;
}): PreviewPlan {
  if (creative.mediaAssetId) return 'png';
  const meta =
    (creative.generationMeta as { visualMode?: string; visualStrategy?: string } | null) ?? {};
  const isRunway =
    meta.visualMode === 'RUNWAY' || String(meta.visualStrategy ?? '').startsWith('RUNWAY');
  return isRunway ? 'placeholder' : 'html';
}

// ---------------------------------------------------------------------------
// Approval state machine (Phase 18)
// ---------------------------------------------------------------------------

/**
 * APPROVE is only possible when every deterministic gate is green AND the QA
 * stamps certify the CURRENT spec (stale QA never approves). Server-enforced:
 * a UI button on stale data throws here.
 */
export async function approveCreativeGated(creativeId: string): Promise<void> {
  const db = getDb();
  const creative = await db.creative.findUniqueOrThrow({
    where: { id: creativeId },
    include: { mediaAsset: true, article: true, pins: true },
  });
  if (creative.status === 'APPROVED') throw new Error('Creative is already approved');
  const failures: string[] = [];
  if (creative.status !== 'RENDERED') failures.push(`status ${creative.status} — render first`);
  if (
    !creative.mediaAsset ||
    creative.mediaAsset.width !== 1000 ||
    creative.mediaAsset.height !== 1500
  )
    failures.push('rendered 1000×1500 asset missing');
  if (creative.mediaAsset && !(await getStorage().exists(creative.mediaAsset.storageKey)))
    failures.push('render file missing from storage');
  if (creative.pins.length > 0) failures.push('creative already published as a pin');

  const meta = (creative.generationMeta as Record<string, unknown> | null) ?? {};
  const math = meta['mathGuard'] as { status?: string; issues?: { reason?: string }[] } | undefined;
  if (math?.status !== 'PASS') failures.push(`math ${math?.status ?? 'not checked'}`);
  const render = meta['renderQa'] as { passed?: boolean } | undefined;
  if (render?.passed !== true)
    failures.push(`render QA ${render == null ? 'not checked' : 'failed'}`);
  const sim = meta['similarity'] as { state?: string } | undefined;
  if (sim == null) failures.push('similarity not checked');
  else if (sim.state === 'DUPLICATE_BLOCKED') failures.push('similarity blocked (duplicate)');
  const board = meta['board'] as { boardId?: string } | undefined;
  if (!board?.boardId) failures.push('no board recommendation');
  if (!creative.article) failures.push('eligible article missing');
  if (creative.article && !['READY', 'PUBLISHED'].includes(creative.article.status))
    failures.push(`article ${creative.article.status}`);
  const stamp = meta['qaSpecHash'] as string | null | undefined;
  if (!stamp || stamp !== creativeHash(specFromRow(creative)))
    failures.push('QA is stale — spec changed after guards ran (run QA again)');
  // Cached batch stamps can predate replacements. Fresh authoritative QA below
  // decides batch eligibility; individual spec/render stamps still must match.

  const { validateCreativePublishSafety } = await import('./creative-guard');
  const safety = await validateCreativePublishSafety(creativeId, true);
  if (creative.articleId) {
    const { validateBatchDiversity } = await import('./creative-guard');
    const currentBatch = await validateBatchDiversity(creative.articleId, { persist: false });
    if (!currentBatch.passed) failures.push(...currentBatch.violations);
  }
  failures.push(...safety.issues);
  if (failures.length > 0) throw new Error(`Cannot approve: ${failures.join('; ')}`);
  // External storage checked before locks; fresh gate uses only tx and cached file identity.
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`creative-batch:${creative.articleId}`}))`;
    await tx.$queryRaw`SELECT id FROM "Article" WHERE id=${creative.articleId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Creative" WHERE "articleId"=${creative.articleId} ORDER BY id FOR UPDATE`;
    const fresh = await validateCreativePublishSafety(creativeId, true, {
      db: tx,
      renderFileExists: (key) => key === creative.mediaAsset?.storageKey,
    });
    if (!fresh.ready) throw new Error(`Cannot approve: ${fresh.issues.join('; ')}`);
    const changed = await tx.creative.updateMany({
      where: { id: creativeId, status: 'RENDERED', updatedAt: creative.updatedAt },
      data: { status: 'APPROVED' },
    });
    if (changed.count !== 1)
      throw new Error('Creative changed during approval — reload and review');
  });
}
