/**
 * Growth learning: aggregate observed Pinterest performance by marketing
 * dimension (angle, hook, visual strategy, template family) with minimum
 * evidence thresholds. Associations only — never causal claims.
 */
import { getDb } from '@budgettrellis/database';

export interface DimensionPerformance {
  dimension: string;
  pins: number;
  impressions: number;
  saves: number;
  outboundClicks: number;
  saveRate: number | null;
  ctr: number | null;
}

const MIN_IMPRESSIONS = 500; // below this, numbers are noise — not reported

export async function performanceByDimension(projectId: string): Promise<DimensionPerformance[]> {
  const db = getDb();
  const rows = await db.pinAnalyticsDaily.groupBy({
    by: ['pinId'],
    where: { pin: { projectId } },
    _sum: { impressions: true, saves: true, outboundClicks: true },
  });
  if (rows.length === 0) return [];

  const pinIds = rows.map((r) => r.pinId);
  const pins = await db.pin.findMany({
    where: { id: { in: pinIds } },
    include: { creative: { include: { concept: true } } },
  });
  const totals = new Map(rows.map((r) => [r.pinId, r._sum]));

  const buckets = new Map<
    string,
    { impressions: number; saves: number; clicks: number; pins: Set<string> }
  >();
  const add = (dimension: string, pinId: string) => {
    const t = totals.get(pinId);
    if (!t) return;
    const b = buckets.get(dimension) ?? { impressions: 0, saves: 0, clicks: 0, pins: new Set() };
    b.impressions += t.impressions ?? 0;
    b.saves += t.saves ?? 0;
    b.clicks += t.outboundClicks ?? 0;
    b.pins.add(pinId);
    buckets.set(dimension, b);
  };
  for (const pin of pins) {
    const concept = pin.creative?.concept;
    if (concept) add(`angle:${concept.angle}`, pin.id);
    if (pin.creative)
      add(`hook:${pin.creative.hookType || concept?.hookType || 'unknown'}`, pin.id);
    if (concept) add(`visual:${concept.visualStrategy}`, pin.id);
    if (pin.creative) add(`template:${pin.creative.templateKey.split('.')[0]}`, pin.id);
  }

  const out: DimensionPerformance[] = [];
  for (const [dimension, b] of buckets) {
    if (b.impressions < MIN_IMPRESSIONS) continue;
    out.push({
      dimension,
      pins: b.pins.size,
      impressions: b.impressions,
      saves: b.saves,
      outboundClicks: b.clicks,
      saveRate: b.impressions > 0 ? round4(b.saves / b.impressions) : null,
      ctr: b.impressions > 0 ? round4(b.clicks / b.impressions) : null,
    });
  }
  return out.sort((a, b) => (b.saveRate ?? 0) - (a.saveRate ?? 0));
}

/** Compact signals for concept-generation prompts (structured aggregates only). */
export async function anglePerformanceSummary(projectId: string): Promise<string[]> {
  const rows = (await performanceByDimension(projectId)).filter((r) =>
    r.dimension.startsWith('angle:'),
  );
  return rows
    .slice(0, 4)
    .map(
      (r) =>
        `${r.dimension.slice(6)}: saveRate ${(r.saveRate ?? 0).toFixed(3)} over ${r.impressions} impressions (${r.pins} pins)`,
    );
}

const round4 = (v: number) => Math.round(v * 10000) / 10000;
