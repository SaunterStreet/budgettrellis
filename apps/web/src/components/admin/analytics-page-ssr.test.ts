import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import incident from '../../../../../packages/services/src/fixtures/pinterest-analytics-2026-10-01.json';
import {
  inspectPinterestDaily,
  summarizePinterestCoverage,
} from '../../../../../packages/services/src/pinterest-analytics-coverage';
const mocks = vi.hoisted(() => ({ pinRows: vi.fn(), report: vi.fn(), connection: vi.fn() }));
vi.mock('@budgettrellis/database', () => ({
  getDb: () => ({
    analyticsDaily: { findMany: async () => [] },
    pinAnalyticsDaily: { findMany: mocks.pinRows },
    analyticsImport: { findMany: async () => [] },
    attributionEvent: { findMany: async () => [] },
    revenueDaily: { count: async () => 0 },
  }),
}));
vi.mock('@budgettrellis/services', () => ({
  businessReport: mocks.report,
  learningSummaries: async () => [],
  pinterestConnectionState: mocks.connection,
}));
vi.mock('@/components/admin/ui', () => ({
  AdminCard: ({ title, children }: { title: string; children: React.ReactNode }) =>
    React.createElement('section', {}, React.createElement('h2', {}, title), children),
  MetricCard: ({ label, value }: { label: string; value: string }) =>
    React.createElement('div', { 'data-metric': label }, value),
  EmptyRow: ({ children }: { children: React.ReactNode }) =>
    React.createElement('tr', {}, React.createElement('td', {}, children)),
}));
vi.mock('@/components/admin/CsvImportPanel', () => ({ CsvImportPanel: () => null }));
vi.mock('@/components/admin/BusinessLoopPanels', () => ({
  PinterestSyncButton: ({ days }: { days: number }) =>
    React.createElement('button', {}, `Sync ${days}d`),
}));
import AnalyticsPage, { dynamic } from '../../app/admin/(dashboard)/analytics/page';
vi.stubGlobal('React', React);
const observations = incident.responses.map((r) =>
  inspectPinterestDaily(r.raw, r.pinId, incident.from, incident.to),
);
const coverage = {
  ...summarizePinterestCoverage(observations, incident.from, incident.to),
  matchedPins: 16,
  unmatchedPins: 0,
  unmatchedRemotePins: 24,
  upsertedPinDays: 0,
  unchangedPinDays: 448,
};
const success = { at: incident.capturedAt, status: 'synced', coverage };
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-01T23:59:59Z'));
  mocks.pinRows.mockResolvedValue(
    observations
      .flatMap((o) => o.rows)
      .map((r) => ({
        ...r,
        date: new Date(r.date + 'T00:00:00Z'),
        pin: {
          id: r.pinId,
          title: 'Retained pin',
          creative: {
            id: r.pinId,
            family: 'CHECKLIST',
            headline: 'Retained headline',
            article: { title: 'Article' },
          },
          publishedAt: null,
        },
      })),
  );
  mocks.report.mockResolvedValue({
    rows: [],
    totals: {},
    methodology: 'Stored available metrics',
    revenueAvailable: false,
    unmatchedAttributionEvents: 0,
  });
  mocks.connection.mockResolvedValue({
    connected: true,
    lastSuccessfulSync: success,
    lastSync: success,
  });
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const render = async (days = '30') =>
  renderToStaticMarkup(await AnalyticsPage({ searchParams: Promise.resolve({ days }) }));
describe('real incident Analytics route presentation', () => {
  it('renders exact available totals with explicit pending dates and UTC coverage, without caching', async () => {
    const html = await render();
    expect(dynamic).toBe('force-dynamic');
    for (const [key, value] of [
      ['Impressions', '279'],
      ['Saves', '0'],
      ['Pin clicks', '10'],
      ['Outbound clicks', '3'],
    ])
      expect(html).toContain(`data-metric="${key}">${value}</div>`);
    expect(html).toContain('2026-09-02 → 2026-10-01 UTC');
    expect(html).toContain('Newest Pinterest READY date: <strong>2026-09-29</strong>');
    expect(html).toContain('16 matched / 0 unmatched');
    expect(html).toContain(
      '480 fetched Pin-days · 448 READY · 448 complete · 0 upserted · 448 unchanged',
    );
    for (const date of ['2026-09-30', '2026-10-01'])
      expect(html).toContain(
        `<strong>${date}</strong>: PROCESSING: 16 Pins · 0/16 Pins have complete READY metrics`,
      );
    expect(html).toContain('unavailable, not zero');
    expect(html).toContain('Sync 30d');
    expect(mocks.report).toHaveBeenLastCalledWith(
      expect.objectContaining({ days: 30, now: new Date('2026-10-01T23:59:59Z') }),
    );
  });
  it('uses the selected 90-day window and labels days outside the last request', async () => {
    const html = await render('90');
    expect(html).toContain('2026-07-04 → 2026-10-01 UTC');
    expect(html).toContain('Sync 90d');
    expect(html).toContain('60 viewed day(s) were outside the last successful request');
  });
  it('retains last successful coverage when a later attempt fails', async () => {
    mocks.connection.mockResolvedValue({
      connected: true,
      lastSuccessfulSync: success,
      lastSync: { at: '2026-10-01T23:59:00Z', status: 'error', reason: 'Provider failed' },
    });
    const html = await render();
    expect(html).toContain('Last successful sync:');
    expect(html).toContain('Newest Pinterest READY date: <strong>2026-09-29</strong>');
    expect(html).toContain('Provider failed');
  });
  it('shows unavailable rather than numeric zero when no stored metrics exist', async () => {
    mocks.pinRows.mockResolvedValue([]);
    const html = await render();
    expect(html).toContain('data-metric="Impressions">—</div>');
    expect(html).toContain('data-metric="Saves">—</div>');
  });
});
