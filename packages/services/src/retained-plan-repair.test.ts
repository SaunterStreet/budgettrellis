import { beforeEach, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { planHash, readContentPlan } from '../../content-engine/src/content-plan';
const state = vi.hoisted(() => ({
  article: {} as Record<string, unknown>,
  previous: {} as Record<string, unknown>,
  created: [] as Record<string, unknown>[],
  updates: [] as Record<string, unknown>[],
  stale: false,
}));
vi.mock('@budgettrellis/database', () => {
  const base = {
    article: {
      findUniqueOrThrow: async () => structuredClone(state.article),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        state.updates.push(data);
        Object.assign(state.article, data);
        return state.article;
      },
    },
    articleRevision: {
      findFirst: async () => state.previous,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: 'new-revision', ...data };
        state.created.push(row);
        return row;
      },
    },
    $queryRaw: async () => {
      if (state.stale) state.previous.version = 2;
    },
  };
  return {
    Prisma: { JsonNull: null },
    getDb: () => ({
      ...base,
      $transaction: async (cb: (tx: typeof base) => Promise<unknown>) => cb(base),
    }),
  };
});
import { reviseRetainedPlan } from './retained-plan-repair';
const load = () =>
  JSON.parse(
    readFileSync(
      join(
        __dirname,
        'v4/fixtures/utility-promise/needs-vs-wants-a-simple-spending-filter-for-everyday-purchases.json',
      ),
      'utf8',
    ),
  );
const input = () => {
  const a = load();
  return {
    articleId: a.id,
    expectedPlanId: a.content.contentPlan.id,
    expectedContentHash: planHash(a.content),
    expectedRevisionVersion: 1,
    sources: [{ blockIndex: 10, block: a.content.blocks[10] }],
  };
};
beforeEach(() => {
  const a = load();
  state.article = { ...a, status: 'PUBLISHED' };
  state.previous = { id: 'old-revision', version: 1, content: structuredClone(a.content) };
  state.created = [];
  state.updates = [];
  state.stale = false;
});
it('dry-run proves a sealed delta without a write', async () => {
  const r = await reviseRetainedPlan(input());
  expect(r.applied).toBe(false);
  expect(state.created).toEqual([]);
  expect(state.updates).toEqual([]);
});
it('creates an audit revision, retains the old seal and never changes published status', async () => {
  const before = structuredClone(state.previous);
  const r = await reviseRetainedPlan({ ...input(), apply: true });
  expect(r.applied).toBe(true);
  expect(state.previous).toEqual(before);
  expect(state.created).toHaveLength(1);
  expect(state.created[0]!.version).toBe(2);
  expect(state.created[0]!.source).toBe('HUMAN_EDIT');
  expect(state.article.status).toBe('PUBLISHED');
  expect(Object.keys(state.updates[0]!)).toEqual([
    'content',
    'qaReport',
    'qaScore',
    'qaRevisionVersion',
  ]);
  expect(readContentPlan((state.article.content as { contentPlan: unknown }).contentPlan).id).toBe(
    r.newPlanId,
  );
});
it('a concurrent revision fails stale before either write', async () => {
  state.stale = true;
  await expect(reviseRetainedPlan({ ...input(), apply: true })).rejects.toThrow('STALE_STATE');
  expect(state.created).toEqual([]);
  expect(state.updates).toEqual([]);
});
