import { describe, expect, it, beforeEach, vi } from 'vitest';
import incident from './fixtures/pinterest-analytics-2026-10-01.json';
import {
  inspectPinterestDaily,
  pinterestDateKeys,
  summarizePinterestCoverage,
} from './pinterest-analytics-coverage';
const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  upsert: vi.fn(),
  record: vi.fn(),
  request: vi.fn(),
  pins: vi.fn(),
}));
vi.mock('@budgettrellis/database', () => ({
  getDb: () => ({
    pinAnalyticsDaily: { findMany: mocks.findMany, upsert: mocks.upsert },
    pin: { findMany: mocks.pins },
  }),
}));
vi.mock('./pinterest-client', () => ({
  recordPinterestLastSync: mocks.record,
  pinterestConnectionState: async () => ({ connected: true }),
  pinterestRequest: mocks.request,
}));
vi.mock('./pinterest-matching', () => ({
  matchPinterestPins: async () => ({ matched: [], unmatchedRemote: Array(24).fill({}) }),
}));
import {
  OfficialPinterestAnalytics,
  syncPinterestAnalytics,
  upsertPinAnalyticsDaily,
} from './pinterest-analytics';
const metrics = { IMPRESSION: 1, SAVE: 0, PIN_CLICK: 0, OUTBOUND_CLICK: 0 };
const raw = (days: unknown[]) => ({
  all: { summary_metrics: { IMPRESSION: 999999 }, daily_metrics: days },
});
const observed = () =>
  incident.responses.map((r) => inspectPinterestDaily(r.raw, r.pinId, incident.from, incident.to));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.findMany.mockResolvedValue([]);
  mocks.upsert.mockResolvedValue({});
  mocks.record.mockResolvedValue(undefined);
});

describe('exact 9ed0267 production analytics incident', () => {
  it('proves 480 fetched / 448 READY / 32 PROCESSING and authoritative 279/0/10/3 daily totals', () => {
    const o = observed(),
      c = summarizePinterestCoverage(o, incident.from, incident.to);
    expect(c).toMatchObject({
      from: '2026-09-02',
      to: '2026-10-01',
      pinsRequested: 16,
      fetchedPinDays: 480,
      readyPinDays: 448,
      parsedPinDays: 448,
      newestReadyDate: '2026-09-29',
      newestCompleteDate: '2026-09-29',
      outsideWindowPinDays: 0,
    });
    expect(c.days.slice(-2)).toEqual(
      ['2026-09-30', '2026-10-01'].map((date) => ({
        date,
        statuses: { PROCESSING: 16 },
        availablePins: 0,
        missingMetricPins: 0,
        missingPins: 0,
      })),
    );
    const rows = o.flatMap((o) => o.rows);
    expect(
      (['impressions', 'saves', 'pinClicks', 'outboundClicks'] as const).map((k) =>
        rows.reduce(
          (n, r) => n + r[k as 'impressions' | 'saves' | 'pinClicks' | 'outboundClicks'],
          0,
        ),
      ),
    ).toEqual([279, 0, 10, 3]);
    expect(rows.every((r) => r.date >= '2026-09-02' && r.date <= '2026-09-29')).toBe(true);
  });
  it('real provider path retains pending evidence and never ingests its zero-looking metrics', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const id = new URL(String(url)).pathname.split('/')[3];
      return new Response(
        JSON.stringify(incident.responses.find((r) => r.externalId === id)!.raw),
        { status: 200 },
      );
    });
    try {
      const r = await new OfficialPinterestAnalytics('offline-test-only').fetchPinDailyReport(
        incident.responses.map((r) => ({ id: r.pinId, externalId: r.externalId })),
        incident.from,
        incident.to,
      );
      expect(r.rows).toHaveLength(448);
      expect(r.coverage.days.at(-1)?.statuses).toEqual({ PROCESSING: 16 });
      expect(fetch).toHaveBeenCalledTimes(16);
    } finally {
      fetch.mockRestore();
    }
  });
  it('normal sync records all matched published Pins even when zero NEW IDs match; identical history gets no writes', async () => {
    const rows = observed()
      .flatMap((o) => o.rows)
      .map((r) => ({ ...r, date: new Date(r.date + 'T00:00:00Z'), isDemo: false }));
    mocks.findMany.mockResolvedValue(rows);
    mocks.pins.mockResolvedValue(
      incident.responses.map((r) => ({ id: r.pinId, externalId: r.externalId })),
    );
    mocks.request.mockImplementation(
      async (path) => incident.responses.find((r) => r.path === path)!.raw,
    );
    const result = await syncPinterestAnalytics(incident.from, incident.to);
    expect(result).toMatchObject({
      status: 'synced',
      rows: 0,
      matched: 0,
      coverage: {
        matchedPins: 16,
        unmatchedPins: 0,
        unmatchedRemotePins: 24,
        parsedPinDays: 448,
        upsertedPinDays: 0,
        unchangedPinDays: 448,
        newestReadyDate: '2026-09-29',
      },
    });
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.record.mock.calls.at(-1)?.[0]).toMatchObject({
      status: 'synced',
      coverage: result.coverage,
    });
  });
});

describe('availability and inclusive UTC boundaries', () => {
  it('includes both requested dates; timezone offsets cannot alter returned UTC day keys', () => {
    expect(pinterestDateKeys('2026-09-02', '2026-10-01')).toHaveLength(30);
    const x = inspectPinterestDaily(
      raw(
        ['2026-09-01', '2026-09-02', '2026-10-01', '2026-10-02'].map((date) => ({
          date,
          data_status: 'READY',
          metrics,
        })),
      ),
      'p',
      '2026-09-02',
      '2026-10-01',
    );
    expect(x.rows.map((r) => r.date)).toEqual(['2026-09-02', '2026-10-01']);
    expect(x.outsideWindowPinDays).toBe(2);
    for (const dates of [
      ['2026-09-31', '2026-10-01'],
      ['2026-10-01', '2026-09-02'],
      ['2026-01-01', '2026-10-01'],
    ])
      expect(() => pinterestDateKeys(dates[0]!, dates[1]!)).toThrow();
  });
  it('does not turn absent status, absent metrics, or PROCESSING nulls into zero', () => {
    const o = inspectPinterestDaily(
      raw([
        { date: '2026-09-28', metrics },
        { date: '2026-09-29', data_status: 'READY', metrics: { IMPRESSION: 12 } },
        { date: '2026-09-30', data_status: 'PROCESSING', metrics: null },
      ]),
      'p',
    );
    expect(o.rows).toEqual([]);
    const c = summarizePinterestCoverage([o], '2026-09-28', '2026-10-01');
    expect(c.newestReadyDate).toBe('2026-09-29');
    expect(c.newestCompleteDate).toBeNull();
    expect(c.days.at(-1)?.missingPins).toBe(1);
    expect(c.days[1]?.missingMetricPins).toBe(1);
  });
  it('distinguishes a genuine READY zero from an unavailable day', () => {
    const o = inspectPinterestDaily(
      raw([
        {
          date: '2026-09-29',
          data_status: 'READY',
          metrics: { IMPRESSION: 0, SAVE: 0, PIN_CLICK: 0, OUTBOUND_CLICK: 0 },
        },
      ]),
      'p',
    );
    expect(o.rows).toHaveLength(1);
    expect(
      summarizePinterestCoverage([o], '2026-09-29', '2026-09-30').days.map((d) => d.availablePins),
    ).toEqual([1, 0]);
  });
  it('only updates stored counts when the authoritative complete API row differs', async () => {
    const row = {
      pinId: 'p',
      date: '2026-09-29',
      impressions: 1,
      saves: 0,
      pinClicks: 0,
      outboundClicks: 0,
    };
    mocks.findMany.mockResolvedValue([
      { ...row, date: new Date(row.date + 'T00:00:00Z'), isDemo: false },
    ]);
    expect(await upsertPinAnalyticsDaily([row])).toEqual({ upserted: 0, unchanged: 1, skipped: 0 });
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(await upsertPinAnalyticsDaily([{ ...row, impressions: 2 }])).toEqual({
      upserted: 1,
      unchanged: 0,
      skipped: 0,
    });
    expect(mocks.upsert.mock.calls[0]?.[0].update.impressions).toBe(2);
  });
  it('a provider error reports failure and writes no metrics', async () => {
    mocks.pins.mockResolvedValue([{ id: 'p', externalId: '123' }]);
    mocks.request.mockRejectedValueOnce(new Error('provider failure'));
    expect(await syncPinterestAnalytics('2026-09-02', '2026-10-01')).toMatchObject({
      status: 'error',
    });
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});
