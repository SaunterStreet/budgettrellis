import {
  creativeHash,
  PlaywrightRenderer,
  renderCreative,
  type CreativeRenderer,
} from '@budgettrellis/creative-engine';
import { getDb } from '@budgettrellis/database';
import { getStorage } from '@budgettrellis/shared';
import { specFromRow as creativeSpecFromRow } from './creative-state';
import { guardCreativeMath, markRenderBlocked } from './creative-guard';

/**
 * Creative pipeline services: AI-led candidate-pool generation (deterministic
 * filtering), rendering to 1000×1500 PNG via Playwright, and media
 * persistence.
 */

export interface GeneratedCreativeResult {
  created: { id: string; templateKey: string; family: string; headline: string }[];
  duplicatesSkipped: number;
  similarityWarnings: string[];
  /** V3: candidate-pool funnel for the operator ("18 candidates → … → 6 selected"). */
  summary?: string;
  batchSeq?: number;
}

/**
 * Generate a new review batch: AI proposes a large candidate pool, code
 * filters/ranks, ~count finalists are composed, guarded, and queued for
 * render. Rejected history is negative context — it can never deadlock
 * generation (the V2 bug: deterministic concepts + hash dedup over rows of
 * ANY status returned "Created 0 concepts (6 exact duplicates skipped)").
 */
export async function generateConceptsForArticle(
  articleId: string,
  count = 6,
  opts: { imagePolicy?: 'paid' | 'reuse-existing'; requestId?: string } = {},
): Promise<GeneratedCreativeResult> {
  const { getV4Policy } = await import('./v4/settings');
  if ((await getV4Policy()).grammar) {
    const { generateV4Batch } = await import('./v4/batch');
    return generateV4Batch(articleId, count, opts.requestId ?? '');
  }
  const { generateCreativeBatch, funnelSummary } = await import('./creative-ideation');
  const result = await generateCreativeBatch(articleId, { count, imagePolicy: opts.imagePolicy });
  if (!result.ok) {
    throw new Error(result.reason ?? 'generation failed');
  }
  const slots = result.slotReport ?? [];
  const slotSummary = `${slots
    .filter((s) => s.source !== 'rejected' && s.source !== 'unfilled')
    .map((s) => `${s.archetype}(${s.source})`)
    .join(' · ')}`;
  const incomplete = result.incomplete?.length
    ? ` — BATCH_INCOMPLETE: ${result.incomplete.join('; ')}`
    : '';
  return {
    created: (result.created ?? []).map((c) => ({
      id: c.id,
      templateKey: c.templateKey,
      family: c.family,
      headline: c.headline,
    })),
    duplicatesSkipped: result.funnel?.dropped.exactArtifact ?? 0,
    similarityWarnings: result.incomplete ?? [],
    summary:
      `${result.funnel ? funnelSummary(result.funnel) : ''} | slots: ${slotSummary}${incomplete}`.trim(),
    batchSeq: result.batchSeq,
  };
}

// Compatibility export; reconstruction has one authoritative implementation.
export { specFromRow as creativeSpecFromRow } from './creative-state';

const sharedRenderer = new PlaywrightRenderer();

/** Render one creative to PNG via Playwright and persist as MediaAsset. */
export async function renderCreativeById(
  creativeId: string,
  renderer: CreativeRenderer = sharedRenderer,
): Promise<{ mediaAssetId: string; url: string; bytes: number }> {
  // A queued render may fire after the operator rejected/superseded the
  // creative — history statuses are terminal; never render or relabel them.
  const upfront = await getDb().creative.findUniqueOrThrow({
    where: { id: creativeId },
    select: { status: true },
  });
  if (['REJECTED', 'ARCHIVED', 'SUPERSEDED', 'NOT_SELECTED'].includes(upfront.status)) {
    return { mediaAssetId: '', url: '', bytes: 0 };
  }
  // Creative Math Guard gates rendering (Phase 3): ambiguous financial math
  // never reaches a PNG. Deterministic rounding repairs are applied in place.
  const math = await guardCreativeMath(creativeId);
  if (math.status === 'BLOCKED') {
    await getDb().creative.updateMany({
      where: {
        id: creativeId,
        status: { notIn: ['REJECTED', 'ARCHIVED', 'SUPERSEDED', 'NOT_SELECTED'] },
      },
      data: { status: 'MATH_BLOCKED' },
    });
    throw new Error(
      `Creative math blocked: ${math.issues[0]?.reason ?? 'financial figures do not validate'}`,
    );
  }

  const db = getDb();
  const creative = await db.creative.findUniqueOrThrow({ where: { id: creativeId } });
  if (['REJECTED', 'ARCHIVED', 'SUPERSEDED', 'NOT_SELECTED'].includes(creative.status)) {
    return { mediaAssetId: '', url: '', bytes: 0 };
  }
  const spec = creativeSpecFromRow(creative);
  const specHash = creativeHash(spec);
  const meta = (creative.generationMeta as Record<string, unknown> | null) ?? {};
  const previousQa = meta['renderQa'] as
    { specHash?: string; mediaAssetId?: string; passed?: boolean } | undefined;
  if (
    creative.mediaAssetId &&
    previousQa?.passed &&
    previousQa.specHash === specHash &&
    previousQa.mediaAssetId === creative.mediaAssetId
  ) {
    const asset = await db.mediaAsset.findUniqueOrThrow({ where: { id: creative.mediaAssetId } });
    if (await getStorage().exists(asset.storageKey))
      return { mediaAssetId: asset.id, url: asset.url, bytes: asset.bytes ?? 0 };
  }
  const html = renderCreative(spec);

  // Render QA v2 (Phase 8): element geometry + design metrics BEFORE the
  // creative can become READY; failures persist RENDER_BLOCKED with reasons.
  let renderQa: Record<string, unknown> | null = null;
  let png: Buffer;
  let width: number;
  let height: number;
  if (renderer instanceof PlaywrightRenderer) {
    const out = await renderer
      .renderWithQA(html, { failOnQa: false })
      .catch(async (error: Error) => {
        await markRenderBlocked(creativeId, error.message.slice(0, 300));
        throw error;
      });
    renderQa = { ...out.qa, specHash };
    if (!out.qa.passed) {
      await markRenderBlocked(creativeId, out.qa.issues.map((i) => i.detail).join('; '));
      throw new Error(
        `Render QA failed: ${out.qa.issues
          .map((i) => `${i.kind}: ${i.detail}`)
          .slice(0, 5)
          .join('; ')}`,
      );
    }
    ({ png, width, height } = out);
  } else {
    const out = await renderer.render(html);
    ({ png, width, height } = out);
  }

  // STORAGE (outside any transaction): deterministic path by spec hash, so
  // retries overwrite the same object and a rolled-back commit leaves at
  // worst a reusable artifact — never garbage that diverges.
  const storage = getStorage();
  const key = `creatives/${creative.id}/${specHash}.png`;
  const stored = await storage.put(key, png, 'image/png');

  // FINAL SHORT TRANSACTION — lock, staleness verification, atomic persist.
  // NOTHING expensive and NO second connection's write may run in here: a
  // row-lock self-deadlock (tx holds FOR UPDATE while an outside helper
  // updates the same row) is exactly the 120s timeout regression this
  // hotfix removes (similarity refresh previously ran inside).
  const result = await db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Creative" WHERE id = ${creativeId} FOR UPDATE`;
      const current = await tx.creative.findUniqueOrThrow({ where: { id: creativeId } });
      if (
        ['REJECTED', 'ARCHIVED', 'SUPERSEDED', 'NOT_SELECTED'].includes(current.status) ||
        creativeHash(creativeSpecFromRow(current)) !== specHash
      )
        return { mediaAssetId: '', url: '', bytes: 0, skipped: true as const };
      // A newer successful render already won the race — do not overwrite it.
      const currentMeta =
        (current.generationMeta as { renderQa?: { specHash?: string; passed?: boolean } } | null) ??
        {};
      if (
        current.mediaAssetId &&
        currentMeta.renderQa?.passed &&
        currentMeta.renderQa.specHash === specHash
      ) {
        const winner = await tx.mediaAsset.findUniqueOrThrow({
          where: { id: current.mediaAssetId },
        });
        return {
          mediaAssetId: winner.id,
          url: winner.url,
          bytes: winner.bytes ?? 0,
          skipped: true as const,
        };
      }
      const asset = await tx.mediaAsset.create({
        data: {
          projectId: creative.projectId,
          kind: 'IMAGE',
          provider: 'local',
          model: 'html-renderer',
          storageKey: stored.key,
          url: storage.publicUrl(stored.key),
          width,
          height,
          bytes: stored.bytes,
          mimeType: 'image/png',
          altText: creative.headline,
        },
      });
      await tx.creative.update({
        where: { id: creativeId },
        data: {
          mediaAssetId: asset.id,
          status: 'RENDERED',
          width,
          height,
          generationMeta: {
            ...((current.generationMeta as object) ?? {}),
            renderQa: renderQa ? { ...renderQa, mediaAssetId: asset.id } : null,
          },
        },
      });
      return {
        mediaAssetId: asset.id,
        url: asset.url,
        bytes: stored.bytes,
        skipped: false as const,
      };
    },
    { timeout: 30_000 },
  );

  // SIMILARITY REFRESH (outside the transaction): the perceptual fingerprint
  // now exists — refresh the SEM/STRUCT/VIS layers. Uses its own connection
  // AFTER the row lock is released; a late refresh on a since-rejected row
  // only touches similarity metadata, never status.
  if (!result.skipped) {
    const { refreshCreativeSimilarity } = await import('./creative-guard');
    await refreshCreativeSimilarity(creativeId).catch(() => {});
  }
  return { mediaAssetId: result.mediaAssetId, url: result.url, bytes: result.bytes };
}

export async function approveCreative(creativeId: string): Promise<void> {
  // Phase 18: server-enforced state machine — every deterministic gate must
  // be green AND the QA stamps must certify the CURRENT spec.
  const { approveCreativeGated } = await import('./creative-lifecycle');
  await approveCreativeGated(creativeId);
}

export async function archiveCreative(creativeId: string): Promise<void> {
  await getDb().creative.update({ where: { id: creativeId }, data: { status: 'ARCHIVED' } });
}
