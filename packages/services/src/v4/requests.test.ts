import { AsyncLocalStorage } from 'node:async_hooks';
import type { CostRecorder } from '@budgettrellis/ai';
import { beforeEach, describe, it, expect, vi } from 'vitest';
const h = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  costs: new Map<string, Record<string, unknown>>(),
  locked: false,
  tail: Promise.resolve(),
  generate: vi.fn(),
  record: undefined as CostRecorder | undefined,
}));
vi.mock('@budgettrellis/database', () => ({ getDb: () => db, Prisma: {} }));
vi.mock('../ai-settings', () => ({
  getRouting: async () => [
    { task: 'CREATIVE_DIRECTION', primary: 'deepseek', model: 'deepseek-flash', fallbacks: [] },
  ],
  listProviderConfigs: async () => [
    { provider: 'deepseek', model: 'deepseek-flash', configured: true },
  ],
  createRoutedProvider: async (_task: unknown, options: { cost: CostRecorder }) => {
    expect(inTx.getStore()).toBeUndefined();
    h.record = options.cost;
    return { generateStructured: h.generate };
  },
}));
const inTx = new AsyncLocalStorage<boolean>();
type Args = { where: Record<string, string>; data: Record<string, unknown> };
const requestTable = {
  findUnique: async ({ where }: { where: Record<string, string> }) => h.rows.get(where.id!),
  count: async ({ where }: { where: Record<string, string> }) =>
    [...h.rows.values()].filter(
      (r) => r.projectId === where.projectId && r.scope === where.scope && r.task === where.task,
    ).length,
  aggregate: async () => ({
    _sum: { reservedUsd: [...h.rows.values()].reduce((a, r) => a + Number(r.reservedUsd), 0) },
  }),
  create: async ({ data }: { data: Record<string, unknown> }) => {
    h.rows.set(String(data.id), { ...data, state: 'RESERVED' });
    return data;
  },
  updateMany: async ({ where, data }: Args) => {
    const r = h.rows.get(where.id!);
    if (r?.state !== where.state) return { count: 0 };
    h.rows.set(where.id!, { ...r, ...data });
    return { count: 1 };
  },
  update: async ({ where, data }: Args) => {
    const r = { ...h.rows.get(where.id!), ...data };
    h.rows.set(where.id!, r);
    return r;
  },
};
const tx = { creativeAiRequest: requestTable, $executeRaw: async () => {} };
const db = {
  creativeAiRequest: requestTable,
  generationCost: {
    upsert: async ({
      where,
      create,
    }: {
      where: { idempotencyKey: string };
      create: Record<string, unknown>;
    }) => {
      expect(inTx.getStore()).toBeUndefined();
      h.costs.set(where.idempotencyKey, create);
      return create;
    },
  },
  $transaction: async <T>(fn: (client: typeof tx) => Promise<T>) => {
    const prev = h.tail;
    let release!: () => void;
    h.tail = new Promise<void>((r) => (release = r));
    await prev;
    h.locked = true;
    try {
      return await inTx.run(true, () => fn(tx));
    } finally {
      h.locked = false;
      release();
    }
  },
};
import { creativeAiRequest } from './requests';
import { v4PolicySchema } from './contracts';
const input = () => ({
  projectId: 'project',
  scope: 'batch1',
  task: 'CREATIVE_DIRECTION' as const,
  context: { facts: 'hash' },
  request: {
    task: 'CREATIVE_DIRECTION',
    promptVersion: 'creative-director@v1',
    prompt: 'JSON',
    maxOutputTokens: 100,
  },
  policy: v4PolicySchema.parse({ director: true, dailyUsd: 1, monthlyUsd: 2 }),
  validate: (v: unknown) => {
    if ((v as { ok?: unknown })?.ok !== true) throw new Error('Invalid');
    return v;
  },
});
beforeEach(() => {
  h.rows.clear();
  h.costs.clear();
  h.locked = false;
  h.tail = Promise.resolve();
  h.generate.mockReset();
  h.generate.mockImplementation(async () => {
    expect(inTx.getStore()).toBeUndefined();
    const meta = {
      provider: 'deepseek',
      model: 'deepseek-flash',
      promptVersion: 'v1',
      timestamp: 'now',
      inputTokens: 50,
      outputTokens: 10,
      estimatedCostUsd: 0.001,
    };
    await h.record!.record({
      provider: 'deepseek',
      model: 'deepseek-flash',
      task: 'CREATIVE_DIRECTION',
      success: true,
      meta,
    });
    return { data: { ok: true }, meta };
  });
});
describe('durable creative AI fence', () => {
  it('reuses identical validated output without another cost or call', async () => {
    expect((await creativeAiRequest(input())).ok).toBe(true);
    expect(await creativeAiRequest(input())).toMatchObject({ ok: true, cacheHit: true });
    expect(h.generate).toHaveBeenCalledTimes(1);
    expect(h.costs.size).toBe(1);
  });
  it('serializes concurrent reservations, not provider work', async () => {
    const results = await Promise.all([creativeAiRequest(input()), creativeAiRequest(input())]);
    expect(results.some((r) => r.ok)).toBe(true);
    expect(h.generate).toHaveBeenCalledTimes(1);
  });
  it('fails closed after unknown submission, even worker retry', async () => {
    h.generate.mockRejectedValue(new Error('timeout'));
    expect((await creativeAiRequest(input())).ok).toBe(false);
    expect((await creativeAiRequest(input())).ok).toBe(false);
    expect(h.generate).toHaveBeenCalledTimes(1);
  });
  it('malformed result does not cause a second provider call', async () => {
    h.generate.mockResolvedValue({ data: { wrong: true }, meta: {} });
    expect((await creativeAiRequest(input())).ok).toBe(false);
    expect((await creativeAiRequest(input())).ok).toBe(false);
    expect(h.generate).toHaveBeenCalledTimes(1);
  });
  it('bounds distinct director contexts to one call per batch', async () => {
    await creativeAiRequest(input());
    expect(await creativeAiRequest({ ...input(), context: { facts: 'changed' } })).toMatchObject({
      ok: false,
      reason: 'CREATIVE_AI_PASS_LIMIT',
    });
    expect(h.generate).toHaveBeenCalledTimes(1);
  });
  it('budget exhaustion/disabled flags do not call providers or create reservations', async () => {
    for (const policy of [
      { director: true, dailyUsd: 0, monthlyUsd: 0 },
      { director: false, dailyUsd: 1, monthlyUsd: 2 },
    ])
      expect(
        (await creativeAiRequest({ ...input(), policy: v4PolicySchema.parse(policy) })).ok,
      ).toBe(false);
    expect(h.generate).not.toHaveBeenCalled();
    expect(h.rows.size).toBe(0);
  });
});

it('replays schema-transforming Director output from its original envelope', async () => {
  h.generate.mockResolvedValue({ data: { directions: [{ id: 'one' }] }, meta: {} });
  const request = {
    ...input(),
    validate: (value: unknown) => {
      const directions = (value as { directions?: unknown[] }).directions;
      if (!Array.isArray(directions)) throw new Error('missing envelope');
      return directions;
    },
  };
  expect(await creativeAiRequest(request)).toMatchObject({
    ok: true,
    data: [{ id: 'one' }],
    cacheHit: false,
  });
  expect(await creativeAiRequest(request)).toMatchObject({
    ok: true,
    data: [{ id: 'one' }],
    cacheHit: true,
  });
  expect(h.generate).toHaveBeenCalledTimes(1);
});

it('reuses a paid cache result after the spending budget is reduced', async () => {
  expect((await creativeAiRequest(input())).ok).toBe(true);
  const policy = v4PolicySchema.parse({
    director: true,
    dailyUsd: 0,
    monthlyUsd: 0,
    perRequestUsd: 0.000001,
  });
  expect(await creativeAiRequest({ ...input(), policy })).toMatchObject({
    ok: true,
    cacheHit: true,
  });
  expect(h.generate).toHaveBeenCalledTimes(1);
});

it('revalidates a captured schema failure after a validator fix without another paid submission', async () => {
  const original = input();
  const strict = {
    ...original,
    validate: () => {
      throw new Error('schema failure');
    },
  };
  expect((await creativeAiRequest(strict)).ok).toBe(false);
  const row = [...h.rows.values()][0]!;
  expect(row.output).toEqual({ ok: true });
  expect((row.metadata as { validationFailure: boolean }).validationFailure).toBe(true);
  expect(await creativeAiRequest(original)).toMatchObject({ ok: true, cacheHit: true });
  expect(h.generate).toHaveBeenCalledTimes(1);
  expect(h.costs.size).toBe(1);
  expect([...h.rows.values()][0]!.state).toBe('SUCCEEDED');
});
