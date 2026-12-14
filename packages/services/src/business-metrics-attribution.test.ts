import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Attribution visibility regressions (production incident: "analytics not
 * working"). Proves the chain  event rows → businessReport rows → the
 * numbers the admin Analytics table renders:
 *  - LANDING + ARTICLE_VIEW carrying utm_content credit the creative's row
 *    (sessions + views) — pre-fix, ARTICLE_VIEW carried no content, so
 *    per-creative views were always zero;
 *  - ENGAGED/SCROLL_75 carrying content credit engaged sessions;
 *  - the days window excludes old events;
 *  - events for creatives outside the project's creative set credit nothing
 *    (publicId join isolation).
 */
import { businessReport } from './business-metrics';

const dayKey = (offsetDays: number) => {
  const d = new Date(Date.now() - offsetDays * 86_400_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};

const state = vi.hoisted(() => ({
  events: [] as Record<string, unknown>[],
  pins: [] as Record<string, unknown>[],
  creatives: [] as Record<string, unknown>[],
  revenue: [] as Record<string, unknown>[],
}));
const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('@budgettrellis/database', () => ({ getDb, Prisma: {} }));

const creative = (id: string, publicId: string, articleId: string) => ({
  id,
  publicId,
  articleId,
  templateKey: 'checklist.standard',
  hookType: 'numbers',
  headline: 'Test headline',
  concept: { experimentFamily: null },
  pins: [{ board: { slug: 'board-a' } }],
  generationMeta: {},
});

describe('businessReport attribution visibility', () => {
  beforeEach(() => {
    state.events = [];
    state.pins = [];
    state.revenue = [];
    state.creatives = [creative('c1', 'dsfp9uhk0u', 'art1'), creative('c2', 'othercrea1', 'art1')];
    getDb.mockReturnValue({
      pinAnalyticsDaily: { findMany: vi.fn(async () => state.pins) },
      attributionEvent: {
        findMany: vi.fn(async (args: { where?: { day?: { gte?: Date } } }) => {
          const gte = args?.where?.day?.gte;
          return gte ? state.events.filter((e) => (e['day'] as Date) >= gte) : state.events;
        }),
      },
      revenueDaily: { findMany: vi.fn(async () => state.revenue) },
      creative: { findMany: vi.fn(async () => state.creatives) },
      article: { findMany: vi.fn(async () => [{ id: 'art1' }]) },
    });
  });
  afterEach(() => vi.clearAllMocks());

  it('LANDING + content-carrying ARTICLE_VIEW credit the creative row (sessions and views)', async () => {
    state.events = [
      {
        event: 'LANDING',
        anonId: 'anon-0001',
        creativePublicId: 'dsfp9uhk0u',
        day: dayKey(0),
        secondsBucket: null,
        articleId: 'art1',
      },
      {
        event: 'ARTICLE_VIEW',
        anonId: 'anon-0001',
        creativePublicId: 'dsfp9uhk0u',
        day: dayKey(0),
        secondsBucket: null,
        articleId: 'art1',
      },
      {
        event: 'ARTICLE_VIEW',
        anonId: 'anon-0002',
        creativePublicId: 'dsfp9uhk0u',
        day: dayKey(0),
        secondsBucket: null,
        articleId: 'art1',
      },
    ];
    const report = await businessReport({ days: 7, dimension: 'creative' });
    const row = report.rows.find((r) => r.key.startsWith('dsfp9uhk0u'));
    expect(row).toBeDefined();
    expect(row!.attributedSessions).toBe(1);
    expect(row!.monetizedPageviews).toBe(2);
  });

  it('ENGAGED with content credits engaged sessions for the creative', async () => {
    state.events = [
      {
        event: 'ENGAGED',
        anonId: 'anon-0003',
        creativePublicId: 'dsfp9uhk0u',
        day: dayKey(0),
        secondsBucket: 30,
        articleId: 'art1',
      },
      {
        event: 'SCROLL_75',
        anonId: 'anon-0003',
        creativePublicId: 'dsfp9uhk0u',
        day: dayKey(0),
        secondsBucket: null,
        articleId: 'art1',
      },
    ];
    const report = await businessReport({ days: 7, dimension: 'creative' });
    const row = report.rows.find((r) => r.key.startsWith('dsfp9uhk0u'));
    expect(row!.engagedSessions).toBe(1);
    expect(row!.engagedSeconds).toBe(30);
  });

  it('events outside the days window are excluded', async () => {
    state.events = [
      {
        event: 'LANDING',
        anonId: 'anon-old',
        creativePublicId: 'dsfp9uhk0u',
        day: dayKey(40),
        secondsBucket: null,
        articleId: 'art1',
      },
    ];
    const report = await businessReport({ days: 7, dimension: 'creative' });
    const row = report.rows.find((r) => r.key.startsWith('dsfp9uhk0u'));
    expect(row?.attributedSessions ?? 0).toBe(0);
  });

  it('events whose creative is not in the project credit nothing (publicId join isolation)', async () => {
    state.events = [
      {
        event: 'LANDING',
        anonId: 'anon-x',
        creativePublicId: 'foreigcrea',
        day: dayKey(0),
        secondsBucket: null,
        articleId: null,
      },
      {
        event: 'ARTICLE_VIEW',
        anonId: 'anon-x',
        creativePublicId: 'foreigcrea',
        day: dayKey(0),
        secondsBucket: null,
        articleId: null,
      },
    ];
    const report = await businessReport({ days: 7, dimension: 'creative' });
    expect(report.rows.find((r) => r.key.startsWith('foreigcrea'))).toBeUndefined();
    expect(report.totals.attributedSessions).toBe(0);
  });

  it('article dimension credits article-level events even without creative content', async () => {
    state.events = [
      {
        event: 'ARTICLE_VIEW',
        anonId: 'anon-0009',
        creativePublicId: null,
        day: dayKey(0),
        secondsBucket: null,
        articleId: 'art1',
      },
      {
        event: 'LANDING',
        anonId: 'anon-0009',
        creativePublicId: 'dsfp9uhk0u',
        day: dayKey(0),
        secondsBucket: null,
        articleId: 'art1',
      },
    ];
    const report = await businessReport({ days: 7, dimension: 'article' });
    const row = report.rows.find((r) => r.key === 'art1');
    expect(row).toBeDefined();
    expect(row!.attributedSessions).toBe(1);
  });
  it('never guesses a creative or board for article-only events', async () => {
    state.events = [
      {
        event: 'ARTICLE_VIEW',
        anonId: 'anon-unknown',
        creativePublicId: null,
        day: dayKey(0),
        articleId: 'art1',
      },
    ];
    const creativeReport = await businessReport({ dimension: 'creative' });
    expect(creativeReport.rows.every((r) => r.monetizedPageviews === 0)).toBe(true);
    expect(creativeReport.unmatchedAttributionEvents).toBe(1);
    const articleReport = await businessReport({ dimension: 'article' });
    expect(articleReport.rows.find((r) => r.key === 'art1')?.articleViews).toBe(1);
    expect((await businessReport({ dimension: 'board' })).totals.articleViews).toBe(0);
  });
  it('does not credit a forged cross-article creative join', async () => {
    state.events = [
      {
        event: 'ARTICLE_VIEW',
        anonId: 'anon-foreign',
        creativePublicId: 'dsfp9uhk0u',
        day: dayKey(0),
        articleId: 'other-article',
      },
    ];
    expect((await businessReport({ dimension: 'creative' })).totals.articleViews).toBe(0);
  });
  it('retains provider totals without inventing available revenue or needing a creative row', async () => {
    expect((await businessReport()).revenueAvailable).toBe(false);
    state.creatives = [];
    state.revenue = [
      {
        date: dayKey(0),
        revenueCents: 1200,
        pageviews: 100,
        provider: 'actual',
        site: 'main',
        isDemo: false,
      },
    ];
    const report = await businessReport();
    expect(report.revenueAvailable).toBe(true);
    expect(report.totals.actualRevenueCents).toBe(1200);
  });
  it('credits pin metrics to their actual board rather than the first creative board', async () => {
    state.pins = [
      {
        pin: { creativeId: 'c1', board: { slug: 'board-b' } },
        impressions: 42,
        saves: 2,
        pinClicks: 4,
        outboundClicks: 1,
      },
    ];
    const report = await businessReport({ dimension: 'board' });
    expect(report.rows.find((r) => r.key === 'board-b')?.impressions).toBe(42);
    expect(report.rows.find((r) => r.key === 'board-a')?.impressions ?? 0).toBe(0);
  });
});
