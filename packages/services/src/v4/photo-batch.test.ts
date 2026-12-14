import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/**
 * Regression coverage for the FIRST real mixed batch audit (2026-09-22).
 *  1. PHOTO acceptance stamp must carry the CURRENT SPEC hash (the first
 *     implementation wrote the photo-HTML hash → permanent
 *     'current-render-qa' approval failure).
 *  2. Acceptance merges onto the FRESHEST generationMeta (first version
 *     spread a stale pre-provider snapshot and clobbered a concurrent
 *     Critic result — lost update).
 *  3. Eligible candidates dedupe by FULL recipe id (the 3-segment prefix
 *     collapsed all golden recipes to 'v4.golden.v1', capping PHOTO at one).
 */

const state = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  updates: [] as Record<string, unknown>[],
  jobs: [] as Record<string, unknown>[],
  freshTransform: null as null | ((row: Record<string, unknown>) => Record<string, unknown>),
}));

vi.mock('@budgettrellis/database', () => {
  const client = {
    article: {
      findUniqueOrThrow: vi.fn(async () => ({
        id: 'article',
        title: 'Emergency fund',
        content: {
          blocks: [
            {
              type: 'example',
              check: { kind: 'savings-goal', inputs: { goalDollars: 1000, months: 12 } },
            },
          ],
        },
        status: 'READY',
      })),
    },
    creative: {
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => {
        const row = state.rows.find((r) => r.id === where.id);
        if (!row) throw new Error('not found');
        return JSON.parse(JSON.stringify(row));
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const row = state.rows.find((r) => r.id === where.id);
        if (!row) return null;
        return state.freshTransform ? state.freshTransform(row) : JSON.parse(JSON.stringify(row));
      }),
      findMany: vi.fn(async () => state.rows.map((r) => JSON.parse(JSON.stringify(r)))),
      count: vi.fn(
        async () =>
          state.rows.filter(
            (r) =>
              (r['generationMeta'] as { mediaTreatment?: string } | null)?.mediaTreatment ===
                'PHOTO' && r['status'] === 'RENDERED',
          ).length,
      ),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          state.updates.push(data);
          Object.assign(
            state.rows.find((r) => r.id === where.id)!,
            data,
          );
        },
      ),
    },
    mediaAsset: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'final-asset',
        ...data,
      })),
      findMany: vi.fn(async () => [] as { generationMeta: unknown }[]),
    },
    generationJob: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.jobs.push(data);
        return data;
      }),
    },
    project: { findFirstOrThrow: vi.fn(async () => ({ id: 'project' })) },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(client)),
  };
  return { getDb: () => client, Prisma: { PrismaClientKnownRequestError: class extends Error {} } };
});

vi.mock('@budgettrellis/shared', async (original) => ({
  ...(await original<typeof import('@budgettrellis/shared')>()),
  getStorage: () => ({ get: async () => Buffer.from('jpeg-bytes'), put: async () => ({}) }),
}));

vi.mock('../visuals', () => ({
  generateSourceImage: vi.fn(async () => ({
    status: 'generated',
    mediaAssetId: 'src-1',
    storageKey: 'runway/x.jpg',
  })),
  runwayStatus: vi.fn(async () => ({ configured: true, enabled: true, model: 'muse_image' })),
}));

vi.mock('./photo-policy', () => ({
  photoPolicy: vi.fn(async () => ({
    enabled: true,
    maxPhotoPerBatch: 2,
    maxRunwayPurchasesPerBatch: 2,
    runwayBudgetCapUsd: 0.5,
  })),
  normalizePhotoPolicy: (raw: unknown) => raw,
  planPhotoMix: (input: { candidates: { id: string }[] }, total: number) => ({
    photoIds: input.candidates.slice(0, 2).map((c) => c.id),
    codeCount: total - Math.min(2, input.candidates.length),
    reason: 'test',
  }),
}));

const renderWithQA = vi.fn(async () => ({
  png: Buffer.from('png-bytes'),
  qa: {
    passed: true,
    issues: [],
    metrics: { minFontPx: 22, headlineFontPx: 58, contentCoveragePct: 50 },
    perceptual: { dHash: 'ab'.repeat(32) },
  },
}));

vi.mock('@budgettrellis/creative-engine', async (original) => {
  const actual = await original<typeof import('@budgettrellis/creative-engine')>();
  return {
    ...actual,
    PlaywrightRenderer: vi.fn(() => ({ renderWithQA, close: vi.fn(async () => {}) })),
  };
});

import { enhanceBatchWithPhoto, photoCadenceComparisonLabels, infoModuleFor } from './photo-batch';

it('labels exact cadence totals separately from the rounded target', () => {
  const labels = photoCadenceComparisonLabels({
    total: 1200,
    goalDollars: 1200,
    months: 12,
    currency: 'USD' as const,
    targets: [
      { cadence: 'MONTHLY', periods: 12, amount: 100, source: 'example-check' },
      { cadence: 'BIWEEKLY', periods: 26, amount: 46.15, source: 'derived' },
    ],
  });
  expect(labels.monthly).toBe('$1,200 target / year');
  expect(labels.biweekly).toBe('$1,199.90 calculated / year');
  expect(labels.outcome).toContain('$1,200 target');
});
import { creativeHash } from '@budgettrellis/creative-engine';
import { specFromRow } from '../creative-state';

function makeRow(
  id: string,
  templateKey: string,
  headline = 'Build a repeatable $83.33 savings routine',
): Record<string, unknown> {
  const row: Record<string, unknown> = {
    id,
    projectId: 'project',
    articleId: 'article',
    status: 'RENDERED',
    family: 'INFOGRAPHIC',
    templateKey,
    layout: 'x',
    hookType: 'HOW_TO',
    headline,
    subtitle: 'One small automatic transfer every payday keeps the buffer growing',
    cta: 'See the monthly plan',
    data: { visualMode: 'CODE', visualStrategy: 'CODE_STEP_PLAN', numbers: [1000] },
    mediaAssetId: 'old-asset',
    generationMeta: {
      batchSeq: 1,
      renderQa: { passed: true, specHash: 'PLACEHOLDER', mediaAssetId: 'old-asset' },
      similarity: { state: 'UNIQUE' },
      board: { boardId: 'board' },
      visualCritic: { state: 'PENDING' },
      mathGuard: { status: 'PASS', issues: [] },
    },
    article: {
      title: 'Emergency fund',
      content: {
        blocks: [
          {
            type: 'example',
            check: { kind: 'savings-goal', inputs: { goalDollars: 1000, months: 12 } },
          },
        ],
      },
      status: 'READY',
      slug: 's',
    },
  };
  const hash = creativeHash(specFromRow(row as never));
  (row.generationMeta as Record<string, unknown>)['qaSpecHash'] = hash;
  ((row.generationMeta as Record<string, unknown>)['renderQa'] as Record<string, unknown>)[
    'specHash'
  ] = hash;
  return row;
}

beforeEach(() => {
  state.rows = [];
  state.updates = [];
  state.jobs = [];
  state.freshTransform = null;
});

afterEach(() => vi.clearAllMocks());

it('stamp after conversion = CURRENT SPEC hash (approval invariant), not the photo-HTML hash', async () => {
  state.rows = [makeRow('c-1', 'v4.golden.v1.step_sequence')];
  const result = await enhanceBatchWithPhoto('article');
  expect(result.converted).toHaveLength(1);
  const meta = state.updates.at(-1)!['generationMeta'] as {
    renderQa: { specHash: string; mediaAssetId: string };
    photo: { finalSha: string; layoutVersion: string; treatment: string };
    qaSpecHash: string;
  };
  const expected = creativeHash(specFromRow(makeRow('c-1', 'v4.golden.v1.step_sequence') as never));
  expect(meta.renderQa.specHash).toBe(expected);
  expect(meta.renderQa.specHash).toBe(meta.qaSpecHash);
  expect(meta.renderQa.specHash).not.toBe(meta.photo.finalSha);
  expect(meta.renderQa.mediaAssetId).not.toBe('old-asset');
  expect(meta.photo.layoutVersion).toBe('photo-info@2');
  expect(meta.photo.treatment).toBe('feed-v2');
});

it('acceptance merges onto the FRESHEST meta — concurrent fields survive (no lost update)', async () => {
  state.rows = [makeRow('c-1', 'v4.golden.v1.step_sequence')];
  // Between the enhancer's initial read and the acceptance transaction, a
  // concurrent writer (e.g. Critic) updates the row.
  state.freshTransform = (row) => {
    const fresh = JSON.parse(JSON.stringify(row));
    (fresh.generationMeta as Record<string, unknown>)['visualCritic'] = {
      state: 'PASS',
      result: { scrollStop: 'yes' },
    };
    (fresh.generationMeta as Record<string, unknown>)['concurrentField'] = 'written-by-critic';
    return fresh;
  };
  await enhanceBatchWithPhoto('article');
  // The ACCEPTANCE update (the one carrying the photo node) resets critic to
  // PENDING (the render changed) while the unrelated concurrent field
  // SURVIVES the merge; the later photoRequired stamping merges again onto
  // the freshest state and must preserve the concurrent field too.
  const acceptance = state.updates
    .map((u) => u['generationMeta'] as Record<string, unknown>)
    .find((m) => m['photo'])!;
  expect((acceptance['visualCritic'] as { state: string }).state).toBe('PENDING');
  expect(acceptance['concurrentField']).toBe('written-by-critic');
  const last = state.updates.at(-1)!['generationMeta'] as Record<string, unknown>;
  expect(last['concurrentField']).toBe('written-by-critic');
  expect((last['photoRequired'] as { satisfied: boolean }).satisfied).toBe(true);
  // A fresh advisory critic pass is queued for the new PNG.
  expect(
    state.jobs.some((j) => (j['payload'] as { operation?: string })?.operation === 'V4_CRITIC'),
  ).toBe(true);
});

it('eligible candidates dedupe by full recipe id — distinct recipes can both get PHOTO', async () => {
  state.rows = [
    makeRow('c-1', 'v4.golden.v1.step_sequence'),
    makeRow('c-2', 'v4.golden.v1.paycheck_plan', 'Turn each paycheck into $38.46 saved'),
  ];
  const result = await enhanceBatchWithPhoto('article');
  expect(result.attempted, JSON.stringify(result)).toBe(2);
  expect(result.converted).toHaveLength(2);
  // both stamps carry their OWN current spec hash
  const stamps = state.updates.map(
    (u) => (u['generationMeta'] as { renderQa: { specHash: string } }).renderQa.specHash,
  );
  expect(new Set(stamps).size).toBe(2);
});

it('same recipe twice → only one eligible (recipe-level dedupe)', async () => {
  state.rows = [
    makeRow('c-1', 'v4.golden.v1.step_sequence'),
    makeRow('c-1b', 'v4.golden.v1.step_sequence'),
  ];
  const result = await enhanceBatchWithPhoto('article');
  expect(result.attempted).toBe(1);
});

it('photo flow uses article-bound biweekly periods and a cropped ledger labels its full-period target honestly', () => {
  const facts = {
    total: 1200,
    goalDollars: 1200,
    months: 12,
    currency: 'USD' as const,
    targets: [
      { cadence: 'MONTHLY' as const, periods: 12, amount: 100, source: 'example-check' as const },
      { cadence: 'BIWEEKLY' as const, periods: 26, amount: 46.15, source: 'derived' as const },
    ],
  };
  const modules = Array.from({ length: 40 }, (_, i) =>
    infoModuleFor(`cadence-${i}`, facts, 'paycheck'),
  );
  const flow = modules.find((m) => m.layout === 'PHOTO_FLOW')!;
  expect(flow.flow?.nodes[1]?.value).toBe('$46.15');
  expect(flow.flow?.nodes[2]?.value).toBe('26');
  expect(flow.flow?.nodes[2]?.sub).toBe('over 12 months');
  const ledger = modules.find((m) => m.layout === 'PHOTO_LEDGER')!;
  expect(ledger.ledger?.rows).toHaveLength(6);
  expect(ledger.ledger?.totalLabel).toBe('12-MONTH TARGET');
  expect(() =>
    photoCadenceComparisonLabels({ ...facts, targets: facts.targets.slice(0, 1) }),
  ).toThrow('PHOTO_REQUIRED_CADENCE_FACT_MISSING');
});

it('existing PHOTO identities are never implicitly promoted to the new treatment', async () => {
  const old = makeRow('old-photo', 'v4.golden.v1.step_sequence');
  const meta = old.generationMeta as Record<string, unknown>;
  meta.mediaTreatment = 'PHOTO';
  meta.photo = {
    layout: 'PHOTO_STEPS',
    layoutVersion: 'photo-info@1',
    finalSha: 'historical-bytes',
  };
  state.rows = [old];
  const result = await enhanceBatchWithPhoto('article');
  expect(result.converted).toHaveLength(0);
  expect(renderWithQA).not.toHaveBeenCalled();
  expect((state.rows[0]!.generationMeta as Record<string, unknown>).photo).toEqual({
    layout: 'PHOTO_STEPS',
    layoutVersion: 'photo-info@1',
    finalSha: 'historical-bytes',
  });
});
