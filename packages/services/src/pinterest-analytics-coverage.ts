import { parseDateKey } from '@budgettrellis/shared';
import type { PinDailyRow } from './pinterest-analytics';

export const PINTEREST_METRICS = ['IMPRESSION', 'SAVE', 'PIN_CLICK', 'OUTBOUND_CLICK'] as const;
export interface PinterestDayCoverage {
  date: string;
  statuses: Record<string, number>;
  availablePins: number;
  missingMetricPins: number;
  missingPins: number;
}
export interface PinterestAnalyticsCoverage {
  from: string;
  to: string;
  pinsRequested: number;
  fetchedPinDays: number;
  readyPinDays: number;
  parsedPinDays: number;
  outsideWindowPinDays: number;
  newestReadyDate: string | null;
  newestCompleteDate: string | null;
  days: PinterestDayCoverage[];
  matchedPins?: number;
  unmatchedPins?: number;
  unmatchedRemotePins?: number;
  upsertedPinDays?: number;
  unchangedPinDays?: number;
}

export function pinterestDateKeys(from: string, to: string): string[] {
  const start = parseDateKey(from).getTime(),
    end = parseDateKey(to).getTime();
  if (end < start || end - start > 89 * 86400000)
    throw new Error('INVALID_PINTEREST_ANALYTICS_WINDOW');
  return Array.from({ length: (end - start) / 86400000 + 1 }, (_, i) =>
    new Date(start + i * 86400000).toISOString().slice(0, 10),
  );
}
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Status evidence is retained independently of complete, ingestible metrics.
 * Only explicit READY plus all requested counts is ingestible. Never use
 * PROCESSING zeros, summary_metrics, or missing status/metrics as zero activity. */
export function inspectPinterestDaily(input: unknown, pinId: string, from?: string, to?: string) {
  if (!object(input)) throw new Error('Pinterest analytics response is not an object');
  const segment = input['all'] ?? input['ALL'];
  if (!object(segment) || !Array.isArray(segment['daily_metrics']))
    throw new Error('Pinterest analytics response missing all.daily_metrics');
  const seen = new Set<string>();
  const rows: PinDailyRow[] = [];
  const days: { date: string; status: string; available: boolean; missingMetrics: boolean }[] = [];
  let outsideWindowPinDays = 0;
  for (const daily of segment['daily_metrics']) {
    if (!object(daily) || typeof daily['date'] !== 'string')
      throw new Error('Invalid Pinterest daily metrics');
    parseDateKey(daily['date']);
    if (seen.has(daily['date'])) throw new Error('Invalid or duplicate Pinterest metrics date');
    seen.add(daily['date']);
    if ((from && daily['date'] < from) || (to && daily['date'] > to)) {
      outsideWindowPinDays++;
      continue;
    }
    const status = typeof daily['data_status'] === 'string' ? daily['data_status'] : 'UNKNOWN';
    const metrics = daily['metrics'];
    const complete =
      object(metrics) &&
      PINTEREST_METRICS.every(
        (k) =>
          typeof metrics[k] === 'number' && Number.isSafeInteger(metrics[k]) && metrics[k] >= 0,
      );
    const available = status === 'READY' && complete;
    days.push({
      date: daily['date'],
      status,
      available,
      missingMetrics: status === 'READY' && !complete,
    });
    if (available)
      rows.push({
        pinId,
        date: daily['date'],
        impressions: metrics['IMPRESSION'] as number,
        saves: metrics['SAVE'] as number,
        pinClicks: metrics['PIN_CLICK'] as number,
        outboundClicks: metrics['OUTBOUND_CLICK'] as number,
      });
  }
  return { rows, days, outsideWindowPinDays };
}

export function summarizePinterestCoverage(
  observations: ReturnType<typeof inspectPinterestDaily>[],
  from: string,
  to: string,
): PinterestAnalyticsCoverage {
  const pinsRequested = observations.length;
  const days = pinterestDateKeys(from, to).map((date) => {
    const found = observations.flatMap((o) => o.days.filter((d) => d.date === date));
    const statuses: Record<string, number> = {};
    for (const d of found) statuses[d.status] = (statuses[d.status] ?? 0) + 1;
    return {
      date,
      statuses,
      availablePins: found.filter((d) => d.available).length,
      missingMetricPins: found.filter((d) => d.missingMetrics).length,
      missingPins: pinsRequested - found.length,
    };
  });
  return {
    from,
    to,
    pinsRequested,
    days,
    fetchedPinDays: observations.reduce((n, o) => n + o.days.length, 0),
    readyPinDays: days.reduce((n, d) => n + (d.statuses['READY'] ?? 0), 0),
    parsedPinDays: observations.reduce((n, o) => n + o.rows.length, 0),
    outsideWindowPinDays: observations.reduce((n, o) => n + o.outsideWindowPinDays, 0),
    newestReadyDate: days.filter((d) => d.statuses['READY']).at(-1)?.date ?? null,
    newestCompleteDate: days.filter((d) => d.availablePins).at(-1)?.date ?? null,
  };
}
