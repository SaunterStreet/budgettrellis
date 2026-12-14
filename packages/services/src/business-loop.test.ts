import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Business loop regression coverage (task Part 18): visual composition batch
 * diversity (incl. the batch-3 1/2/5 clone scenario), deterministic UTM
 * identity, attribution ingestion idempotency, revenue import idempotency,
 * actual-vs-estimated revenue separation, and monetization disabled-state
 * behavior.
 */
import {
  archetypeForLayout,
  checkBatchDiversity,
  compositionProfile,
  compositionSimilarity,
} from '@budgettrellis/creative-engine';
import {
  estimateCreativeRevenue,
  normalizeAdsConfig,
  pinDestinationUrl,
  recordAttributionEvent,
} from './index';
import { selectFinalists, type CreativeCandidate } from './creative-ideation';
import { importRevenueCsv } from './analytics';

// ---------------------------------------------------------------------------
// Visual composition metadata + batch rules (Part 1)
// ---------------------------------------------------------------------------

describe('composition metadata', () => {
  it('maps layouts to archetypes deterministically', () => {
    expect(archetypeForLayout('hero-timeline')).toBe('HERO_CARD_ROW');
    expect(archetypeForLayout('paycheck-hero')).toBe('PAYCHECK_CARD');
    expect(archetypeForLayout('cadence-table')).toBe('CADENCE_COMPARISON');
    expect(archetypeForLayout('utility-card')).toBe('CHECKLIST');
    expect(archetypeForLayout('photo-cover')).toBe('PHOTO_COVER');
    expect(archetypeForLayout('challenge-card')).toBe('CHALLENGE_BOARD');
  });

  it('derives a deterministic profile with structural features', () => {
    const spec = {
      templateKey: 'number-hook.hero-timeline',
      layout: 'hero-timeline',
      headline: 'Your $5K Year, Mapped Out',
      data: {
        bigValue: '$5,000.00',
        numbers: [
          { value: '$416.67', label: 'per month' },
          { value: '$96.15', label: 'per week' },
        ],
        density: 'HIGH',
      },
    };
    const a = compositionProfile(spec);
    const b = compositionProfile(spec);
    expect(a).toEqual(b);
    expect(a.archetype).toBe('HERO_CARD_ROW');
    expect(a.features.dominantElement).toBe('hero-number'); // V3: hero value is the dominant region
    expect(a.features.cardCountBucket).toBe('2-4');
    expect(a.features.imageUsage).toBe('none');
  });

  it('flags visually near-identical structures via composition similarity', () => {
    const heroA = compositionProfile({
      templateKey: 'number-hook.hero-timeline',
      data: { bigValue: '$5,000.00', numbers: [{ value: '$416.67' }] },
    });
    const heroB = compositionProfile({
      templateKey: 'number-hook.hero-timeline',
      data: { bigValue: '$5,000.00', numbers: [{ value: '$96.15' }] },
    });
    const checklist = compositionProfile({
      templateKey: 'checklist.utility-card',
      data: { items: ['a', 'b', 'c', 'd', 'e'] },
    });
    expect(compositionSimilarity(heroA, heroB)).toBeGreaterThanOrEqual(0.85);
    expect(compositionSimilarity(heroA, checklist)).toBeLessThan(0.6);
  });
});

describe('batch diversity — the 1/2/5 clone scenario', () => {
  const FAMILY_BY_TEMPLATE: Record<string, string> = {
    'number-hook.hero-timeline': 'NUMBER_HOOK',
    'calculator.equation': 'CALCULATOR',
    'editorial.photo-split': 'EDITORIAL',
    'savings-challenge.challenge-card': 'SAVINGS_CHALLENGE',
    'comparison.cadence-table': 'COMPARISON',
    'checklist.utility-card': 'CHECKLIST',
  };
  const HOOKS = ['NUMBER', 'QUESTION', 'CONTRAST'];
  const STRATS = ['CODE_BIG_NUMBER', 'CODE_HEADLINE', 'CODE_COMPARISON'];
  const CTAS = ['Get the plan', 'See the math', 'Start today'];
  const item = (
    i: number,
    archetype: string | undefined,
    headline: string,
    templateKey = 'number-hook.hero-timeline',
  ) => ({
    id: `c${i}`,
    headline,
    family: FAMILY_BY_TEMPLATE[templateKey] ?? 'NUMBER_HOOK',
    hookType: HOOKS[i % 3]!,
    templateKey,
    cta: CTAS[i % 3]!,
    visualStrategy: STRATS[i % 3]!,
    compositionArchetype: archetype,
  });

  it('violates when three creatives share a composition archetype (current batch-3 weakness)', () => {
    const batch = [
      item(1, 'TIMELINE', 'Flexible, Not Perfect: How $5K Actually Happens'),
      item(2, 'TIMELINE', 'Weekly Saver? Move $96.15 Every Week'),
      item(5, 'TIMELINE', 'Monthly Saver? Move $416.67 Every Month'),
      item(3, 'PHOTO_EDITORIAL', 'Why $5,000 Is More Doable', 'editorial.photo-split'),
      item(4, 'CHALLENGE_GRID', 'The $5K Year Tracker', 'savings-challenge.challenge-card'),
      item(6, 'COMPARISON_TABLE', 'One Goal. Three Ways to $5K.', 'comparison.cadence-table'),
    ];
    const report = checkBatchDiversity(batch);
    expect(report.passed).toBe(false);
    expect(report.violations.join(' ')).toMatch(/3 creatives share composition archetype TIMELINE/);
  });

  it('requires ≥4 distinct archetypes in a normal six-batch', () => {
    const batch = [
      item(1, 'TIMELINE', 'Flexible, Not Perfect: How $5K Happens'),
      item(2, 'TIMELINE', 'Weekly Saver? Move $96.15 Every Week'),
      item(3, 'CALCULATOR', 'The $416.67 Math, Done for You', 'calculator.equation'),
      item(4, 'TIMELINE', 'Monthly Saver? Move $416.67 Monthly'),
      item(
        5,
        'TIMELINE',
        'Quiet Twelve-Checkpoint Challenge Card',
        'savings-challenge.challenge-card',
      ),
      item(6, 'TIMELINE', 'Simple Photo Story About Saving', 'editorial.photo-split'),
    ];
    const report = checkBatchDiversity(batch);
    expect(report.passed).toBe(false);
    expect(report.violations.join(' ')).toMatch(/distinct composition archetypes/);
  });

  it('passes a healthy batch (≤2 per archetype, 4+ distinct)', () => {
    const batch = [
      item(1, 'TIMELINE', 'Flexible, Not Perfect: How $5K Happens'),
      item(2, 'TIMELINE', 'Weekly Saver? Move $96.15 Every Week'),
      item(3, 'CALCULATOR', 'The $416.67 Math, Done for You', 'calculator.equation'),
      item(4, 'PHOTO_EDITORIAL', 'Simple Photo Story About Saving', 'editorial.photo-split'),
      item(
        5,
        'CHALLENGE_GRID',
        'Quiet Twelve-Checkpoint Challenge Card',
        'savings-challenge.challenge-card',
      ),
      item(6, 'CHECKLIST', 'Before Payday: Five Setup Steps', 'checklist.utility-card'),
    ];
    expect(checkBatchDiversity(batch).passed).toBe(true);
  });
});

describe('selection enforces composition diversity', () => {
  let seq = 0;
  const candidate = (over: Partial<CreativeCandidate>): CreativeCandidate => ({
    angle: 'test',
    audience: 'savers',
    intent: 'save',
    hookType: 'NUMBER',
    headline: 'Paid Every 2 Weeks? Save $192.31 Per Paycheck',
    subheadline: '26 paychecks',
    cta: ['See the plan', 'Get the tracker', 'Start today', 'Save this'][seq++ % 4]!,
    scrollStopMechanism: 'SPECIFIC_NUMBER',
    visualStrategy: 'CODE_BIG_NUMBER',
    density: 'MEDIUM',
    visualFocalPoint: 'number',
    informationStructure: 'hero',
    numbers: [],
    ...over,
  });

  it('keeps at most two TIMELINE compositions even when strategies differ, and spreads archetypes', () => {
    const pool = [
      candidate({ headline: 'Monthly Hero: $416.67 x 12 Months' }), // BIG_NUMBER → hero-timeline (TIMELINE)
      candidate({ headline: 'Biweekly Hero: $192.31 x 26 Checks' }), // BIG_NUMBER → TIMELINE
      candidate({
        headline: 'Stop Saving Whatever Is Left Over',
        visualStrategy: 'CODE_HEADLINE',
        angle: 'automation',
        hookType: 'MISTAKE',
      }), // HEADLINE → hero-timeline (TIMELINE)
      candidate({
        headline: 'One Goal, Three Ways to Fund It',
        visualStrategy: 'CODE_COMPARISON',
        hookType: 'CONTRAST',
      }),
      candidate({
        headline: 'Checklist: Your First Payday Transfer',
        visualStrategy: 'CODE_CHECKLIST',
        hookType: 'LIST',
        checklistItems: ['Choose your cadence', 'Set the amount', 'Schedule the transfer'],
      }),
      candidate({
        headline: 'Twelve Quiet Checkpoints to $5K',
        visualStrategy: 'CODE_CHART',
        hookType: 'CHALLENGE',
      }),
      candidate({
        headline: 'The $96.15 Weekly Habit, Tracked',
        visualStrategy: 'CODE_STEP_PLAN',
        hookType: 'PROCESS',
      }),
    ];
    const selected = selectFinalists(pool, 6, { targetRunway: 0 });
    const archetypes = selected.map((c) => {
      if (c.visualStrategy.startsWith('RUNWAY_')) return 'PHOTO';
      // mirror the selector's mapping
      const variant =
        c.visualStrategy === 'CODE_BIG_NUMBER'
          ? 'hero-timeline'
          : c.visualStrategy === 'CODE_COMPARISON'
            ? 'cadence-table'
            : c.visualStrategy === 'CODE_CHECKLIST'
              ? 'utility-checklist'
              : c.visualStrategy === 'CODE_CHART' || c.visualStrategy === 'CODE_STEP_PLAN'
                ? 'challenge-card'
                : /paycheck|biweekly/i.test(`${c.angle} ${c.headline}`)
                  ? 'paycheck-hero'
                  : 'hero-timeline';
      return archetypeForLayout(variant);
    });
    const timelineCount = archetypes.filter((a) => a === 'TIMELINE').length;
    expect(timelineCount).toBeLessThanOrEqual(2);
    expect(new Set(archetypes).size).toBeGreaterThanOrEqual(4);
  });
});

// ---------------------------------------------------------------------------
// Pin identity / UTM (Part 2)
// ---------------------------------------------------------------------------

describe('deterministic UTM destination', () => {
  it('is deterministic and stable for the same creative', () => {
    const a = pinDestinationUrl({
      base: 'https://budgettrellis.com/',
      slug: 'how-to-save-5000',
      creativePublicId: 'abc123defg',
    });
    const b = pinDestinationUrl({
      base: 'https://budgettrellis.com',
      slug: 'how-to-save-5000',
      creativePublicId: 'abc123defg',
    });
    expect(a).toBe(b);
    expect(a).toBe(
      'https://budgettrellis.com/article/how-to-save-5000?utm_source=pinterest&utm_medium=organic&utm_campaign=pinterest-organic&utm_content=abc123defg',
    );
  });

  it('differs per creative public id (no shared identity across pins)', () => {
    const a = pinDestinationUrl({
      base: 'https://budgettrellis.com',
      slug: 's',
      creativePublicId: 'one',
    });
    const b = pinDestinationUrl({
      base: 'https://budgettrellis.com',
      slug: 's',
      creativePublicId: 'two',
    });
    expect(new URL(a).searchParams.get('utm_content')).toBe('one');
    expect(new URL(b).searchParams.get('utm_content')).toBe('two');
  });
});

// ---------------------------------------------------------------------------
// Attribution ingestion idempotency (Part 3)
// ---------------------------------------------------------------------------

const state = vi.hoisted(() => ({
  creates: [] as unknown[],
  shouldThrowP2002: false,
  prismaError: null as unknown,
}));
const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('@budgettrellis/database', () => ({
  getDb,
  Prisma: {
    PrismaClientKnownRequestError: class extends Error {
      code: string;
      constructor(message: string, code: string) {
        super(message);
        this.code = code;
      }
    },
  },
}));

describe('recordAttributionEvent', () => {
  beforeEach(() => {
    state.creates = [];
    state.shouldThrowP2002 = false;
    getDb.mockReturnValue({
      attributionEvent: {
        create: vi.fn(async (args: unknown) => {
          if (state.shouldThrowP2002) {
            throw new (class extends Error {
              code = 'P2002';
            })('duplicate');
          }
          state.creates.push(args);
        }),
        deleteMany: vi.fn(async () => ({ count: 0 })),
      },
    });
  });
  afterEach(() => vi.clearAllMocks());

  it('records successfully when the probabilistic retention cleanup path is selected', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      await expect(
        recordAttributionEvent({
          projectId: 'p1',
          anonId: 'abcd1234efgh5678',
          event: 'LANDING',
          landingPath: '/article/test',
        }),
      ).resolves.toEqual({ recorded: true });
      const cleanup = getDb().attributionEvent.deleteMany;
      expect(cleanup).toHaveBeenCalledOnce();
      expect(cleanup.mock.calls[0][0].where.day.lt).toBeInstanceOf(Date);
    } finally {
      random.mockRestore();
    }
  });

  it('records a valid anonymous event once and treats duplicates as no-ops', async () => {
    const input = {
      projectId: 'p1',
      anonId: 'abcd1234efgh5678',
      event: 'LANDING' as const,
      landingPath: '/article/how-to-save-5000',
      attribution: {
        source: 'pinterest',
        medium: 'organic',
        campaign: 'pinterest-organic',
        content: 'abc123defg',
      },
    };
    await expect(recordAttributionEvent(input)).resolves.toEqual({ recorded: true });
    state.shouldThrowP2002 = true;
    await expect(recordAttributionEvent(input)).resolves.toEqual({
      recorded: false,
      reason: 'duplicate',
    });
  });

  it('skips obvious bots and malformed anon ids without touching storage', async () => {
    await expect(
      recordAttributionEvent({
        projectId: 'p1',
        anonId: 'abcd1234efgh5678',
        event: 'ARTICLE_VIEW',
        landingPath: '/x',
        userAgent: 'Mozilla/5.0 (compatible; Pinterestbot/1.0)',
      }),
    ).resolves.toMatchObject({ recorded: false, reason: 'bot' });
    await expect(
      recordAttributionEvent({
        projectId: 'p1',
        anonId: '<script>',
        event: 'ARTICLE_VIEW',
        landingPath: '/x',
      }),
    ).resolves.toMatchObject({ recorded: false, reason: 'invalid anon id' });
    expect(state.creates).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Revenue attribution: actual vs estimated (Part 11)
// ---------------------------------------------------------------------------

describe('estimateCreativeRevenue', () => {
  it('splits daily revenue by attributed-view share, excludes demo rows and pageview-less days', () => {
    const attributionByDay = new Map([
      [
        '2026-09-18',
        new Map([
          ['aaa', 60],
          ['bbb', 40],
        ]),
      ],
      ['2026-09-19', new Map([['aaa', 10]])], // day has revenue but no pageviews → contributes nothing
    ]);
    const revenueDays = [
      {
        date: '2026-09-18',
        revenueCents: 10_000,
        pageviews: 1000,
        provider: 'coinzilla',
        site: 'main',
        isDemo: false,
      },
      // A day with revenue but no attributed views and no pageviews contributes nothing.
      {
        date: '2026-09-17',
        revenueCents: 5_000,
        pageviews: 0,
        provider: 'adsense',
        site: 'main',
        isDemo: false,
      },
      {
        date: '2026-09-19',
        revenueCents: 99_999,
        pageviews: 0,
        provider: 'demo',
        site: 'main',
        isDemo: true,
      },
    ];
    const estimates = estimateCreativeRevenue(attributionByDay, revenueDays);
    // Day 18: 10000 total revenue over 1000 pageviews × view share.
    expect(estimates.get('aaa')).toBe(600);
    expect(estimates.get('bbb')).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// Monetization disabled-state behavior (Part 8-9)
// ---------------------------------------------------------------------------

describe('normalizeAdsConfig', () => {
  it('degrades garbage/unknown input to fully disabled (ads can never break the page)', () => {
    expect(normalizeAdsConfig(null)).toEqual({ enabled: false, provider: 'none', providers: {} });
    expect(normalizeAdsConfig('nonsense').enabled).toBe(false);
    expect(normalizeAdsConfig({ enabled: true, provider: 'coinzilla' }).enabled).toBe(false);
  });

  it('does not enable a provider on ACTIVE without valid typed ids', () => {
    expect(
      normalizeAdsConfig({
        providers: {
          coinzilla: { status: 'ACTIVE', placements: { ARTICLE_BOTTOM: 'not-a-zone' } },
        },
      }).enabled,
    ).toBe(false);
    expect(
      normalizeAdsConfig({
        providers: { adsense: { status: 'ACTIVE', clientId: 'ca-pub-123', slots: {} } },
      }).enabled,
    ).toBe(false);
  });

  it('enables ONLY a fully-configured ACTIVE provider', () => {
    const cfg = normalizeAdsConfig({
      providers: { coinzilla: { status: 'ACTIVE', placements: { ARTICLE_BOTTOM: '1234567' } } },
    });
    expect(cfg.enabled).toBe(true);
    expect(cfg.provider).toBe('coinzilla');
  });

  it('maps the legacy v1 AdSense shape onto the status model', () => {
    const cfg = normalizeAdsConfig({
      enabled: true,
      provider: 'adsense',
      adsense: { clientId: 'ca-pub-1234567890', slots: { ARTICLE_BOTTOM: '12345678' } },
    });
    expect(cfg.enabled).toBe(true);
    expect(cfg.provider).toBe('adsense');
    expect(cfg.providers.adsense?.status).toBe('ACTIVE');
  });
});

// ---------------------------------------------------------------------------
// Revenue CSV import idempotency (Part 10)
// ---------------------------------------------------------------------------

describe('importRevenueCsv', () => {
  const upserts: { where: unknown }[] = [];
  beforeEach(() => {
    upserts.length = 0;
    getDb.mockReturnValue({
      project: { findFirstOrThrow: vi.fn(async () => ({ id: 'proj-1' })) },
      revenueDaily: {
        upsert: vi.fn(async (args: { where: unknown }) => {
          upserts.push({ where: args.where });
        }),
      },
    });
  });
  afterEach(() => vi.clearAllMocks());

  const csv =
    'date,provider,site,revenue,impressions,clicks,pageviews,sessions,currency\n2026-09-18,coinzilla,main,12.34,41000,310,9800,7200,USD\n2026-09-18,adsterra,main,1.00,2000,20,900,800,USD';

  it('upserts rows keyed by (provider, site, date) — re-importing produces the SAME keys', async () => {
    const first = await importRevenueCsv(csv);
    expect(first.rowsImported).toBe(2);
    expect(upserts).toHaveLength(2);
    const firstKeys = JSON.stringify(upserts.map((u) => u.where));
    upserts.length = 0;
    const second = await importRevenueCsv(csv);
    expect(second.rowsImported).toBe(2);
    const secondKeys = JSON.stringify(upserts.map((u) => u.where));
    expect(secondKeys).toBe(firstKeys);
  });

  it('skips invalid rows without aborting the import', async () => {
    const result = await importRevenueCsv(
      '2026-13-45,bad,main,5\n2026-09-18,coinzilla,main,5.00\nnot-a-date,x,y,z',
    );
    expect(result.rowsImported).toBe(1);
    expect(result.rowsSkipped).toBe(2);
  });
});
