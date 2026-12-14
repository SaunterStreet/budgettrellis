import { beforeEach, expect, it, vi } from 'vitest';
import fixture from '../fixtures/batch3-rework.json';
const h = vi.hoisted(() => ({
  db: vi.fn(),
  request: vi.fn(),
  row: {} as Record<string, unknown>,
  article: {} as Record<string, unknown>,
  inTx: false,
  stale: false,
  updates: 0,
  storage: 0,
}));
vi.mock('@budgettrellis/database', () => ({ getDb: h.db, Prisma: {} }));
vi.mock('@budgettrellis/shared', async (original) => ({
  ...(await original<typeof import('@budgettrellis/shared')>()),
  getStorage: () => ({
    get: async () => {
      expect(h.inTx).toBe(false);
      h.storage++;
      return Buffer.from('owned PNG fixture');
    },
  }),
}));
vi.mock('./settings', () => ({ getV4Policy: async () => ({ critic: true, maxRepairPasses: 1 }) }));
vi.mock('./requests', () => ({ creativeAiRequest: h.request }));
vi.mock('@budgettrellis/creative-engine', async (original) => ({
  ...(await original<typeof import('@budgettrellis/creative-engine')>()),
  PlaywrightRenderer: class {
    async reviewImage() {
      expect(h.inTx).toBe(false);
      return Buffer.from('bounded review JPEG');
    }
    async close() {}
  },
}));
import { critiqueV4Creative } from './orchestration';
import { deterministicDirections } from './fixture-directions';
import { specFromRow } from '../creative-state';
import { creativeHash } from '@budgettrellis/creative-engine';
const verdict = {
  scrollStop: 'STRONG',
  saveWorthiness: 'HIGH',
  clickWorthiness: 'MEDIUM',
  oneSecondMessage: 'A practical savings routine',
  focalPoint: 'CLEAR',
  feedReadability: 'PASS',
  hierarchy: 'PASS',
  coldViewerContext: 'PASS',
  informationDensity: 'GOOD',
  visualPolish: 'GOOD',
  trustworthiness: 'PASS',
  problems: [],
  oneSecondClarity: 'CLEAR',
  informationValue: 'HIGH',
  genericness: 'LOW',
  familySemanticFidelity: 'PASS',
  evidence: [
    {
      dimension: 'FAMILY_SEMANTIC_FIDELITY',
      observation: 'The layout expresses the intended savings routine.',
    },
  ],
};
const client = {
  $executeRaw: async () => 0,
  $queryRaw: async () => [],
  article: {
    findUniqueOrThrow: async () =>
      h.stale ? { ...h.article, title: 'Changed article' } : h.article,
  },
  creative: {
    findUniqueOrThrow: async () => ({
      ...structuredClone(h.row),
      article: structuredClone(h.article),
      mediaAsset: { id: 'owned', storageKey: 'creatives/owned.png' },
    }),
    findMany: async () => [structuredClone(h.row)],
    update: async ({ data }: { data: Record<string, unknown> }) => {
      expect(h.inTx).toBe(true);
      Object.assign(h.row, data);
      h.updates++;
      return h.row;
    },
  },
};
beforeEach(() => {
  h.inTx = false;
  h.stale = false;
  h.updates = 0;
  h.storage = 0;
  h.article = { ...fixture.article, projectId: 'p' };
  h.row = {
    ...structuredClone(fixture.creatives[0]!),
    projectId: 'p',
    articleId: fixture.article.id,
    mediaAssetId: 'owned',
    status: 'RENDERED',
  };
  const old = h.row.generationMeta as Record<string, unknown>,
    qa = old.renderQa as Record<string, unknown>;
  h.row.generationMeta = {
    ...old,
    direction: deterministicDirections()[0],
    renderQa: { ...qa, passed: true, specHash: creativeHash(specFromRow(h.row as never)) },
  };
  h.request.mockReset();
  h.request.mockImplementation(async (input: { validate: (value: unknown) => unknown }) => {
    expect(h.inTx).toBe(false);
    return {
      ok: true,
      data: input.validate(verdict),
      requestId: 'fixture-request',
      cacheHit: false,
      meta: {},
    };
  });
  h.db.mockImplementation(() => {
    if (h.inTx) throw new Error('Global DB under lock');
    return {
      ...client,
      $transaction: async <T>(fn: (tx: typeof client) => Promise<T>) => {
        h.inTx = true;
        try {
          return await fn(client);
        } finally {
          h.inTx = false;
        }
      },
    };
  });
});
it('stores advisory result without approval/status mutation; provider and image I/O stay outside tx', async () => {
  const r = await critiqueV4Creative(String(h.row.id));
  expect(r.state).toBe('PASS');
  expect(h.row.status).toBe('RENDERED');
  expect(h.updates).toBe(1);
  expect(h.row.generationMeta).toMatchObject({
    visualCritic: { rubricVersion: 'visual-critic@v3', result: verdict },
  });
});
it('preserves a good render when the provider is unavailable', async () => {
  h.request.mockResolvedValue({
    ok: false,
    reason: 'CREATIVE_AI_UNAVAILABLE_OR_INVALID_OUTPUT',
    requestId: 'attempted',
  });
  expect((await critiqueV4Creative(String(h.row.id))).state).toBe('AI_VISUAL_QA_UNAVAILABLE');
  expect(h.row.status).toBe('RENDERED');
  expect(h.row.mediaAssetId).toBe('owned');
});
it('does not attach advice to an article changed during vision work', async () => {
  h.stale = true;
  expect((await critiqueV4Creative(String(h.row.id))).state).toBe('STALE_STATE');
  expect(h.updates).toBe(0);
});
it('hard render blockers prevent all vision spending', async () => {
  const meta = h.row.generationMeta as Record<string, unknown>;
  meta.renderQa = { passed: false };
  expect((await critiqueV4Creative(String(h.row.id))).state).toBe('TECHNICALLY_BLOCKED');
  expect(h.request).not.toHaveBeenCalled();
  expect(h.storage).toBe(0);
});

it('semantic-blocked Golden receipt never reaches critic transport or image I/O', async () => {
  const { composeGoldenSpec, buildFactSheet } = await import('@budgettrellis/creative-engine');
  const captured = await import('../../../creative-engine/src/fixtures/batch4-semantic.json');
  const facts = buildFactSheet({ title: captured.default.articleTitle, blocks: [] })!;
  const spec = composeGoldenSpec({
    family: 'RECEIPT_BREAKDOWN',
    facts,
    headline: 'See the per-paycheck breakdown for the goal',
  })!;
  h.article = { ...h.article, title: captured.default.articleTitle, content: [] };
  h.row = {
    ...h.row,
    ...spec,
    generationMeta: {
      palette: spec.palette,
      direction: captured.default.creatives[1]!.direction,
      batchSeq: 4,
      renderQa: { passed: true, specHash: creativeHash(spec) },
    },
  };
  const r = await critiqueV4Creative(String(h.row.id));
  expect(r.state).toBe('SEMANTIC_FIDELITY_BLOCKED');
  expect(h.request).not.toHaveBeenCalled();
  expect(h.storage).toBe(0);
  expect(h.updates).toBe(0);
});
