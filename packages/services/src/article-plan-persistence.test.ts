import { expect, it, vi } from 'vitest';
import type {
  TextGenerationProvider,
  TextGenerationRequest,
  CostRecorder,
} from '@budgettrellis/ai';
import { articlePlanIssues } from '@budgettrellis/content-engine';
import { stagedPlanFixture } from '../../content-engine/src/fixtures/content-plan-test-helpers';
const state = vi.hoisted(() => ({
  changedTopicAtCommit: false,
  brief: {} as Record<string, unknown>,
  article: null as Record<string, unknown> | null,
  sources: [] as Record<string, unknown>[],
  revisions: [] as Record<string, unknown>[],
  costs: [] as Record<string, unknown>[],
  provider: null as TextGenerationProvider | null,
  recorders: [] as CostRecorder[],
}));
vi.mock('./ai-settings', () => ({
  createRoutedProvider: async (_task: string, options: { cost: CostRecorder }) => {
    state.recorders.push(options.cost);
    return state.provider;
  },
  DbCostRecorder: class {
    async record(input: unknown) {
      state.costs.push({ providerAttempt: input });
    }
  },
}));
vi.mock('@budgettrellis/database', () => {
  const db = {
    topic: {
      findUniqueOrThrow: async () => ({
        id: 'topic',
        projectId: 'project',
        categoryId: 'category',
        title: 'Save $5,000 in 12 Months',
        primaryKeyword: 'savings',
        secondaryKeywords: [],
        searchIntent: 'informational',
        pinterestIntent: 'reference',
        notes: state.changedTopicAtCommit
          ? 'A changed source promise during writing.'
          : 'The central reader utility is a savings calculation using labeled illustrative inputs.',
        brief: state.brief,
      }),
      update: vi.fn(),
    },
    contentBrief: {
      findUnique: async () => null,
      findUniqueOrThrow: async () => structuredClone(state.brief),
      updateMany: async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(state.brief, data);
        return { count: 1 };
      },
    },
    article: {
      findUnique: async () => state.article,
      findUniqueOrThrow: async () => ({ ...state.article, sources: state.sources }),
      findMany: async () => [],
      create: async ({ data }: { data: Record<string, unknown> }) => {
        state.article = data;
        return data;
      },
      update: async ({ data }: { data: Record<string, unknown> }) =>
        Object.assign(state.article!, data),
    },
    articleRevision: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        state.revisions.push(data);
        return data;
      },
      findMany: async () => state.revisions,
    },
    articleSource: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        state.sources.push(data);
        return data;
      },
    },
    generationCost: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { ...data, id: 'cost-' + state.costs.length };
        state.costs.push(row);
        return row;
      },
      updateMany: async ({ data }: { data: Record<string, unknown> }) => {
        state.costs.forEach((c) => Object.assign(c, data));
        return { count: state.costs.length };
      },
    },
    author: { findFirstOrThrow: async () => ({ id: 'author' }) },
    $executeRaw: vi.fn(),
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(db),
  };
  return { getDb: () => db, Prisma: { JsonNull: null } };
});
import { generateArticleForTopic } from './articles';
it('persists canonical source objects, revision and claim ledger atomically in QA; replay spends nothing', async () => {
  const fixture = stagedPlanFixture();
  state.brief = {
    id: 'brief',
    ...fixture.context.brief,
    generationMeta: { claims: [], calculationRequests: fixture.context.brief.calculationRequests },
    updatedAt: new Date(),
  };
  const generateStructured = vi.fn(async (req: TextGenerationRequest) => {
    const plan = req.variables?.plan as { topicTitle: string; objects: { id: string }[] };
    return {
      data:
        req.task === 'content.plan'
          ? { objectIds: (req.variables!.catalog as { id: string }[]).map((o) => o.id) }
          : {
              title: 'A practical savings guide',
              slug: 'savings-guide',
              excerpt:
                'A practical educational guide to planning contributions and reviewing your savings goal.',
              seoTitle: 'A practical savings guide',
              seoDescription:
                'A practical educational guide to planning contributions and reviewing your savings goal.',
              blocks: plan.objects.map(() => ({ type: 'paragraph', text: 'Reference' })),
              claims: [],
            },
      meta: {
        provider: 'mock',
        model: 'same-model',
        timestamp: 'now',
        promptVersion: req.promptVersion,
        inputTokens: 100,
        outputTokens: 200,
      },
    };
  });
  state.provider = { generateStructured } as unknown as TextGenerationProvider;
  const result = await generateArticleForTopic('topic');
  expect(state.article!.status).toBe('QA');
  expect(articlePlanIssues({ id: result.articleId, content: state.article!.content })).toEqual([]);
  expect(state.revisions).toHaveLength(1);
  expect(state.revisions[0]!.content).toEqual(state.article!.content);
  expect(
    state.sources
      .filter((s) => s.claimType === 'CALCULATED_FACT')
      .every((s) => s.status === 'VERIFIED'),
  ).toBe(true);
  expect(state.sources.filter((s) => s.claimType === 'CALCULATED_FACT')).toHaveLength(4);
  expect(state.costs).toHaveLength(2);
  expect(state.costs.every((c) => c.articleId === result.articleId)).toBe(true);
  expect(generateStructured).toHaveBeenCalledTimes(2);
  expect((await generateArticleForTopic('topic')).articleId).toBe(result.articleId);
  expect(generateStructured).toHaveBeenCalledTimes(2);
  expect(state.revisions).toHaveLength(1);
});

it('reuses the exact canary brief, retains a terminal rejected plan response and persists no partial article', async () => {
  const { default: incident } =
    await import('../../content-engine/src/fixtures/production-plan-canary.json');
  state.article = null;
  state.sources = [];
  state.revisions = [];
  state.costs = [];
  state.brief = structuredClone(incident.brief);
  const before = structuredClone(state.brief);
  const output = {
    data: { objectIds: ['x'.repeat(64)] },
    meta: {
      provider: 'mock',
      model: 'offline',
      timestamp: 'now',
      promptVersion: 'content-plan@2',
      inputTokens: 30,
      outputTokens: 10,
    },
  };
  const generateStructured = vi.fn(async () => output);
  state.provider = { generateStructured } as unknown as TextGenerationProvider;
  await expect(generateArticleForTopic('topic')).rejects.toMatchObject({
    retryable: false,
    output,
  });
  expect(generateStructured).toHaveBeenCalledTimes(1);
  expect(state.brief).toEqual(before);
  expect(state.article).toBeNull();
  expect(state.revisions).toEqual([]);
  expect(state.sources).toEqual([]);
  expect(state.costs.map((c) => c.operation)).toEqual(['content-plan.failed']);
});

it('successful routed calls are counted only by the stage recorder, while failed provider attempts remain recorded', async () => {
  state.article = null;
  const fixture = stagedPlanFixture();
  state.brief = {
    id: 'brief',
    ...fixture.context.brief,
    generationMeta: { claims: [], calculationRequests: fixture.context.brief.calculationRequests },
    updatedAt: new Date(),
  };
  state.provider = {
    generateStructured: vi.fn(async () => {
      throw new Error('cost recorder probe');
    }),
  } as unknown as TextGenerationProvider;
  await expect(generateArticleForTopic('topic')).rejects.toThrow('cost recorder probe');
  const recorder = state.recorders.at(-1)!;
  const count = state.costs.length;
  await recorder.record({
    provider: 'mock',
    model: 'offline',
    task: 'ARTICLE_GENERATION',
    success: true,
  });
  expect(state.costs).toHaveLength(count);
  await recorder.record({
    provider: 'mock',
    model: 'offline',
    task: 'ARTICLE_GENERATION',
    success: false,
    fallbackReason: 'HTTP 503',
  });
  expect(state.costs).toHaveLength(count + 1);
  for (const promptVersion of [
    'article-narrative-slots@1',
    'article-narrative-plain-slot@3',
    'article-source-review@6',
  ]) {
    await recorder.record({
      provider: 'mock',
      model: 'offline',
      task: 'ARTICLE_GENERATION',
      success: false,
      meta: {
        provider: 'mock',
        model: 'offline',
        promptVersion,
        timestamp: 'now',
        inputTokens: 100,
        outputTokens: 80,
      },
    });
    expect(state.costs).toHaveLength(count + 1);
  }
  await recorder.record({
    provider: 'mock',
    model: 'offline',
    task: 'ARTICLE_GENERATION',
    success: true,
    meta: {
      provider: 'mock',
      model: 'offline',
      promptVersion: 'source-utility-review@1',
      timestamp: 'now',
      inputTokens: 100,
      outputTokens: 80,
    },
  });
  expect(state.costs).toHaveLength(count + 2);
});

for (const changed of [false, true])
  it(`binds article commit to the sealed future promise version and ${changed ? 'rejects a genuinely changed Topic' : 'accepts the unchanged Topic'}`, async () => {
    const { derivePackageReaderPromise } = await import('@budgettrellis/content-engine');
    const fixture = stagedPlanFixture();
    const promise = derivePackageReaderPromise({
      title: 'Save $5,000 in 12 Months',
      primaryKeyword: 'savings',
      secondaryKeywords: [],
      searchIntent: 'informational',
      pinterestIntent: 'reference',
      notes:
        'The central reader utility is a savings calculation using labeled illustrative inputs.',
    });
    state.article = null;
    state.sources = [];
    state.revisions = [];
    state.costs = [];
    state.changedTopicAtCommit = false;
    state.brief = {
      id: 'brief',
      ...fixture.context.brief,
      generationMeta: {
        readerPromise: promise,
        claims: [],
        calculationRequests: fixture.context.brief.calculationRequests,
      },
      updatedAt: new Date(),
    };
    state.provider = {
      generateStructured: vi.fn(async (req: TextGenerationRequest) => {
        if (req.task !== 'content.plan') state.changedTopicAtCommit = changed;
        return {
          data:
            req.task === 'content.plan'
              ? { objectIds: (req.variables!.catalog as { id: string }[]).map((o) => o.id) }
              : {
                  title: 'A practical savings guide',
                  slug: 'savings-guide',
                  excerpt:
                    'A practical educational guide to planning contributions and reviewing a savings goal.',
                  seoTitle: 'Savings guide',
                  seoDescription:
                    'A practical educational guide to planning contributions and reviewing a savings goal.',
                  blocks: [
                    {
                      type: 'paragraph',
                      text: 'Review the checked calculation before planning contributions.',
                    },
                  ],
                  claims: [],
                },
          meta: {
            provider: 'fixture',
            model: 'offline',
            promptVersion: req.promptVersion,
            timestamp: 'now',
          },
        };
      }),
    } as unknown as TextGenerationProvider;
    try {
      if (changed) {
        await expect(generateArticleForTopic('topic')).rejects.toThrow('STALE_STATE');
        expect(state.article).toBeNull();
        expect(state.revisions).toEqual([]);
      } else {
        await generateArticleForTopic('topic');
        const plan = (
          state.article!.content as { contentPlan: { readerPromise: { version: string } } }
        ).contentPlan;
        expect(plan.readerPromise.version).toBe('reader-promise@7');
        expect(state.revisions).toHaveLength(1);
      }
    } finally {
      state.changedTopicAtCommit = false;
    }
  });
