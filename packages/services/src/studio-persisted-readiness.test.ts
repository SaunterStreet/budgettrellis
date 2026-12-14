import { describe, expect, it, vi } from 'vitest';
import fixture from '../../creative-engine/src/artifact/fixtures/production-jsonb-incident.json';

vi.mock('@budgettrellis/database', () => ({ getDb: () => db }));
vi.mock('@budgettrellis/shared', async (original) => ({
  ...(await original<typeof import('@budgettrellis/shared')>()),
  getStorage: () => ({ exists: async () => true }),
}));
const row = {
  ...fixture.creative,
  article: { ...fixture.article, status: 'PUBLISHED', slug: 'emergency-fund' },
};
const db = {
  creative: {
    findUnique: async () => row,
    findMany: async (query: { where: { id?: unknown } }) => (query.where.id ? [] : [row]),
  },
  pin: { findFirst: async () => null },
  board: {
    findMany: async () => [
      { id: row.generationMeta.board.boardId, projectId: row.projectId, enabled: true },
    ],
  },
};
import { validateCreativePublishSafety } from './creative-readiness';

describe('persisted production artifact readiness is read-only', () => {
  it('keeps original source, math and render certificates valid after JSONB key ordering', async () => {
    const before = JSON.stringify(row);
    const result = await validateCreativePublishSafety(row.id, true);
    expect(result.ready).toBe(true);
    expect(result.issues).toEqual([]);
    expect(
      result.checks
        .filter((c) =>
          [
            'artifact-current-source',
            'current-spec-qa',
            'current-render-qa',
            'current-math',
            'current-batch-qa',
          ].includes(c.name),
        )
        .every((c) => c.passed),
    ).toBe(true);
    expect(JSON.stringify(row)).toBe(before);
    expect(row.status).toBe('RENDERED');
  });
});
