/**
 * V4.2 PHOTO successor QA stamping — the general repair workflow invariant.
 *
 * A successor's QA evidence is only meaningful bound to the successor's FINAL
 * persisted state: `generationMeta.qaSpecHash` and `renderQa.specHash` must
 * equal `creativeHash(specFromRow(row))` (the exact persisted spec) and
 * `renderQa.mediaAssetId` must equal the row's exact final asset. Approval
 * (validateCreativePublishSafety → current-spec-qa / current-render-qa)
 * recomputes all three and refuses stale stamps.
 *
 * The original defect: the successor repair committed its row by spreading
 * the PARENT's meta (inheriting the parent's `qaSpecHash`) and stamped
 * `renderQa` BEFORE the transaction created the asset — so the stamps
 * certified neither the successor spec nor any asset, and approval correctly
 * blocked. The fix is ordering, not leniency: stamps are written only AFTER
 * the final successor state is persisted, derived by reading that state back.
 */
import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '@budgettrellis/database';
import { getDb } from '@budgettrellis/database';
import { getStorage } from '@budgettrellis/shared';
import { creativeHash } from '@budgettrellis/creative-engine';
import { specFromRow } from '../creative-state';

export interface SuccessorQaStamp {
  specHash: string;
  qaSpecHash: string;
  mediaAssetId: string;
}

/**
 * Bind the successor's QA stamps to its FINAL persisted state. Must run
 * inside the commit transaction, after the successor row's spec columns and
 * mediaAssetId are final. Reads the row back (the authority), hashes the
 * exact persisted spec, and merges the stamps onto the freshest meta —
 * overwriting any inherited/stale `qaSpecHash` or unstamped `renderQa`.
 *
 * Fails closed: if the row's contentHash disagrees with the hash of its own
 * persisted spec, the row is internally inconsistent and no stamp is written.
 */
export async function stampSuccessorQaCurrent(
  tx: Prisma.TransactionClient,
  successorId: string,
): Promise<SuccessorQaStamp> {
  const row = await tx.creative.findUnique({ where: { id: successorId } });
  if (!row) throw new Error(`STAMP_FAILED: successor ${successorId} not found inside transaction`);
  if (!row.mediaAssetId)
    throw new Error('STAMP_FAILED: successor has no final asset inside transaction');
  const specHash = creativeHash(specFromRow(row));
  if (row.contentHash && row.contentHash !== specHash) {
    throw new Error(
      'SPEC_IDENTITY_MISMATCH: row contentHash does not match its persisted spec — refusing to stamp',
    );
  }
  const meta = (row.generationMeta as Record<string, unknown> | null) ?? {};
  const renderQa = {
    ...((meta['renderQa'] as Record<string, unknown> | undefined) ?? {}),
    specHash,
    mediaAssetId: row.mediaAssetId,
  };
  await tx.creative.update({
    where: { id: successorId },
    data: {
      generationMeta: { ...meta, qaSpecHash: specHash, renderQa } as never,
    },
  });
  return { specHash, qaSpecHash: specHash, mediaAssetId: row.mediaAssetId };
}

export type SuccessorCurrencyIssue =
  | 'NOT_FOUND'
  | 'NOT_RENDERED'
  | 'PINS_PRESENT'
  | 'NOT_V4_2_SUCCESSOR'
  | 'RENDER_QA_NOT_PASSED'
  | 'SPEC_IDENTITY_MISMATCH'
  | 'ASSET_MISSING'
  | 'PNG_BYTES_MISMATCH';

export interface SuccessorCurrencyReport {
  ok: boolean;
  issues: SuccessorCurrencyIssue[];
  /** True when the existing stamps already certify the current spec+asset. */
  alreadyCurrent: boolean;
  specHash?: string;
  mediaAssetId?: string;
}

/**
 * Forensic proof that a committed successor's EXISTING PNG genuinely renders
 * its CURRENT spec — the precondition for restamping without a rerender:
 *  - spec identity: row.contentHash === creativeHash(specFromRow(row));
 *  - render verdict: the original render QA passed;
 *  - byte preservation: the asset's stored bytes hash to photo.finalSha
 *    (the sha recorded in the same transaction that produced the render).
 */
export async function verifySuccessorRenderCurrency(
  creativeId: string,
  context: {
    db?: PrismaClient;
    storage?: { exists(key: string): Promise<boolean>; get(key: string): Promise<Buffer> };
  } = {},
): Promise<SuccessorCurrencyReport> {
  const db = context.db ?? getDb();
  const storage = context.storage ?? getStorage();
  const row = await db.creative.findUnique({
    where: { id: creativeId },
    include: { pins: true, mediaAsset: true },
  });
  if (!row) return { ok: false, issues: ['NOT_FOUND'], alreadyCurrent: false };
  const issues: SuccessorCurrencyIssue[] = [];
  if (row.status !== 'RENDERED') issues.push('NOT_RENDERED');
  if (row.pins.length > 0) issues.push('PINS_PRESENT');
  const meta = (row.generationMeta as Record<string, unknown> | null) ?? {};
  const photo = (meta['photo'] ?? {}) as { layoutVersion?: string; finalSha?: string };
  const renderQa = (meta['renderQa'] ?? {}) as {
    passed?: boolean;
    specHash?: string;
    mediaAssetId?: string | null;
  };
  if (!meta['successorOf'] || photo.layoutVersion !== 'photo-info@1')
    issues.push('NOT_V4_2_SUCCESSOR');
  if (renderQa.passed !== true) issues.push('RENDER_QA_NOT_PASSED');
  const specHash = creativeHash(specFromRow(row));
  if (row.contentHash !== specHash) issues.push('SPEC_IDENTITY_MISMATCH');
  if (!issues.length) {
    if (!row.mediaAsset?.storageKey || !(await storage.exists(row.mediaAsset.storageKey))) {
      issues.push('ASSET_MISSING');
    } else {
      const sha = createHash('sha256')
        .update(await storage.get(row.mediaAsset.storageKey))
        .digest('hex');
      if (sha !== photo.finalSha) issues.push('PNG_BYTES_MISMATCH');
    }
  }
  const alreadyCurrent =
    !issues.length &&
    renderQa.specHash === specHash &&
    renderQa.mediaAssetId === row.mediaAssetId &&
    meta['qaSpecHash'] === specHash;
  return {
    ok: !issues.length,
    issues,
    alreadyCurrent,
    specHash,
    mediaAssetId: row.mediaAssetId ?? undefined,
  };
}

export type RestampResult =
  | {
      ok: true;
      action: 'RESTAMPED' | 'ALREADY_CURRENT';
      specHash: string;
      mediaAssetId: string;
      creativeId: string;
    }
  | { ok: false; reason: SuccessorCurrencyIssue | 'STALE_ROW'; creativeId: string };

/**
 * Re-certify an already-committed V4.2 successor through the corrected
 * canonical path: verify the existing asset genuinely renders the current
 * spec (see verifySuccessorRenderCurrency), then — under the batch advisory
 * lock with the row pinned FOR UPDATE — stamp `qaSpecHash` + `renderQa`
 * against that exact final spec and asset. No rerender, no provider calls,
 * no approval: the successor stays RENDERED pending human review.
 *
 * Never whitewashes: a genuinely edited spec (contentHash mismatch), a
 * mismatched PNG, a missing asset, pins, or a failed original render all
 * refuse without touching the row.
 */
export async function restampPhotoSuccessorQa(
  creativeId: string,
  context: {
    db?: PrismaClient;
    storage?: { exists(key: string): Promise<boolean>; get(key: string): Promise<Buffer> };
  } = {},
): Promise<RestampResult> {
  const db = context.db ?? getDb();
  const pre = await verifySuccessorRenderCurrency(creativeId, context);
  if (!pre.ok) return { ok: false, reason: pre.issues[0] ?? 'STALE_ROW', creativeId };
  if (pre.alreadyCurrent) {
    return {
      ok: true,
      action: 'ALREADY_CURRENT',
      specHash: pre.specHash!,
      mediaAssetId: pre.mediaAssetId!,
      creativeId,
    };
  }
  const stamp = await db.$transaction(async (tx) => {
    const row = await tx.creative.findUnique({ where: { id: creativeId } });
    if (!row || !row.articleId) return { ok: false as const, reason: 'STALE_ROW' as const };
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`creative-batch:${row.articleId}`}))`;
    await tx.$queryRaw`SELECT id FROM "Creative" WHERE id = ${creativeId} FOR UPDATE`;
    const fresh = await tx.creative.findUnique({
      where: { id: creativeId },
      include: { pins: true },
    });
    if (!fresh || fresh.status !== 'RENDERED' || fresh.pins.length > 0)
      return { ok: false as const, reason: 'STALE_ROW' as const };
    const stamped = await stampSuccessorQaCurrent(tx, creativeId);
    await tx.auditLog.create({
      data: {
        action: 'creative.photo.successor_qa_restamp',
        entityType: 'Creative',
        entityId: creativeId,
        meta: {
          specHash: stamped.specHash,
          mediaAssetId: stamped.mediaAssetId,
          providerCalls: 0,
          spendUsd: 0,
          rerendered: false,
        } as never,
      },
    });
    return { ok: true as const, stamped };
  });
  if (!stamp.ok) return { ok: false, reason: stamp.reason, creativeId };
  return {
    ok: true,
    action: 'RESTAMPED',
    specHash: stamp.stamped.specHash,
    mediaAssetId: stamp.stamped.mediaAssetId,
    creativeId,
  };
}
