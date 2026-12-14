import { beforeEach, describe, expect, it, vi } from 'vitest';
import source from '../../creative-engine/src/artifact/fixtures/sinking-fund.json';
import { extractVisualArtifacts } from '../../creative-engine/src/artifact/model';
import { buildArtifactSpec } from '../../creative-engine/src/artifact/spec';
import { creativeHash } from '@budgettrellis/creative-engine';
const state = vi.hoisted(() => ({
  row: null as unknown as ReturnType<typeof makeRow>,
  article: null as unknown as ReturnType<typeof makeArticle>,
  inside: false,
  storageInside: false,
  mutateBeforeLock: false,
}));
const db = vi.hoisted(() => ({
  creative: {
    findUnique: vi.fn(async () => ({ ...state.row, article: state.article })),
    findUniqueOrThrow: vi.fn(async () => ({ ...state.row, article: state.article, pins: [] })),
    findMany: vi.fn(async (args: { where?: { id?: { not?: string } } }) =>
      args.where?.id?.not ? [] : [state.row],
    ),
    updateMany: vi.fn(async () => ({ count: 1 })),
  },
  board: { findMany: vi.fn(async () => [{ id: 'board', enabled: true, projectId: 'project' }]) },
  pin: { findFirst: vi.fn(async () => null) },
  $executeRaw: vi.fn(async () => 0),
  $queryRaw: vi.fn(async () => []),
  $transaction: async <T>(run: (tx: unknown) => Promise<T>) => {
    if (state.mutateBeforeLock) state.article.title += ' changed';
    state.inside = true;
    try {
      return await run(db);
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
vi.mock('@budgettrellis/shared', async (original) => ({
  ...(await original<typeof import('@budgettrellis/shared')>()),
  getStorage: () => ({
    exists: async () => {
      if (state.inside) state.storageInside = true;
      return true;
    },
  }),
}));
import { validateCreativePublishSafety } from './creative-readiness';
import { approveCreativeGated } from './creative-lifecycle';
import { guardCreativeMath } from './creative-guard';
function makeArticle() {
  return { ...structuredClone(source), slug: 'sinking-fund', status: 'READY' };
}
function makeRow() {
  const artifact = extractVisualArtifacts(source).find(
    (a) => a.payload.facts?.goalDollars === 1200,
  )!;
  const spec = buildArtifactSpec(artifact, source);
  const hash = creativeHash(spec);
  return {
    ...spec,
    id: 'artifact',
    articleId: source.id,
    projectId: 'project',
    status: 'RENDERED',
    mediaAssetId: 'media',
    mediaAsset: { id: 'media', width: 1000, height: 1500, storageKey: 'owned.png' },
    updatedAt: new Date(),
    generationMeta: {
      palette: 'sage',
      batchSeq: 1,
      batchId: 'batch',
      mathGuard: { status: 'PASS' },
      renderQa: { passed: true, specHash: hash, mediaAssetId: 'media' },
      similarity: { state: 'UNIQUE' },
      board: { boardId: 'board' },
      qaSpecHash: hash,
      batch: { passed: true },
    },
  };
}
beforeEach(() => {
  state.row = makeRow();
  state.article = makeArticle();
  state.inside = false;
  state.storageInside = false;
  state.mutateBeforeLock = false;
  vi.clearAllMocks();
});
describe('artifact approval / publication fresh source authority', () => {
  it('allows a canonical checked artifact through the existing gates without legacy subtitle requirement', async () => {
    const result = await validateCreativePublishSafety('artifact', true);
    expect(result.issues).toEqual([]);
    expect(result.checks.find((c) => c.name === 'subtitle-present')).toBeUndefined();
    expect(result.checks.find((c) => c.name === 'artifact-current-source')?.passed).toBe(true);
  });
  it('rejects stale article for both approval and publication despite valid snapshot and stored QA', async () => {
    state.article.title += ' changed';
    expect(
      (await validateCreativePublishSafety('artifact', true)).checks.find(
        (c) => c.name === 'artifact-current-source',
      )?.passed,
    ).toBe(false);
    state.row.status = 'APPROVED';
    expect((await validateCreativePublishSafety('artifact')).ready).toBe(false);
  });
  it('rechecks source under approval locks using tx with no storage I/O', async () => {
    state.mutateBeforeLock = true;
    await expect(approveCreativeGated('artifact')).rejects.toThrow('artifact-current-source');
    expect(db.creative.updateMany).not.toHaveBeenCalled();
    expect(state.storageInside).toBe(false);
  });
  it('reports malformed artifact as blocked rather than crashing Studio readiness', async () => {
    state.row.data.artifact!.payload.facts!.goalDollars = 9999;
    const result = await validateCreativePublishSafety('artifact', true);
    expect(result.ready).toBe(false);
    expect(result.semantic?.status).toBe('BLOCKED');
    // Tampered provenance is blocked by the source-authority checks. Batch QA
    // itself no longer crash-blocks on provenance drift — the advisory
    // structural layer degrades for legacy snapshots instead of throwing —
    // so the block must come from the authoritative gates:
    expect(result.checks.find((c) => c.name === 'artifact-current-source')?.passed).toBe(false);
    expect(result.checks.find((c) => c.name === 'current-math')?.passed).toBe(false);
  });
  it('blocks stale source in the math guard before the render cache can return', async () => {
    state.article.title += ' changed';
    expect((await guardCreativeMath('artifact')).status).toBe('BLOCKED');
    expect(db.creative.updateMany).not.toHaveBeenCalled();
  });
});
