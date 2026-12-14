import { beforeEach, expect, it, vi } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import { ProviderResponseError } from '@budgettrellis/ai';
import { stagedPlanFixture } from '../../content-engine/src/fixtures/content-plan-test-helpers';
const state = vi.hoisted(() => ({
  brief: {} as Record<string, unknown>,
  costs: [] as Record<string, unknown>[],
}));
vi.mock('@budgettrellis/database', () => ({
  Prisma: { JsonNull: null },
  getDb: () => ({
    contentBrief: {
      findUniqueOrThrow: vi.fn(async () => structuredClone(state.brief)),
      updateMany: vi.fn(async ({ data }: { data: { generationMeta: unknown } }) => {
        state.brief.generationMeta = data.generationMeta;
        return { count: 1 };
      }),
    },
    generationCost: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: 'cost-' + state.costs.length, ...data };
        state.costs.push(row);
        return row;
      }),
    },
  }),
}));
import { generatePlannedArticle } from './article-plan';
const fixture = () => stagedPlanFixture();
beforeEach(() => {
  const { context } = fixture();
  state.brief = {
    id: context.briefId,
    ...context.brief,
    generationMeta: { claims: [], calculationRequests: context.brief.calculationRequests },
    updatedAt: new Date('2026-09-28'),
  };
  state.costs = [];
});
function provider(failWriter = false, badWriter = false) {
  let failed = false;
  const generateStructured = vi.fn(async (req: TextGenerationRequest) => {
    if (req.task === 'article.from-plan' && failWriter && !failed) {
      failed = true;
      throw new ProviderResponseError('test', 'network failure or timeout');
    }
    const plan = req.variables?.plan as { topicTitle: string; objects: { id: string }[] };
    return {
      data:
        req.task === 'content.plan'
          ? { objectIds: (req.variables!.catalog as { id: string }[]).map((o) => o.id) }
          : {
              title: 'A practical savings guide',
              slug: 'saved-plan',
              excerpt: 'A savings plan',
              seoTitle: 'Savings plan',
              seoDescription: 'A savings plan',
              blocks: badWriter
                ? [{ type: 'source-object', objectId: 'unknown' }]
                : plan.objects.map(() => ({ type: 'paragraph', text: 'Reference' })),
              claims: [],
            },
      meta: {
        provider: 'mock',
        model: 'same-model',
        promptVersion: req.promptVersion,
        timestamp: 'now',
        inputTokens: 100,
        outputTokens: 200,
        estimatedCostUsd: 0,
      },
    };
  });
  return {
    client: { generateStructured } as unknown as TextGenerationProvider,
    generateStructured,
  };
}
it('resumes a transient writer failure from the saved plan and never repeats a completed article response', async () => {
  const { articleId: _id, ...context } = fixture().context;
  const p = provider(true);
  await expect(generatePlannedArticle(p.client, context)).rejects.toThrow('network');
  await expect(
    generatePlannedArticle(p.client, { ...context, topicTitle: 'Changed topic' }),
  ).rejects.toMatchObject({ retryable: false });
  expect(p.generateStructured).toHaveBeenCalledTimes(2);
  const result = await generatePlannedArticle(p.client, context);
  expect(p.generateStructured.mock.calls.map((c) => c[0].task)).toEqual([
    'content.plan',
    'article.from-plan',
    'article.from-plan',
  ]);
  expect(result.plan.owner.articleId).toBeTruthy();
  expect(state.costs.map((c) => c.operation)).toEqual([
    'content-plan.generate',
    'article.from-plan',
  ]);
  const replay = await generatePlannedArticle(p.client, context);
  expect(replay).toEqual(result);
  expect(p.generateStructured).toHaveBeenCalledTimes(3);
  expect(result.costIds).toHaveLength(2);
});
it('records a deterministic writer failure once and preserves the ready plan', async () => {
  const { articleId: _id, ...context } = fixture().context;
  const p = provider(false, true);
  await expect(generatePlannedArticle(p.client, context)).rejects.toMatchObject({
    retryable: false,
  });
  expect(p.generateStructured).toHaveBeenCalledTimes(2);
  expect(state.costs.map((c) => c.operation)).toEqual([
    'content-plan.generate',
    'article.from-plan.failed',
  ]);
  expect(state.brief.generationMeta).toHaveProperty('contentPlanCheckpoint.plan');
});
it('stale brief input fails before any provider call', async () => {
  const { articleId: _id, ...context } = fixture().context;
  const p = provider();
  state.brief.angle = 'Changed';
  await expect(generatePlannedArticle(p.client, context)).rejects.toMatchObject({
    retryable: false,
  });
  expect(p.generateStructured).not.toHaveBeenCalled();
});

it('reuses the exact second-canary plan, makes only a writer call and retains the rejected response plus usage', async () => {
  const { default: incident } =
    await import('../../content-engine/src/fixtures/production-quantitative-canary.json');
  state.brief = structuredClone(incident.brief) as unknown as Record<string, unknown>;
  const saved = structuredClone(incident.brief.generationMeta.contentPlanCheckpoint);
  const p = saved.plan;
  const output = incident.job.payload.articleValidationFailure.output;
  const generateStructured = vi.fn(async () => output);
  const context = {
    projectId: p.owner.projectId,
    topicId: p.owner.topicId,
    briefId: p.owner.briefId,
    topicTitle: p.topicTitle,
    brief: p.briefSnapshot as import('@budgettrellis/content-engine').PlanContext['brief'],
    internalLinks: p.internalLinks,
  };
  await expect(
    generatePlannedArticle({ generateStructured } as unknown as TextGenerationProvider, context),
  ).rejects.toMatchObject({ retryable: false, output, evidence: { planId: p.id } });
  expect(generateStructured).toHaveBeenCalledOnce();
  expect(generateStructured.mock.calls[0]).toEqual([
    expect.objectContaining({ task: 'article.from-plan' }),
  ]);
  expect((state.brief.generationMeta as Record<string, unknown>).contentPlanCheckpoint).toEqual(
    saved,
  );
  expect(state.costs).toHaveLength(1);
  expect(state.costs[0]).toMatchObject({
    operation: 'article.from-plan.failed',
    success: false,
    inputTokens: 1472,
    outputTokens: 4332,
    tokenUsageSource: 'provider',
  });
});
