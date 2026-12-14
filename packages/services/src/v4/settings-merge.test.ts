import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  updated: null as unknown,
}));

vi.mock('@budgettrellis/database', () => ({
  getDb: () => ({
    aiSettings: {
      findUnique: async () => state.row,
      upsert: async ({ create }: { create: { creativeV4: unknown } }) => {
        state.updated = create.creativeV4;
        return {};
      },
    },
  }),
  Prisma: {},
}));
vi.mock('../ai-settings', () => ({
  getRouting: async () => [],
  listProviderConfigs: async () => [],
}));

import { setV4Policy } from './settings';

beforeEach(() => {
  state.row = {
    id: 'main',
    creativeV4: {
      grammar: true,
      photo: {
        enabled: true,
        maxPhotoPerBatch: 2,
        runwayBudgetCapUsd: 0.5,
        maxRunwayPurchasesPerBatch: 2,
      },
      palettes: { enabled: true, certifiedPool: ['sage'] },
      futureNode: { x: 1 }, // a node NO writer models yet
    },
  };
  state.updated = null;
});
afterEach(() => vi.clearAllMocks());

it('config drift class defense: a policy save MERGES — unknown and sub-page nodes survive', async () => {
  await setV4Policy({ grammar: false, critic: false, director: false });
  const saved = state.updated as Record<string, unknown>;
  expect(saved['futureNode']).toEqual({ x: 1 });
  expect((saved['palettes'] as { enabled: boolean }).enabled).toBe(true);
  expect((saved['photo'] as { enabled: boolean }).enabled).toBe(true);
  expect(saved['grammar']).toBe(false);
});

it('first-write (no row) persists the incoming policy alone', async () => {
  state.row = null;
  await setV4Policy({ grammar: true, critic: false, director: false });
  const saved = state.updated as Record<string, unknown>;
  expect(saved['grammar']).toBe(true);
});
