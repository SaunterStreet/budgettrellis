import { beforeEach, describe, expect, it, vi } from 'vitest';
import { creativeHash, type CreativeSpec } from '@budgettrellis/creative-engine';
import { currentCreativeBatch, isHistoryStatus } from './creative-state';

const state = vi.hoisted(() => ({
  row: {} as Record<string, unknown>,
  issues: [] as string[],
  exists: true,
  onLock: undefined as undefined | (() => void),
  updateCount: 1,
}));
const db = vi.hoisted(() => ({
  creative: {
    findUniqueOrThrow: vi.fn(async () => ({ ...state.row })),
    updateMany: vi.fn(async ({ data }: { data: object }) => {
      if (state.updateCount) Object.assign(state.row, data);
      return { count: state.updateCount };
    }),
  },
  $executeRaw: vi.fn(async () => 0),
  $queryRaw: vi.fn(async () => {
    state.onLock?.();
    return [];
  }),
  $transaction: vi.fn(),
}));
vi.mock('@budgettrellis/database', () => ({ getDb: () => db }));
vi.mock('@budgettrellis/shared', async (original) => ({
  ...(await original<typeof import('@budgettrellis/shared')>()),
  getStorage: () => ({ exists: async () => state.exists }),
}));
const safety = vi.hoisted(() =>
  vi.fn(
    async (
      _id: string,
      _approval: boolean,
      context: {
        reviewStatus?: string;
        renderFileExists: (key: string) => boolean;
      },
    ) => ({
      ready: state.issues.length === 0 && context.renderFileExists('render.png'),
      issues: state.issues.length ? state.issues : ['render file unavailable'],
    }),
  ),
);
vi.mock('./creative-readiness', () => ({ validateCreativePublishSafety: safety }));
import { setCreativeSelection } from './creative-lifecycle';

const at = '2026-10-08T02:00:00.000Z';
const spec: CreativeSpec = {
  family: 'CHECKLIST',
  templateKey: 'checklist.utility-card',
  layout: 'utility-card',
  hookType: 'LIST',
  headline: 'Check your weekly expenses',
  subtitle: 'A practical routine',
  cta: 'Save this routine',
  data: { items: ['Check bills', 'Review spending'] },
  palette: 'sage',
};
beforeEach(() => {
  vi.clearAllMocks();
  state.row = {
    ...spec,
    id: 'candidate',
    articleId: 'article',
    projectId: 'project',
    status: 'RENDERED',
    publicId: 'durable',
    contentHash: 'same-hash',
    mediaAssetId: 'media',
    mediaAsset: { storageKey: 'render.png' },
    updatedAt: new Date(at),
    generationMeta: { batchSeq: 7, qaSpecHash: creativeHash(spec), renderQa: { passed: true } },
  };
  state.issues = [];
  state.exists = true;
  state.onLock = undefined;
  state.updateCount = 1;
  db.$transaction.mockImplementation(async (fn) => fn(db));
});

describe('human selection preserves acceptable alternatives', () => {
  it('passes over without rejection metadata or changed utility/hash/public identity, retaining current batch', async () => {
    await setCreativeSelection('candidate', 'NOT_SELECTED', at);
    expect(state.row.status).toBe('NOT_SELECTED');
    expect(state.row.contentHash).toBe('same-hash');
    expect(state.row.publicId).toBe('durable');
    expect(state.row.data).toEqual(spec.data);
    const meta = state.row.generationMeta as Record<string, unknown>;
    expect(meta.rejection).toBeUndefined();
    expect(meta.qaSpecHash).toBe(creativeHash(spec));
    expect(isHistoryStatus('NOT_SELECTED')).toBe(false);
    expect(currentCreativeBatch([state.row as never], 'article').creatives).toHaveLength(1);
    expect(safety).toHaveBeenCalledWith(
      'candidate',
      true,
      expect.not.objectContaining({ reviewStatus: 'NOT_SELECTED' }),
    );
  });
  it('reconsideration returns to review after fresh gates without approving', async () => {
    state.row.status = 'NOT_SELECTED';
    await setCreativeSelection('candidate', 'RECONSIDER', at);
    expect(state.row.status).toBe('RENDERED');
    expect(safety).toHaveBeenCalledWith(
      'candidate',
      true,
      expect.objectContaining({ reviewStatus: 'NOT_SELECTED', db }),
    );
  });
  it('repeated pass-over is idempotent and does not replace metadata', async () => {
    await setCreativeSelection('candidate', 'NOT_SELECTED', at);
    const meta = JSON.stringify(state.row.generationMeta);
    await setCreativeSelection('candidate', 'NOT_SELECTED', at);
    expect(JSON.stringify(state.row.generationMeta)).toBe(meta);
    expect(db.creative.updateMany).toHaveBeenCalledTimes(1);
  });
  it.each(['REJECTED', 'ARCHIVED', 'SUPERSEDED', 'APPROVED', 'CONCEPT', 'MATH_BLOCKED'])(
    'cannot change %s into an acceptable passed-over option',
    async (status) => {
      state.row.status = status;
      await expect(setCreativeSelection('candidate', 'NOT_SELECTED', at)).rejects.toThrow(
        'Cannot change selection',
      );
      expect(state.row.status).toBe(status);
    },
  );
  it.each([
    'artifact-current-source',
    'current-spec-qa',
    'no-existing-pin',
    'current-review-batch',
    'central-reader-promise',
  ])('%s failure cannot be hidden by pass-over or reconsider', async (issue) => {
    state.issues = [issue];
    await expect(setCreativeSelection('candidate', 'NOT_SELECTED', at)).rejects.toThrow(issue);
    expect(state.row.status).toBe('RENDERED');
    state.row.status = 'NOT_SELECTED';
    await expect(setCreativeSelection('candidate', 'RECONSIDER', at)).rejects.toThrow(issue);
    expect(state.row.status).toBe('NOT_SELECTED');
  });
  it('rejects old UI timestamps and a concurrent rejection or article change under lock', async () => {
    await expect(setCreativeSelection('candidate', 'NOT_SELECTED', '2026-10-07')).rejects.toThrow(
      'STALE_STATE',
    );
    state.onLock = () => {
      state.row.status = 'REJECTED';
    };
    await expect(setCreativeSelection('candidate', 'NOT_SELECTED', at)).rejects.toThrow(
      'STALE_STATE',
    );
    expect(db.creative.updateMany).not.toHaveBeenCalled();
    state.row.status = 'RENDERED';
    state.onLock = () => {
      state.row.articleId = 'different-article';
    };
    await expect(setCreativeSelection('candidate', 'NOT_SELECTED', at)).rejects.toThrow(
      'STALE_STATE',
    );
  });
  it('CAS loss or a missing rendered file cannot grant a selection transition', async () => {
    state.updateCount = 0;
    await expect(setCreativeSelection('candidate', 'NOT_SELECTED', at)).rejects.toThrow(
      'STALE_STATE',
    );
    state.updateCount = 1;
    state.exists = false;
    await expect(setCreativeSelection('candidate', 'NOT_SELECTED', at)).rejects.toThrow(
      'render file unavailable',
    );
    expect(state.row.status).toBe('RENDERED');
  });
});
