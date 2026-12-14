import { replacementDirection } from './v4/recipe-rework';
/** V3.1 worker-only execution: ephemeral CODE candidates, short atomic acceptance. */
import { repairObjective, validateRepairCritic } from './repair-objective';
import { directionSchema, type CriticResult } from './v4/contracts';
import { randomUUID } from 'node:crypto';
import { getDb, Prisma } from '@budgettrellis/database';
import { getStorage } from '@budgettrellis/shared';
import {
  ARTIFACT_TEMPLATE,
  CERTIFIED_RECIPE_IDS,
  V3_SIMILARITY_THRESHOLDS,
  perceptualFromGenerationMeta,
  PlaywrightRenderer,
  renderCreative,
  creativeHash,
  structuralSignature,
  validateCreativeSemanticReadiness,
  type CreativeSpec,
  type RenderQaReport,
} from '@budgettrellis/creative-engine';
import { factSheetFor } from './creative-state';
import {
  buildBatchContext,
  planBatchRepair,
  replacementCandidates,
  validateReplacement,
  reworkConstraintPlan,
  REWORK_ATTEMPTS,
} from './creative-repair';
import { noveltyUsage } from './creative-v3';
import { mechanismFor, recommendBoardForCreative } from './creative-guard';
import { newCreativePublicId } from './attribution';
import type { ReworkMode, ReworkResult } from './creative-lifecycle';
export type CandidateRender = (
  spec: CreativeSpec,
) => Promise<{ png: Buffer; width: number; height: number; qa: RenderQaReport }>;
const meta = (v: unknown) => (v ?? {}) as Record<string, unknown>;
export async function previewBatchRepair(articleId: string) {
  const db = getDb();
  const article = await db.article.findUniqueOrThrow({ where: { id: articleId } });
  const rows = await db.creative.findMany({ where: { articleId }, orderBy: { createdAt: 'asc' } });
  const initial = buildBatchContext(rows, articleId);
  const history = await noveltyUsage(
    article.projectId,
    initial.active.map((c) => c.id),
  );
  const context = buildBatchContext(rows, articleId, Object.fromEntries(history.archetypes));
  return planBatchRepair(context, article, factSheetFor(article));
}
export async function executeConstrainedRework(
  creativeId: string,
  mode: ReworkMode,
  requestId: string = randomUUID(),
  render?: CandidateRender,
  criticRepair?: { maxPasses: number },
  review?: (spec: CreativeSpec, png: Buffer) => Promise<{ state: string; result?: CriticResult }>,
): Promise<ReworkResult> {
  const db = getDb();
  const old = await db.creative.findUnique({
    where: { id: creativeId },
    include: { article: true, pins: true },
  });
  if (!old?.article) return { ok: false, reason: 'REWORK_UNSATISFIED: linked article missing' };
  if (old.templateKey === ARTIFACT_TEMPLATE)
    return {
      ok: false,
      reason:
        'ARTIFACT_REWORK_UNAVAILABLE: Legacy rework cannot preserve this artifact’s article-bound value. Use Find useful pins to evaluate another presentation; the current creative remains unchanged.',
    };
  const oldMeta = meta(old.generationMeta);
  if (criticRepair && Number(oldMeta['repairCount'] ?? 0) >= criticRepair.maxPasses)
    return { ok: false, reason: 'CRITIC_REPAIR_EXHAUSTED' };
  if (oldMeta['supersededByCreativeId']) {
    const successor = await db.creative.findUnique({
      where: { id: String(oldMeta['supersededByCreativeId']) },
    });
    if (meta(successor?.generationMeta)['reworkRequestId'] === requestId)
      return {
        ok: true,
        creativeId: successor!.id,
        mode,
        detail: 'already committed for this request',
      };
    return { ok: false, reason: 'STALE_STATE: parent already has a successor' };
  }
  if (
    ['APPROVED', 'PUBLISHED', 'REJECTED', 'ARCHIVED', 'SUPERSEDED', 'NOT_SELECTED'].includes(
      old.status,
    ) ||
    old.pins.length
  )
    return { ok: false, reason: 'STALE_STATE: parent is not an editable active creative' };
  const article = old.article,
    facts = factSheetFor(article);
  const rows = await db.creative.findMany({
    where: { articleId: article.id },
    orderBy: { createdAt: 'asc' },
  });
  const context = buildBatchContext(rows, article.id);
  context.historicalNovelty = Object.fromEntries(
    (
      await noveltyUsage(
        old.projectId,
        context.active.map((c) => c.id),
      )
    ).archetypes,
  );
  if (!context.active.some((c) => c.id === old.id))
    return { ok: false, reason: 'STALE_STATE: parent not in current batch' };
  if (
    context.active.some(
      (c) =>
        c.id !== old.id && (!c.renderStatus || !perceptualFromGenerationMeta(c.generationMeta)),
    )
  )
    return {
      ok: false,
      reason:
        'REWORK_UNSATISFIED: current peers need valid renders/fingerprints before perceptual replacement QA',
    };
  const objective = repairObjective(
    mode,
    oldMeta,
    validateCreativeSemanticReadiness(
      context.active.find((c) => c.id === old.id)!.spec,
      facts,
      oldMeta['direction'],
    ).issues.map((i) => i.code),
  );
  const candidates = replacementCandidates(context, old.id, mode, article, facts);
  const attempts: { template: string; reasons: string[] }[] = candidates
    .filter((c) => !c.validation.ok)
    .map((c) => ({ template: c.spec.templateKey, reasons: c.validation.reasons }));
  const renderer = render ? null : new PlaywrightRenderer();
  const renderOne =
    render ??
    (async (spec: CreativeSpec) =>
      renderer!.renderWithQA(renderCreative(spec), { failOnQa: false }));
  try {
    for (const candidate of candidates.filter((c) => c.validation.ok).slice(0, REWORK_ATTEMPTS)) {
      const spec = candidate.spec;
      let output: Awaited<ReturnType<CandidateRender>>;
      if (
        oldMeta['grammarVersion'] === 'layout-grammar@v4' &&
        !CERTIFIED_RECIPE_IDS.includes(spec.templateKey)
      ) {
        attempts.push({
          template: spec.templateKey,
          reasons: ['V4 replacement recipe is not certified'],
        });
        continue;
      }
      try {
        output = await renderOne(spec);
      } catch {
        attempts.push({ template: spec.templateKey, reasons: ['render failed'] });
        continue;
      }
      if (
        !output.qa.passed ||
        !output.qa.perceptual ||
        output.width !== 1000 ||
        output.height !== 1500
      ) {
        attempts.push({
          template: spec.templateKey,
          reasons: ['render QA/fingerprint/dimensions failed'],
        });
        continue;
      }
      const checked = validateReplacement(context, old.id, mode, spec, facts, output.qa.perceptual);
      if (!checked.ok) {
        attempts.push({ template: spec.templateKey, reasons: checked.reasons });
        continue;
      }
      // Targeted quality must pass while the parent is still active. Exactly one
      // finalist evaluation per operation; failures stop, never spend through the pool.
      let confirmedCritic: { state: string; result?: CriticResult } | undefined;
      if (objective.requiresCritic) {
        const direction = directionSchema.safeParse(
          replacementDirection(oldMeta['direction'], spec, mode),
        );
        if (!direction.success)
          return { ok: false, reason: 'REWORK_UNSATISFIED: missing repair intent' };
        const { evaluateV4CandidateImage } = await import('./v4/orchestration');
        confirmedCritic = review
          ? await review(spec, output.png)
          : await evaluateV4CandidateImage({
              projectId: old.projectId,
              rootId: `repair:${old.id}:${requestId}`,
              article,
              spec,
              facts,
              direction: direction.data,
              bytes: output.png,
              hardQa: { math: true, render: true, distinct: checked.after.qa.passed },
            });
        const failed = validateRepairCritic(objective, confirmedCritic.result);
        if (failed.length) {
          attempts.push({ template: spec.templateKey, reasons: failed });
          await db.auditLog.create({
            data: {
              action: 'creative.rework.unsatisfied',
              entityType: 'Creative',
              entityId: old.id,
              meta: JSON.parse(
                JSON.stringify({ requestId, mode, objective, attempts, critic: confirmedCritic }),
              ),
            },
          });
          return { ok: false, reason: 'REWORK_UNSATISFIED: ' + failed.join('; ') };
        }
      }
      // Only an accepted render reaches storage; each request owns its artifact.
      const id = randomUUID(),
        hash = creativeHash(spec),
        storage = getStorage(),
        key = `creatives/${id}/${hash}.png`;
      const stored = await storage.put(key, output.png, 'image/png');
      const url = storage.publicUrl(key);
      let committed = false;
      let definiteRejection = false;
      try {
        const result = await db.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`creative-batch:${article.id}`}))`;
          await tx.$queryRaw`SELECT id FROM "Article" WHERE id = ${article.id} FOR UPDATE`;
          // Lock all rows in a stable order so reject/edit/render cannot race acceptance.
          await tx.$queryRaw`SELECT id FROM "Creative" WHERE "articleId" = ${article.id} ORDER BY id FOR UPDATE`;
          const freshRows = await tx.creative.findMany({
            where: { articleId: article.id },
            orderBy: { createdAt: 'asc' },
          });
          const fresh = buildBatchContext(freshRows, article.id);
          const parent = freshRows.find((c) => c.id === old.id);
          if (
            !parent ||
            fresh.identity !== context.identity ||
            !fresh.active.some((c) => c.id === old.id) ||
            parent.status === 'APPROVED' ||
            meta(parent.generationMeta)['supersededByCreativeId']
          )
            return { ok: false as const, reason: 'STALE_STATE: batch changed; preview and retry' };
          if (
            criticRepair &&
            Number(meta(parent.generationMeta)['repairCount'] ?? 0) >= criticRepair.maxPasses
          )
            return { ok: false as const, reason: 'CRITIC_REPAIR_EXHAUSTED' };
          if (await tx.pin.findFirst({ where: { creativeId: old.id } }))
            return { ok: false as const, reason: 'STALE_STATE: parent has a Pin' };
          const freshArticle = await tx.article.findUniqueOrThrow({ where: { id: article.id } });
          if (
            JSON.stringify(freshArticle.content) !== JSON.stringify(article.content) ||
            freshArticle.title !== article.title
          )
            return { ok: false as const, reason: 'STALE_STATE: article facts changed' };
          const final = validateReplacement(fresh, old.id, mode, spec, facts, output.qa.perceptual);
          final.reasons.push(...validateRepairCritic(objective, confirmedCritic?.result));
          final.ok = final.reasons.length === 0;
          if (!final.ok)
            return { ok: false as const, reason: `STALE_STATE: ${final.reasons.join('; ')}` };
          // Board helper uses tx; no storage, provider or browser calls in this scope.
          const board = await recommendBoardForCreative(
            { ...old, headline: spec.headline, hookType: spec.hookType, generationMeta: {} },
            tx,
          );
          const asset = await tx.mediaAsset.create({
            data: {
              projectId: old.projectId,
              kind: 'IMAGE',
              provider: 'local',
              model: 'html-renderer',
              storageKey: stored.key,
              url,
              width: 1000,
              height: 1500,
              bytes: stored.bytes,
              mimeType: 'image/png',
              altText: spec.headline,
            },
          });
          const plan = reworkConstraintPlan(context, old.id, mode);
          const comparisons = final.after.qa.pairs.filter((p) => p.a === old.id || p.b === old.id);
          const nearest = comparisons.reduce<(typeof comparisons)[number] | null>(
            (best, p) =>
              !best ||
              Math.max(p.semantic, p.structural, p.perceptual ?? 0) >
                Math.max(best.semantic, best.structural, best.perceptual ?? 0)
                ? p
                : best,
            null,
          );
          const similarity = {
            state:
              nearest && nearest.semantic >= V3_SIMILARITY_THRESHOLDS.semanticWarn
                ? 'SIMILAR_WARNING'
                : 'UNIQUE',
            score: nearest
              ? Math.round(Math.max(nearest.semantic, nearest.structural) * 100) / 100
              : 0,
            layers: nearest
              ? {
                  semantic: nearest.semantic,
                  structural: nearest.structural,
                  perceptual: nearest.perceptual,
                  layoutGrid: nearest.layoutGrid,
                }
              : null,
            nearestId: nearest ? (nearest.a === old.id ? nearest.b : nearest.a) : null,
            reason: 'current-batch replacement QA passed; historical novelty remains advisory',
            checkedAt: new Date().toISOString(),
          };
          const criticMetadata =
            criticRepair || confirmedCritic
              ? {
                  creativeRootId: String(oldMeta['creativeRootId'] ?? old.id),
                  repairCount: Number(oldMeta['repairCount'] ?? 0) + 1,
                  direction: { ...meta(oldMeta['direction']), hookType: spec.hookType },
                  visualCritic: { state: 'PENDING' },
                }
              : {};
          const generationMeta = {
            ...oldMeta,
            ...criticMetadata,
            ...(confirmedCritic ? { visualCritic: confirmedCritic } : {}),
            repairObjective: {
              ...objective,
              resolved: objective.reasonCodes.filter(
                (r) => !confirmedCritic?.result?.problems.includes(r),
              ),
              remaining: objective.reasonCodes.filter((r) =>
                confirmedCritic?.result?.problems.includes(r),
              ),
            },
            aiRepair: null,
            direction: replacementDirection(oldMeta['direction'], spec, mode),
            parentCreativeId: old.id,
            batchId: context.batchId,
            batchSeq: context.batchSeq,
            reworkMode: mode,
            reworkRequestId: requestId,
            source: 'rework-v3.1',
            recipeId: spec.data.recipeId ?? null,
            grammarVersion: spec.data.grammarVersion ?? null,
            composedVariant: spec.layout,
            scrollStopMechanism: mechanismFor(spec.hookType, spec.templateKey),
            supersededByCreativeId: null,
            rejection: null,
            palette: spec.palette,
            visualMode: spec.data.visualMode ?? 'CODE',
            visualStrategy: spec.data.visualStrategy,
            structuralSignature: structuralSignature(spec),
            mathGuard: { status: 'PASS', issues: [] },
            renderQa: { ...output.qa, specHash: hash, mediaAssetId: asset.id },
            qaSpecHash: hash,
            similarity,
            board,
            batch: { passed: final.after.qa.passed, violations: final.after.qa.violations },
            reworkPlan: {
              ...plan,
              originalHook: old.hookType,
              selectedHook: spec.hookType,
              originalArchetype: structuralSignature(
                context.active.find((c) => c.id === old.id)!.spec,
              ).compositionArchetype,
              selectedArchetype: structuralSignature(spec).compositionArchetype,
              constraintsResolved: Object.keys(context.deficits).filter(
                (k) => (final.after.deficits[k] ?? 0) < context.deficits[k]!,
              ),
              attempts: [
                ...attempts,
                {
                  template: spec.templateKey,
                  reasons: ['accepted after render and fresh batch recheck'],
                },
              ],
            },
          };
          await tx.creative.create({
            data: {
              id,
              projectId: old.projectId,
              articleId: article.id,
              publicId: newCreativePublicId(),
              family: spec.family,
              hookType: spec.hookType,
              templateKey: spec.templateKey,
              layout: spec.layout,
              headline: spec.headline,
              subtitle: spec.subtitle,
              cta: spec.cta,
              data: JSON.parse(JSON.stringify(spec.data)),
              contentHash: hash,
              status: 'RENDERED',
              mediaAssetId: asset.id,
              width: 1000,
              height: 1500,
              generationMeta: JSON.parse(JSON.stringify(generationMeta)) as Prisma.InputJsonValue,
            },
          });
          // The follow-up and its budget counter commit with lineage, surviving worker death.
          if (criticRepair && !confirmedCritic)
            await tx.generationJob.create({
              data: {
                type: 'GENERATE_CREATIVE',
                payload: { operation: 'V4_CRITIC', creativeId: id },
                maxAttempts: 1,
              },
            });
          await tx.creative.update({
            where: { id: old.id },
            data: {
              status: 'SUPERSEDED',
              generationMeta: {
                ...meta(parent.generationMeta),
                supersededByCreativeId: id,
              } as Prisma.InputJsonValue,
            },
          });
          return {
            ok: true as const,
            creativeId: id,
            mode,
            detail: 'Rendered replacement passed QA; human review still required',
          };
        });
        committed = result.ok;
        definiteRejection = !result.ok;
        if (!result.ok)
          await db.auditLog.create({
            data: {
              action: 'creative.rework.unsatisfied',
              entityType: 'Creative',
              entityId: old.id,
              meta: { requestId, mode, reason: result.reason, attempts },
            },
          });
        return result;
      } finally {
        if (!committed && definiteRejection) await storage.delete(key);
      }
    }
    const counts: Record<string, number> = {};
    for (const attempt of attempts)
      for (const reason of attempt.reasons) counts[reason] = (counts[reason] ?? 0) + 1;
    const reason = `REWORK_UNSATISFIED: ${
      Object.entries(counts)
        .map(([why, n]) => `${n} × ${why}`)
        .join('; ') || 'no CODE candidates available'
    }`;
    await db.auditLog.create({
      data: {
        action: 'creative.rework.unsatisfied',
        entityType: 'Creative',
        entityId: old.id,
        meta: {
          requestId,
          mode,
          reason,
          attempts,
          objective: JSON.parse(JSON.stringify(objective)),
        },
      },
    });
    return { ok: false, reason };
  } finally {
    await renderer?.close();
  }
}
