/**
 * AI-assisted visual generation (Runway) with hard cost controls.
 *
 * Principles (F-series):
 * - Runway produces BACKGROUND/SCENE imagery only; typography, numbers, and
 *   branding are overlaid by the deterministic Creative Engine (F5).
 * - Budget exhaustion or provider failure falls back to CODE_RENDERED — the
 *   content factory never stops (F9/F10).
 * - Paid-generation idempotency: the provider task id is persisted BEFORE
 *   polling so a worker restart resumes instead of re-purchasing (F11).
 * - Generation cache: identical provider+model+prompt+ratio fingerprints
 *   reuse the downloaded asset; a stable concept never buys twice.
 */
import { createHash } from 'node:crypto';
import { getDb, type Prisma } from '@budgettrellis/database';
import {
  RunwayImageProvider,
  RUNWAY_MODEL_CREDITS,
  type RunwayTaskStatus,
} from '@budgettrellis/ai';
import { getStorage } from '@budgettrellis/shared';
import { buildVisualPrompt, buildVisualPromptWithScene } from '@budgettrellis/creative-engine';
import { getAiSettings } from './ai-settings';

export interface ImageBudgetState {
  allowed: boolean;
  reason?: string;
  generatedToday: number;
  spentMonthUsd: number;
  monthlyBudgetUsd: number | null;
  dailyLimit: number | null;
}

export async function checkImageBudgets(
  db: Prisma.TransactionClient = getDb(),
): Promise<ImageBudgetState> {
  const settings = await getAiSettings(db);
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [today, month] = await Promise.all([
    db.generationCost.count({
      where: { provider: 'runway', operation: 'image.generate', createdAt: { gte: dayStart } },
    }),
    db.generationCost.aggregate({
      _sum: { estimatedCostUsd: true },
      where: { provider: 'runway', operation: 'image.generate', createdAt: { gte: monthStart } },
    }),
  ]);
  const spentMonthUsd = month._sum.estimatedCostUsd ?? 0;
  if (settings.imageDailyLimit != null && today >= settings.imageDailyLimit) {
    return {
      allowed: false,
      reason: `daily image limit reached (${today}/${settings.imageDailyLimit})`,
      generatedToday: today,
      spentMonthUsd,
      monthlyBudgetUsd: settings.imageMonthlyBudgetUsd,
      dailyLimit: settings.imageDailyLimit,
    };
  }
  if (settings.imageMonthlyBudgetUsd != null && spentMonthUsd >= settings.imageMonthlyBudgetUsd) {
    return {
      allowed: false,
      reason: `monthly image budget reached ($${spentMonthUsd.toFixed(2)}/$${settings.imageMonthlyBudgetUsd})`,
      generatedToday: today,
      spentMonthUsd,
      monthlyBudgetUsd: settings.imageMonthlyBudgetUsd,
      dailyLimit: settings.imageDailyLimit,
    };
  }
  return {
    allowed: true,
    generatedToday: today,
    spentMonthUsd,
    monthlyBudgetUsd: settings.imageMonthlyBudgetUsd,
    dailyLimit: settings.imageDailyLimit,
  };
}

export function imageFingerprint(model: string, prompt: string, ratio: string): string {
  return createHash('sha256')
    .update(JSON.stringify({ model, prompt, ratio }))
    .digest('hex')
    .slice(0, 40);
}

/** Durable purchase state extends provider state with the pre-POST reservation.
 * SUBMITTING without taskId is uncertain (no repurchase); known ids resume.
 * SUCCEEDED is a cache hit only after bytes have been downloaded to storage.
 */
interface RunwayPurchaseMeta extends Record<string, unknown> {
  taskStatus?: 'SUBMITTING' | RunwayTaskStatus;
  taskId?: string;
  fingerprint?: string;
}

export interface SourceImageResult {
  status: 'generated' | 'cache-hit' | 'resumed' | 'fallback-code' | 'disabled';
  mediaAssetId?: string;
  storageKey?: string;
  reason?: string;
  taskId?: string;
  credits?: number;
  /** Deterministic scene dimensions chosen for this concept (analytics). */
  sceneMeta?: Record<string, string>;
}

/**
 * Generate (or reuse) an AI source image for a concept and ingest the bytes
 * into BudgetTrellis storage — never depending on temporary provider URLs.
 */
export async function generateSourceImage(input: {
  projectId: string;
  articleTitle: string;
  concept: { id?: string; headline: string; angle: string; visualStrategy: string };
  /** Legacy hint: never bypass a durable purchase for the same concept. */
  bypassCache?: boolean;
  /**
   * V4.1 PHOTO: use the versioned bounded photo prompt instead of the legacy
   * scene builder. Reuses the same reservation/resume/cache durability.
   */
  photoPrompt?: {
    prompt: string;
    sceneMeta: Record<string, string>;
    version: string;
    identity: string;
  };
}): Promise<SourceImageResult> {
  const db = getDb();
  const apiKey = await resolveRunwayKey();
  if (!apiKey) return { status: 'disabled', reason: 'Runway not configured' };
  const runwayConfig = await db.aiProviderConfig.findUnique({ where: { provider: 'runway' } });
  if (runwayConfig?.enabled === false) return { status: 'disabled', reason: 'Runway disabled' };
  const model = runwayConfig?.model || process.env['RUNWAY_MODEL'] || 'muse_image';
  const ratio = '1000:1500'; // canvas aspect; provider maps to the model's closest supported vertical
  // Editorial scene-diversity window: the last 16 successful Runway
  // scenes steer the deterministic picker away from repeats
  // ("woman + calculator + desk" on every finance Pin).
  const recentAssets = await db.mediaAsset.findMany({
    where: { provider: 'runway', kind: 'IMAGE' },
    select: { generationMeta: true, bytes: true },
    orderBy: { createdAt: 'desc' },
    take: 16,
  });
  const recentScenes = recentAssets
    .map((a) => (a.generationMeta as { scene?: Record<string, string> } | null)?.scene)
    .filter((s): s is Record<string, string> =>
      Boolean(s && s['environment'] && s['framing'] && s['props']),
    )
    .map((s) => ({
      environment: s['environment']!,
      framing: s['framing']!,
      props: s['props']!,
      lighting: s['lighting'] ?? '',
      composition: s['composition'] ?? '',
    }));
  // Scene dimensions are selected deterministically from the concept seed
  // (Phase 6): reproducible prompts, visible batch diversity, persisted metadata.
  const legacy = buildVisualPromptWithScene(
    {
      articleTitle: input.articleTitle,
      headline: input.concept.headline,
      angle: input.concept.angle,
      strategy: input.concept.visualStrategy,
    },
    { recentScenes },
  );
  const prompt = input.photoPrompt ? input.photoPrompt.prompt : legacy.prompt;
  const sceneMeta = input.photoPrompt ? input.photoPrompt.sceneMeta : legacy.sceneMeta;
  const fingerprint = imageFingerprint(model, prompt, ratio);
  const credits = RUNWAY_MODEL_CREDITS[model];
  if (credits == null)
    return { status: 'fallback-code', reason: 'Unknown model cost — configure a supported model' };
  const costUsd = credits * 0.01;

  // Reserve before the paid POST. A crash/timeout with no task id is an
  // uncertain purchase, never permission to buy again. Serialize global
  // budget reservations; do not hold a transaction during provider polling.
  const reservation = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('runway-purchase'))`;
    const existing = await tx.mediaAsset.findFirst({
      where: {
        projectId: input.projectId,
        provider: 'runway',
        kind: 'IMAGE',
        generationMeta: input.photoPrompt
          ? { path: ['photoIdentity'], equals: input.photoPrompt.identity }
          : input.concept.id
            ? { path: ['conceptId'], equals: input.concept.id }
            : { path: ['fingerprint'], equals: fingerprint },
      },
    });
    if (existing) return { asset: existing, fresh: false, costId: null };
    const budget = await checkImageBudgets(tx);
    if (
      !budget.allowed ||
      (budget.monthlyBudgetUsd != null && budget.spentMonthUsd + costUsd > budget.monthlyBudgetUsd)
    ) {
      return { reason: budget.reason ?? 'next image would exceed monthly budget' };
    }
    const cost = await tx.generationCost.create({
      data: {
        projectId: input.projectId,
        provider: 'runway',
        model,
        operation: 'image.generate',
        credits,
        estimatedCostUsd: costUsd,
        costSource: 'estimated',
        success: false,
      },
    });
    const asset = await tx.mediaAsset.create({
      data: {
        projectId: input.projectId,
        kind: 'IMAGE',
        provider: 'runway',
        model,
        prompt: prompt.slice(0, 1000),
        storageKey: `runway/${fingerprint}.pending`,
        mimeType: 'image/jpeg',
        generationMeta: {
          fingerprint,
          taskStatus: 'SUBMITTING',
          conceptId: input.concept.id ?? null,
          strategy: input.concept.visualStrategy,
          scene: sceneMeta,
          costId: cost.id,
          ...(input.photoPrompt
            ? {
                photoIdentity: input.photoPrompt.identity,
                photoPromptVersion: input.photoPrompt.version,
              }
            : {}),
        },
      },
    });
    return { asset, fresh: true, costId: cost.id };
  });
  if ('reason' in reservation) return { status: 'fallback-code', reason: reservation.reason };
  const asset = reservation.asset;
  let metadata = (asset.generationMeta as RunwayPurchaseMeta) ?? {};
  if (
    !reservation.fresh &&
    metadata['taskStatus'] === 'SUCCEEDED' &&
    (asset.bytes ?? 0) > 0 &&
    (await getStorage().exists(asset.storageKey))
  ) {
    return { status: 'cache-hit', mediaAssetId: asset.id, storageKey: asset.storageKey };
  }
  if (metadata['taskStatus'] === 'FAILED')
    return {
      status: 'fallback-code',
      reason: 'Previous image task failed; create a new concept to request another image',
    };
  const runway = new RunwayImageProvider(apiKey);
  let taskId = metadata.taskId;
  const resumed = !reservation.fresh;
  if (reservation.fresh) {
    try {
      const created = await runway.createTask({ prompt, ratio, model });
      taskId = created.id;
      metadata = { ...metadata, taskId, taskStatus: 'RUNNING' };
      await db.mediaAsset.update({
        where: { id: asset.id },
        data: { generationMeta: metadata as never },
      });
      await db.generationCost.update({
        where: { id: reservation.costId! },
        data: { success: true },
      });
    } catch {
      return {
        status: 'fallback-code',
        reason:
          'Image submission incomplete; reserved purchase requires review before another attempt',
      };
    }
  }
  if (!taskId)
    return {
      status: 'fallback-code',
      reason: 'Image purchase pending or uncertain; automatic repurchase blocked',
    };

  try {
    const finished = await runway.waitForTask(taskId, {
      onPoll: async (t) => {
        metadata = { ...metadata, taskStatus: t.status };
        await db.mediaAsset
          .update({
            where: { id: asset.id },
            data: { generationMeta: { ...metadata, taskStatus: t.status } as never },
          })
          .catch(() => {});
      },
    });
    const url = finished.output?.[0];
    if (!url) return { status: 'fallback-code', reason: 'runway returned no output url' };
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error('Image download failed');
    const bytes = Buffer.from(await response.arrayBuffer());
    const storageKey = `runway/${String(metadata['fingerprint'])}.jpg`;
    await getStorage().put(storageKey, bytes, 'image/jpeg');
    await db.mediaAsset.update({
      where: { id: asset.id },
      data: {
        storageKey,
        url: `/media/${storageKey}`,
        bytes: bytes.byteLength,
        generationMeta: {
          ...metadata,
          taskStatus: 'SUCCEEDED',
          completedAt: new Date().toISOString(),
        } as never,
      },
    });
    return {
      status: resumed ? 'resumed' : 'generated',
      mediaAssetId: asset.id,
      storageKey,
      taskId,
      credits,
      sceneMeta,
    };
  } catch (error) {
    await db.mediaAsset
      .update({
        where: { id: asset.id },
        data: {
          generationMeta: {
            ...metadata,
            failure: error instanceof Error ? error.message.slice(0, 200) : 'unknown',
          } as never,
        },
      })
      .catch(() => {});
    return {
      status: 'fallback-code',
      reason: error instanceof Error ? error.message : 'runway task failed',
      taskId,
    };
  }
}

export { buildVisualPrompt };

/** Runway credential: encrypted AiProviderConfig store first, env fallback. */
export async function resolveRunwayKey(): Promise<string | undefined> {
  const db = getDb();
  const row = await db.aiProviderConfig.findUnique({ where: { provider: 'runway' } });
  if (row?.apiKeyEnc) {
    try {
      const { decryptSecret } = await import('@budgettrellis/ai');
      return decryptSecret(row.apiKeyEnc);
    } catch {
      // fall through to env
    }
  }
  const env = process.env['RUNWAY_API_KEY'];
  return env && env.length > 0 ? env : undefined;
}

export interface RunwayAdminStatus {
  configured: boolean;
  source: 'db' | 'env' | 'none';
  enabled: boolean;
  model: string;
  balance: number | null;
}

export async function runwayStatus(): Promise<RunwayAdminStatus> {
  const db = getDb();
  const row = await db.aiProviderConfig.findUnique({ where: { provider: 'runway' } });
  const apiKey = await resolveRunwayKey();
  const source = row?.apiKeyEnc ? 'db' : apiKey ? 'env' : 'none';
  const enabled = row?.enabled ?? true;
  if (!apiKey || !enabled)
    return {
      configured: Boolean(apiKey),
      source,
      enabled,
      model: row?.model || process.env['RUNWAY_MODEL'] || 'gen4_image_turbo',
      balance: null,
    };
  const runway = new RunwayImageProvider(apiKey);
  return {
    configured: true,
    source,
    enabled,
    model: row?.model || process.env['RUNWAY_MODEL'] || 'gen4_image_turbo',
    balance: await runway.creditBalance(),
  };
}

// keep settings referenced (aiAssistedPercent is used by callers)
export { getAiSettings };

// ---------------------------------------------------------------------------
// Composition: marketing concept -> final 1000x1500 Pin (F14)
// ---------------------------------------------------------------------------

import {
  creativeHash,
  type CreativeFamilyId,
  type CreativeSpec,
} from '@budgettrellis/creative-engine';
import { composeSpecFromFacts, factSheetFor, mechanismFor } from './creative-guard';
import { HISTORY_STATUSES } from './creative-state';

/** Visual strategy -> deterministic template pairing (code path). */
const CODE_TEMPLATE_BY_STRATEGY: Record<string, { family: CreativeFamilyId; layout: string }> = {
  CODE_BIG_NUMBER: { family: 'NUMBER_HOOK', layout: 'giant-number' },
  CODE_COMPARISON: { family: 'COMPARISON', layout: 'balance' },
  CODE_CHECKLIST: { family: 'CHECKLIST', layout: 'checkbox-card' },
  CODE_CHART: { family: 'INFOGRAPHIC', layout: 'milestone-bars' },
  CODE_STEP_PLAN: { family: 'STEP_BY_STEP', layout: 'numbered-path' },
  CODE_HEADLINE: { family: 'MINIMAL_TYPOGRAPHY', layout: 'centered' },
};

const RUNWAY_TEMPLATE_BY_STRATEGY: Record<string, { family: CreativeFamilyId; layout: string }> = {
  RUNWAY_LIFESTYLE: { family: 'EDITORIAL', layout: 'photo-cover' },
  RUNWAY_EDITORIAL: { family: 'EDITORIAL', layout: 'photo-split' },
  RUNWAY_OBJECT_SCENE: { family: 'ILLUSTRATION', layout: 'photo-scene' },
};

export interface ComposeResult {
  status: 'ai-assisted' | 'code-rendered';
  creativeSpec: CreativeSpec;
  reason?: string;
}

/**
 * Canonical visualStrategy -> V2 composition variant (shared by composition
 * and selection so candidates can be archetype-checked BEFORE any render).
 */
export function variantForStrategy(strategy: string, angleHeadline: string): string {
  return strategy === 'CODE_BIG_NUMBER'
    ? 'hero-timeline'
    : strategy === 'CODE_COMPARISON'
      ? 'cadence-table'
      : strategy === 'CODE_CHECKLIST'
        ? 'utility-checklist'
        : strategy === 'CODE_CHART' || strategy === 'CODE_STEP_PLAN'
          ? 'challenge-card'
          : /paycheck|biweekly/i.test(angleHeadline)
            ? 'paycheck-hero'
            : 'hero-timeline';
}

/**
 * Compose the final Pin for a marketing concept. RUNWAY_* strategies attempt
 * an AI source image (budget-gated, cached, idempotent) and overlay
 * deterministic typography; every failure path lands on a fact-sheet-driven
 * CODE composition (never the old placeholder data).
 */
export async function composeConceptCreative(input: {
  articleId: string;
  concept: {
    id: string;
    headline: string;
    subheadline: string;
    angle: string;
    visualStrategy: string;
    hookType: string;
  };
  articleTitle: string;
  article?: { title: string; slug: string; content: unknown; excerpt: string };
}): Promise<ComposeResult> {
  const db = getDb();
  const settings = await getAiSettings();
  const strategy = input.concept.visualStrategy;
  const wantsAi = strategy.startsWith('RUNWAY_');
  const article =
    input.article ??
    (await db.article.findUnique({
      where: { id: input.articleId },
      select: { title: true, slug: true, content: true, excerpt: true },
    }));
  const facts = article ? factSheetFor(article) : null;

  if (wantsAi && settings.aiAssistedPercent > 0 && article) {
    const image = await generateSourceImage({
      projectId: (
        await db.article.findUniqueOrThrow({
          where: { id: input.articleId },
          select: { projectId: true },
        })
      ).projectId,
      articleTitle: input.articleTitle,
      concept: {
        id: input.concept.id,
        headline: input.concept.headline,
        angle: input.concept.angle,
        visualStrategy: strategy,
      },
    });
    if (
      (image.status === 'generated' ||
        image.status === 'cache-hit' ||
        image.status === 'resumed') &&
      image.mediaAssetId
    ) {
      const bytes = await getStorage().get(image.storageKey!);
      const dataUri = `data:image/jpeg;base64,${bytes.toString('base64')}`;
      const template =
        RUNWAY_TEMPLATE_BY_STRATEGY[strategy] ?? RUNWAY_TEMPLATE_BY_STRATEGY['RUNWAY_LIFESTYLE']!;
      return {
        status: 'ai-assisted',
        reason: image.status,
        creativeSpec: {
          family: template.family,
          templateKey: `${template.family.toLowerCase()}.${template.layout}`,
          layout: template.layout,
          hookType: (input.concept.hookType || 'NUMBER') as never,
          headline: input.concept.headline,
          subtitle: input.concept.subheadline,
          cta: 'Read the plan',
          palette: 'sage',
          data: {
            badge: 'SAVE THIS',
            caption: input.concept.subheadline,
            backgroundImage: dataUri,
            visualStrategy: strategy,
            visualMode: 'RUNWAY',
            density: 'LOW',
            scrollStopMechanism: mechanismFor(input.concept.hookType, template.layout),
            sceneMeta: image.sceneMeta,
          },
        },
      };
    }
    // Budget exhaustion / provider failure -> deterministic code path (F9/F10)
  }

  // V2 deterministic path: rich fact-sheet-driven composition. The variant is
  // chosen from the concept's strategy/hook so each concept gets the format
  // that fits its scroll-stop mechanism.
  const variant = variantForStrategy(strategy, `${input.concept.angle} ${input.concept.headline}`);
  if (!article) {
    const template =
      CODE_TEMPLATE_BY_STRATEGY[strategy] ?? CODE_TEMPLATE_BY_STRATEGY['CODE_HEADLINE']!;
    return {
      status: 'code-rendered',
      reason: 'article unavailable — minimal composition',
      creativeSpec: {
        family: template.family,
        templateKey: `${template.family.toLowerCase()}.${template.layout}`,
        layout: template.layout,
        hookType: (input.concept.hookType || 'NUMBER') as never,
        headline: input.concept.headline,
        subtitle: input.concept.subheadline,
        cta: 'Read the plan',
        palette: 'sage',
        data: {
          badge: 'SAVE THIS',
          caption: input.concept.subheadline,
          visualStrategy: strategy,
          visualMode: 'CODE' as const,
        },
      },
    };
  }
  const spec = composeSpecFromFacts(article, facts, {
    variant,
    hookType: input.concept.hookType,
    visualStrategy: strategy,
  });
  // Keep the concept's voice for the headline when it is specific enough.
  if (input.concept.headline.length >= 12 && input.concept.headline.length <= 70)
    spec.headline = input.concept.headline;
  if (input.concept.subheadline) spec.subtitle = input.concept.subheadline;
  spec.data = { ...spec.data, scrollStopMechanism: mechanismFor(spec.hookType, spec.templateKey) };
  return {
    status: 'code-rendered',
    reason: wantsAi ? 'ai-assisted unavailable — code fallback' : undefined,
    creativeSpec: spec,
  };
}

export { creativeHash };

/**
 * Worker entry: compose + persist a Creative for an APPROVED concept, then
 * hand off to RENDER_CREATIVE (existing Playwright path) for the final PNG.
 */
export async function composeConceptCreativeJob(
  articleId: string,
  conceptId: string,
): Promise<{ creativeId: string; mode: string }> {
  const db = getDb();
  const concept = await db.creativeConcept.findUnique({ where: { id: conceptId } });
  if (!concept) throw new Error(`concept ${conceptId} not found`);
  const article = await db.article.findUniqueOrThrow({ where: { id: articleId } });

  const composed = await composeConceptCreative({
    articleId,
    concept: {
      id: concept.id,
      headline: concept.headline,
      subheadline: concept.subheadline,
      angle: concept.angle,
      visualStrategy: concept.visualStrategy,
      hookType: concept.hookType,
    },
    articleTitle: article.title,
  });

  const spec = composed.creativeSpec;
  const hash = creativeHash(spec as never);
  const existing = await db.creative.findFirst({
    where: {
      projectId: article.projectId,
      contentHash: hash,
      // Deduplicate against live work only: a rejected tombstone with the
      // same canonical hash must not be resurrected as a new concept.
      status: { notIn: [...HISTORY_STATUSES] },
    },
  });
  if (existing) {
    await db.creative.update({ where: { id: existing.id }, data: { conceptId: concept.id } });
    return { creativeId: existing.id, mode: `deduplicated (${composed.status})` };
  }
  const creative = await db.creative.create({
    data: {
      projectId: article.projectId,
      articleId,
      conceptId: concept.id,
      templateKey: spec.templateKey,
      family: spec.family,
      hookType: spec.hookType,
      layout: spec.layout,
      headline: spec.headline,
      subtitle: spec.subtitle,
      cta: spec.cta,
      data: JSON.parse(JSON.stringify(spec.data)),
      contentHash: hash,
      status: 'CONCEPT',
      generationMeta: {
        source: 'growth-engine',
        visualStrategy: spec.data.visualStrategy,
        mode: composed.status,
        reason: composed.reason ?? null,
      } as never,
    },
  });
  const { enqueue } = await import('@budgettrellis/queue');
  await enqueue({ type: 'RENDER_CREATIVE', payload: { creativeId: creative.id } });
  return { creativeId: creative.id, mode: composed.status };
}
