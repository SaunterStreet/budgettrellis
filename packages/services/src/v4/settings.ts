import { AsyncLocalStorage } from 'node:async_hooks';
import { modelSupportsImages } from '@budgettrellis/ai';
import { getRouting, listProviderConfigs } from '../ai-settings';
import { getDb, Prisma } from '@budgettrellis/database';
import { v4PolicySchema, type V4Policy } from './contracts';
const invocationPolicy = new AsyncLocalStorage<Readonly<V4Policy>>();
/** Server-side operator invocation only. Never persists flags or crosses processes/jobs.
 * Callers must establish authorization and bound their own job/provider envelope.
 */
export function withV4InvocationPolicy<T>(policy: V4Policy, run: () => Promise<T>): Promise<T> {
  const validated = Object.freeze(v4PolicySchema.parse(policy));
  return invocationPolicy.run(validated, run);
}
export async function getV4Policy(): Promise<V4Policy> {
  const scoped = invocationPolicy.getStore();
  if (scoped) return { ...scoped };
  const row = await getDb().aiSettings.findUnique({ where: { id: 'main' } });
  return v4PolicySchema.parse(row?.creativeV4 ?? {});
}

/** UI-safe variant: persisted shape drift renders a readable error, never a page crash. */
export async function getV4PolicySafe(): Promise<{
  policy: V4Policy | null;
  error: string | null;
}> {
  try {
    return { policy: await getV4Policy(), error: null };
  } catch (error) {
    const issues =
      error instanceof Error && 'issues' in error
        ? (error as { issues: { path: (string | number)[]; message: string }[] }).issues
        : null;
    return {
      policy: null,
      error: issues
        ? `Saved Creative V4 settings do not validate: ${issues.map((i) => `${i.path.join('.') || 'settings'} ${i.message}`).join('; ')}`
        : error instanceof Error
          ? error.message
          : 'Creative V4 settings could not be read.',
    };
  }
}
export async function setV4Policy(raw: unknown): Promise<void> {
  const policy = v4PolicySchema.parse(raw);
  const { CERTIFIED_RECIPE_IDS } = await import('@budgettrellis/creative-engine');
  if (policy.grammar && !CERTIFIED_RECIPE_IDS.length)
    throw new Error('V4 grammar has no certified production recipes');
  if (policy.critic) {
    const [routes, configs] = await Promise.all([getRouting(), listProviderConfigs()]);
    const route = routes.find((r) => r.task === 'CREATIVE_VISUAL_QA');
    if (!route) throw new Error('Configure a Visual Critic provider/model before enabling it.');
    for (const [index, provider] of [route.primary, ...route.fallbacks].entries()) {
      const model =
        index === 0 && route.model
          ? route.model
          : (configs.find((c) => c.provider === provider)?.model ?? '');
      if (!modelSupportsImages(provider, model))
        throw new Error('Visual Critic requires an image-capable model on every configured route.');
    }
  }
  // MERGE, never replace: persisted nodes the writer does not model (the
  // class of bug that crashed Studio/Settings when photo/palettes were
  // written before readers knew them) survive a policy save untouched.
  // Only keys present in the RAW input overwrite — schema-injected defaults
  // must never clobber operator-configured sub-pages.
  const db = getDb();
  const row = await db.aiSettings.findUnique({ where: { id: 'main' } });
  const persisted = (row?.creativeV4 as Record<string, unknown> | null) ?? {};
  const supplied = new Set(Object.keys((raw ?? {}) as object));
  const incoming = JSON.parse(JSON.stringify(policy)) as Record<string, unknown>;
  const data: Record<string, unknown> = { ...persisted };
  for (const key of supplied) if (key in incoming) data[key] = incoming[key];

  await db.aiSettings.upsert({
    where: { id: 'main' },
    create: { id: 'main', creativeV4: data as Prisma.InputJsonValue },
    update: { creativeV4: data as Prisma.InputJsonValue },
  });
}
