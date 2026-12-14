import { dateKeyInZone, parseDateKey, zonedTimeToUtc } from '@budgettrellis/shared';
import { project as defaultProjectConfig } from '@budgettrellis/config';
import { planDailyPins } from '@budgettrellis/creative-engine';
import { getDb, type Prisma } from '@budgettrellis/database';
import { getStorage } from '@budgettrellis/shared';
import {
  assignBoardRecommendation,
  recommendBoardForCreative,
  validateCreativePublishSafety,
} from './creative-guard';
import { ensureCreativePublicId, pinDestinationUrl } from './attribution';

/** Resolve file availability before taking row locks. A new/unseen key fails closed. */
async function publicationRenderFiles(
  where: Prisma.CreativeWhereInput,
): Promise<(key: string) => boolean> {
  const rows = await getDb().creative.findMany({
    where,
    select: { mediaAsset: { select: { storageKey: true } } },
  });
  const exists = new Map<string, boolean>();
  for (const row of rows) {
    const key = row.mediaAsset?.storageKey;
    if (key && !exists.has(key)) exists.set(key, await getStorage().exists(key));
  }
  return (key) => exists.get(key) ?? false;
}

/**
 * Pinterest publishing services.
 *
 * V1 is manual-first: the planner builds a diverse, timezone-aware queue;
 * the manual-publish kit gives copy-paste affordances so a human can post
 * in seconds. The PinterestPublisher interface below is where an official
 * API adapter slots in later — no schema changes needed.
 */

export async function planDailyQueue(
  date: Date,
  opts: { projectId?: string } = {},
): Promise<{ created: number; slots: { pinId: string; scheduledFor: Date }[] }> {
  const root = getDb();
  const projectId =
    opts.projectId ?? (await root.project.findFirstOrThrow({ select: { id: true } })).id;
  const renderFileExists = await publicationRenderFiles({ projectId, status: 'APPROVED' });
  return root.$transaction(
    async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${projectId}))`;
      const key = dateKeyInZone(date, defaultProjectConfig.planner.timezone);
      const next = parseDateKey(key);
      next.setUTCDate(next.getUTCDate() + 1);
      const from = zonedTimeToUtc(key, 0, 0, defaultProjectConfig.planner.timezone);
      const to = zonedTimeToUtc(
        next.toISOString().slice(0, 10),
        0,
        0,
        defaultProjectConfig.planner.timezone,
      );
      const existing = await db.pin.count({
        where: {
          projectId,
          OR: [{ scheduledFor: { gte: from, lt: to } }, { publishedAt: { gte: from, lt: to } }],
        },
      });
      if (existing) return { created: 0, slots: [] };
      const candidates = await db.creative.findMany({
        where: {
          projectId: projectId,
          status: 'APPROVED',
          mediaAssetId: { not: null },
          article: { status: 'PUBLISHED' },
          pins: { none: {} },
        },
        select: { id: true, articleId: true, family: true, hookType: true, templateKey: true },
      });
      const plannable = candidates
        .filter((c) => c.articleId !== null)
        .map((c) => ({
          id: c.id,
          articleId: c.articleId as string,
          family: c.family as string,
          hookType: c.hookType || 'NUMBER',
          templateKey: c.templateKey,
        }));

      const slots = planDailyPins(plannable, defaultProjectConfig.planner, date);
      const created: { pinId: string; scheduledFor: Date }[] = [];
      for (const slot of slots) {
        await db.$queryRaw`SELECT id FROM "Creative" WHERE id = ${slot.creativeId} FOR UPDATE`;
        const creative = await db.creative.findUniqueOrThrow({
          where: { id: slot.creativeId },
          include: { article: { include: { category: true } } },
        });
        const safety = await validateCreativePublishSafety(creative.id, false, {
          db,
          renderFileExists,
        });
        if (!safety.ready || (await db.pin.findFirst({ where: { creativeId: creative.id } })))
          continue;
        // Phase 12: deliberate, semantically relevant board assignment.
        const boardRec = await recommendBoardForCreative(
          {
            headline: creative.headline,
            subtitle: creative.subtitle,
            hookType: creative.hookType,
            articleId: creative.articleId,
            generationMeta: creative.generationMeta,
          },
          db,
        );
        const board = boardRec.boardId
          ? await db.board.findUnique({ where: { id: boardRec.boardId } })
          : await db.board.findFirst({ where: { projectId } });
        const base =
          process.env['NEXT_PUBLIC_SITE_URL'] ?? `https://${defaultProjectConfig.domain}`;
        // Attribution identity (business loop Part 2): deterministic UTM URL
        // persisted ONCE with the Pin — republishes keep the same identity.
        const publicId = await ensureCreativePublicId(creative.id, db);
        const pin = await db.pin.create({
          data: {
            projectId: projectId,
            creativeId: creative.id,
            articleId: creative.articleId,
            boardId: board?.id,
            destinationUrl: pinDestinationUrl({
              base,
              slug: creative.article?.slug ?? '',
              creativePublicId: publicId,
            }),
            title: pinTitle(creative.headline),
            description: creative.article?.seoDescription || creative.subtitle,
            altText: `${creative.headline} — ${defaultProjectConfig.brandName} ${creative.article?.category?.name ?? 'money saving'} pin`,
            status: 'SCHEDULED',
            scheduledFor: slot.scheduledFor,
            conceptSnapshot: conceptSnapshotOf(
              creative.generationMeta,
              creative.family,
              creative.templateKey,
            ) as never,
          },
        });
        created.push({ pinId: pin.id, scheduledFor: slot.scheduledFor });
      }
      return { created: created.length, slots: created };
    },
    { timeout: 30_000 },
  );
}

/** V4.3 analytics identity: immutable concept snapshot at Pin creation. */
function conceptSnapshotOf(
  generationMeta: unknown,
  family: string,
  templateKey: string,
): Record<string, unknown> | null {
  const meta = (generationMeta ?? {}) as {
    concept?: { conceptId?: string; fingerprint?: Record<string, string> } | null;
  };
  if (!meta.concept?.conceptId) return null;
  return {
    conceptId: meta.concept.conceptId,
    fingerprint: meta.concept.fingerprint ?? null,
    family,
    templateKey,
    mediaTreatment: meta.concept.fingerprint?.['mediaTreatment'] ?? 'CODE',
    photoLayoutFamily: meta.concept.fingerprint?.['photoLayoutFamily'] ?? null,
    // V4.4 click-intent dimensions for later CTR/saves analysis.
    communicationMode: (meta as { communication?: { mode?: string } }).communication?.mode ?? null,
    primaryHookType:
      (meta as { communication?: { primaryHookType?: string } }).communication?.primaryHookType ??
      null,
    ctaType: (meta as { communication?: { ctaType?: string } }).communication?.ctaType ?? null,
    visualQuality: (meta as { visualQuality?: Record<string, number> }).visualQuality ?? null,
    snapshotVersion: 'concept-snapshot@2',
  };
}

function pinTitle(headline: string): string {
  return headline.length <= 95 ? headline : `${headline.slice(0, 92)}...`;
}

/** Board recommendation from the article's category mapping. */
export async function recommendBoard(
  pinId: string,
): Promise<{ name: string; slug: string; reason: string } | null> {
  const db = getDb();
  const pin = await db.pin.findUniqueOrThrow({
    where: { id: pinId },
    include: { article: { include: { category: true } }, board: true },
  });
  const category = pin.article?.category;
  if (!category) return null;
  const boards = await db.board.findMany({ where: { projectId: pin.projectId } });
  const normalized = category.name.toLowerCase();
  const match =
    boards.find((b) => b.slug === category.slug) ??
    boards.find((b) => normalized.includes(b.name.toLowerCase().split(' ')[0] ?? '###')) ??
    boards.find((b) => /money saving|saving money|ideas/i.test(b.name));
  if (!match) return null;
  return {
    name: match.name,
    slug: match.slug,
    reason: `Article category "${category.name}" maps to this board`,
  };
}

/** Everything a human needs to publish a pin manually in seconds. */
export async function manualPublishKit(pinId: string): Promise<{
  imageUrl: string | null;
  title: string;
  description: string;
  destinationUrl: string;
  altText: string;
  boardRecommendation: { name: string; slug: string; reason: string } | null;
}> {
  const db = getDb();
  const pin = await db.pin.findUniqueOrThrow({
    where: { id: pinId },
    include: { creative: { include: { mediaAsset: true } } },
  });
  const safety = await validateCreativePublishSafety(pin.creativeId);
  if (!safety.ready) throw new Error(safety.issues.join('; '));
  const board = await recommendBoard(pinId);
  return {
    imageUrl: pin.creative.mediaAsset?.url ?? null,
    title: pin.title,
    description: pin.description,
    destinationUrl: pin.destinationUrl,
    altText: pin.altText,
    boardRecommendation: board,
  };
}

export async function markPinPublished(pinId: string, externalId?: string): Promise<void> {
  const db = getDb();
  const pin = await db.pin.findUniqueOrThrow({
    where: { id: pinId },
    include: { creative: true, article: true },
  });
  if (pin.status === 'PUBLISHED') return;
  if (
    !['READY', 'SCHEDULED'].includes(pin.status) ||
    pin.creative.status !== 'APPROVED' ||
    !pin.creative.mediaAssetId ||
    pin.article?.status !== 'PUBLISHED'
  )
    throw new Error('Pin requires an approved rendered creative and published article');
  const safety = await validateCreativePublishSafety(pin.creativeId);
  if (!safety.ready) throw new Error(safety.issues.join('; '));
  await db.pin.update({
    where: { id: pinId },
    data: { status: 'PUBLISHED', publishedAt: new Date(), externalId: externalId ?? null },
  });
  await db.auditLog.create({ data: { action: 'pin.publish', entityType: 'Pin', entityId: pinId } });
}

export async function markPinFailed(pinId: string, reason: string): Promise<void> {
  await getDb().pin.update({
    where: { id: pinId },
    data: { status: 'FAILED', failedReason: reason.slice(0, 500) },
  });
}

export async function markPinsReady(pinIds: string[]): Promise<number> {
  const { validatePinReady } = await import('./publishing');
  for (const id of pinIds) {
    const check = await validatePinReady(id);
    if (!check.ready) throw new Error(check.issues.join('; '));
  }
  const res = await getDb().pin.updateMany({
    where: { id: { in: pinIds }, status: 'DRAFT' },
    data: { status: 'READY' },
  });
  return res.count;
}

export async function createPinFromCreative(
  creativeId: string,
  opts: { boardId?: string; scheduledFor?: Date } = {},
): Promise<string> {
  const renderFileExists = await publicationRenderFiles({ id: creativeId });
  return getDb().$transaction(async (db) => {
    let creative = await db.creative.findUniqueOrThrow({
      where: { id: creativeId },
      include: { article: { include: { category: true } } },
    });
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${creative.projectId}))`;
    await db.$queryRaw`SELECT id FROM "Creative" WHERE id = ${creativeId} FOR UPDATE`;
    creative = await db.creative.findUniqueOrThrow({
      where: { id: creativeId },
      include: { article: { include: { category: true } } },
    });
    if (
      creative.status !== 'APPROVED' ||
      !creative.mediaAssetId ||
      creative.article?.status !== 'PUBLISHED'
    )
      throw new Error('Publish the article and approve a rendered creative first');
    const existing = await db.pin.findFirst({ where: { creativeId } });
    if (existing) return existing.id;
    // Publication safety gate (Phase 15): math/render/similarity/board checks
    // must all pass server-side before a Pin row is created.
    const { validateCreativePublishSafety } = await import('./creative-guard');
    const safety = await validateCreativePublishSafety(creativeId, false, { db, renderFileExists });
    if (!safety.ready) throw new Error(`Publish safety: ${safety.issues.join('; ')}`);
    const base = process.env['NEXT_PUBLIC_SITE_URL'] ?? `https://${defaultProjectConfig.domain}`;
    let board = opts.boardId ? await db.board.findUnique({ where: { id: opts.boardId } }) : null;
    if (!board) {
      // Default to the stored recommendation (or compute one now).
      const rec = await assignBoardRecommendation(creativeId, db);
      board = rec.boardId ? await db.board.findUnique({ where: { id: rec.boardId } }) : null;
    }
    if (!board || !board.enabled || board.projectId !== creative.projectId)
      throw new Error('An enabled board belonging to this project is required');
    const publicId = await ensureCreativePublicId(creative.id, db);
    const pin = await db.pin.create({
      data: {
        projectId: creative.projectId,
        creativeId: creative.id,
        articleId: creative.articleId,
        boardId: board?.id,
        destinationUrl: pinDestinationUrl({
          base,
          slug: creative.article?.slug ?? '',
          creativePublicId: publicId,
        }),
        title: pinTitle(creative.headline),
        description: creative.article?.seoDescription || creative.subtitle,
        altText: `${creative.headline} — ${defaultProjectConfig.brandName} pin`,
        status: opts.scheduledFor ? 'SCHEDULED' : 'READY',
        scheduledFor: opts.scheduledFor,
        conceptSnapshot: conceptSnapshotOf(
          creative.generationMeta,
          creative.family,
          creative.templateKey,
        ) as never,
      },
    });
    return pin.id;
  });
}
