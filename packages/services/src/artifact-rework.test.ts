import { describe, expect, it, vi } from 'vitest';
const db = vi.hoisted(() => ({
  creative: {
    findUnique: vi.fn(async () => ({
      id: 'artifact',
      templateKey: 'artifact@1',
      article: { id: 'article' },
    })),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  $transaction: vi.fn(),
}));
vi.mock('@budgettrellis/database', async (original) => ({
  ...(await original<typeof import('@budgettrellis/database')>()),
  getDb: () => db,
}));
import { executeConstrainedRework } from './creative-rework';
describe('artifact legacy rework boundary', () => {
  it.each(['HOOK', 'COPY', 'LAYOUT', 'VISUAL', 'FULL_REWORK'] as const)(
    'refuses %s before search, rendering or mutation',
    async (mode) => {
      const render = vi.fn();
      const result = await executeConstrainedRework('artifact', mode, 'request', render);
      expect(result).toMatchObject({
        ok: false,
        reason: expect.stringContaining('ARTIFACT_REWORK_UNAVAILABLE'),
      });
      expect(render).not.toHaveBeenCalled();
      expect(db.creative.findMany).not.toHaveBeenCalled();
      expect(db.creative.create).not.toHaveBeenCalled();
      expect(db.creative.update).not.toHaveBeenCalled();
      expect(db.$transaction).not.toHaveBeenCalled();
    },
  );
});
