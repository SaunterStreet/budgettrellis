/**
 * Pinterest organic analytics ingestion (business loop Part 5).
 *
 * Two interchangeable sources behind one interface:
 *  A) OFFICIAL Pinterest API v5 (used only when an access token is
 *     configured — no scraping, no private APIs, no undocumented calls).
 *  B) CSV import / manual reconciliation (the default today) — already
 *     handled by the idempotent commitImport pipeline.
 *
 * Both write PinAnalyticsDaily rows upserted by (pinId, date) so repeated
 * imports/imports+API syncs never double-count.
 */
import { parseDateKey } from '@budgettrellis/shared';
import {
  inspectPinterestDaily,
  summarizePinterestCoverage,
  pinterestDateKeys,
  type PinterestAnalyticsCoverage,
} from './pinterest-analytics-coverage';
import { getDb } from '@budgettrellis/database';
import {
  recordPinterestLastSync,
  pinterestConnectionState,
  pinterestRequest,
} from './pinterest-client';

export interface PinDailyRow {
  pinId: string;
  date: string; // YYYY-MM-DD
  impressions: number;
  saves: number;
  pinClicks: number;
  outboundClicks: number;
}

export interface PinterestAnalyticsProvider {
  readonly name: 'official-api' | 'csv-manual';
  /** False until credentials/access actually exist (never fake it). */
  available(): Promise<boolean>;
  fetchPinDaily(
    pins: { id: string; externalId: string | null }[],
    from: string,
    to: string,
  ): Promise<PinDailyRow[]>;
}

/** Official v5 PinAnalyticsResponse: segment -> daily_metrics -> metrics.
 * Request does not select split fields: the unsplit segment is authoritative.
 * Never sum overlapping segments or silently interpret an unknown response as
 * zero activity.
 *
 * REAL captured Trial response (2026-10-01, pin 1089308228655465001):
 *   HTTP 200
 *   {"all":{"summary_metrics":{"SAVE":0,"IMPRESSION":25,"PIN_CLICK":1,
 *     "OUTBOUND_CLICK":0},"daily_metrics":[{"date":"2026-08-31",
 *     "data_status":"READY","metrics":{"SAVE":0,"IMPRESSION":0,...}}, …]}}
 * — the segment key is LOWERCASE "all" in the live API (docs say "ALL");
 * both are accepted. summary_metrics is display copy from Pinterest and is
 * never ingested (daily rows are authoritative). Days whose metrics are
 * absent or not READY are SKIPPED (their previously synced rows stay
 * untouched) — a metric that is absent is "unavailable", never zero.
 */
export function parsePinAnalyticsResponse(input: unknown, pinId: string): PinDailyRow[] {
  return inspectPinterestDaily(input, pinId).rows;
}

/** Official API v5 organic pin analytics — metric names per Pinterest docs. */
export class OfficialPinterestAnalytics implements PinterestAnalyticsProvider {
  readonly name = 'official-api' as const;

  constructor(
    private readonly token: string,
    private readonly stored = false,
  ) {}

  static async fromConfig(): Promise<OfficialPinterestAnalytics | null> {
    return (await pinterestConnectionState()).connected
      ? new OfficialPinterestAnalytics('', true)
      : null;
  }

  async available(): Promise<boolean> {
    return this.stored || Boolean(this.token);
  }

  async fetchPinDaily(
    pins: { id: string; externalId: string | null }[],
    from: string,
    to: string,
  ): Promise<PinDailyRow[]> {
    return (await this.fetchPinDailyReport(pins, from, to)).rows;
  }

  async fetchPinDailyReport(
    pins: { id: string; externalId: string | null }[],
    from: string,
    to: string,
  ) {
    pinterestDateKeys(from, to);
    const observations: ReturnType<typeof inspectPinterestDaily>[] = [];
    for (const pin of pins) {
      if (!pin.externalId) continue;
      // Official endpoint: GET /v5/pins/{pin_id}/analytics — organic metrics.
      const url = new URL(
        `https://api.pinterest.com/v5/pins/${encodeURIComponent(pin.externalId)}/analytics`,
      );
      url.searchParams.set('start_date', from);
      url.searchParams.set('end_date', to);
      url.searchParams.set('metric_types', 'IMPRESSION,SAVE,PIN_CLICK,OUTBOUND_CLICK');
      if (this.stored) {
        observations.push(
          inspectPinterestDaily(
            await pinterestRequest(url.pathname + url.search),
            pin.id,
            from,
            to,
          ),
        );
        continue;
      }
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${this.token}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok)
        throw new Error(`Pinterest API ${response.status} for pin ${pin.externalId}`);
      observations.push(inspectPinterestDaily(await response.json(), pin.id, from, to));
    }
    return {
      rows: observations.flatMap((o) => o.rows),
      coverage: summarizePinterestCoverage(observations, from, to),
    };
  }
}

export interface IngestResult {
  upserted: number;
  skipped: number;
  unchanged: number;
}

/** Upsert rows keyed by (pinId, date) — idempotent for any source. */
export async function upsertPinAnalyticsDaily(rows: PinDailyRow[]): Promise<IngestResult> {
  const db = getDb();
  let upserted = 0;
  let skipped = 0,
    unchanged = 0;
  const existing = rows.length
    ? await db.pinAnalyticsDaily.findMany({
        where: { pinId: { in: [...new Set(rows.map((r) => r.pinId))] } },
      })
    : [];
  const byKey = new Map(
    existing.map((r) => [r.pinId + ':' + r.date.toISOString().slice(0, 10), r]),
  );
  for (const row of rows) {
    let date: Date;
    try {
      date = parseDateKey(row.date);
    } catch {
      skipped++;
      continue;
    }
    const old = byKey.get(row.pinId + ':' + row.date);
    if (
      old &&
      !old.isDemo &&
      ['impressions', 'saves', 'pinClicks', 'outboundClicks'].every(
        (k) => old[k as keyof typeof old] === row[k as keyof PinDailyRow],
      )
    ) {
      unchanged++;
      continue;
    }
    await db.pinAnalyticsDaily.upsert({
      where: { pinId_date: { pinId: row.pinId, date } },
      update: {
        isDemo: false,
        impressions: row.impressions,
        saves: row.saves,
        pinClicks: row.pinClicks,
        outboundClicks: row.outboundClicks,
      },
      create: {
        pinId: row.pinId,
        date,
        impressions: row.impressions,
        saves: row.saves,
        pinClicks: row.pinClicks,
        outboundClicks: row.outboundClicks,
      },
    });
    upserted++;
  }
  return { upserted, skipped, unchanged };
}

/**
 * Sync through the best available source. Returns a status the admin can
 * act on — the system never blocks on API availability (CSV stays fine).
 * Runs deterministic pin matching first (persisting proven external ids),
 * then ingests analytics; the outcome is recorded as last-sync state. A
 * failed sync never erases previously imported analytics (upsert-only).
 */
export async function syncPinterestAnalytics(
  from: string,
  to: string,
): Promise<{
  status: 'synced' | 'unavailable' | 'error';
  source?: string;
  rows?: number;
  matched?: number;
  reason?: string;
  coverage?: PinterestAnalyticsCoverage;
}> {
  pinterestDateKeys(from, to);
  const provider = await OfficialPinterestAnalytics.fromConfig();
  if (!provider || !(await provider.available())) {
    const reason = 'No Pinterest API credentials configured — use CSV import (Admin → Analytics).';
    await recordPinterestLastSync({
      at: new Date().toISOString(),
      status: 'unavailable',
      reason,
    }).catch(() => {});
    return { status: 'unavailable', reason };
  }
  const db = getDb();
  try {
    const { matchPinterestPins } = await import('./pinterest-matching');
    const matching = await matchPinterestPins();
    const pins = await db.pin.findMany({
      where: { status: 'PUBLISHED' },
      select: { id: true, externalId: true },
    });
    const withExternal = pins.filter((p) => p.externalId);
    if (withExternal.length === 0) {
      const reason = 'No published pins matched a Pinterest pin id yet (nothing deterministic).';
      await recordPinterestLastSync({
        at: new Date().toISOString(),
        status: 'unavailable',
        reason,
        matched: matching.matched.length,
      }).catch(() => {});
      return { status: 'unavailable', reason, matched: matching.matched.length };
    }
    const fetched = await provider.fetchPinDailyReport(withExternal, from, to);
    const result = await upsertPinAnalyticsDaily(fetched.rows);
    const coverage = {
      ...fetched.coverage,
      matchedPins: withExternal.length,
      unmatchedPins: pins.length - withExternal.length,
      unmatchedRemotePins: matching.unmatchedRemote.length,
      upsertedPinDays: result.upserted,
      unchangedPinDays: result.unchanged,
    };
    const entry = {
      at: new Date().toISOString(),
      status: 'synced' as const,
      rows: result.upserted,
      matched: matching.matched.length,
      coverage,
    };
    await recordPinterestLastSync(entry);
    return {
      status: 'synced',
      source: provider.name,
      rows: result.upserted,
      matched: matching.matched.length,
      coverage,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Pinterest API sync failed';
    await recordPinterestLastSync({ at: new Date().toISOString(), status: 'error', reason }).catch(
      () => {},
    );
    return { status: 'error', reason };
  }
}
