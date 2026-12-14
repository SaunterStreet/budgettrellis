import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Creative ideation V3 regression coverage (task list items 1, 3, 4, 11, 12,
 * 13, 14, 15, 16, 18, 20): AI-led candidate pool → deterministic filter →
 * small review batch, with rejected history as negative context (never a
 * deadlock). Provider is faked; NO paid calls run in tests.
 */

interface CreativeRow {
  id: string;
  projectId: string;
  articleId: string | null;
  templateKey: string;
  family: string;
  hookType: string;
  layout: string;
  headline: string;
  subtitle: string;
  cta: string;
  data: Record<string, unknown>;
  contentHash: string;
  status: string;
  mediaAssetId: string | null;
  generationMeta: Record<string, unknown> | null;
}

interface ArticleRow {
  id: string;
  projectId: string;
  title: string;
  slug: string;
  status: string;
  excerpt: string;
  content: { blocks: unknown[] };
  category?: { name: string };
}

const state = vi.hoisted(() => ({
  creatives: new Map<string, CreativeRow>(),
  articles: new Map<string, ArticleRow>(),
  boards: [] as {
    id: string;
    name: string;
    slug: string;
    enabled: boolean;
    categorySlug: string | null;
    keywords: string[];
  }[],
  enqueueCalls: [] as unknown[],
}));

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('@budgettrellis/database', () => ({
  getDb,
  Prisma: {
    PrismaClientKnownRequestError: class extends Error {
      code = 'P2002';
    },
    JsonNull: Symbol('JsonNull'),
  },
}));
vi.mock('@budgettrellis/queue', () => ({
  enqueue: vi.fn(async (job: unknown) => {
    state.enqueueCalls.push(job);
  }),
}));
vi.mock('@budgettrellis/shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@budgettrellis/shared')>();
  return {
    ...actual,
    getStorage: vi.fn(() => ({
      exists: vi.fn(async () => true),
      get: vi.fn(async () => Buffer.from('x')),
      put: vi.fn(async () => ({ key: 'k', bytes: 1 })),
      publicUrl: vi.fn(() => '/media/k'),
    })),
  };
});
vi.mock('./ai-settings', () => ({
  createRoutedProvider: vi.fn(async () => {
    throw new Error('no provider in test');
  }),
  getAiSettings: vi.fn(async () => ({ aiAssistedPercent: 30 })),
}));

function makeDb() {
  const db = {
    creative: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        state.creatives.get(where.id) ? { ...state.creatives.get(where.id) } : null,
      ),
      findUniqueOrThrow: vi.fn(
        async ({
          where,
          include,
        }: {
          where: { id: string };
          include?: Record<string, boolean>;
        }) => {
          const row = state.creatives.get(where.id);
          if (!row) throw new Error('not found');
          return include?.article
            ? {
                ...row,
                article: row.articleId ? (state.articles.get(row.articleId) ?? null) : null,
              }
            : { ...row };
        },
      ),
      findMany: vi.fn(
        async ({
          where,
          take,
        }: {
          where?: {
            projectId?: string;
            articleId?: string;
            id?: { not?: string };
            status?: { in?: string[]; notIn?: string[] };
          };
          take?: number;
        }) => {
          let rows = [...state.creatives.values()].filter(
            (c) =>
              (!where?.projectId || c.projectId === where.projectId) &&
              (!where?.articleId || c.articleId === where.articleId) &&
              (!where?.id?.not || c.id !== where.id.not) &&
              (!where?.status?.in || where.status.in.includes(c.status)) &&
              (!where?.status?.notIn || !where.status.notIn.includes(c.status)),
          );
          if (take) rows = rows.slice(0, take);
          return rows.map((r) => ({ ...r }));
        },
      ),
      findFirst: vi.fn(async ({ where }: { where?: { contentHash?: string } }) =>
        where?.contentHash
          ? ([...state.creatives.values()].find((c) => c.contentHash === where.contentHash) ?? null)
          : null,
      ),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<CreativeRow> }) => {
          const row = state.creatives.get(where.id);
          if (!row) throw new Error('not found');
          Object.assign(row, data);
          return { ...row };
        },
      ),
      createMany: vi.fn(async ({ data }: { data: Partial<CreativeRow>[] }) => {
        let count = 0;
        for (const row of data) {
          if ([...state.creatives.values()].some((c) => c.contentHash === row.contentHash))
            continue;
          state.creatives.set(row.id!, row as CreativeRow);
          count++;
        }
        return { count };
      }),
      create: vi.fn(async ({ data }: { data: Partial<CreativeRow> }) => {
        const row = {
          status: 'CONCEPT',
          id: `cr-${state.creatives.size + 1}`,
          ...data,
        } as CreativeRow;
        state.creatives.set(row.id, row);
        return row;
      }),
    },
    article: {
      findUnique: vi.fn(
        async ({ where }: { where: { id: string } }) => state.articles.get(where.id) ?? null,
      ),
      findUniqueOrThrow: vi.fn(
        async ({
          where,
          include,
        }: {
          where: { id: string };
          include?: Record<string, boolean>;
        }) => {
          const row = state.articles.get(where.id);
          if (!row) throw new Error('not found');
          return include?.category ? { ...row, category: { name: 'Saving Money' } } : { ...row };
        },
      ),
    },
    mediaAsset: { findMany: vi.fn(async () => []), findFirst: vi.fn(async () => null) },
    board: { findMany: vi.fn(async () => state.boards.map((b) => ({ ...b }))) },
    aiProviderConfig: { findUnique: vi.fn(async () => null) },
    aiSettings: { upsert: vi.fn(async () => ({ aiAssistedPercent: 30 })) },
    $executeRaw: vi.fn(async () => 0),
    $queryRaw: vi.fn(async () => []),
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db)),
  };
  return db;
}

import {
  filterCandidatePool,
  generateCreativeBatch,
  selectFinalists,
  validateStandaloneChecklist,
  weakHeadlineReason,
  type CreativeCandidate,
  type IdeationProvider,
} from './creative-ideation';
import { buildFactSheet } from '@budgettrellis/creative-engine';

const ARTICLE: ArticleRow = {
  id: 'art-1',
  projectId: 'proj-1',
  title: 'How to Save $5,000 in a Year',
  slug: 'how-to-save-5000-in-a-year',
  status: 'READY',
  excerpt: 'A realistic plan with monthly, biweekly, and weekly amounts.',
  content: {
    blocks: [
      {
        type: 'example',
        check: { kind: 'savings-goal', inputs: { goalDollars: 5000, months: 12 } },
      },
      {
        type: 'example',
        check: { kind: 'savings-goal', inputs: { goalDollars: 5000, months: 26 } },
      },
      {
        type: 'example',
        check: { kind: 'savings-goal', inputs: { goalDollars: 5000, months: 52 } },
      },
      { type: 'heading', level: 2, text: 'Track 1: Start With the Monthly Number' },
      { type: 'heading', level: 2, text: 'Why $5,000 a Year Changes Your Options' },
    ],
  },
};

const FACTS = buildFactSheet({ title: ARTICLE.title, blocks: ARTICLE.content.blocks as never })!;

const HEADINGS = [
  'Track 1: Start With the Monthly Number',
  'Why $5,000 a Year Changes Your Options',
];

function candidate(over: Partial<CreativeCandidate>): CreativeCandidate {
  return {
    angle: 'test-angle',
    audience: 'budgeting beginners',
    intent: 'save',
    hookType: 'NUMBER',
    headline: 'Paid Every 2 Weeks? Save $192.31 Per Paycheck',
    subheadline: '26 paychecks fund a $5,000 goal',
    cta: 'See the plan',
    scrollStopMechanism: 'SPECIFIC_NUMBER',
    visualStrategy: 'CODE_BIG_NUMBER',
    density: 'MEDIUM',
    visualFocalPoint: 'the per-paycheck number',
    informationStructure: 'number + payoff',
    numbers: [],
    ...over,
  };
}

beforeEach(() => {
  state.creatives.clear();
  state.articles.clear();
  state.boards.length = 0;
  state.enqueueCalls.length = 0;
  state.articles.set(ARTICLE.id, ARTICLE);
  state.boards.push({
    id: 'board-1',
    name: 'Saving Money',
    slug: 'saving-money',
    enabled: true,
    categorySlug: null,
    keywords: ['save', '5,000', 'savings goal'],
  });
  getDb.mockReturnValue(makeDb());
});
afterEach(() => vi.clearAllMocks());

// ---------------------------------------------------------------------------
// Pure filters
// ---------------------------------------------------------------------------

describe('weak headline filter (Phase 10)', () => {
  it('rejects the production weak hooks and accepts specific ones', () => {
    for (const bad of [
      'Save money',
      'Budget better',
      'Your checklist',
      '$5,000',
      'Your savings plan',
      'Money tips',
    ]) {
      expect(weakHeadlineReason(bad), bad).toBeTruthy();
    }
    for (const good of [
      'Paid Every 2 Weeks? Save $192.31 Per Paycheck',
      '$417/Month vs $192/Paycheck vs $96/Week',
      'Could You Save $13.70 a Day?',
      '$0 → $5,000: A 12-Month Roadmap',
      'Stop Saving Whatever Is Left Over',
      'The $5K Savings Challenge',
    ]) {
      expect(weakHeadlineReason(good), good).toBeNull();
    }
  });
});

describe('standalone checklist validation (Phase 11 / item 13)', () => {
  it('rejects article headings, Track-N references, and questions', () => {
    expect(
      validateStandaloneChecklist(
        [
          'Track 1: Start With the Monthly Number',
          'Why $5,000 a Year Changes Your Options',
          'Choose your cadence',
          'Set the transfer',
        ],
        HEADINGS,
      ).ok,
    ).toBe(false);
    expect(
      validateStandaloneChecklist(
        ['Track 3: Automate Everything', 'Choose your cadence', 'Set the transfer amount'],
        HEADINGS,
      ).ok,
    ).toBe(false);
    expect(
      validateStandaloneChecklist(
        ['Can you save $13.70 a day?', 'Choose your cadence', 'Set the transfer amount'],
        HEADINGS,
      ).ok,
    ).toBe(false);
  });
  it('accepts standalone action items', () => {
    expect(
      validateStandaloneChecklist(
        [
          'Choose your savings cadence',
          'Set the transfer amount',
          'Schedule the transfer for payday',
          'Move savings before spending',
          'Recalculate after a missed transfer',
        ],
        HEADINGS,
      ).ok,
    ).toBe(true);
  });
});

describe('candidate math (items 14-16)', () => {
  it('keeps canonical figures, drops invented ones (AI never decides math)', () => {
    expect(
      filterCandidatePool(
        [candidate({ headline: 'Save $13.70 a Day for a Year', numbers: ['$13.70'] })],
        { facts: FACTS, articleHeadings: HEADINGS, existing: [], rejectionMemory: [] },
      ).eligible,
    ).toHaveLength(1);
    expect(
      filterCandidatePool(
        [candidate({ headline: 'Save $13.99 a Day for a Year', numbers: ['$13.99'] })],
        { facts: FACTS, articleHeadings: HEADINGS, existing: [], rejectionMemory: [] },
      ).funnel.dropped.math,
    ).toBe(1);
  });
  it('item 16: $208.33 with month framing but no twice-monthly semantics is dropped; explicit semantics passes', () => {
    const { funnel } = filterCandidatePool(
      [
        candidate({
          headline: 'Auto-Transfer $208.33 a Month',
          subheadline: 'grow your savings fast',
          numbers: ['$208.33'],
        }),
      ],
      { facts: FACTS, articleHeadings: HEADINGS, existing: [], rejectionMemory: [] },
    );
    expect(funnel.dropped.math).toBe(1);
    const kept = filterCandidatePool(
      [
        candidate({
          headline: 'Save $208.33 Twice a Month',
          subheadline: '24 transfers reach $5,000',
          numbers: ['$208.33'],
        }),
      ],
      { facts: FACTS, articleHeadings: HEADINGS, existing: [], rejectionMemory: [] },
    );
    expect(kept.eligible).toHaveLength(1);
  });
});

describe('filter funnel (item 11 + items 3, 4)', () => {
  const rejectedRow = {
    id: 'r1',
    headline: 'Your $5K Year, Mapped Out',
    family: 'NUMBER_HOOK',
    hookType: 'NUMBER',
    templateKey: 'number-hook.hero-timeline',
    contentHash: 'h-r1',
    status: 'REJECTED',
    visualStrategy: 'CODE_BIG_NUMBER',
  };
  const activeRow = {
    id: 'a1',
    headline: 'The 12-Month $5K Challenge Is On',
    family: 'SAVINGS_CHALLENGE',
    hookType: 'CHALLENGE',
    templateKey: 'savings-challenge.challenge-card',
    contentHash: 'h-a1',
    status: 'RENDERED',
    visualStrategy: 'CODE_CHART',
  };
  const memory = [
    {
      creativeId: 'r1',
      headline: 'Your $5K Year, Mapped Out',
      family: 'NUMBER_HOOK',
      hookType: 'NUMBER',
      templateKey: 'number-hook.hero-timeline',
      visualStrategy: 'CODE_BIG_NUMBER',
      rejection: { reason: 'TOO_GENERIC', at: '2026-09-19T00:00:00Z' },
    },
  ];
  const ctx = {
    facts: FACTS,
    articleHeadings: HEADINGS,
    existing: [rejectedRow, activeRow] as never,
    rejectionMemory: memory,
  };

  it('item 3: an exact rejected headline is never recreated unchanged', () => {
    const { funnel, eligible } = filterCandidatePool(
      [candidate({ headline: 'Your $5K Year, Mapped Out' })],
      ctx,
    );
    expect(funnel.dropped.exactArtifact).toBe(1);
    expect(eligible).toHaveLength(0);
  });

  it('item 4: a paraphrase of a rejected idea is dropped; a materially different successor survives', () => {
    const paraphrase = filterCandidatePool(
      [candidate({ headline: 'Your $5,000 Year, Mapped Out For You' })],
      ctx,
    );
    expect(paraphrase.funnel.dropped.rejectedHistory).toBe(1);
    const different = filterCandidatePool(
      [
        candidate({
          headline: 'Paid Every 2 Weeks? Save $192.31 Per Paycheck',
          visualStrategy: 'CODE_COMPARISON',
        }),
      ],
      ctx,
    );
    expect(different.eligible).toHaveLength(1);
  });

  it('drops candidates too similar to ACTIVE creatives and weak hooks, and reports the funnel', () => {
    const { funnel, eligible } = filterCandidatePool(
      [
        candidate({ headline: 'Save money' }), // weak
        candidate({ headline: 'Save $13.99 a Day for a Year' }), // math
        candidate({ headline: 'The 12-Month $5K Challenge Starts Now' }), // similar to active
        candidate({ headline: 'Could You Save $13.70 a Day?' }), // kept
        candidate({ headline: 'Where Does $416.67 a Month Really Go?' }), // kept
      ],
      { ...ctx, existing: [activeRow] as never, rejectionMemory: [] },
    );
    expect(funnel.candidates).toBe(5);
    expect(funnel.dropped.weak).toBe(1);
    expect(funnel.dropped.math).toBe(1);
    expect(funnel.dropped.similar).toBe(1);
    expect(eligible).toHaveLength(2);
  });

  it('normalizes enum casing/whitespace so good candidates are not lost to capitalization', () => {
    const raw = {
      ...candidate({ headline: '26 Paydays to a $5,000 Finish Line' }),
      intent: ' save ',
      hookType: 'number',
      visualStrategy: 'code_big_number',
      density: 'medium',
    };
    const { funnel, eligible } = filterCandidatePool([raw], {
      facts: FACTS,
      articleHeadings: HEADINGS,
      existing: [],
      rejectionMemory: [],
    });
    expect(funnel.dropped.invalidSchema).toBe(0);
    expect(eligible).toHaveLength(1);
  });

  it('accepts long scrollStopMechanism sentences (providers explain the mechanism)', () => {
    const raw = candidate({
      headline: 'Paid Every 2 Weeks? Save $192.31 Per Paycheck',
      scrollStopMechanism:
        'The specific per-paycheck number stops the scroll because it converts an abstract yearly goal into one concrete decision the viewer can act on this Friday, which is far more motivating than a generic savings slogan.',
    });
    const { funnel, eligible } = filterCandidatePool([raw], {
      facts: FACTS,
      articleHeadings: HEADINGS,
      existing: [],
      rejectionMemory: [],
    });
    expect(funnel.dropped.invalidSchema).toBe(0);
    expect(eligible).toHaveLength(1);
  });

  it('records malformed candidates in funnel notes instead of voiding the pool', () => {
    const { funnel } = filterCandidatePool(
      [{ angle: 'x', headline: 42 }, candidate({ headline: 'Could You Save $13.70 a Day?' })],
      { facts: FACTS, articleHeadings: HEADINGS, existing: [], rejectionMemory: [] },
    );
    expect(funnel.dropped.invalidSchema).toBe(1);
    expect(funnel.notes[0]).toContain('malformed candidate');
  });
});

describe('selection (item 12)', () => {
  it('does not allocate paid visuals when the configured target is zero', () => {
    expect(
      selectFinalists([candidate({ visualStrategy: 'RUNWAY_LIFESTYLE' })], 6, { targetRunway: 0 }),
    ).toEqual([]);
  });
  it('builds a diverse batch: no strategy/hook monoculture', () => {
    const pool = [
      'Payday Math: $192.31 x 26 Checks',
      'Biweekly Pay? Heres the Number',
      'Two Paychecks a Month Math',
      'Could You Save $13.70 a Day?',
      'Can You Find $13.70 a Day?',
      'One Goal, Three Cadences',
      'Monthly vs Weekly vs Daily Saving',
      'The 52-Week $5K Ladder',
      'Checklist: Before Your Next Payday',
    ].map((h, i) =>
      candidate({
        headline: h,
        hookType: i % 3 === 0 ? 'NUMBER' : i % 3 === 1 ? 'QUESTION' : 'CONTRAST',
        visualStrategy:
          i < 3
            ? 'CODE_BIG_NUMBER'
            : i < 5
              ? 'CODE_STEP_PLAN'
              : i < 7
                ? 'CODE_COMPARISON'
                : 'CODE_CHART',
      }),
    );
    const selected = selectFinalists(pool, 6, { targetRunway: 1 });
    expect(selected.length).toBeGreaterThanOrEqual(4);
    const strategies = new Map<string, number>();
    for (const s of selected)
      strategies.set(s.visualStrategy, (strategies.get(s.visualStrategy) ?? 0) + 1);
    expect(Math.max(...strategies.values())).toBeLessThanOrEqual(2);
    const hooks = new Map<string, number>();
    for (const s of selected) hooks.set(s.hookType, (hooks.get(s.hookType) ?? 0) + 1);
    expect(hooks.size).toBeGreaterThanOrEqual(2);
  });
});

// ---------------------------------------------------------------------------
// End-to-end batch generation with the production deadlock scenario
// ---------------------------------------------------------------------------

describe('generateCreativeBatch (items 1, 2, 18, 20)', () => {
  function fakeProvider(pool: unknown[]): IdeationProvider {
    return {
      generateStructured: vi.fn(
        async (): Promise<{ data: unknown; meta: { provider: string; model: string } }> => ({
          data: { candidates: pool },
          meta: { provider: 'zai-test', model: 'glm-test' },
        }),
      ) as never,
    };
  }

  function seedRejectedHistory() {
    // The exact production scenario: every creative the operator saw was
    // rejected (V2 finalists + the weak deterministic four).
    const rejected = [
      ['Your $5K Year, Mapped Out', 'number-hook.hero-timeline'],
      ['Before Your Next Paycheck: 5 Things', 'checklist.utility-card'],
      ['$416.67 × 12', 'calculator.equation'],
      ['Can you save $13.70 a day?', 'curiosity.question-card'],
      ['The 12-Month $5K Challenge', 'savings-challenge.challenge-card'],
      ['Still Waiting for Extra Money?', 'editorial.photo-cover'],
      ['$5,000', 'number-hook.giant-number'],
      ['Your checklist', 'checklist.checkbox-card'],
      ['12-Month $5K Tracker', 'savings-challenge.tracker'],
      ['Why your savings never grow', 'problem-solution.split'],
    ];
    rejected.forEach(([headline, templateKey], i) => {
      headline = headline ?? '';
      templateKey = templateKey ?? 'x';
      state.creatives.set(`rej-${i}`, {
        id: `rej-${i}`,
        projectId: 'proj-1',
        articleId: 'art-1',
        templateKey,
        family: 'NUMBER_HOOK',
        hookType: 'NUMBER',
        layout: 'x',
        headline,
        subtitle: '',
        cta: '',
        data: {},
        contentHash: `hash-rej-${i}`,
        status: 'ARCHIVED',
        mediaAssetId: null,
        generationMeta: { visualStrategy: 'CODE_BIG_NUMBER' }, // legacy rows: no rejection object
      });
    });
  }

  const FRESH_POOL = [
    candidate({
      headline: 'Paid Every 2 Weeks? Save $192.31 Per Paycheck',
      angle: 'paycheck-math',
      visualStrategy: 'CODE_BIG_NUMBER',
      subheadline: '26 paychecks fund the whole goal',
    }),
    candidate({
      headline: '$416.67/Month vs $192.31/Paycheck vs $96.15/Week',
      angle: 'cadence-comparison',
      visualStrategy: 'CODE_COMPARISON',
      hookType: 'CONTRAST',
      subheadline: 'pick the amount that matches your pay',
    }),
    candidate({
      headline: 'Stop Saving Whatever Is Left Over',
      angle: 'automation',
      visualStrategy: 'CODE_HEADLINE',
      hookType: 'MISTAKE',
      subheadline: 'pay yourself first instead',
    }),
    candidate({
      headline: 'The Quiet $5K Challenge for Skeptics',
      angle: 'challenge',
      visualStrategy: 'CODE_CHART',
      hookType: 'CHALLENGE',
      subheadline: 'checkpoints, not hype',
    }),
    candidate({
      headline: 'Checklist: Your First Payday Transfer',
      angle: 'utility',
      visualStrategy: 'CODE_CHECKLIST',
      hookType: 'LIST',
      subheadline: 'five minutes, once',
      cta: 'Save this checklist',
      checklistItems: [
        'Choose your savings cadence',
        'Set the transfer amount',
        'Schedule the transfer for payday',
        'Move savings before spending',
        'Recalculate after a missed transfer',
      ],
    }),
    candidate({
      headline: 'Where a $96.15 Week Actually Goes',
      angle: 'weekly-audit',
      visualStrategy: 'CODE_STEP_PLAN',
      hookType: 'STORY',
      subheadline: 'one week, tracked honestly',
    }),
    candidate({ headline: 'Save money' }), // weak — filtered
    candidate({ headline: 'Your checklist' }), // weak + rejected artifact — filtered
    candidate({ headline: 'Can you save $13.70 a day?' }), // exact rejected artifact — filtered
  ];

  it('items 1+20: total rejection no longer deadlocks — a new batch is created despite 10 rejected rows', async () => {
    seedRejectedHistory();
    const result = await generateCreativeBatch('art-1', {
      count: 6,
      provider: fakeProvider(FRESH_POOL),
    });
    expect(result.ok).toBe(true);
    expect(result.created!.length).toBeGreaterThanOrEqual(4);
    expect(result.created!.length).toBeLessThanOrEqual(6);
    // None of the new creatives recreates a rejected artifact
    const rejectedHeadlines = new Set(
      [...state.creatives.values()].filter((c) => c.status === 'ARCHIVED').map((c) => c.headline),
    );
    for (const c of result.created!) expect(rejectedHeadlines.has(c.headline)).toBe(false);
  });

  it('item 2: rejected rows are preserved untouched', async () => {
    seedRejectedHistory();
    await generateCreativeBatch('art-1', { count: 6, provider: fakeProvider(FRESH_POOL) });
    const rejected = [...state.creatives.values()].filter((c) => c.id.startsWith('rej-'));
    expect(rejected).toHaveLength(10);
    for (const r of rejected) expect(r.status).toBe('ARCHIVED');
  });

  it('item 18: every created creative gets a board recommendation and a render job', async () => {
    seedRejectedHistory();
    const result = await generateCreativeBatch('art-1', {
      count: 6,
      provider: fakeProvider(FRESH_POOL),
    });
    for (const c of result.created!) {
      const row = state.creatives.get(c.id)!;
      expect((row.generationMeta?.['board'] as { boardId?: string })?.boardId).toBe('board-1');
      expect(row.generationMeta?.['batchSeq']).toBe(1);
    }
    expect(state.enqueueCalls.length).toBe(result.created!.length);
  });

  it('reports the funnel so the operator never sees a bare "0 created"', async () => {
    seedRejectedHistory();
    const result = await generateCreativeBatch('art-1', {
      count: 6,
      provider: fakeProvider(FRESH_POOL),
    });
    expect(result.funnel!.candidates).toBe(9);
    expect(result.funnel!.dropped.weak).toBeGreaterThanOrEqual(2);
    expect(result.funnel!.dropped.exactArtifact).toBeGreaterThanOrEqual(1);
    expect(result.funnel!.eligible).toBeGreaterThanOrEqual(4);
    expect(result.funnel!.selected).toBe(result.created!.length);
  });

  it('generates, rejects all, then regenerates without losing history or allowing old artifacts to publish', async () => {
    seedRejectedHistory();
    const first = await generateCreativeBatch('art-1', {
      count: 6,
      provider: fakeProvider(FRESH_POOL),
    });
    expect(first.ok).toBe(true);
    const { rejectCreative } = await import('./creative-lifecycle');
    const { validateCreativePublishSafety } = await import('./creative-guard');
    const firstHashes = first.created!.map((c) => state.creatives.get(c.id)!.contentHash);
    for (const c of first.created!)
      await rejectCreative(c.id, { reason: 'WEAK_HOOK', note: 'Needs a clearer benefit' });
    expect(
      [...state.creatives.values()].filter(
        (c) => !['REJECTED', 'ARCHIVED', 'SUPERSEDED'].includes(c.status),
      ),
    ).toHaveLength(0);
    // Batch 2 proposes MATERIALLY DIFFERENT ideas (as a fresh AI call told
    // about the active batch would).
    const pool2 = [
      candidate({
        headline: '26 Paychecks, One Finished Goal',
        angle: 'paycheck-count',
        visualStrategy: 'CODE_CHART',
        hookType: 'NUMBER',
        subheadline: 'a year of paydays, mapped',
      }),
      candidate({
        headline: 'The Twice-a-Month $208.33 Habit',
        angle: 'twice-monthly',
        visualStrategy: 'CODE_COMPARISON',
        hookType: 'CONTRAST',
        subheadline: '24 transfers, twice a month',
      }),
      candidate({
        headline: 'A $5,000 Year on a Weekly Rhythm',
        angle: 'weekly-rhythm',
        visualStrategy: 'CODE_STEP_PLAN',
        hookType: 'STORY',
        subheadline: '96.15 a week, every week',
      }),
      candidate({
        headline: 'Mistake: Saving Only What Is Left Over',
        angle: 'mistake-contrast',
        visualStrategy: 'CODE_HEADLINE',
        hookType: 'MISTAKE',
        subheadline: 'the fix is ordering, not discipline',
      }),
      candidate({
        headline: 'Twelve Quiet Checkpoints to $5,000',
        angle: 'checkpoint-plan',
        visualStrategy: 'CODE_COMPARISON',
        hookType: 'PROCESS',
        subheadline: 'one honest check-in a month',
      }),
    ];
    const second = await generateCreativeBatch('art-1', {
      count: 5,
      provider: fakeProvider(pool2),
    });
    expect(second.ok).toBe(true);
    expect(first.batchSeq).toBe(1);
    expect(second.batchSeq).toBe(2);
    for (const c of first.created!) {
      expect(state.creatives.get(c.id)!.status).toBe('REJECTED');
      expect(state.creatives.get(c.id)!.generationMeta?.['rejection']).toMatchObject({
        note: 'Needs a clearer benefit',
      });
      expect((await validateCreativePublishSafety(c.id)).ready).toBe(false);
    }
    for (const c of second.created!)
      expect(firstHashes).not.toContain(state.creatives.get(c.id)!.contentHash);
  });

  it('V3: a requested six returns SIX creatives with SIX distinct composition archetypes', async () => {
    seedRejectedHistory();
    const result = await generateCreativeBatch('art-1', {
      count: 6,
      provider: fakeProvider(FRESH_POOL),
    });
    expect(result.ok).toBe(true);
    expect(result.created).toHaveLength(6);
    expect(result.incomplete).toBeUndefined();
    // One archetype per slot: verify from the persisted structural signatures.
    const archetypes: string[] = [];
    for (const c of result.created!) {
      const meta = state.creatives.get(c.id)!.generationMeta as Record<string, unknown>;
      archetypes.push(
        (meta['structuralSignature'] as { compositionArchetype?: string } | undefined)
          ?.compositionArchetype ?? 'MISSING',
      );
    }
    expect(archetypes.every((a) => a !== 'MISSING')).toBe(true);
    expect(new Set(archetypes).size).toBe(6);
  });

  it('V3 FIXTURE F: unfilled slots produce explicit BATCH_INCOMPLETE reasons — never a silent five', async () => {
    seedRejectedHistory();
    const factless = {
      ...ARTICLE,
      title: 'A Gentle Guide to Money Habits',
      content: { blocks: [{ type: 'heading', level: 2, text: 'Only A Heading' }] },
    };
    state.articles.set('art-1', factless);
    const result = await generateCreativeBatch('art-1', {
      count: 6,
      // A narrow pool: every candidate maps to the CHECKLIST composition.
      provider: fakeProvider([
        {
          ...FRESH_POOL[0]!,
          headline: 'Before Your Next Paycheck: A Five-Step Setup',
          visualStrategy: 'CODE_CHECKLIST',
          hookType: 'LIST',
          checklistItems: [
            'Choose your cadence',
            'Set the transfer amount',
            'Schedule the transfer',
          ],
        },
        {
          ...FRESH_POOL[1]!,
          headline: 'The Five-Minute Payday Routine, Written Down',
          visualStrategy: 'CODE_CHECKLIST',
          hookType: 'LIST',
          checklistItems: [
            'Choose your cadence',
            'Set the transfer amount',
            'Schedule the transfer',
          ],
        },
        {
          ...FRESH_POOL[2]!,
          headline: 'Checklist: Make the Next Transfer Automatic',
          visualStrategy: 'CODE_CHECKLIST',
          hookType: 'LIST',
          checklistItems: ['Choose your cadence', 'Set the amount', 'Automate it'],
        },
        {
          ...FRESH_POOL[3]!,
          headline: 'What to Do the Day Your Paycheck Lands',
          visualStrategy: 'CODE_CHECKLIST',
          hookType: 'LIST',
          checklistItems: ['Choose your cadence', 'Set the amount', 'Move it first'],
        },
      ]),
    });
    state.articles.set('art-1', ARTICLE);
    expect(result.incomplete).toBeDefined();
    expect(result.incomplete!.join(' ')).toMatch(/no valid candidate|unfilled|photo/);
  });
});
