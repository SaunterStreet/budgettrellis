import { planFixture } from '../../content-engine/src/fixtures/content-plan-test-helpers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * QA Repair Loop orchestration: AI repair pass (targeted patch, revision
 * safety, claim reconciliation, QA rerun), manual edit save, and the
 * approval invariants (stale QA, blockers, drop-claim no-bypass).
 *
 * The mock database mirrors the Prisma surface the services use (unique
 * (articleId, version) revisions, JSON columns, nested include/select).
 */

const { JsonNull } = vi.hoisted(() => ({ JsonNull: Symbol('JsonNull') }));

interface Block {
  type: string;
  [key: string]: unknown;
}

interface ArticleRow {
  id: string;
  projectId: string;
  title: string;
  slug: string;
  status: string;
  excerpt: string;
  seoTitle: string;
  seoDescription: string;
  content: { blocks: Block[]; contentPlan?: unknown } | null;
  qaReport: unknown;
  qaScore: number | null;
  qaRevisionVersion: number | null;
  lastQaRepair: unknown;
  publishedAt: Date | null;
}

interface RevisionRow {
  id: string;
  articleId: string;
  version: number;
  content: { blocks: Block[]; contentPlan?: unknown };
  note: string;
  source: string;
  meta: Record<string, unknown> | null;
}

interface SourceRow {
  id: string;
  articleId: string;
  claimType: string;
  claim: string;
  url: string | null;
  title: string | null;
  status: string;
}

const state = vi.hoisted(() => ({
  articles: new Map<string, ArticleRow>(),
  revisions: [] as RevisionRow[],
  sources: [] as SourceRow[],
  audits: [] as { action: string; entityId: string; meta: Record<string, unknown> }[],
  generateCalls: [] as { prompt: string; promptVersion: string }[],
  nextPatch: undefined as unknown,
  idSeq: 100,
}));

function makeDb() {
  const pick = (
    row: Record<string, unknown>,
    select: Record<string, unknown> | undefined,
    key: string,
  ) => (select && !(key in select) ? undefined : row[key]);

  const decorate = (
    row: ArticleRow,
    args: { include?: Record<string, unknown>; select?: Record<string, unknown> } | undefined,
  ) => {
    const out: Record<string, unknown> = { ...row };
    const revArgs = args?.include?.['revisions'] ?? args?.select?.['revisions'];
    if (revArgs) {
      const all = state.revisions
        .filter((r) => r.articleId === row.id)
        .sort((a, b) => b.version - a.version);
      const sel = (revArgs as { select?: Record<string, unknown> }).select;
      out['revisions'] = all.map((r) =>
        sel
          ? {
              version: pick(r as unknown as Record<string, unknown>, sel, 'version'),
              source: pick(r as unknown as Record<string, unknown>, sel, 'source'),
            }
          : { ...r },
      );
    }
    if (args?.include?.['sources'] ?? args?.select?.['sources']) {
      out['sources'] = state.sources.filter((s) => s.articleId === row.id).map((s) => ({ ...s }));
    }
    return out;
  };

  const applyData = (row: Record<string, unknown>, data: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(data)) row[k] = v === JsonNull ? null : v;
  };

  const db = {
    topic: {
      findFirst: vi.fn(async () => ({ pinterestIntent: '' })),
    },
    article: {
      findUnique: vi.fn(
        async (args: {
          where: { id: string };
          include?: Record<string, unknown>;
          select?: Record<string, unknown>;
        }) => {
          const row = state.articles.get(args.where.id);
          return row ? decorate(row, args) : null;
        },
      ),
      findUniqueOrThrow: vi.fn(
        async (args: {
          where: { id: string };
          include?: Record<string, unknown>;
          select?: Record<string, unknown>;
        }) => {
          const row = state.articles.get(args.where.id);
          if (!row) throw new Error('Article not found');
          return decorate(row, args);
        },
      ),
      findMany: vi.fn(async (args: { where?: { projectId?: string; id?: { not?: string } } }) =>
        [...state.articles.values()]
          .filter((a) => (args.where?.id?.not ? a.id !== args.where.id.not : true))
          .map((a) => ({ slug: a.slug, title: a.title, excerpt: a.excerpt, status: a.status })),
      ),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = state.articles.get(where.id);
          if (!row) throw new Error('Article not found');
          applyData(row as unknown as Record<string, unknown>, data);
          return { ...row };
        },
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string; status?: string; content?: { equals?: unknown } };
          data: Record<string, unknown>;
        }) => {
          const row = state.articles.get(where.id);
          if (!row) return { count: 0 };
          if (where.status !== undefined && row.status !== where.status) return { count: 0 };
          if (
            where.content?.equals !== undefined &&
            JSON.stringify(row.content) !== JSON.stringify(where.content.equals)
          )
            return { count: 0 };
          applyData(row as unknown as Record<string, unknown>, data);
          return { count: 1 };
        },
      ),
    },
    articleRevision: {
      findMany: vi.fn(async ({ where }: { where: { articleId: string } }) =>
        state.revisions
          .filter((r) => r.articleId === where.articleId)
          .sort((a, b) => b.version - a.version),
      ),
      create: vi.fn(async ({ data }: { data: Partial<RevisionRow> }) => {
        if (
          state.revisions.some((r) => r.articleId === data.articleId && r.version === data.version)
        ) {
          throw new Error('unique (articleId, version) violated');
        }
        const row: RevisionRow = {
          id: `rev-${++state.idSeq}`,
          articleId: data.articleId!,
          version: data.version!,
          content: data.content!,
          note: data.note ?? '',
          source: data.source ?? 'GENERATION',
          meta: (data.meta as Record<string, unknown>) ?? null,
        };
        state.revisions.push(row);
        return { ...row };
      }),
    },
    articleSource: {
      create: vi.fn(async ({ data }: { data: Omit<SourceRow, 'id'> }) => {
        const row = { ...data, id: `source-${++state.idSeq}` };
        state.sources.push(row);
        return row;
      }),
      findMany: vi.fn(async ({ where }: { where: { articleId: string } }) =>
        state.sources.filter((s) => s.articleId === where.articleId).map((s) => ({ ...s })),
      ),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<SourceRow> }) => {
          const row = state.sources.find((s) => s.id === where.id);
          if (!row) throw new Error('Source not found');
          Object.assign(row, data);
          return { ...row };
        },
      ),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const idx = state.sources.findIndex((s) => s.id === where.id);
        if (idx === -1) throw new Error('Source not found');
        state.sources.splice(idx, 1);
      }),
    },
    auditLog: {
      create: vi.fn(
        async ({
          data,
        }: {
          data: {
            action: string;
            entityType: string;
            entityId: string;
            meta?: Record<string, unknown>;
          };
        }) => {
          state.audits.push({
            action: data.action,
            entityId: data.entityId,
            meta: data.meta ?? {},
          });
        },
      ),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(db)),
    $queryRaw: vi.fn(async () => []),
    $executeRaw: vi.fn(async () => []),
  };
  return db;
}

const { getDb, createRoutedProvider } = vi.hoisted(() => ({
  getDb: vi.fn(),
  createRoutedProvider: vi.fn(),
}));

vi.mock('@budgettrellis/database', () => ({ getDb, Prisma: { JsonNull } }));
vi.mock('./ai-settings', () => ({ createRoutedProvider }));

import { approveArticle, runArticleQa, rejectArticleSource } from './articles';
import {
  getQaRepairView,
  repairArticleQaIssues,
  saveManualArticleEdit,
  MAX_AI_REPAIR_PASSES,
} from './qa-repair';

// ---------------------------------------------------------------------------
// Fixture: mirrors the production QA-blocked article shape.
// ---------------------------------------------------------------------------

const CLAIM_PARAGRAPH =
  'Many savers prefer accounts that earn interest on a $416.67 monthly balance—compare options before picking one.';
const NEUTRALIZED =
  'If you want your savings to earn interest on a balance like $416.67, compare savings account options before choosing one.';
const NEUTRALIZED_DROPPING_VALUE =
  'If you want your savings to earn interest, compare savings account options before choosing one.';
const MONEY_PARAGRAPH =
  'A $5,000 savings goal breaks down to about $416.67 per month when you spread it across the year.';
const FILLER = Array.from(
  { length: 12 },
  (_, i) =>
    `Building the habit matters more than the amount, so pick a cadence you can repeat ${i + 1} month after month without renegotiating with yourself.`,
).join(' ');
const EXCERPT =
  'A realistic month-by-month plan to turn a $5,000 savings goal into automatic deposits you can actually keep.';
const SEO =
  'A realistic month-by-month plan to turn a $5,000 savings goal into automatic deposits you can actually keep.';

const baseBlocks = (): Block[] => [
  { type: 'heading', level: 2, text: 'How to Save $5,000 in a Year' },
  { type: 'paragraph', text: MONEY_PARAGRAPH },
  { type: 'paragraph', text: CLAIM_PARAGRAPH },
  { type: 'paragraph', text: FILLER },
  {
    type: 'example',
    title: 'Monthly amount',
    body: 'Saving $5,000 over 12 months means a fixed monthly amount.',
    check: {
      kind: 'savings-goal',
      inputs: { goalDollars: 5000, months: 12 },
      expect: { monthlyDollars: 416.67 },
    },
  },
];

function seed(overrides: Partial<ArticleRow> = {}) {
  const article: ArticleRow = {
    id: 'art-1',
    projectId: 'proj-1',
    title: 'How to Save $5,000 in a Year',
    slug: 'how-to-save-5000-in-a-year',
    status: 'QA',
    excerpt: EXCERPT,
    seoTitle: '',
    seoDescription: SEO,
    content: { blocks: baseBlocks() },
    qaReport: null,
    qaScore: null,
    qaRevisionVersion: 1,
    lastQaRepair: null,
    publishedAt: null,
    ...overrides,
  };
  state.articles.set(article.id, article);
  state.revisions.push({
    id: 'rev-1',
    articleId: article.id,
    version: 1,
    content: { blocks: baseBlocks() },
    note: 'Generated via zai/glm-5.3-flash',
    source: 'GENERATION',
    meta: null,
  });
  state.sources.push(
    {
      id: 'src-claim',
      articleId: article.id,
      claimType: 'SOURCE_REQUIRED_FACT',
      claim: CLAIM_PARAGRAPH,
      url: null,
      title: null,
      status: 'UNVERIFIED',
    },
    {
      id: 'src-calc',
      articleId: article.id,
      claimType: 'CALCULATED_FACT',
      claim: '$5,000 over 12 months equals $416.67 per month.',
      url: 'https://example.com/calc',
      title: 'Calculation',
      status: 'VERIFIED',
    },
  );
  return article;
}

const goodPatch = {
  operation: 'replace_paragraph_text',
  targetBlockIndex: 2,
  text: NEUTRALIZED,
  reason: 'Removed the unsupported population-level claim and kept the recommendation.',
};

beforeEach(() => {
  getDb.mockReset();
  createRoutedProvider.mockReset();
  state.articles.clear();
  state.revisions = [];
  state.sources = [];
  state.audits = [];
  state.generateCalls = [];
  state.nextPatch = undefined;
  state.idSeq = 100;
  // Default provider: returns the planned neutralizing patch, records prompts.
  createRoutedProvider.mockImplementation(async () => ({
    generateStructured: vi.fn(async (req: { prompt: string; promptVersion: string }) => {
      state.generateCalls.push({ prompt: req.prompt, promptVersion: req.promptVersion });
      return {
        data: state.nextPatch ?? goodPatch,
        meta: {
          provider: 'zai',
          model: 'glm-5.3-flash',
          inputTokens: 120,
          outputTokens: 60,
          estimatedCostUsd: 0.0007,
          latencyMs: 900,
        },
      };
    }),
  }));
});

afterEach(() => {
  vi.clearAllMocks();
});

const wiredDb = () => {
  const db = makeDb();
  getDb.mockReturnValue(db);
  return db;
};

describe('AI repair pass', () => {
  it('neutralizes the unsupported claim end-to-end: new revision, QA rerun, reconciliation', async () => {
    wiredDb();
    seed();
    const result = await repairArticleQaIssues('art-1', {
      expectedRevisionVersion: 1,
      actorId: 'user-1',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.newRevisionVersion).toBe(2);
    expect(result.qa.passed).toBe(true);
    expect(result.qa.criticalFailures).toBe(0);
    expect(result.qa.score).toBe(100);
    expect(result.provider).toBe('zai');
    expect(result.model).toBe('glm-5.3-flash');
    expect(result.promptVersion).toBe('qa-repair@v3');
    expect(result.inputTokens).toBe(120);

    // Revisions: v1 preserved, v2 = AI_QA_REPAIR with audit metadata.
    const v1 = state.revisions.find((r) => r.version === 1)!;
    const v2 = state.revisions.find((r) => r.version === 2)!;
    expect(v1.source).toBe('GENERATION');
    expect((v1.content.blocks[2] as unknown as { text: string }).text).toBe(CLAIM_PARAGRAPH);
    expect(v2.source).toBe('AI_QA_REPAIR');
    expect(v2.meta).toMatchObject({
      provider: 'zai',
      model: 'glm-5.3-flash',
      promptVersion: 'qa-repair@v3',
      repairPass: 1,
      inputTokens: 120,
      actorId: 'user-1',
    });

    // ONLY the target block changed.
    for (let i = 0; i < v1.content.blocks.length; i++) {
      const same = JSON.stringify(v1.content.blocks[i]) === JSON.stringify(v2.content.blocks[i]);
      expect(same).toBe(i === 2 ? false : true);
    }

    // Claim ledger: stale claim reconciled away; verified calculated fact kept.
    expect(state.sources.map((s) => s.id)).toEqual(['src-calc']);
    const article = state.articles.get('art-1')!;
    expect((article.content!.blocks[2] as unknown as { text: string }).text).toBe(NEUTRALIZED);
    expect(article.qaRevisionVersion).toBe(2);
    expect(article.status).toBe('QA');
    expect(article.publishedAt).toBeNull();
    expect((article.lastQaRepair as { repairPass: number }).repairPass).toBe(1);

    // Audit trail.
    expect(state.audits.map((a) => a.action)).toEqual(
      expect.arrayContaining(['claim.reconciled', 'article.ai_repair']),
    );
  });

  it('sends only the target block, not the whole article', async () => {
    wiredDb();
    seed();
    await repairArticleQaIssues('art-1', { expectedRevisionVersion: 1 });
    expect(state.generateCalls).toHaveLength(1);
    const prompt = state.generateCalls[0]!.prompt;
    expect(prompt).toContain(CLAIM_PARAGRAPH);
    expect(prompt).not.toContain(FILLER.slice(0, 40));
    expect(prompt.length).toBeLessThan(4000);
  });

  it('rejects a stale patch when the revision moved after preparation', async () => {
    wiredDb();
    seed();
    state.revisions.push({
      id: 'rev-2',
      articleId: 'art-1',
      version: 2,
      content: { blocks: baseBlocks() },
      note: 'Manual edit',
      source: 'HUMAN_EDIT',
      meta: null,
    });
    const result = await repairArticleQaIssues('art-1', { expectedRevisionVersion: 1 });
    expect(result.ok).toBe(false);
    expect(createRoutedProvider).not.toHaveBeenCalled();
    expect(state.revisions.filter((r) => r.version === 3)).toHaveLength(0);
  });

  it('enforces the one-pass repair maximum', async () => {
    wiredDb();
    seed();
    for (const version of [2, 3]) {
      state.revisions.push({
        id: `rev-${version}`,
        articleId: 'art-1',
        version,
        content: { blocks: baseBlocks() },
        note: 'AI QA repair',
        source: 'AI_QA_REPAIR',
        meta: null,
      });
    }
    const result = await repairArticleQaIssues('art-1', { expectedRevisionVersion: 3 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('pass limit');
    expect(MAX_AI_REPAIR_PASSES).toBe(1);
    expect(createRoutedProvider).not.toHaveBeenCalled();
  });

  it('rejects a malformed/unsafe AI patch and preserves the original revision', async () => {
    wiredDb();
    seed();
    state.nextPatch = {
      operation: 'replace_paragraph_text',
      targetBlockIndex: 2,
      text: 'Many savers prefer accounts that earn interest. <script>alert(1)</script> Read more.',
      reason: 'bad',
    };
    const result = await repairArticleQaIssues('art-1', { expectedRevisionVersion: 1 });
    expect(result.ok).toBe(false);
    expect(state.revisions).toHaveLength(1);
    const article = state.articles.get('art-1')!;
    expect((article.content!.blocks[2] as unknown as { text: string }).text).toBe(CLAIM_PARAGRAPH);
    expect(state.sources.map((s) => s.id)).toContain('src-claim'); // claim NOT reconciled
  });

  it('rejects a patch that invents a source URL', async () => {
    wiredDb();
    seed();
    state.nextPatch = {
      operation: 'replace_paragraph_text',
      targetBlockIndex: 2,
      text: 'Savers prefer high-yield accounts according to https://studies.example.com/report and that is a fact.',
      reason: 'cited',
    };
    const result = await repairArticleQaIssues('art-1', { expectedRevisionVersion: 1 });
    expect(result.ok).toBe(false);
    expect(state.revisions).toHaveLength(1);
  });

  it('rejects a patch that removes a protected financial value', async () => {
    wiredDb();
    seed();
    state.nextPatch = {
      operation: 'replace_paragraph_text',
      targetBlockIndex: 2,
      text: NEUTRALIZED_DROPPING_VALUE,
      reason: 'trimmed the number',
    };
    const result = await repairArticleQaIssues('art-1', { expectedRevisionVersion: 1 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('protected financial value');
    expect(state.revisions).toHaveLength(1);
    expect(
      (state.articles.get('art-1')!.content!.blocks[2] as unknown as { text: string }).text,
    ).toBe(CLAIM_PARAGRAPH);
  });

  it('rejects a patch aimed at a block it was not asked to repair', async () => {
    wiredDb();
    seed();
    state.nextPatch = {
      operation: 'replace_paragraph_text',
      targetBlockIndex: 3, // filler paragraph — not the planned target (2)
      text: NEUTRALIZED,
      reason: 'wrong target',
    };
    const result = await repairArticleQaIssues('art-1', { expectedRevisionVersion: 1 });
    expect(result.ok).toBe(false);
    expect(state.revisions).toHaveLength(1);
    expect(
      ((state.articles.get('art-1')!.content!.blocks[3] ?? {}) as { text?: string }).text,
    ).toBe(FILLER);
  });

  it('never approves or publishes; status stays QA and publishedAt stays null', async () => {
    wiredDb();
    seed();
    await repairArticleQaIssues('art-1', { expectedRevisionVersion: 1 });
    const article = state.articles.get('art-1')!;
    expect(article.status).toBe('QA');
    expect(article.publishedAt).toBeNull();
    expect(state.audits.map((a) => a.action)).not.toContain('article.approve');
    expect(state.audits.map((a) => a.action)).not.toContain('article.publish');
  });

  it('normalizes benign replacement shapes (list without ordered) before strict validation', async () => {
    wiredDb();
    // Claim lives in a LIST block; the provider omits the derivable `ordered`.
    const blocks = baseBlocks().map((b, i) =>
      i === 2 ? { type: 'list', ordered: false, items: [CLAIM_PARAGRAPH] } : b,
    );
    seed({ content: { blocks } });
    state.revisions[0]!.content = { blocks };
    state.nextPatch = {
      operation: 'replace_block',
      targetBlockIndex: 2,
      replacement: { type: 'list', items: [NEUTRALIZED] },
      reason: 'Neutralized the claim inside the list item.',
    };
    const result = await repairArticleQaIssues('art-1', { expectedRevisionVersion: 1 });
    expect(result.ok).toBe(true);
    const v2 = state.revisions.find((r) => r.version === 2)!;
    expect(v2.content.blocks[2]).toEqual({ type: 'list', ordered: false, items: [NEUTRALIZED] });
  });

  it('exposes the issue view with eligibility and pass state', async () => {
    wiredDb();
    seed();
    await runArticleQa('art-1'); // populate stored report like production
    const view = await getQaRepairView('art-1');
    expect(view).not.toBeNull();
    const claimsIssue = view!.issues.find((i) => i.checkId === 'claims-sourced')!;
    expect(claimsIssue.category).toBe('SOURCE_REQUIRED');
    expect(claimsIssue.aiRepairable).toBe(true);
    expect(claimsIssue.blockIndex).toBe(2);
    expect(view!.aiEligibleCount).toBeGreaterThanOrEqual(1);
    expect(view!.passesUsed).toBe(0);
    expect(view!.revisionVersion).toBe(1);
  });
});

describe('manual edit', () => {
  const manualInput = (overrides: Record<string, unknown> = {}) => ({
    expectedRevisionVersion: 1,
    title: 'How to Save $5,000 in a Year',
    excerpt: EXCERPT,
    seoTitle: '',
    seoDescription: SEO,
    blocks: baseBlocks().map((b, i) => (i === 2 ? { type: 'paragraph', text: NEUTRALIZED } : b)),
    ...overrides,
  });

  it('creates a HUMAN_EDIT revision, preserves the previous one, and invalidates QA', async () => {
    wiredDb();
    seed();
    const result = await saveManualArticleEdit('art-1', { ...manualInput(), actorId: 'user-1' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.newRevisionVersion).toBe(2);
    const v1 = state.revisions.find((r) => r.version === 1)!;
    expect((v1.content.blocks[2] as unknown as { text: string }).text).toBe(CLAIM_PARAGRAPH);
    const v2 = state.revisions.find((r) => r.version === 2)!;
    expect(v2.source).toBe('HUMAN_EDIT');
    const article = state.articles.get('art-1')!;
    expect(article.qaReport).toBeNull();
    expect(article.qaScore).toBeNull();
    expect(article.qaRevisionVersion).toBeNull();
    expect(article.status).toBe('QA');
    expect(article.publishedAt).toBeNull();
    // Reconciliation applies to manual edits too: the reworded claim no longer blocks.
    expect(state.sources.map((s) => s.id)).toEqual(['src-calc']);
    expect(state.audits.map((a) => a.action)).toContain('article.manual_edit');
  });

  it.each(['manual', 'repair'])(
    'preserves published content when publication wins the %s write lock race',
    async (mode) => {
      const db = wiredDb();
      seed();
      db.$queryRaw.mockImplementation(async () => {
        state.articles.get('art-1')!.status = 'PUBLISHED';
        return [];
      });
      const before = JSON.stringify(state.articles.get('art-1')!.content);
      const result =
        mode === 'manual'
          ? await saveManualArticleEdit('art-1', manualInput())
          : await repairArticleQaIssues('art-1', { expectedRevisionVersion: 1 });
      expect(result.ok).toBe(false);
      expect(state.revisions).toHaveLength(1);
      expect(JSON.stringify(state.articles.get('art-1')!.content)).toBe(before);
    },
  );

  it('rejects malformed block content', async () => {
    wiredDb();
    seed();
    const result = await saveManualArticleEdit(
      'art-1',
      manualInput({ blocks: [{ type: 'paragraph', text: '' }] }),
    );
    expect(result.ok).toBe(false);
    expect(state.revisions).toHaveLength(1);
  });

  it('rejects a stale concurrent edit', async () => {
    wiredDb();
    seed();
    const outcome = await saveManualArticleEdit(
      'art-1',
      manualInput({ expectedRevisionVersion: 0 }),
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.reason).toContain('stale');
    expect(state.revisions).toHaveLength(1);
  });
});

describe('approval invariants', () => {
  it('rejects approval while a critical blocker remains', async () => {
    wiredDb();
    seed();
    await runArticleQa('art-1');
    const outcome = await approveArticle('art-1', { actorId: 'user-1' });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.reason).toContain('critical');
    expect(state.articles.get('art-1')!.status).toBe('QA');
  });

  it('drop-claim cannot bypass QA while the unsupported assertion remains in the text', async () => {
    wiredDb();
    seed();
    // Operator "drops" the claim (rejectSourceAction semantics).
    await rejectArticleSource('src-claim');
    await runArticleQa('art-1');
    const qa = state.articles.get('art-1')!.qaReport as {
      criticalFailures: number;
      checks: { id: string; passed: boolean }[];
    };
    const claimsCheck = qa.checks.find((c) => c.id === 'claims-sourced')!;
    expect(claimsCheck.passed).toBe(false); // still blocks: text unchanged
    const result = await approveArticle('art-1', { actorId: 'user-1' });
    expect(result.ok).toBe(false);
    expect(state.articles.get('art-1')!.status).not.toBe('READY');
  });

  it('rejects approval when content drifted after the last green QA report', async () => {
    wiredDb();
    seed();
    // Repair makes QA green...
    const repaired = await repairArticleQaIssues('art-1', { expectedRevisionVersion: 1 });
    expect(repaired.ok).toBe(true);
    // ...then someone edits content behind the UI's back (stale green report in UI).
    const article = state.articles.get('art-1')!;
    article.content = {
      blocks: article.content!.blocks.map((b, i) =>
        i === 3
          ? {
              type: 'paragraph',
              text: 'See [this guide](/article/does-not-exist) for more details.',
            }
          : b,
      ),
    };
    const outcome = await approveArticle('art-1', { actorId: 'user-1' });
    expect(outcome.ok).toBe(false); // server reruns QA against CURRENT content and rejects
    if (!outcome.ok) expect(outcome.reason).toContain('critical');
  });

  it('approves only with current QA green and every source-required claim verified', async () => {
    wiredDb();
    seed();
    const repaired = await repairArticleQaIssues('art-1', { expectedRevisionVersion: 1 });
    expect(repaired.ok).toBe(true);
    const result = await approveArticle('art-1', { actorId: 'user-1' });
    expect(result.ok).toBe(true);
    const article = state.articles.get('art-1')!;
    expect(article.status).toBe('READY');
    expect(article.publishedAt).toBeNull(); // approve ≠ publish
    expect(state.audits.map((a) => a.action)).toContain('article.approve');
  });

  it('AI repair itself never transitions the article to READY', async () => {
    wiredDb();
    seed();
    const repaired = await repairArticleQaIssues('art-1', { expectedRevisionVersion: 1 });
    expect(repaired.ok).toBe(true);
    // QA is green but only the human pressed nothing yet:
    expect(state.articles.get('art-1')!.status).toBe('QA');
  });
});

// Exact recovered production revision; real QA and repair orchestration, only DB/provider mocked.
import productionRepairFixture from '../../content-engine/src/fixtures/production-article-safe-repair.json';
// Exact retained production article carrying the illustrative $50
// UNBOUND_QUANTITATIVE_PROPOSITION blocker (blocks.33 callout).
import extraMoneyFixture from '../../creative-engine/src/artifact/fixtures/production-corpus/extra-money-article.json';
describe('production safe repair regression', () => {
  it('exposes both repairs, spends $0, preserves history, reruns QA, and remains unapproved after one bounded pass', async () => {
    wiredDb();
    const a = structuredClone(productionRepairFixture.article);
    state.articles.set(a.id, {
      ...a,
      content: a.content as { blocks: Block[] },
      lastQaRepair: null,
      publishedAt: null,
    });
    state.sources.push(...a.sources);
    state.revisions.push(
      ...a.revisions.map((r) => ({
        ...r,
        content: r.content as { blocks: Block[] },
        meta: r.meta as Record<string, unknown> | null,
      })),
    );
    const original = JSON.stringify(state.revisions);
    const before = await runArticleQa(a.id);
    expect(before.criticalFailures).toBe(2);
    expect((await approveArticle(a.id)).ok).toBe(false);
    const view = await getQaRepairView(a.id);
    expect(view?.repairableCount).toBe(2);
    expect(view?.aiEligibleCount).toBe(0);
    expect(view?.issues.find((i) => i.checkId === 'claims-sourced')?.repairLabel).toContain(
      'verified math',
    );
    const result = await repairArticleQaIssues(a.id, {
      expectedRevisionVersion: 1,
      actorId: 'operator',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.qa.passed).toBe(true);
    expect(result.inputTokens).toBe(0);
    expect(result.estimatedCostUsd).toBe(0);
    expect(createRoutedProvider).not.toHaveBeenCalled();
    expect(state.articles.get(a.id)?.status).toBe('QA');
    expect(state.articles.get(a.id)?.publishedAt).toBeNull();
    expect(JSON.stringify(state.revisions.slice(0, -1))).toBe(original);
    expect(state.revisions.at(-1)?.meta?.priorSources).toEqual(
      a.sources.map(({ id, claimType, claim, url, status }) => ({
        id,
        claimType,
        claim,
        url,
        status,
      })),
    );
    expect(state.audits.some((x) => x.action === 'claim.deterministic_repair')).toBe(true);
    expect(state.sources.some((s) => s.claimType === 'SOURCE_REQUIRED_FACT')).toBe(false);
    expect((await repairArticleQaIssues(a.id, { expectedRevisionVersion: 2 })).ok).toBe(false);
  });
  it('keeps an unlocatable arbitrary source assertion blocked during unrelated deterministic repairs', async () => {
    wiredDb();
    seed();
    const row = state.articles.get('art-1')!;
    row.content!.blocks.push({ type: 'paragraph', text: 'Read [missing](/article/not-real).' });
    state.sources.find((s) => s.id === 'src-claim')!.claim =
      'Unproven assertion with no matching target';
    const result = await repairArticleQaIssues('art-1', { expectedRevisionVersion: 1 });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.qa.passed).toBe(false);
    expect(state.sources.some((s) => s.id === 'src-claim' && s.status === 'UNVERIFIED')).toBe(true);
    expect((await approveArticle('art-1')).ok).toBe(false);
  });
});

describe('production $50 illustrative quantitative repair (normal Repair workflow)', () => {
  type ExtraMoneyRow = typeof extraMoneyFixture;
  const seedExtraMoney = (overrides: Partial<ExtraMoneyRow> = {}) => {
    const a = structuredClone(extraMoneyFixture) as ExtraMoneyRow & {
      content: { blocks: Block[]; contentPlan?: unknown };
    };
    state.articles.set(a.id, {
      ...a,
      status: 'QA',
      lastQaRepair: null,
      publishedAt: null,
      ...overrides,
    });
    state.revisions.push({
      id: 'rev-extra-1',
      articleId: a.id,
      version: 1,
      content: structuredClone(a.content),
      note: 'Generated via zai/glm-5.3-flash',
      source: 'GENERATION',
      meta: null,
    });
    return a;
  };

  it('repairs the retained article through the NORMAL repair pass: revision, re-QA, $0, plan untouched', async () => {
    wiredDb();
    const a = seedExtraMoney();
    const planBefore = JSON.stringify(a.content.contentPlan);
    const qaBefore = await runArticleQa(a.id);
    expect(
      (qaBefore.checks.find((c) => c.id === 'content-plan')?.message ?? '').slice(0, 60),
    ).toContain('UNBOUND_QUANTITATIVE_PROPOSITION');
    expect((await approveArticle(a.id)).ok).toBe(false); // blocks approval first

    const view = await getQaRepairView(a.id);
    const planIssue = view?.issues.find((i) => i.checkId === 'content-plan');
    expect(planIssue?.deterministicRepairable).toBe(true);
    expect(planIssue?.aiRepairable).toBe(false);
    expect(planIssue?.repairLabel).toContain('qualitative');

    const result = await repairArticleQaIssues(a.id, {
      expectedRevisionVersion: 1,
      actorId: 'operator',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.newRevisionVersion).toBe(2);
    expect(result.qa.criticalFailures).toBe(0);
    expect(result.qa.passed).toBe(true);
    expect(result.estimatedCostUsd).toBe(0);
    expect(createRoutedProvider).not.toHaveBeenCalled();

    const v2 = state.revisions.find((r) => r.articleId === a.id && r.version === 2)!;
    expect(v2.source).toBe('AI_QA_REPAIR');
    expect(v2.content.contentPlan as unknown).toEqual(JSON.parse(planBefore));
    const callout = (
      state.articles.get(a.id)!.content as { blocks: { type: string; text?: string }[] }
    ).blocks[33]!;
    expect(callout.text).toContain('a set amount of this extra money');
    expect(callout.text).not.toContain('$50');
    // The plan revision is genuinely usable: approval unblocked by re-QA.
    expect((await approveArticle(a.id)).ok).toBe(true);
  });

  it('an ASSERTED (non-illustrative) amount keeps its blocker — no revision, honest refusal', async () => {
    wiredDb();
    const a = structuredClone(extraMoneyFixture) as typeof extraMoneyFixture & {
      content: { blocks: Block[]; contentPlan?: unknown };
    };
    (a.content.blocks[33] as { text: string }).text =
      'Most experts recommend keeping $50 in cash for small emergencies.';
    state.articles.set(a.id, {
      ...a,
      status: 'QA',
      lastQaRepair: null,
      publishedAt: null,
    });
    state.revisions.push({
      id: 'rev-assert-1',
      articleId: a.id,
      version: 1,
      content: structuredClone(a.content),
      note: 'Generated',
      source: 'GENERATION',
      meta: null,
    });
    await runArticleQa(a.id);
    const view = await getQaRepairView(a.id);
    expect(view?.issues.find((i) => i.checkId === 'content-plan')?.deterministicRepairable).toBe(
      false,
    );
    const result = await repairArticleQaIssues(a.id, { expectedRevisionVersion: 1 });
    expect(result.ok).toBe(false);
    expect(state.revisions.filter((r) => r.articleId === a.id)).toHaveLength(1);
    expect((await approveArticle(a.id)).ok).toBe(false); // still blocks
  });
});

describe('planned article revision preservation', () => {
  const planned = () => {
    const generated = planFixture({
      id: 'art-1',
      title: 'How to Save $5,000 in a Year',
      content: { blocks: [baseBlocks()[4]!] },
    });
    const content = {
      contentPlan: generated.plan,
      blocks: baseBlocks().map((b, i) => (i === 4 ? generated.article.content.blocks[0]! : b)),
    };
    const article = seed({ content });
    state.revisions[0]!.content = structuredClone(content);
    return { article, plan: generated.plan };
  };
  it('preserves the plan and previous revision through deterministic link repair', async () => {
    wiredDb();
    const { article, plan } = planned();
    state.sources = state.sources.filter((s) => s.claimType !== 'SOURCE_REQUIRED_FACT');
    article.content!.blocks[2] = {
      type: 'paragraph',
      text: 'Read this [missing guide](/article/missing-route) for more context.',
    };
    state.revisions[0]!.content = structuredClone(article.content!);
    const before = structuredClone(state.revisions[0]!.content);
    await runArticleQa(article.id);
    const result = await repairArticleQaIssues(article.id, { expectedRevisionVersion: 1 });
    expect(result.ok).toBe(true);
    expect(state.generateCalls).toHaveLength(0);
    expect(state.articles.get(article.id)!.content!.contentPlan).toEqual(plan);
    expect(state.revisions[0]!.content).toEqual(before);
    expect(state.revisions[1]!.content.contentPlan).toEqual(plan);
  });
  it('allows moving bound blocks but rejects changed canonical math without writing a revision', async () => {
    wiredDb();
    const { article, plan } = planned();
    const blocks = [...article.content!.blocks].reverse();
    const input = {
      expectedRevisionVersion: 1,
      title: article.title,
      excerpt: article.excerpt,
      seoTitle: article.seoTitle,
      seoDescription: article.seoDescription,
      blocks,
    };
    expect((await saveManualArticleEdit(article.id, input)).ok).toBe(true);
    expect(state.revisions[1]!.content.contentPlan).toEqual(plan);
    const changed = structuredClone(blocks);
    (
      changed.find((b) => b.type === 'example')!.check as { inputs: { goalDollars: number } }
    ).inputs.goalDollars = 999;
    expect(
      (
        await saveManualArticleEdit(article.id, {
          ...input,
          expectedRevisionVersion: 2,
          blocks: changed,
        })
      ).ok,
    ).toBe(false);
    expect(state.revisions).toHaveLength(2);
  });
});
