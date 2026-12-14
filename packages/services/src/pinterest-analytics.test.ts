import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfficialPinterestAnalytics, parsePinAnalyticsResponse } from './pinterest-analytics';
// Shape follows pinterest/api-description v5 PinAnalyticsResponse / DailyMetrics.
const metrics = { IMPRESSION: 120, SAVE: 4, PIN_CLICK: 8, OUTBOUND_CLICK: 3 };
const fixture = (overrides = {}) => ({
  ALL: {
    daily_metrics: [{ date: '2026-09-01', data_status: 'READY', metrics, ...overrides }],
    summary_metrics: metrics,
  },
});
afterEach(() => vi.unstubAllGlobals());
describe('official Pinterest analytics contract', () => {
  it('reads nested daily metrics rather than summary totals', () => {
    expect(parsePinAnalyticsResponse(fixture(), 'pin')).toEqual([
      {
        pinId: 'pin',
        date: '2026-09-01',
        impressions: 120,
        saves: 4,
        pinClicks: 8,
        outboundClicks: 3,
      },
    ]);
  });
  it('does not double count segments alongside ALL', () => {
    expect(parsePinAnalyticsResponse({ ...fixture(), MOBILE: fixture().ALL }, 'pin')).toHaveLength(
      1,
    );
  });
  it('accepts an explicitly empty daily series and real zero counts', () => {
    expect(parsePinAnalyticsResponse({ ALL: { daily_metrics: [] } }, 'pin')).toEqual([]);
    expect(
      parsePinAnalyticsResponse(fixture({ metrics: { ...metrics, SAVE: 0 } }), 'pin')[0]?.saves,
    ).toBe(0);
  });
  it('rejects unknown/legacy response shapes instead of silently losing data', () => {
    for (const value of [
      null,
      [],
      {},
      { data: [] },
      { MOBILE: fixture().ALL },
      { ALL: { summary_metrics: metrics } },
    ])
      expect(() => parsePinAnalyticsResponse(value, 'pin')).toThrow();
  });
  it('does not turn missing/invalid metrics into zero: unavailable days are SKIPPED, never zeroed', () => {
    // Not-ready data and absent/invalid metric values mean "unavailable for
    // that day": the day yields no row, so previously synced real rows stay
    // untouched — a throw would kill the whole sync, a zero would fabricate.
    for (const data_status of ['PROCESSING', 'ESTIMATE', 'BEFORE_DATA_RETENTION_PERIOD'])
      expect(parsePinAnalyticsResponse(fixture({ data_status }), 'pin')).toEqual([]);
    for (const value of [undefined, null, '4', -1, 0.5, NaN, Infinity])
      expect(
        parsePinAnalyticsResponse(fixture({ metrics: { ...metrics, SAVE: value } }), 'pin'),
      ).toEqual([]);
    // A healthy day alongside an unavailable one still ingests its own row.
    const partial = fixture();
    partial.ALL.daily_metrics.push({
      date: '2026-09-02',
      data_status: 'READY',
      metrics: { ...metrics, SAVE: 5 },
    });
    expect(
      parsePinAnalyticsResponse(
        { ...partial, ALL: { ...partial.ALL, daily_metrics: [partial.ALL.daily_metrics[1]!] } },
        'pin',
      ),
    ).toHaveLength(1);
  });

  // EXACT real Trial response captured in production (2026-10-01, pin
  // 1089308228655465001): lowercase "all" wrapper, summary_metrics present,
  // metric_types required by the API, all-zero READY days plus live counts.
  it('parses the exact real Trial response shape (lowercase all + summary_metrics)', () => {
    const realTrial = JSON.parse(
      '{"all":{"summary_metrics":{"SAVE":0,"IMPRESSION":25,"PIN_CLICK":1,"OUTBOUND_CLICK":0},"daily_metrics":[' +
        '{"date":"2026-08-31","data_status":"READY","metrics":{"SAVE":0,"IMPRESSION":0,"PIN_CLICK":0,"OUTBOUND_CLICK":0}},' +
        '{"date":"2026-09-30","data_status":"READY","metrics":{"SAVE":0,"IMPRESSION":25,"PIN_CLICK":1,"OUTBOUND_CLICK":0}}]}}',
    );
    const rows = parsePinAnalyticsResponse(realTrial, 'pin1');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      date: '2026-08-31',
      impressions: 0,
      saves: 0,
      pinClicks: 0,
      outboundClicks: 0,
    });
    expect(rows[1]).toMatchObject({
      date: '2026-09-30',
      impressions: 25,
      saves: 0,
      pinClicks: 1,
      outboundClicks: 0,
    });
  });

  it('a day with a legitimately missing metric group is skipped; the others still ingest', () => {
    const realTrialPartial = {
      all: {
        summary_metrics: { IMPRESSION: 30 },
        daily_metrics: [
          { date: '2026-09-28', data_status: 'READY', metrics: { IMPRESSION: 30 } }, // SAVE/PIN_CLICK/OUTBOUND_CLICK absent
          {
            date: '2026-09-29',
            data_status: 'READY',
            metrics: { SAVE: 2, IMPRESSION: 10, PIN_CLICK: 1, OUTBOUND_CLICK: 1 },
          },
        ],
      },
    };
    const rows = parsePinAnalyticsResponse(realTrialPartial, 'pin1');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ date: '2026-09-29', impressions: 10, saves: 2 });
  });
  it('rejects invalid dates and duplicate daily records', () => {
    for (const date of ['2026-02-30', 'invalid', '2026-9-1'])
      expect(() => parsePinAnalyticsResponse(fixture({ date }), 'pin')).toThrow();
    const data = fixture();
    data.ALL.daily_metrics.push(data.ALL.daily_metrics[0]!);
    expect(() => parsePinAnalyticsResponse(data, 'pin')).toThrow();
  });
  it('fetches only requested official metrics and skips unlinked Pins', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => fixture() });
    vi.stubGlobal('fetch', fetch);
    const result = await new OfficialPinterestAnalytics('test-only').fetchPinDaily(
      [
        { id: 'pin', externalId: '123' },
        { id: 'unlinked', externalId: null },
      ],
      '2026-09-01',
      '2026-09-02',
    );
    expect(result).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0].searchParams.has('app_mobile_package')).toBe(false);
  });
});
