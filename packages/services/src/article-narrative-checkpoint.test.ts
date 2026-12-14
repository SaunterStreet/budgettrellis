import { beforeEach, expect, it, vi } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import { StructuredOutputError } from '@budgettrellis/ai';
import { designCases } from '../../content-engine/src/fixtures/designed-package';
import { buildPlanningCatalog, compilePlanSelection } from '@budgettrellis/content-engine';

const state = vi.hoisted(() => ({
  brief: {} as Record<string, unknown>,
  costs: [] as Record<string, unknown>[],
}));
vi.mock('@budgettrellis/database', () => {
  const db = {
    contentBrief: {
      findUniqueOrThrow: async () => structuredClone(state.brief),
      updateMany: async ({
        where,
        data,
      }: {
        where: { updatedAt: Date; generationMeta: { equals: unknown } };
        data: Record<string, unknown>;
      }) => {
        if (
          JSON.stringify(where.generationMeta.equals) !==
            JSON.stringify(state.brief.generationMeta) ||
          where.updatedAt.getTime() !== (state.brief.updatedAt as Date).getTime()
        )
          return { count: 0 };
        Object.assign(state.brief, structuredClone(data));
        state.brief.updatedAt = new Date((state.brief.updatedAt as Date).getTime() + 1);
        return { count: 1 };
      },
    },
    generationCost: {
      upsert: async ({
        where,
        create,
      }: {
        where: { idempotencyKey: string };
        create: Record<string, unknown>;
      }) => {
        const existing = state.costs.find((c) => c.idempotencyKey === where.idempotencyKey);
        if (existing) return existing;
        const cost = { ...create, id: 'cost-' + state.costs.length };
        state.costs.push(cost);
        return cost;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const cost = { ...data, id: 'cost-' + state.costs.length };
        state.costs.push(cost);
        return cost;
      },
    },
  };
  return {
    Prisma: { JsonNull: null },
    getDb: () => ({
      ...db,
      $transaction: async (run: (tx: typeof db) => Promise<unknown>) => {
        const before = structuredClone(state);
        try {
          return await run(db);
        } catch (error) {
          state.brief = before.brief;
          state.costs = before.costs;
          throw error;
        }
      },
    }),
  };
});
import { generatePlannedArticle } from './article-plan';

function setup() {
  const f = designCases.reference();
  f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@1';
  const catalog = buildPlanningCatalog(f.context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
  state.brief = {
    id: f.context.briefId,
    ...f.context.brief,
    updatedAt: new Date('2026-10-03T00:00:00Z'),
    generationMeta: {
      claims: [],
      utilityPlan: f.context.brief.utilityPlan,
      contentPackage: f.context.brief.contentPackage,
      readerPromise: f.promise,
      contentPlanCheckpoint: {
        costIds: [],
        plan,
        meta: { provider: 'fixture', model: 'fixture', promptVersion: 'plan', timestamp: 'now' },
      },
    },
  };
  const { articleId: _id, ...context } = f.context;
  return context;
}
const good = {
  slots: [
    {
      id: 'opening',
      paragraphs: [
        'Work from your own records before deciding what information needs another check.',
      ],
    },
    {
      id: 'section-0',
      paragraphs: [
        'Keep the reference beside your records while you review them. Leave uncertain entries open until you have the information to complete them.',
      ],
    },
  ],
};
function provider(reply: (n: number, req: TextGenerationRequest) => unknown | Promise<unknown>) {
  const calls: TextGenerationRequest[] = [];
  const api = {
    name: 'fixture',
    configured: true,
    generateStructured: async (req: TextGenerationRequest) => {
      calls.push(req);
      return {
        data: await reply(calls.length, req),
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: req.promptVersion,
          timestamp: 'now',
          inputTokens: 100,
          outputTokens: 200,
        },
      };
    },
  } as TextGenerationProvider;
  return { api, calls };
}
beforeEach(() => {
  state.costs = [];
});

it('persists accepted slots, exact call costs and a completed article without charging checkpoint reuse', async () => {
  const context = setup(),
    p = provider(() => good);
  const first = await generatePlannedArticle(p.api, context);
  expect(p.calls).toHaveLength(1);
  expect(state.costs).toHaveLength(1);
  expect(first.costIds).toEqual(['cost-0']);
  const second = await generatePlannedArticle(p.api, context);
  expect(second.article).toEqual(first.article);
  expect(second.costIds).toEqual(first.costIds);
  expect(state.costs).toHaveLength(1);
  expect(p.calls).toHaveLength(1);
});

it('partial response checkpoints protect good slots when repair times out', async () => {
  const context = setup(),
    p = provider((n) => {
      if (n === 2) throw Error('timeout');
      return { slots: [good.slots[0], { id: 'section-0', paragraphs: ['invalid'] }] };
    });
  await expect(generatePlannedArticle(p.api, context)).rejects.toThrow('timeout');
  const checkpoint = (
    state.brief.generationMeta as {
      contentPlanCheckpoint: {
        narrative: { valid: unknown; calls: { status: string }[] };
        writerLease: { state: string };
      };
    }
  ).contentPlanCheckpoint;
  expect(checkpoint.narrative.valid).toEqual({ opening: good.slots[0]!.paragraphs });
  expect(checkpoint.writerLease.state).toBe('RELEASED');
  expect(checkpoint.narrative.calls.map((c) => c.status)).toEqual(['RETURNED', 'FAILED']);
  expect(state.costs).toHaveLength(1);
  await expect(generatePlannedArticle(p.api, context)).rejects.toThrow('exhausted');
  expect(p.calls).toHaveLength(2);
  expect(state.costs).toHaveLength(1);
});

it('known malformed JSON usage is charged once alongside the successful slot repair', async () => {
  const context = setup(),
    p = provider((n) => {
      if (n === 1)
        throw new StructuredOutputError('fixture', {
          data: '{"slots":[',
          meta: {
            provider: 'fixture',
            model: 'fixture',
            promptVersion: 'article-narrative-slots@1',
            timestamp: 'now',
            inputTokens: 120,
            outputTokens: 80,
          },
        });
      return good;
    });
  await generatePlannedArticle(p.api, context);
  expect(state.costs.map((c) => [c.operation, c.success])).toEqual([
    ['article.from-plan.narrative.failed', false],
    ['article.from-plan.narrative', true],
  ]);
  expect(state.costs[0]!.inputTokens).toBe(120);
  expect(state.costs[0]!.outputTokens).toBe(80);
  await generatePlannedArticle(p.api, context);
  expect(state.costs).toHaveLength(2);
  expect(p.calls).toHaveLength(2);
});

it('a second worker cannot enter an already leased writer checkpoint', async () => {
  const context = setup();
  let release!: () => void, started!: () => void;
  const entered = new Promise<void>((r) => {
    started = r;
  });
  const gate = new Promise<void>((r) => {
    release = r;
  });
  const p = provider(async () => {
    started();
    await gate;
    return good;
  });
  const first = generatePlannedArticle(p.api, context);
  await entered;
  await expect(generatePlannedArticle(p.api, context)).rejects.toThrow('already active');
  release();
  await first;
  expect(p.calls).toHaveLength(1);
  expect(state.costs).toHaveLength(1);
});

it('a crashed worker with a fully returned checkpoint resumes after lease expiry without another paid call', async () => {
  const context = setup(),
    p = provider(() => good);
  await generatePlannedArticle(p.api, context);
  const cp = (
    state.brief.generationMeta as {
      contentPlanCheckpoint: {
        written?: unknown;
        writerLease: { state: string; expiresAt: string };
      };
    }
  ).contentPlanCheckpoint;
  delete cp.written;
  cp.writerLease.state = 'ACTIVE';
  cp.writerLease.expiresAt = '2026-01-01T00:00:00Z';
  const resumed = await generatePlannedArticle(p.api, context);
  expect(resumed.article.title).toBe(context.topicTitle);
  expect(p.calls).toHaveLength(1);
  expect(state.costs).toHaveLength(1);
});

it('operator edits fail CAS, preserve the paid stale-response cost and cannot attach the response to the changed brief', async () => {
  const context = setup();
  const p = provider(() => {
    state.brief.angle = 'Operator changed the brief while the provider was running.';
    state.brief.updatedAt = new Date((state.brief.updatedAt as Date).getTime() + 1);
    return good;
  });
  await expect(generatePlannedArticle(p.api, context)).rejects.toThrow('STALE_STATE');
  expect(state.brief.angle).toContain('Operator changed');
  expect(state.costs).toHaveLength(1);
  expect(state.costs[0]!.operation).toBe('article.from-plan.narrative.stale');
  expect(state.costs[0]!.success).toBe(false);
  expect(state.brief.generationMeta).not.toHaveProperty('contentPlanCheckpoint.written');
  const checkpoint = (
    state.brief.generationMeta as {
      contentPlanCheckpoint: { narrative: { calls: { status: string }[] } };
    }
  ).contentPlanCheckpoint;
  expect(checkpoint.narrative.calls[0]!.status).toBe('IN_FLIGHT');
});
