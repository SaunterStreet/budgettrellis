import { beforeEach, describe, expect, it, vi } from 'vitest';
import { packagePortfolioFixture } from '../../../creative-engine/src/artifact/fixtures/package-portfolio';
import { fingerprint } from './contracts';
const state = vi.hoisted(() => ({
  article: null as unknown as ReturnType<typeof article>,
  parent: {
    id: 'parent',
    type: 'GENERATE_ARTICLE',
    status: 'RUNNING',
    topicId: 'design-topic',
    createdAt: new Date('2026-10-08T01:00:00Z'),
    payload: { topicId: 'design-topic', original: 'retained' } as Record<string, unknown>,
  },
  child: null as null | {
    id: string;
    type: string;
    status: string;
    payload: Record<string, unknown>;
  },
  inside: false,
  mutateSource: false,
  mutateTopic: false,
}));
const tx = vi.hoisted(() => ({
  $executeRaw: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
    if (strings.join('').includes('jsonb_set'))
      state.parent.payload = {
        ...state.parent.payload,
        creativePortfolio: JSON.parse(values[0] as string),
      };
    return 1;
  }),
  $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
    if (state.mutateSource && strings.join('').includes('"Article"'))
      state.article.title += ' changed';
    if (state.mutateTopic && strings.join('').includes('"Article"'))
      state.article.topic.notes += ' changed';
    return [];
  }),
  article: { findUniqueOrThrow: vi.fn(async () => state.article) },
  aiSettings: { findUnique: vi.fn(async () => ({ creativeV4: { grammar: true } })) },
  generationJob: {
    findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) =>
      where.id === 'parent' ? state.parent : state.child!,
    ),
    findFirst: vi.fn(async () =>
      state.child && ['PENDING', 'RUNNING'].includes(state.child.status) ? state.child : null,
    ),
    create: vi.fn(async ({ data }: { data: { payload: Record<string, unknown> } }) => {
      state.child = { id: 'child', type: 'GENERATE_CREATIVE', status: 'PENDING', ...data };
      return state.child;
    }),
  },
}));
const db = vi.hoisted(() => ({
  ...tx,
  $transaction: async <T>(fn: (t: unknown) => Promise<T>) => {
    state.inside = true;
    try {
      return await fn(tx);
    } finally {
      state.inside = false;
    }
  },
}));
vi.mock('@budgettrellis/database', () => ({
  getDb: () => {
    if (state.inside) throw Error('Global client under handoff lock');
    return db;
  },
}));
import { enqueueAuthoredArticlePortfolio } from './jobs';
function article() {
  const f = packagePortfolioFixture();
  return {
    ...f.article,
    projectId: f.context.projectId,
    topicId: f.context.topicId,
    topic: {
      ...f.promise.topicSnapshot,
      pinterestIntent: 'CHECKLIST',
      id: f.context.topicId,
      projectId: f.context.projectId,
    },
    status: 'QA',
    createdAt: new Date('2026-10-08T02:00:00Z'),
    qaReport: { passed: true },
  };
}
beforeEach(() => {
  state.article = article();
  state.child = null;
  state.parent.status = 'RUNNING';
  state.parent.payload = { topicId: 'design-topic', original: 'retained' };
  state.inside = false;
  state.mutateSource = false;
  state.mutateTopic = false;
  vi.clearAllMocks();
});
describe('minimal durable article → creative queue handoff', () => {
  it('queues the existing portfolio worker while preserving Article QA and parent payload', async () => {
    const before = JSON.stringify(state.article);
    expect(await enqueueAuthoredArticlePortfolio(state.article.id, 'parent')).toEqual({
      state: 'QUEUED',
      jobId: 'child',
    });
    expect(state.child?.payload).toMatchObject({
      operation: 'ARTIFACT_BATCH',
      selectionMode: 'ARTIFACT_PORTFOLIO',
      parentArticleJobId: 'parent',
      articleId: state.article.id,
      maxFinals: 8,
      candidateBudget: 12,
    });
    expect(state.parent.payload).toMatchObject({
      original: 'retained',
      creativePortfolio: { jobId: 'child', articleId: state.article.id },
    });
    expect(JSON.stringify(state.article)).toBe(before);
    expect(tx.generationJob.create).toHaveBeenCalledTimes(1);
  });
  it.each(['PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED'])(
    'parent replay reuses its %s child without resurrection',
    async (status) => {
      await enqueueAuthoredArticlePortfolio(state.article.id, 'parent');
      state.child!.status = status;
      expect(await enqueueAuthoredArticlePortfolio(state.article.id, 'parent')).toEqual({
        state: 'EXISTING',
        jobId: 'child',
      });
      expect(tx.generationJob.create).toHaveBeenCalledTimes(1);
      expect(state.child!.status).toBe(status);
    },
  );
  it.each(['qa', 'editorial', 'existing', 'legacy'])(
    'does not auto-generate for %s content',
    async (condition) => {
      if (condition === 'qa') state.article.qaReport.passed = false;
      if (condition === 'editorial') state.article.topic.pinterestIntent = 'editorial';
      if (condition === 'existing') state.article.createdAt = new Date('2026-10-08T00:00:00Z');
      if (condition === 'legacy')
        (state.article.content as { contentPlan?: unknown }).contentPlan = undefined;
      expect((await enqueueAuthoredArticlePortfolio(state.article.id, 'parent')).state).toBe(
        'SKIPPED',
      );
      expect(tx.generationJob.create).not.toHaveBeenCalled();
    },
  );
  it('source changed after preflight or cancelled parent cannot enqueue a child', async () => {
    state.mutateSource = true;
    await expect(enqueueAuthoredArticlePortfolio(state.article.id, 'parent')).rejects.toThrow(
      'STALE_STATE',
    );
    expect(tx.generationJob.create).not.toHaveBeenCalled();
    state.article = article();
    state.mutateSource = false;
    state.parent.status = 'CANCELLED';
    await expect(enqueueAuthoredArticlePortfolio(state.article.id, 'parent')).rejects.toThrow(
      'STALE_STATE',
    );
    expect(tx.generationJob.create).not.toHaveBeenCalled();
  });
  it('an active manually queued portfolio is linked once, preserving existing admission', async () => {
    state.child = {
      id: 'manual',
      type: 'GENERATE_CREATIVE',
      status: 'RUNNING',
      payload: {
        operation: 'ARTIFACT_BATCH',
        articleId: state.article.id,
        articleIdentity: fingerprint({
          id: state.article.id,
          title: state.article.title,
          content: state.article.content,
        }),
      },
    };
    expect(await enqueueAuthoredArticlePortfolio(state.article.id, 'parent')).toEqual({
      state: 'EXISTING',
      jobId: 'manual',
    });
    expect(tx.generationJob.create).not.toHaveBeenCalled();
    state.child.status = 'COMPLETED';
    expect(await enqueueAuthoredArticlePortfolio(state.article.id, 'parent')).toEqual({
      state: 'EXISTING',
      jobId: 'manual',
    });
  });
  it('operator topic edit or malformed sealed plan fails before any queue mutation', async () => {
    state.article.topic.notes = 'Changed operator input';
    await expect(enqueueAuthoredArticlePortfolio(state.article.id, 'parent')).rejects.toThrow(
      'STALE_STATE',
    );
    state.article = article();
    state.article.content.contentPlan.objects[0]!.id = 'forged';
    await expect(enqueueAuthoredArticlePortfolio(state.article.id, 'parent')).rejects.toThrow();
    expect(tx.generationJob.create).not.toHaveBeenCalled();
  });
  it('a topic edit under the handoff lock is stale; metadata cannot replace a missing sealed source', async () => {
    state.mutateTopic = true;
    await expect(enqueueAuthoredArticlePortfolio(state.article.id, 'parent')).rejects.toThrow(
      'STALE_STATE',
    );
    state.article = article();
    state.mutateTopic = false;
    Object.assign(state.article, {
      generationMeta: { contentPackage: { articleWriting: 'WHOLE_ARTICLE' } },
    });
    (state.article.content as { contentPlan?: unknown }).contentPlan = undefined;
    expect((await enqueueAuthoredArticlePortfolio(state.article.id, 'parent')).state).toBe(
      'SKIPPED',
    );
    expect(tx.generationJob.create).not.toHaveBeenCalled();
  });
  it('forged parent topic or linked child fingerprint cannot reuse another job', async () => {
    await enqueueAuthoredArticlePortfolio(state.article.id, 'parent');
    state.parent.payload.topicId = 'another-topic';
    await expect(enqueueAuthoredArticlePortfolio(state.article.id, 'parent')).rejects.toThrow(
      'STALE_STATE',
    );
    state.parent.payload.topicId = 'design-topic';
    state.child!.payload.articleIdentity = 'forged';
    await expect(enqueueAuthoredArticlePortfolio(state.article.id, 'parent')).rejects.toThrow(
      'STALE_STATE',
    );
    expect(tx.generationJob.create).toHaveBeenCalledTimes(1);
  });
});
