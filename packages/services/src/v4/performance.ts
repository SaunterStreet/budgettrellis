import { getDb } from '@budgettrellis/database';
import { MIN_IMPRESSIONS_FOR_RATES, MIN_IMPRESSIONS_FOR_WINNER } from '../business-metrics';
export interface PerformanceObservation {
  pinId: string;
  impressions: number;
  saves: number;
  outboundClicks: number;
  hook: string;
  recipe: string;
  archetype: string;
  board: string;
  critic: string;
}
/** Associations, never causal winner claims. Two independent Pins and existing floors. */
export function summarizeCreativePerformance(rows: PerformanceObservation[]) {
  const groups = new Map<
    string,
    { pins: Set<string>; impressions: number; saves: number; clicks: number }
  >();
  for (const row of rows) {
    if (row.impressions < MIN_IMPRESSIONS_FOR_RATES) continue;
    const key = [row.archetype, row.hook, row.board].join(' / ');
    const group = groups.get(key) ?? {
      pins: new Set<string>(),
      impressions: 0,
      saves: 0,
      clicks: 0,
    };
    if (group.pins.has(row.pinId)) throw new Error('Performance input must be aggregated per Pin');
    group.pins.add(row.pinId);
    group.impressions += row.impressions;
    group.saves += row.saves;
    group.clicks += row.outboundClicks;
    groups.set(key, group);
  }
  const signals = [...groups]
    .filter(([, g]) => g.impressions >= MIN_IMPRESSIONS_FOR_WINNER && g.pins.size >= 2)
    .sort((a, b) => b[1].impressions - a[1].impressions)
    .slice(0, 6)
    .map(
      ([key, g]) =>
        `${key}: ${g.pins.size} Pins, ${g.impressions} impressions, saves ${(g.saves / g.impressions).toFixed(4)}, outbound CTR ${(g.clicks / g.impressions).toFixed(4)} (association only)`,
    );
  return {
    sample: signals.length ? ('SUFFICIENT' as const) : ('INSUFFICIENT_DATA' as const),
    signals,
  };
}
export async function creativePerformanceSummary(projectId: string) {
  const db = getDb(),
    since = new Date(Date.now() - 90 * 86400000);
  const pins = await db.pin.findMany({
    where: { projectId },
    orderBy: { createdAt: 'desc' },
    take: 1000,
    include: { creative: true },
  });
  const rows = await db.pinAnalyticsDaily.groupBy({
    by: ['pinId'],
    where: { pinId: { in: pins.map((p) => p.id) }, date: { gte: since }, isDemo: false },
    _sum: { impressions: true, saves: true, outboundClicks: true },
  });
  const totals = new Map(rows.map((r) => [r.pinId, r._sum]));
  return summarizeCreativePerformance(
    pins
      .filter((p) => p.creative && totals.has(p.id))
      .map((p) => {
        const sum = totals.get(p.id)!,
          meta = p.creative!.generationMeta as {
            recipeId?: string;
            structuralSignature?: { compositionArchetype?: string };
            visualCritic?: { result?: { scrollStop?: string } };
          } | null;
        return {
          pinId: p.id,
          impressions: sum.impressions ?? 0,
          saves: sum.saves ?? 0,
          outboundClicks: sum.outboundClicks ?? 0,
          hook: p.creative!.hookType,
          recipe: meta?.recipeId ?? p.creative!.templateKey,
          archetype: meta?.structuralSignature?.compositionArchetype ?? 'legacy',
          board: p.boardId ?? 'unassigned',
          critic: meta?.visualCritic?.result?.scrollStop ?? 'unavailable',
        };
      }),
  );
}
