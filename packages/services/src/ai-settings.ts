/**
 * AI Control Plane services: provider configuration (encrypted credentials
 * with env fallback), task routing, budgets, and DB-backed circuit state.
 */
import {
  AI_TASKS,
  modelSupportsImages,
  circuitAfterFailure,
  circuitDecision,
  CostRecorder,
  CircuitStore,
  CircuitSnapshot,
  RoutedTextProvider,
  physicalAttemptAccountingKey,
  type AiTask,
} from '@budgettrellis/ai';
import { GeminiTextProvider } from '@budgettrellis/ai';
import { createDeepSeekProvider } from '@budgettrellis/ai';
import { createZaiProvider } from '@budgettrellis/ai';
import { getDb, Prisma } from '@budgettrellis/database';
import type { TextGenerationProvider } from '@budgettrellis/ai';

export const PROVIDER_IDS = ['deepseek', 'zai', 'gemini'] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export interface ProviderRuntimeConfig {
  provider: ProviderId;
  configured: boolean;
  /** Where the credential came from: encrypted DB store or env fallback. */
  source: 'db' | 'env' | 'none';
  model: string;
  enabled: boolean;
  settings: Record<string, unknown>;
  keyHint: string;
}

/** Env fallback keys — the migration path until operators move to Admin. */
const ENV_KEYS: Record<ProviderId, string | undefined> = {
  deepseek: process.env['DEEPSEEK_API_KEY'],
  zai: process.env['ZAI_API_KEY'],
  gemini: process.env['GEMINI_API_KEY'],
};

const DEFAULT_MODELS: Record<ProviderId, string> = {
  deepseek: 'deepseek-flash',
  zai: 'glm-5.3',
  gemini: 'gemini-3.5-flash',
};

function envKey(provider: ProviderId): string | undefined {
  const v = ENV_KEYS[provider];
  return v && v.length > 0 ? v : undefined;
}

export async function listProviderConfigs(): Promise<ProviderRuntimeConfig[]> {
  const db = getDb();
  const rows = await db.aiProviderConfig.findMany();
  const byId = new Map(rows.map((r) => [r.provider, r]));
  return PROVIDER_IDS.map((provider) => {
    const row = byId.get(provider);
    const dbConfigured = Boolean(row?.apiKeyEnc);
    const envConfigured = Boolean(envKey(provider));
    const model = row?.model || DEFAULT_MODELS[provider];
    return {
      provider,
      configured: dbConfigured || envConfigured,
      source: dbConfigured ? ('db' as const) : envConfigured ? ('env' as const) : ('none' as const),
      model,
      enabled: row?.enabled ?? true,
      settings: (row?.settings as Record<string, unknown>) ?? {},
      keyHint: row?.keyHint ?? '',
    };
  });
}

export interface SaveProviderKeyInput {
  provider: ProviderId | 'runway';
  apiKey: string;
  model?: string;
}

export async function saveProviderKey(input: SaveProviderKeyInput): Promise<void> {
  const { encryptSecret, keyHint } = await import('@budgettrellis/ai');
  const db = getDb();
  await db.aiProviderConfig.upsert({
    where: { provider: input.provider },
    update: {
      apiKeyEnc: encryptSecret(input.apiKey),
      keyHint: keyHint(input.apiKey),
      updatedAt: new Date(),
    },
    create: {
      provider: input.provider,
      apiKeyEnc: encryptSecret(input.apiKey),
      keyHint: keyHint(input.apiKey),
      model:
        input.model ??
        (input.provider === 'runway' ? 'muse_image' : DEFAULT_MODELS[input.provider]),
    },
  });
}

export async function clearProviderKey(provider: ProviderId | 'runway'): Promise<void> {
  const db = getDb();
  await db.aiProviderConfig.updateMany({
    where: { provider },
    data: { apiKeyEnc: null, keyHint: '' },
  });
}

export async function updateProviderConfig(
  provider: ProviderId | 'runway',
  data: { model?: string; enabled?: boolean; settings?: Record<string, unknown> },
): Promise<void> {
  const db = getDb();
  const update: Record<string, unknown> = { updatedAt: new Date() };
  if (data.model !== undefined) update.model = data.model;
  if (data.enabled !== undefined) update.enabled = data.enabled;
  if (data.settings !== undefined) update.settings = JSON.parse(JSON.stringify(data.settings));
  const existing = await db.aiProviderConfig.findUnique({ where: { provider } });
  if (existing) {
    await db.aiProviderConfig.update({
      where: { provider },
      data: update as Prisma.AiProviderConfigUpdateInput,
    });
  } else {
    await db.aiProviderConfig.create({
      data: {
        provider,
        model: data.model ?? (provider === 'runway' ? 'muse_image' : DEFAULT_MODELS[provider]),
        enabled: data.enabled ?? true,
        settings: JSON.parse(JSON.stringify(data.settings ?? {})),
      },
    });
  }
}

/** Resolve the plaintext API key for a provider (DB store wins; env fallback). */
export async function resolveApiKey(provider: ProviderId): Promise<string | undefined> {
  const db = getDb();
  const row = await db.aiProviderConfig.findUnique({ where: { provider } });
  if (row?.apiKeyEnc) {
    try {
      const { decryptSecret } = await import('@budgettrellis/ai');
      return decryptSecret(row.apiKeyEnc);
    } catch {
      // Master key missing/rotated: fall through to env rather than crash.
      return envKey(provider);
    }
  }
  return envKey(provider);
}

export async function buildProvider(
  provider: ProviderId,
  modelOverride?: string,
): Promise<{ label: string; provider: TextGenerationProvider; model: string }> {
  const db = getDb();
  const row = await db.aiProviderConfig.findUnique({ where: { provider } });
  const apiKey = await resolveApiKey(provider);
  const model = modelOverride || row?.model || DEFAULT_MODELS[provider];
  switch (provider) {
    case 'deepseek':
      return { label: provider, provider: createDeepSeekProvider(apiKey, model), model };
    case 'zai':
      return { label: provider, provider: createZaiProvider(apiKey, model), model };
    case 'gemini': {
      const pricingTier =
        ((row?.settings as Record<string, unknown>)?.['pricingTier'] as string) ??
        process.env['GEMINI_PRICING_TIER'] ??
        'free';
      return {
        label: provider,
        provider: new GeminiTextProvider(apiKey, model, pricingTier),
        model,
      };
    }
  }
}

export interface RouteInfo {
  model?: string;
  task: AiTask;
  primary: ProviderId;
  fallbacks: ProviderId[];
}

export async function getRouting(): Promise<RouteInfo[]> {
  const db = getDb();
  const rows = await db.aiRouting.findMany();
  const byTask = new Map(rows.map((r) => [r.task, r]));
  return AI_TASKS.map((task) => {
    const row = byTask.get(task);
    const fallbacks = (row?.fallbacks as string[] | undefined) ?? [];
    return {
      task,
      model: row?.model ?? undefined,
      primary: (row?.primary as ProviderId) ?? DEFAULT_TASK_PRIMARY[task] ?? 'deepseek',
      fallbacks:
        fallbacks.filter((f): f is ProviderId => (PROVIDER_IDS as readonly string[]).includes(f))
          .length > 0
          ? fallbacks.filter((f): f is ProviderId =>
              (PROVIDER_IDS as readonly string[]).includes(f),
            )
          : (DEFAULT_TASK_FALLBACKS[task] ?? []),
    };
  });
}

/** Task-specific default primary when no routing row exists. QA repair is a
 * small targeted edit — Z.AI glm-5.3-flash is the preferred production route. */
const DEFAULT_TASK_PRIMARY: Partial<Record<AiTask, ProviderId>> = {
  QA_REPAIR: 'zai',
};

/** Bounded default fallback order (transient failures only, per RoutedTextProvider). */
const DEFAULT_TASK_FALLBACKS: Partial<Record<AiTask, ProviderId[]>> = {
  QA_REPAIR: ['deepseek'],
};

export async function setRouting(
  task: AiTask,
  primary: ProviderId,
  fallbacks: ProviderId[],
  model?: string,
): Promise<void> {
  const db = getDb();
  const clean = fallbacks.filter((f) => f !== primary).slice(0, 3);
  if (task === 'CREATIVE_VISUAL_QA') {
    const configs = await listProviderConfigs();
    for (const id of [primary, ...clean]) {
      const selected =
        id === primary && model ? model : (configs.find((c) => c.provider === id)?.model ?? '');
      if (!modelSupportsImages(id, selected))
        throw new Error('Selected route contains a model without verified image capability');
    }
  }
  await db.aiRouting.upsert({
    where: { task },
    update: {
      primary,
      ...(model !== undefined ? { model } : {}),
      fallbacks: JSON.parse(JSON.stringify(clean)),
      updatedAt: new Date(),
    },
    create: { task, primary, model, fallbacks: JSON.parse(JSON.stringify(clean)) },
  });
}

export async function getAiSettings(db: Prisma.TransactionClient = getDb()) {
  return db.aiSettings.upsert({
    where: { id: 'main' },
    update: {},
    create: { id: 'main' },
  });
}

export async function updateAiSettings(
  data: Partial<{
    dailyTextBudgetUsd: number | null;
    monthlyTextBudgetUsd: number | null;
    perTaskMaxUsd: number | null;
    imageDailyLimit: number | null;
    imageMonthlyBudgetUsd: number | null;
    aiAssistedPercent: number;
  }>,
): Promise<void> {
  const db = getDb();
  await getAiSettings();
  await db.aiSettings.update({ where: { id: 'main' }, data: data as Prisma.AiSettingsUpdateInput });
}

// ---------------------------------------------------------------------------
// Circuit store (DB-backed, survives worker restarts)
// ---------------------------------------------------------------------------

export class DbCircuitStore implements CircuitStore {
  async check(provider: string, model: string): Promise<CircuitSnapshot | null> {
    const db = getDb();
    const row = await db.providerHealth.findUnique({
      where: { provider_model: { provider, model } },
    });
    if (!row) return null;
    return {
      state: row.state as CircuitSnapshot['state'],
      consecutiveFailures: row.consecutiveFailures,
      ...(row.openedAt ? { openedAt: row.openedAt } : {}),
    };
  }

  async recordFailure(provider: string, model: string, reason: string): Promise<void> {
    const db = getDb();
    const row = await db.providerHealth.findUnique({
      where: { provider_model: { provider, model } },
    });
    const next = circuitAfterFailure(row?.consecutiveFailures ?? 0);
    await db.providerHealth.upsert({
      where: { provider_model: { provider, model } },
      update: {
        state: next.state,
        consecutiveFailures: next.consecutiveFailures,
        openedAt: next.openedAt,
        lastFailureAt: new Date(),
        lastFailureReason: reason.slice(0, 200),
        updatedAt: new Date(),
      },
      create: {
        provider,
        model,
        state: next.state,
        consecutiveFailures: next.consecutiveFailures,
        openedAt: next.openedAt,
        lastFailureAt: new Date(),
        lastFailureReason: reason.slice(0, 200),
      },
    });
  }

  async recordSuccess(provider: string, model: string): Promise<void> {
    const db = getDb();
    await db.providerHealth.upsert({
      where: { provider_model: { provider, model } },
      update: {
        state: 'CLOSED',
        consecutiveFailures: 0,
        lastSuccessAt: new Date(),
        openedAt: null,
        updatedAt: new Date(),
      },
      create: { provider, model, state: 'CLOSED', lastSuccessAt: new Date() },
    });
  }
}

/** Is a provider/model currently barred by its circuit? For admin display. */
export async function circuitStates() {
  const db = getDb();
  const rows = await db.providerHealth.findMany({
    orderBy: [{ provider: 'asc' }, { model: 'asc' }],
  });
  return rows.map((r) => ({
    provider: r.provider,
    model: r.model,
    state: r.state,
    consecutiveFailures: r.consecutiveFailures,
    lastSuccessAt: r.lastSuccessAt,
    lastFailureAt: r.lastFailureAt,
    lastFailureReason: r.lastFailureReason,
    effective: circuitDecision({
      state: r.state,
      consecutiveFailures: r.consecutiveFailures,
      openedAt: r.openedAt,
    }),
  }));
}

// ---------------------------------------------------------------------------
// Cost recording + budget limits
// ---------------------------------------------------------------------------

export class DbCostRecorder implements CostRecorder {
  constructor(private readonly projectId: string) {}

  async record(input: Parameters<CostRecorder['record']>[0]): Promise<void | { id: string }> {
    const db = getDb();
    const meta = input.meta;
    const data = {
      projectId: this.projectId,
      provider: input.provider,
      model: input.model,
      operation: input.task.toLowerCase(),
      promptVersion: meta?.promptVersion ?? null,
      inputTokens: meta?.inputTokens ?? 0,
      outputTokens: meta?.outputTokens ?? 0,
      estimatedCostUsd: meta?.estimatedCostUsd ?? null,
      tokenUsageSource: meta?.tokenUsageSource ?? 'estimated',
      costSource: 'estimated',
      latencyMs: input.latencyMs ?? meta?.latencyMs ?? null,
      success: input.success,
      fallbackReason: input.fallbackReason ?? null,
    };
    if (input.accountingKey !== undefined) {
      const idempotencyKey = physicalAttemptAccountingKey(
        input.accountingKey,
        input.attemptOrdinal!,
      );
      const row = await db.generationCost.upsert({
        where: { idempotencyKey },
        create: { ...data, idempotencyKey },
        update: {},
      });
      return { id: row.id };
    }
    await db.generationCost.create({ data });
  }
}

export async function checkTextBudgets(): Promise<{
  allowed: boolean;
  reason?: string;
  spentTodayUsd: number;
  spentMonthUsd: number;
}> {
  const db = getDb();
  const settings = await getAiSettings();
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [today, month] = await Promise.all([
    db.generationCost.aggregate({
      _sum: { estimatedCostUsd: true },
      where: { createdAt: { gte: dayStart } },
    }),
    db.generationCost.aggregate({
      _sum: { estimatedCostUsd: true },
      where: { createdAt: { gte: monthStart } },
    }),
  ]);
  const spentTodayUsd = today._sum.estimatedCostUsd ?? 0;
  const spentMonthUsd = month._sum.estimatedCostUsd ?? 0;
  if (settings.dailyTextBudgetUsd != null && spentTodayUsd >= settings.dailyTextBudgetUsd) {
    return {
      allowed: false,
      reason: `daily AI budget reached (${spentTodayUsd.toFixed(4)} / ${settings.dailyTextBudgetUsd})`,
      spentTodayUsd,
      spentMonthUsd,
    };
  }
  if (settings.monthlyTextBudgetUsd != null && spentMonthUsd >= settings.monthlyTextBudgetUsd) {
    return {
      allowed: false,
      reason: `monthly AI budget reached (${spentMonthUsd.toFixed(4)} / ${settings.monthlyTextBudgetUsd})`,
      spentTodayUsd,
      spentMonthUsd,
    };
  }
  return { allowed: true, spentTodayUsd, spentMonthUsd };
}

// ---------------------------------------------------------------------------
// Routed provider construction
// ---------------------------------------------------------------------------

/**
 * Build a RoutedTextProvider for a task honoring: DB routing order, provider
 * enabled flags, credential availability, and text budgets. Throws a clear
 * error when budgets are exhausted so the queue parks the job for review.
 */
export async function createRoutedProvider(
  task: AiTask,
  options: { cost?: CostRecorder; images?: boolean } = {},
): Promise<RoutedTextProvider> {
  const db = getDb();
  const project = await db.project.findFirstOrThrow();
  const budget = await checkTextBudgets();
  if (!budget.allowed) {
    throw new Error(`AI budget limit: ${budget.reason}`);
  }
  const routing = (await getRouting()).find((r) => r.task === task) ?? {
    task,
    primary: 'deepseek' as ProviderId,
    model: undefined,
    fallbacks: ['zai' as ProviderId, 'gemini' as ProviderId],
  };
  const order: ProviderId[] = [routing.primary, ...routing.fallbacks];
  const candidates: { label: string; provider: TextGenerationProvider; model: string }[] = [];
  const configs = new Map((await listProviderConfigs()).map((c) => [c.provider, c]));
  for (const id of order) {
    const config = configs.get(id);
    if (config && config.enabled && config.configured) {
      const model = id === routing.primary ? routing.model : undefined;
      if (options.images && !modelSupportsImages(id, model || config.model))
        throw new Error('AI route model does not have verified image capability');
      candidates.push(await buildProvider(id, model));
    }
  }
  return new RoutedTextProvider(
    task,
    candidates,
    new DbCircuitStore(),
    options.cost ?? new DbCostRecorder(project.id),
  );
}
