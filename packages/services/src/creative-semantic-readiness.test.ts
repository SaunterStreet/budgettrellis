import { beforeEach, describe, expect, it, vi } from 'vitest';
import fixture from '../../creative-engine/src/fixtures/batch4-semantic.json';
import { creativeHash, type CreativeSpec } from '@budgettrellis/creative-engine';
const state = vi.hoisted(() => ({
  row: null as unknown as ReturnType<typeof testRow>,
  article: { id: 'article', title: '', content: [] as unknown[], slug: 'savings', status: 'READY' },
  inside: false,
  storageInside: false,
  beforeCommit: () => {},
}));
const db = vi.hoisted(() => ({
  creative: {
    findUnique: vi.fn(async () => ({ ...state.row, article: state.article })),
    findUniqueOrThrow: vi.fn(async () => ({ ...state.row, article: state.article, pins: [] })),
    updateMany: vi.fn(async () => ({ count: 1 })),
    findMany: vi.fn(async (args: { where?: { id?: { not?: string } } }) =>
      args.where?.id?.not ? [] : [state.row],
    ),
  },
  board: { findMany: vi.fn(async () => [{ id: 'board', enabled: true, projectId: 'project' }]) },
  pin: { findFirst: vi.fn(async () => null) },
  $executeRaw: vi.fn(async () => 0),
  $queryRaw: vi.fn(async () => []),
  $transaction: async <T>(run: (tx: unknown) => Promise<T>) => {
    state.beforeCommit();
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
    if (state.inside) throw new Error('global db under lock');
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
function testRow(index = 0) {
  const spec = fixture.creatives[index]!.spec as CreativeSpec;
  const hash = creativeHash(spec);
  return {
    ...spec,
    id: 'creative',
    articleId: 'article',
    projectId: 'project',
    status: 'RENDERED',
    contentHash: hash,
    mediaAssetId: 'media',
    mediaAsset: { id: 'media', width: 1000, height: 1500, storageKey: 'owned.png' },
    generationMeta: {
      palette: spec.palette,
      direction: fixture.creatives[index]!.direction,
      batchSeq: 4,
      batchId: 'batch4',
      mathGuard: { status: 'PASS' },
      renderQa: { passed: true, specHash: hash, mediaAssetId: 'media' },
      similarity: { state: 'UNIQUE' },
      board: { boardId: 'board' },
      qaSpecHash: hash,
      visualCritic: { result: { scrollStop: 'STRONG' } },
      semantic: { status: 'PASS', version: 'obsolete' },
    },
  };
}
function load(index = 0) {
  state.article = {
    id: 'article',
    title: fixture.articleTitle,
    content: [],
    slug: 'savings',
    status: 'READY',
  };
  state.row = testRow(index);
}
beforeEach(() => {
  load();
  state.inside = false;
  state.storageInside = false;
  state.beforeCommit = () => {};
  vi.clearAllMocks();
});
describe('shared fresh approval/publication semantic gate', () => {
  it('approval commits only through fresh tx-owned gate, with storage outside locks', async () => {
    await approveCreativeGated('creative');
    expect(db.creative.updateMany).toHaveBeenCalledTimes(1);
    expect(state.storageInside).toBe(false);
  });
  it('article facts changed between initial check and lock cannot be approved', async () => {
    state.beforeCommit = () => {
      state.article.title = 'Save $9,000 in a year';
    };
    await expect(approveCreativeGated('creative')).rejects.toThrow('Cannot approve');
    expect(db.creative.updateMany).not.toHaveBeenCalled();
  });
  it('allows the captured STEP with real support regions and no subtitle', async () => {
    const r = await validateCreativePublishSafety('creative', true);
    expect(r.issues).toEqual([]);
    expect(r.ready).toBe(true);
    expect(r.checks.some((c) => c.name === 'subtitle-present')).toBe(false);
    expect(r.semantic?.status).toBe('PASS');
  });
  it('fails closed when a V4 row loses its semantic direction instead of inferring permission', async () => {
    state.row.generationMeta.direction = null as never;
    const r = await validateCreativePublishSafety('creative', true);
    expect(r.semantic?.status).toBe('BLOCKED');
    expect(r.ready).toBe(false);
  });
  it('blocks captured RECEIPT despite STRONG critic and stale persisted semantic PASS', async () => {
    load(1);
    const r = await validateCreativePublishSafety('creative', true);
    expect(r.ready).toBe(false);
    expect(r.semantic?.issues.some((i) => i.code === 'INTENT_CADENCE_MISMATCH')).toBe(true);
  });
  it('publication recomputes against current article facts rather than approval-time stamps', async () => {
    state.row.status = 'APPROVED';
    expect((await validateCreativePublishSafety('creative')).ready).toBe(true);
    state.article.title = 'Save $9,000 in a year';
    const r = await validateCreativePublishSafety('creative');
    expect(r.ready).toBe(false);
    expect(r.semantic?.issues.some((i) => i.code === 'RENDERED_FACT_NOT_BOUND')).toBe(true);
  });
  it('publication of an approved bad receipt remains blocked independently', async () => {
    load(1);
    state.row.status = 'APPROVED';
    const r = await validateCreativePublishSafety('creative');
    expect(r.ready).toBe(false);
    expect(r.issues.some((i) => i.startsWith('semantic-readiness'))).toBe(true);
  });
  it('does not bypass stale render or duplicate stamps on a semantic PASS', async () => {
    state.row.generationMeta.renderQa.specHash = 'stale';
    state.row.generationMeta.similarity.state = 'DUPLICATE_BLOCKED';
    const r = await validateCreativePublishSafety('creative', true);
    expect(r.semantic?.status).toBe('PASS');
    expect(r.ready).toBe(false);
    expect(r.checks.find((c) => c.name === 'current-render-qa')?.passed).toBe(false);
  });
  it('legacy V3 retains subtitle requirement rather than inheriting V4 exemption', async () => {
    state.row.templateKey = 'number-hook.hero-timeline';
    state.row.data = {};
    state.row.layout = 'default';
    const r = await validateCreativePublishSafety('creative', true);
    expect(r.checks.find((c) => c.name === 'subtitle-present')?.passed).toBe(false);
    state.row.subtitle = 'Meaningful supporting context';
    expect(
      (await validateCreativePublishSafety('creative', true)).checks.find(
        (c) => c.name === 'subtitle-present',
      )?.passed,
    ).toBe(true);
  });
  it('tx-supplied validation uses no global DB or storage inside the lock', async () => {
    state.inside = true;
    const r = await validateCreativePublishSafety('creative', true, {
      db: db as never,
      renderFileExists: (k) => k === 'owned.png',
    });
    expect(r.ready).toBe(true);
    expect(state.storageInside).toBe(false);
  });
});
