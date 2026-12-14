import { expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({
  local: [{ id: 'b', name: 'Budgeting', externalId: null as string | null }],
  remote: [{ id: 'r', name: 'Budgeting' }],
  update: vi.fn(async () => ({ count: 1 })),
}));
vi.mock('@budgettrellis/database', () => ({
  getDb: () => ({
    project: { findFirstOrThrow: async () => ({ id: 'p' }) },
    board: { findMany: async () => s.local, updateMany: s.update },
  }),
}));
vi.mock('./pinterest-client', () => ({
  listBoards: async () => ({ boards: s.remote, bookmark: null }),
}));
import { syncBoardIds } from './pinterest-publish';
it('dry-run proves unique board names without writing; duplicate remote names and conflicting stored identities fail closed', async () => {
  expect((await syncBoardIds({ dryRun: true })).matched).toHaveLength(1);
  expect(s.update).not.toHaveBeenCalled();
  s.remote = [
    { id: 'r', name: 'Budgeting' },
    { id: 'r2', name: ' budgeting ' },
  ];
  expect((await syncBoardIds()).matched).toHaveLength(0);
  expect(s.update).not.toHaveBeenCalled();
  s.remote = [{ id: 'r', name: 'Budgeting' }];
  s.local[0]!.externalId = 'old';
  expect((await syncBoardIds()).unmatchedLocal).toEqual(['Budgeting']);
  expect(s.update).not.toHaveBeenCalled();
  s.local[0]!.externalId = null;
  expect((await syncBoardIds()).matched).toHaveLength(1);
  expect(s.update).toHaveBeenCalledOnce();
  expect(s.update).toHaveBeenLastCalledWith({
    where: { id: 'b', externalId: null },
    data: { externalId: 'r' },
  });
  s.update.mockResolvedValueOnce({ count: 0 });
  expect((await syncBoardIds()).unmatchedLocal).toEqual(['Budgeting']);
});
