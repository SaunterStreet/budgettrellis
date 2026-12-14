import { noV4Progress, type V4ProgressCallback } from './jobs';
import { createHash } from 'node:crypto';
import { getDb, Prisma } from '@budgettrellis/database';
import {
  creativeHash,
  validateCreativeSemanticReadiness,
  semanticSummary,
  validateCreativeSpecMath,
  PlaywrightRenderer,
  goldenFamily,
} from '@budgettrellis/creative-engine';
import { getStorage } from '@budgettrellis/shared';
import { specFromRow, factSheetFor } from '../creative-state';
import { buildBatchContext, reworkConstraintPlan } from '../creative-repair';
import {
  directionSchema,
  criticSchemaV2,
  CRITIC_VERSION,
  criticVerdict,
  REPAIR_MAPPING,
  factDictionary,
  fingerprint,
} from './contracts';
import { directorRequest, criticRequest } from './prompts';
import { v4ShadowContext, validateDirectorProposal } from './planning';
import { creativeAiRequest } from './requests';
import { getV4Policy } from './settings';

export async function directV4Article(articleId: string, requestScope?: string) {
  const policy = await getV4Policy();
  const context = await v4ShadowContext(articleId);
  if (!policy.director)
    return { source: 'DETERMINISTIC_FALLBACK' as const, reason: 'DIRECTOR_DISABLED', context };
  const article = await getDb().article.findUniqueOrThrow({
    where: { id: articleId },
    select: { projectId: true, title: true, content: true },
  });
  if (
    fingerprint({ id: articleId, title: article.title, content: article.content }) !==
    context.articleIdentity
  )
    return { source: 'DETERMINISTIC_FALLBACK' as const, reason: 'DIRECTOR_CONTEXT_STALE', context };
  const result = await creativeAiRequest({
    projectId: article.projectId,
    scope: `director:${articleId}:${requestScope ?? context.batch.identity}`,
    task: 'CREATIVE_DIRECTION',
    context,
    request: directorRequest(context, policy.directionsPerBatch),
    policy,
    validate: (v) =>
      validateDirectorProposal(
        v,
        {
          facts: context.facts,
          archetypes: context.capabilities.archetypes,
          photoAllowed: context.capabilities.photo,
          recipes: context.capabilities.recipes,
        },
        article,
      ),
  });
  return result.ok
    ? {
        source: 'AI_DIRECTOR' as const,
        context,
        directions: result.data.directions,
        rejectedDirections: result.data.rejected,
        requestId: result.requestId,
        cacheHit: result.cacheHit,
        meta: result.meta,
      }
    : { source: 'DETERMINISTIC_FALLBACK' as const, context, reason: result.reason };
}
/** Evaluate an owned ephemeral CODE PNG before lineage commit. No creative rows,
 * no storage write, no locks, and the same routing/cache/accounting as ordinary Critic. */
export async function evaluateV4CandidateImage(input: {
  projectId: string;
  rootId: string;
  article: { title: string; content: unknown };
  spec: import('@budgettrellis/creative-engine').CreativeSpec;
  facts: import('@budgettrellis/creative-engine').CreativeFactSheet | null;
  direction: import('./contracts').CreativeDirection;
  bytes: Buffer;
  hardQa: { math: boolean; render: boolean; distinct: boolean };
}) {
  const { spec, facts, direction, bytes, hardQa } = input;
  const policy = await getV4Policy();
  const semantic = validateCreativeSemanticReadiness(spec, facts, direction);
  if (!policy.critic || semantic.status === 'BLOCKED' || !Object.values(hardQa).every(Boolean))
    return {
      state: 'AI_VISUAL_QA_UNAVAILABLE' as const,
      reason: 'REPAIR_CRITIC_OR_HARD_GATE_UNAVAILABLE',
    };
  const assetHash = createHash('sha256').update(bytes).digest('hex');
  const renderer = new PlaywrightRenderer();
  let review: Buffer;
  try {
    review = await renderer.reviewImage(bytes);
  } finally {
    await renderer.close();
  }
  const intent = {
    creativeIntent: direction.creativeIntent,
    hookType: direction.hookType,
    supportingFactIds: direction.supportingFactIds,
  };
  const request = criticRequest({
    semantics: semanticSummary(semantic),
    intent,
    facts: factDictionary(facts),
    recipeId: spec.templateKey,
    family: goldenFamily(spec.templateKey) ?? spec.family,
    hardQa,
  });
  request.images = [{ mimeType: 'image/jpeg', bytes: review }];
  const context = {
    assetHash,
    semanticIdentity: semantic.identity,
    intent,
    recipeId: spec.templateKey,
    article: fingerprint({ title: input.article.title, content: input.article.content }),
  };
  const result = await creativeAiRequest({
    projectId: input.projectId,
    scope: `critic:${input.rootId}`,
    task: 'CREATIVE_VISUAL_QA',
    context,
    request,
    policy,
    validate: (v) => criticSchemaV2.parse(v),
  });
  const critic = result.ok
    ? {
        state: criticVerdict(result.data),
        result: result.data,
        requestId: result.requestId,
        cacheHit: result.cacheHit,
        meta: result.meta,
        assetHash,
        rubricVersion: request.promptVersion,
      }
    : {
        state: 'AI_VISUAL_QA_UNAVAILABLE',
        reason: result.reason,
        requestId: result.requestId,
        assetHash,
      };
  return critic;
}

/** Critic is separate from rendering; any error preserves the owned PNG and lifecycle. */
export async function critiqueV4Creative(creativeId: string) {
  const db = getDb(),
    policy = await getV4Policy();
  if (!policy.critic) return { state: 'AI_VISUAL_QA_UNAVAILABLE', reason: 'CRITIC_DISABLED' };
  const row = await db.creative.findUniqueOrThrow({
    where: { id: creativeId },
    include: { article: true, mediaAsset: true },
  });
  if (!row.article || !row.mediaAsset || row.status !== 'RENDERED')
    return { state: 'AI_VISUAL_QA_UNAVAILABLE', reason: 'NOT_RENDERED' };
  const meta = (row.generationMeta ?? {}) as Record<string, unknown>;
  const parsedDirection = directionSchema.safeParse(meta['direction']);
  const direction = parsedDirection.success ? parsedDirection.data : undefined;
  if (!direction) return { state: 'AI_VISUAL_QA_UNAVAILABLE', reason: 'MISSING_INTENT' };
  const spec = specFromRow(row),
    specHash = creativeHash(spec);
  const rows = await db.creative.findMany({
    where: { articleId: row.article.id },
    orderBy: { createdAt: 'asc' },
  });
  const batch = buildBatchContext(rows, row.article.id);
  if (!batch.active.some((c) => c.id === row.id))
    return { state: 'STALE_STATE', reason: 'NOT_CURRENT_BATCH' };
  const facts = factSheetFor(row.article);
  const hardQa = {
    math: validateCreativeSpecMath(spec, facts).status === 'PASS',
    render:
      (meta['renderQa'] as { passed?: boolean; specHash?: string })?.passed === true &&
      (meta['renderQa'] as { specHash?: string })?.specHash === specHash,
    distinct: batch.qa.passed,
  };
  if (!hardQa.math || !hardQa.render || !hardQa.distinct)
    return { state: 'TECHNICALLY_BLOCKED', reason: 'DETERMINISTIC_GATE' };
  const semantic = validateCreativeSemanticReadiness(spec, facts, direction);
  if (semantic.status === 'BLOCKED')
    return {
      state: 'SEMANTIC_FIDELITY_BLOCKED',
      reason: semantic.issues.map((i) => i.message).join('; '),
    };
  const storage = getStorage();
  // Storage reference is resolved only here; no admin screenshot/URL can enter.
  const bytes = await storage.get(row.mediaAsset.storageKey);
  const critic = await evaluateV4CandidateImage({
    projectId: row.projectId,
    rootId: String(meta['creativeRootId'] ?? meta['parentCreativeId'] ?? row.id),
    article: row.article,
    spec,
    facts,
    direction,
    bytes,
    hardQa,
  });
  // Only fresh metadata attachment under a short row lock. No acceptance/status change.
  const attached = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`creative-batch:${row.article!.id}`}))`;
    await tx.$queryRaw`SELECT id FROM "Article" WHERE id=${row.article!.id} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Creative" WHERE "articleId"=${row.article!.id} ORDER BY id FOR UPDATE`;
    const currentRows = await tx.creative.findMany({
      where: { articleId: row.article!.id },
      orderBy: { createdAt: 'asc' },
    });
    if (buildBatchContext(currentRows, row.article!.id).identity !== batch.identity) return false;
    const currentArticle = await tx.article.findUniqueOrThrow({ where: { id: row.article!.id } });
    if (
      fingerprint({ title: currentArticle.title, content: currentArticle.content }) !==
      fingerprint({ title: row.article!.title, content: row.article!.content })
    )
      return false;
    const fresh = await tx.creative.findUniqueOrThrow({ where: { id: creativeId } });
    if (
      fresh.status !== 'RENDERED' ||
      fresh.mediaAssetId !== row.mediaAssetId ||
      creativeHash(specFromRow(fresh)) !== specHash
    )
      return false;
    await tx.creative.update({
      where: { id: creativeId },
      data: {
        generationMeta: {
          ...((fresh.generationMeta ?? {}) as Prisma.JsonObject),
          visualCritic: JSON.parse(JSON.stringify(critic)),
        },
      },
    });
    return true;
  });
  // Mapping exposes a V3.1 plan only. It cannot execute an unconstrained action.
  const mode =
    'result' in critic && critic.result?.problems[0]
      ? REPAIR_MAPPING[critic.result.problems[0]]
      : undefined;
  const repair = mode ? reworkConstraintPlan(batch, row.id, mode) : null;
  return { state: attached ? critic.state : 'STALE_STATE', repair, requiresHumanReview: true };
}

/** One bounded advisory repair through V3.1; no new acceptance engine. */
export async function runV4CriticJob(
  creativeId: string,
  progress: V4ProgressCallback = noV4Progress,
) {
  await progress('CRITIQUING');
  const first = await critiqueV4Creative(creativeId);
  if (first.state !== 'REPAIR_RECOMMENDED' || !('repair' in first) || !first.repair) return first;
  const policy = await getV4Policy();
  if (!policy.maxRepairPasses) return first;
  const db = getDb(),
    parent = await db.creative.findUniqueOrThrow({ where: { id: creativeId } });
  const meta = (parent.generationMeta ?? {}) as Record<string, unknown>;
  const repairs = Number(meta['repairCount'] ?? 0);
  if (repairs >= policy.maxRepairPasses) return { ...first, state: 'CRITIC_REPAIR_EXHAUSTED' };
  const { executeConstrainedRework } = await import('../creative-rework');
  const requestId = fingerprint({
    creativeId,
    asset: parent.mediaAssetId,
    mode: first.repair.mode,
    rubric: CRITIC_VERSION,
  });
  const previousRepair = meta['aiRepair'] as
    { requestId?: string; state?: string; reason?: string } | undefined;
  if (previousRepair?.requestId === requestId && previousRepair.state === 'CRITIC_REPAIR_EXHAUSTED')
    return { ...first, state: 'CRITIC_REPAIR_EXHAUSTED', reason: previousRepair.reason };
  await progress('REPAIRING');
  const result = await executeConstrainedRework(
    creativeId,
    first.repair.mode,
    requestId,
    undefined,
    { maxPasses: policy.maxRepairPasses },
  );
  if (!result.ok || !result.creativeId) {
    // Preserve an auditable failure on the still-active parent. Optimistic write
    // cannot overwrite concurrent rejection, render, or another critic result.
    await db.creative.updateMany({
      where: {
        id: parent.id,
        status: 'RENDERED',
        updatedAt: parent.updatedAt,
        mediaAssetId: parent.mediaAssetId,
      },
      data: {
        generationMeta: {
          ...(parent.generationMeta as Prisma.JsonObject),
          aiRepair: {
            requestId,
            state: 'CRITIC_REPAIR_EXHAUSTED',
            reason: result.reason ?? 'No accepted successor',
          },
        },
      },
    });
    return { ...first, state: 'CRITIC_REPAIR_EXHAUSTED', reason: result.reason };
  }
  // Targeted repairs already completed their one confirmation before lineage commit.
  // Do not enqueue/pay again for the same accepted PNG. Legacy non-targeted work
  // retains its separate follow-up path.
  const accepted = await db.creative.findUniqueOrThrow({ where: { id: result.creativeId } });
  const confirmed = ((accepted.generationMeta ?? {}) as { visualCritic?: { result?: unknown } })
    .visualCritic?.result;
  return {
    state: confirmed ? 'READY_FOR_HUMAN_REVIEW' : 'CRITIC_REPAIR_PENDING',
    creativeId: result.creativeId,
    requiresHumanReview: true,
  };
}
