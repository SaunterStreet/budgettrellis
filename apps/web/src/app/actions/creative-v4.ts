'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { getV4Policy, setV4Policy } from '@budgettrellis/services';
export async function saveCreativeAiSettings(form: FormData): Promise<{ error?: string }> {
  await requireAdmin();
  try {
    const current = await getV4Policy();
    await setV4Policy({
      ...current,
      grammar: form.get('grammar') === 'on',
      director: form.get('director') === 'on',
      critic: form.get('critic') === 'on',
      directionsPerBatch: Number(form.get('directionsPerBatch')),
      maxCriticPasses: Number(form.get('maxCriticPasses')),
      maxRepairPasses: Number(form.get('maxRepairPasses')),
      dailyUsd: Number(form.get('dailyUsd')),
      monthlyUsd: Number(form.get('monthlyUsd')),
    });
    revalidatePath('/admin/settings');
    return {};
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Creative AI settings were not saved.',
    };
  }
}

export async function savePhotoPolicyAction(
  form: FormData,
): Promise<{ error?: string; message?: string }> {
  await requireAdmin();
  try {
    const { getDb } = await import('@budgettrellis/database');
    const { normalizePhotoPolicy } = await import('@budgettrellis/services');
    const policy = normalizePhotoPolicy({
      enabled: form.get('enabled') === 'on',
      maxPhotoPerBatch: Number(form.get('maxPhotoPerBatch') ?? 2),
      maxRunwayPurchasesPerBatch: Number(form.get('maxRunwayPurchases') ?? 2),
      runwayBudgetCapUsd: Number(form.get('budgetCapUsd') ?? 0.5),
    });
    const db = getDb();
    const row = await db.aiSettings.findUniqueOrThrow({ where: { id: 'main' } });
    const v4 = (row.creativeV4 as Record<string, unknown>) ?? {};
    await db.aiSettings.update({
      where: { id: 'main' },
      data: { creativeV4: { ...v4, photo: policy } as never },
    });
    revalidatePath('/admin/settings');
    revalidatePath('/admin/studio');
    return {
      message: `PHOTO ${policy.enabled ? 'ENABLED — the next batch may spend up to $${policy.runwayBudgetCapUsd.toFixed(2)} on Runway' : 'disabled (CODE only)'}.`,
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Photo settings were not saved.' };
  }
}

export async function savePalettePolicyAction(
  form: FormData,
): Promise<{ error?: string; message?: string }> {
  await requireAdmin();
  try {
    const { getDb } = await import('@budgettrellis/database');
    const { normalizePalettePolicy } = await import('@budgettrellis/services');
    const { OPERATOR_CERTIFIED_PALETTES } = await import('@budgettrellis/creative-engine');
    const enable = form.get('enabled') === 'on';
    const policy = normalizePalettePolicy({
      enabled: enable,
      certifiedPool: enable ? OPERATOR_CERTIFIED_PALETTES : [],
    });
    const db = getDb();
    const row = await db.aiSettings.findUniqueOrThrow({ where: { id: 'main' } });
    const v4 = (row.creativeV4 as Record<string, unknown>) ?? {};
    await db.aiSettings.update({
      where: { id: 'main' },
      data: { creativeV4: { ...v4, palettes: policy } as never },
    });
    revalidatePath('/admin/settings');
    return {
      message: `Creative palettes ${policy.enabled ? `ENABLED — production pool: ${policy.certifiedPool.length} operator-certified palettes` : 'disabled (sage only)'}.`,
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Palette settings were not saved.' };
  }
}
