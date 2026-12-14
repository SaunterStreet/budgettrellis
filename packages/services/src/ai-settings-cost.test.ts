import { beforeEach, expect, it, vi } from 'vitest';
import { physicalAttemptAccountingKey, type CostRecorder } from '@budgettrellis/ai';

const state = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  creates: 0,
  upserts: 0,
}));
vi.mock('@budgettrellis/database', () => ({
  Prisma: {},
  getDb: () => ({
    generationCost: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        state.creates++;
        const row = { ...data, id: `cost-${state.rows.length + 1}` };
        state.rows.push(row);
        return row;
      },
      upsert: async (input: {
        where: { idempotencyKey: string };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        state.upserts++;
        expect(input.update).toEqual({});
        const found = state.rows.find((row) => row.idempotencyKey === input.where.idempotencyKey);
        if (found) return found;
        const row = { ...input.create, id: `cost-${state.rows.length + 1}` };
        state.rows.push(row);
        return row;
      },
    },
  }),
}));
import { DbCostRecorder } from './ai-settings';

beforeEach(() => {
  state.rows = [];
  state.creates = 0;
  state.upserts = 0;
});
const input: Parameters<CostRecorder['record']>[0] = {
  provider: 'fixture',
  model: 'fixture-model',
  task: 'BRIEF_GENERATION',
  success: false,
  accountingKey: 'research-evidence:project:topic:packet:logical-call',
  attemptOrdinal: 1,
  meta: {
    provider: 'fixture',
    model: 'fixture-model',
    promptVersion: 'evidence-ledger-extraction@1',
    timestamp: '2026-10-08T00:00:02.000Z',
    inputTokens: 100,
    outputTokens: 20,
    tokenUsageSource: 'provider',
    estimatedCostUsd: 0.001,
  },
};

it('reconciliation reuses a physical cost ID and never charges a paid fallback attempt twice', async () => {
  const recorder = new DbCostRecorder('project'),
    first = await recorder.record(input),
    repeated = await recorder.record(input),
    fallback = await recorder.record({ ...input, attemptOrdinal: 2, success: true });
  expect(first).toEqual(repeated);
  expect(fallback).not.toEqual(first);
  expect(state.creates).toBe(0);
  expect(state.upserts).toBe(3);
  expect(state.rows).toHaveLength(2);
  expect(state.rows.map((row) => row.idempotencyKey)).toEqual([
    physicalAttemptAccountingKey(input.accountingKey!, 1),
    physicalAttemptAccountingKey(input.accountingKey!, 2),
  ]);
  expect(state.rows.reduce((n, row) => n + Number(row.inputTokens), 0)).toBe(200);
  expect(state.rows[0]).toMatchObject({ success: false, tokenUsageSource: 'provider' });
  expect(state.rows[1]).toMatchObject({ success: true, tokenUsageSource: 'provider' });
});

it('legacy recording remains append-only and unknown usage keeps an unavailable cost', async () => {
  const recorder = new DbCostRecorder('project'),
    { accountingKey: _key, attemptOrdinal: _ordinal, meta: _meta, ...unknown } = input;
  expect(await recorder.record(unknown)).toBeUndefined();
  await recorder.record(unknown);
  expect(state.creates).toBe(2);
  expect(state.upserts).toBe(0);
  expect(state.rows.every((row) => row.idempotencyKey === undefined)).toBe(true);
  expect(state.rows[0]).toMatchObject({ estimatedCostUsd: null, tokenUsageSource: 'estimated' });
  await expect(recorder.record({ ...input, attemptOrdinal: 0 })).rejects.toThrow('Invalid logical');
  expect(state.rows).toHaveLength(2);
});
