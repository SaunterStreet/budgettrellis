import { describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ inside: false, existing: null as { id: string } | null }));
const tx = vi.hoisted(() => ({
  $executeRaw: vi.fn(async () => 1),
  aiSettings: { findUnique: vi.fn(async () => ({ creativeV4: { grammar: true } })) },
  article: {
    findUniqueOrThrow: vi.fn(async () => ({
      id: 'article',
      title: 'Article',
      content: { blocks: [] },
    })),
  },
  generationJob: {
    findFirst: vi.fn(async () => state.existing),
    create: vi.fn(async (input: { data: unknown }) => ({
      id: 'created',
      ...(input.data as object),
    })),
  },
}));
const db = vi.hoisted(() => ({
  ...tx,
  $transaction: async <T>(fn: (client: unknown) => Promise<T>) => {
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
    if (state.inside) throw new Error('global client under lock');
    return db;
  },
}));
import { enqueueArtifactSelection, enqueueV4Batch, recordArtifactSelection } from './jobs';
describe('explicit artifact queue compatibility', () => {
  it('enqueues compact identifiers and bounds with no exact-six quota, source data or paid stage', async () => {
    state.existing = null;
    const result = await enqueueArtifactSelection('article');
    expect(result.job).toMatchObject({
      maxAttempts: 1,
      payload: {
        operation: 'ARTIFACT_BATCH',
        selectionMode: 'ARTIFACT_PORTFOLIO',
        maxFinals: 8,
        candidateBudget: 12,
      },
    });
    const data = tx.generationJob.create.mock.calls.at(-1)![0].data as {
      payload: Record<string, unknown>;
    };
    expect(data.payload).not.toHaveProperty('count');
    expect(data.payload).not.toHaveProperty('artifactArticle');
    expect(JSON.stringify(data.payload).length).toBeLessThan(500);
  });
  it('shares admission with active legacy jobs without mutating or retrying them', async () => {
    state.existing = { id: 'old-job' };
    expect((await enqueueArtifactSelection('article')).reused).toBe(true);
    expect((await enqueueV4Batch('article', 6)).reused).toBe(true);
    state.existing = null;
  });
  it('persists zero-qualified success using a bounded JSON merge', async () => {
    await recordArtifactSelection('job', {
      version: 'artifact-selection@1',
      outcome: 'NO_QUALIFIED_OUTPUT',
      considered: 3,
      rendered: 2,
      selected: 0,
      maxFinals: 3,
      rejected: [],
    });
    expect(tx.$executeRaw.mock.calls.length).toBeGreaterThan(0);
  });
});
