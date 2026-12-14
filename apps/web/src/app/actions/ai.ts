'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  AI_TASKS,
  createDeepSeekProvider,
  createZaiProvider,
  GeminiTextProvider,
  type AiTask,
} from '@budgettrellis/ai';
import { getDb } from '@budgettrellis/database';
import { requireAdmin } from '@/lib/auth';
import {
  PROVIDER_IDS,
  listProviderConfigs,
  saveProviderKey,
  clearProviderKey,
  updateProviderConfig,
  setRouting,
  updateAiSettings,
  resolveApiKey,
  type ProviderId,
} from '@budgettrellis/services';
import { resolveRunwayKey } from '@budgettrellis/services';

export async function saveProviderKeyAction(formData: FormData): Promise<{ error?: string }> {
  await requireAdmin();
  const parsed = z
    .enum([...PROVIDER_IDS, 'runway'])
    .catch('gemini' as never)
    .parse(formData.get('provider'));
  const provider: (typeof PROVIDER_IDS)[number] | 'runway' = parsed;
  const apiKey = String(formData.get('apiKey') ?? '').trim();
  const model = String(formData.get('model') ?? '').trim() || undefined;
  if (apiKey.length < 8) return { error: 'API key looks too short.' };
  try {
    await saveProviderKey({ provider, apiKey, model });
    if (model) await updateProviderConfig(provider, { model });
  } catch {
    return {
      error:
        'Could not encrypt/store the key — is CREDENTIAL_ENCRYPTION_KEY configured on the server?',
    };
  }
  revalidatePath('/admin/settings');
  return {};
}

export async function clearProviderKeyAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const provider = String(formData.get('provider'));
  if (!([...PROVIDER_IDS, 'runway'] as string[]).includes(provider)) return;
  await clearProviderKey(provider as (typeof PROVIDER_IDS)[number] | 'runway');
  revalidatePath('/admin/settings');
}

export async function updateProviderConfigAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const provider = String(formData.get('provider'));
  const model = String(formData.get('model') ?? '').trim();
  const enabled = formData.get('enabled') === 'on';
  await updateProviderConfig(provider as (typeof PROVIDER_IDS)[number] | 'runway', {
    model: model || undefined,
    enabled,
  });
  revalidatePath('/admin/settings');
}

export async function setRoutingAction(formData: FormData): Promise<{ error?: string }> {
  await requireAdmin();
  const task = String(formData.get('task')) as AiTask;
  if (!(AI_TASKS as readonly string[]).includes(task)) return { error: 'Unknown task.' };
  const primary = String(formData.get('primary')) as ProviderId;
  const fallbacks = ['f1', 'f2', 'f3']
    .map((k) => String(formData.get(k) ?? ''))
    .filter((v): v is ProviderId => (PROVIDER_IDS as readonly string[]).includes(v) && v !== '');
  if (!(PROVIDER_IDS as readonly string[]).includes(primary)) return { error: 'Unknown provider.' };
  const model = formData.has('model') ? String(formData.get('model') ?? '').trim() : undefined;
  if (model && !/^[a-zA-Z0-9._-]{1,80}$/.test(model)) return { error: 'Invalid model identifier.' };
  try {
    await setRouting(task, primary, fallbacks, model);
  } catch {
    return { error: 'Route not saved: verify provider/model image capability.' };
  }
  revalidatePath('/admin/settings');
  return {};
}

export async function updateBudgetsAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const num = (v: FormDataEntryValue | null) => {
    const s = String(v ?? '').trim();
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };
  await updateAiSettings({
    dailyTextBudgetUsd: num(formData.get('dailyTextBudgetUsd')),
    monthlyTextBudgetUsd: num(formData.get('monthlyTextBudgetUsd')),
    perTaskMaxUsd: num(formData.get('perTaskMaxUsd')),
    imageDailyLimit:
      num(formData.get('imageDailyLimit')) === null
        ? null
        : Math.floor(num(formData.get('imageDailyLimit'))!),
    imageMonthlyBudgetUsd: num(formData.get('imageMonthlyBudgetUsd')),
    aiAssistedPercent: Math.max(
      0,
      Math.min(100, Math.floor(num(formData.get('aiAssistedPercent')) ?? 20)),
    ),
  });
  revalidatePath('/admin/settings');
}

/**
 * Manual, tiny connectivity test (A9). Warned in the UI that paid providers
 * may incur a small cost. Records a GenerationCost row for accounting.
 */
export async function testProviderAction(
  formData: FormData,
): Promise<{ ok?: boolean; result?: string; error?: string }> {
  await requireAdmin();
  const provider = String(formData.get('provider'));
  if (provider === 'runway') {
    const key = await resolveRunwayKey();
    if (!key) return { error: 'Runway not configured.' };
    const { RunwayImageProvider } = await import('@budgettrellis/ai');
    const runway = new RunwayImageProvider(key);
    const balance = await runway.creditBalance();
    return {
      ok: true,
      result:
        balance != null
          ? `Runway reachable — credit balance ${balance}`
          : 'Runway reachable (balance unavailable)',
    };
  }
  const key = await resolveApiKey(provider as ProviderId);
  if (!key) return { error: 'Provider not configured.' };
  const started = Date.now();
  try {
    const configs = await listProviderConfigs();
    const model = configs.find((c) => c.provider === provider)?.model ?? '';
    const impl =
      provider === 'deepseek'
        ? createDeepSeekProvider(key, model)
        : provider === 'zai'
          ? createZaiProvider(key, model)
          : new GeminiTextProvider(key, model);
    const result = await impl.generateText({
      task: `diagnostic.${provider}.connectivity`,
      promptVersion: 'connectivity-v1',
      prompt: 'Return exactly the word OK.',
      temperature: 0,
      maxOutputTokens: 512,
      thinkingBudget: 0,
    });
    const db = getDb();
    const proj = await db.project.findFirstOrThrow();
    await db.generationCost.create({
      data: {
        projectId: proj.id,
        provider: result.meta.provider,
        model: result.meta.model,
        operation: `diagnostic.${provider}.connectivity`,
        inputTokens: result.meta.inputTokens ?? 0,
        outputTokens: result.meta.outputTokens ?? 0,
        estimatedCostUsd: result.meta.estimatedCostUsd ?? null,
        tokenUsageSource: result.meta.tokenUsageSource ?? 'estimated',
        latencyMs: result.meta.latencyMs ?? Date.now() - started,
        success: true,
      },
    });
    revalidatePath('/admin/costs');
    return {
      ok: true,
      result: `${result.data.trim().slice(0, 20)} (${result.meta.inputTokens ?? '?'}→${result.meta.outputTokens ?? '?'} tokens, ${result.meta.latencyMs ?? Date.now() - started}ms${result.meta.estimatedCostUsd != null ? `, est $${result.meta.estimatedCostUsd.toFixed(6)}` : ''})`,
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message.slice(0, 200) : 'test failed' };
  }
}
