import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Pinterest Engine V2 service guards: math-guard persistence + deterministic
 * repair + MATH_BLOCKED gating, board recommendation, and the publication
 * safety validator. Mock DB mirrors the Prisma surface used.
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
  article?: ArticleRow;
}

interface ArticleRow {
  id: string;
  projectId: string;
  title: string;
  slug: string;
  status: string;
  excerpt: string;
  content: { blocks: unknown[] };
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
}));

function makeDb() {
  const db = {
    creative: {
      findUnique: vi.fn(
        async ({ where, include }: { where: { id: string }; include?: { article?: boolean } }) => {
          const row = state.creatives.get(where.id);
          if (!row) return null;
          return include?.article
            ? {
                ...row,
                article: row.articleId ? (state.articles.get(row.articleId) ?? null) : null,
              }
            : { ...row };
        },
      ),
      findUniqueOrThrow: vi.fn(
        async ({ where, include }: { where: { id: string }; include?: { article?: boolean } }) => {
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
        }: {
          where: {
            projectId?: string;
            articleId?: string;
            status?: { in?: string[]; not?: string };
          };
        }) =>
          [...state.creatives.values()].filter(
            (c) =>
              (!where.projectId || c.projectId === where.projectId) &&
              (!where.articleId || c.articleId === where.articleId) &&
              (!where.status?.in || where.status.in.includes(c.status)) &&
              (!where.status?.not || c.status !== where.status.not),
          ),
      ),
      findFirst: vi.fn(async () => null),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<CreativeRow> }) => {
          const row = state.creatives.get(where.id);
          if (!row) throw new Error('not found');
          Object.assign(row, data);
          return { ...row };
        },
      ),
      create: vi.fn(async ({ data }: { data: Partial<CreativeRow> }) => {
        const row = { status: 'CONCEPT', ...data } as CreativeRow;
        state.creatives.set(row.id, row);
        return row;
      }),
    },
    article: {
      findUnique: vi.fn(
        async ({ where, select }: { where: { id: string }; select?: Record<string, boolean> }) => {
          const row = state.articles.get(where.id);
          if (!row) return null;
          if (select?.categoryId || select?.category)
            return { categoryId: 'cat-1', category: { slug: 'saving-money' } };
          return { ...row };
        },
      ),
    },
    board: { findMany: vi.fn(async () => state.boards.map((b) => ({ ...b }))) },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db)),
  };
  return db;
}

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('@budgettrellis/database', () => ({ getDb, Prisma: { JsonNull: Symbol('JsonNull') } }));

import {
  guardCreativeMath,
  recommendBoardForCreative,
  validateCreativePublishSafety,
} from './creative-guard';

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
    ],
  },
};

function seedCreative(over: Partial<CreativeRow> = {}): CreativeRow {
  const row: CreativeRow = {
    id: over.id ?? 'cr-1',
    projectId: 'proj-1',
    articleId: 'art-1',
    templateKey: 'curiosity.question-card',
    family: 'CURIOSITY',
    hookType: 'QUESTION',
    layout: 'question-card',
    headline: 'Can you save $13.69 a day?',
    subtitle: "That's all $5,000 takes",
    cta: 'Find out how',
    data: { caption: '$13.69 daily · $416.67 monthly' },
    contentHash: 'h1',
    status: 'CONCEPT',
    mediaAssetId: null,
    generationMeta: {},
    ...over,
  };
  state.creatives.set(row.id, row);
  return row;
}

beforeEach(() => {
  state.creatives.clear();
  state.articles.clear();
  state.boards = [
    {
      id: 'b1',
      name: 'Paycheck Budgeting',
      slug: 'paycheck-budgeting',
      enabled: true,
      categorySlug: null,
      keywords: ['paycheck', 'paid every', 'biweekly', 'payday', 'per paycheck'],
    },
    {
      id: 'b2',
      name: 'Savings Challenges',
      slug: 'savings-challenges',
      enabled: true,
      categorySlug: null,
      keywords: ['challenge', 'tracker', 'milestone', '12-month'],
    },
    {
      id: 'b3',
      name: 'Saving Money',
      slug: 'saving-money',
      enabled: true,
      categorySlug: 'saving-money',
      keywords: ['save', 'savings', 'goal', 'monthly', 'weekly', 'daily'],
    },
  ];
  state.articles.set(ARTICLE.id, ARTICLE);
  getDb.mockReset();
  getDb.mockReturnValue(makeDb());
});

afterEach(() => vi.clearAllMocks());

describe('guardCreativeMath persistence', () => {
  it('repairs rounding drift in place and stores a passing guard', async () => {
    const row = seedCreative();
    const result = await guardCreativeMath(row.id);
    expect(result.status).toBe('PASS');
    expect(result.repaired).toEqual(['$13.69 → $13.70']);
    expect(row.headline).toBe('Can you save $13.70 a day?');
    expect(row.data['caption'] as string).toBe('$13.70 daily · $416.67 monthly');
    expect((row.generationMeta as { mathGuard: { status: string } }).mathGuard.status).toBe('PASS');
  });

  it('stores BLOCKED without touching content when cadence semantics are ambiguous', async () => {
    const row = seedCreative({
      id: 'cr-2',
      headline: 'Waiting for "extra" money?',
      templateKey: 'problem-solution.split',
      family: 'PROBLEM_SOLUTION',
      hookType: 'PROBLEM',
      data: {
        vs: {
          left: 'Waiting for "extra" money',
          right: '$208.33 auto-transfers',
          leftLabel: 'BALANCE: $0',
          rightLabel: '12 MO: $5,000',
          verdict: 'Automation beats motivation',
        },
      },
    });
    const result = await guardCreativeMath(row.id);
    expect(result.status).toBe('BLOCKED');
    expect((row.data['vs'] as { right: string }).right).toBe('$208.33 auto-transfers'); // unchanged
    expect((row.generationMeta as { mathGuard: { status: string } }).mathGuard.status).toBe(
      'BLOCKED',
    );
  });
});

describe('board recommendation', () => {
  it('routes a paycheck concept to Paycheck Budgeting', async () => {
    const rec = await recommendBoardForCreative({
      headline: 'Paid Every 2 Weeks? Save $192.31 Per Paycheck',
      hookType: 'NUMBER',
      articleId: 'art-1',
    });
    expect(rec.boardName).toBe('Paycheck Budgeting');
    expect(rec.confidence).toBeGreaterThanOrEqual(0.6);
  });

  it('routes a tracker concept to Savings Challenges', async () => {
    const rec = await recommendBoardForCreative({
      headline: 'The 12-Month $5K Challenge Tracker',
      hookType: 'CHALLENGE',
      articleId: 'art-1',
    });
    expect(rec.boardName).toBe('Savings Challenges');
  });

  it('falls back with low confidence when nothing matches', async () => {
    const rec = await recommendBoardForCreative({ headline: 'zzz qqq', hookType: 'NUMBER' });
    expect(rec.confidence).toBeLessThanOrEqual(0.3);
  });
});

describe('publication safety validator', () => {
  it('blocks unapproved creatives with explicit failed checks', async () => {
    const row = seedCreative();
    const result = await validateCreativePublishSafety(row.id);
    expect(result.ready).toBe(false);
    expect(result.issues.join(' ')).toMatch(/creative-approved/);
    expect(result.issues.join(' ')).toMatch(/math-qa/); // not checked yet
  });

  it('blocks math-blocked creatives even if otherwise complete', async () => {
    const row = seedCreative({
      id: 'cr-3',
      status: 'APPROVED',
      mediaAssetId: 'asset-1',
      generationMeta: {
        mathGuard: { status: 'BLOCKED' },
        renderQa: { passed: true },
        similarity: { state: 'UNIQUE' },
        board: { boardId: 'b3', boardName: 'Saving Money', confidence: 0.8, reason: 'test' },
      },
    });
    // simulate a rendered asset
    state.creatives.set(row.id, { ...row, mediaAssetId: 'asset-1' });
    const db = makeDb();
    getDb.mockReturnValue(db);
    (db.creative.findUnique as ReturnType<typeof vi.fn>).mockImplementation(async () => ({
      ...row,
      mediaAsset: { width: 1000, height: 1500 },
      article: ARTICLE,
    }));
    const result = await validateCreativePublishSafety(row.id);
    expect(result.ready).toBe(false);
    expect(result.issues.join(' ')).toMatch(/math-qa/);
  });

  it('fails closed for legacy QA without an asset/spec stamp', async () => {
    const row = seedCreative({
      id: 'cr-4',
      status: 'APPROVED',
      generationMeta: {
        mathGuard: { status: 'PASS', issues: [], assertions: [], checkedAt: 'now' },
        renderQa: { passed: true, issues: [], metrics: {} },
        similarity: { state: 'UNIQUE', score: 0, reason: 'r', checkedAt: 'now' },
        board: { boardId: 'b3', boardName: 'Saving Money', confidence: 0.8, reason: 'test' },
      },
    });
    const db = makeDb();
    getDb.mockReturnValue(db);
    (db.creative.findUnique as ReturnType<typeof vi.fn>).mockImplementation(async () => ({
      ...row,
      mediaAsset: { width: 1000, height: 1500 },
      article: ARTICLE,
    }));
    const result = await validateCreativePublishSafety(row.id);
    expect(result.ready).toBe(false);
    expect(result.issues.join(' ')).toContain('current-render-qa');
  });
});

describe('similarity calculation characterization', () => {
  it('freezes the stored verdict before separating calculation from persistence', async () => {
    const row = seedCreative({ id: 'own', generationMeta: { batchSeq: 1 } });
    const other = seedCreative({ id: 'other', generationMeta: { batchSeq: 1 } });
    getDb().creative.findMany.mockResolvedValue([other]);
    const { assessCreativeSimilarity } = await import('./creative-guard');
    const result = await assessCreativeSimilarity(row.id);
    expect({ ...result, checkedAt: 'frozen' }).toMatchInlineSnapshot(`
      {
        "checkedAt": "frozen",
        "layers": {
          "layoutGrid": null,
          "perceptual": null,
          "semantic": 1,
          "structural": 1,
        },
        "nearestId": "other",
        "reason": "same-batch other: semantic 1.00 / structural 1.00 / perceptual —",
        "score": 1,
        "state": "DUPLICATE_BLOCKED",
      }
    `);
    expect(state.creatives.get(row.id)?.generationMeta?.['similarity']).toEqual(result);
    const { calculateCreativeSimilarity } = await import('@budgettrellis/creative-engine');
    const input = structuredClone(row);
    const peers = [structuredClone(other)];
    const before = JSON.stringify([input, peers]);
    getDb.mockImplementation(() => {
      throw new Error('pure calculation must not access DB');
    });
    expect({ ...calculateCreativeSimilarity(input, peers), checkedAt: result.checkedAt }).toEqual(
      result,
    );
    expect(JSON.stringify([input, peers])).toBe(before);
  });
});
