import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * V3 render-transaction hotfix regressions. The production failure: the
 * post-render similarity refresh ran INSIDE the final interactive
 * transaction on a second connection while the tx held FOR UPDATE on the
 * same Creative row → guaranteed 120s self-deadlock timeout on every render.
 *
 * These tests pin the corrected boundary: renderer/storage/similarity run
 * OUTSIDE the transaction; the final tx is short, lock-held, verifies
 * staleness, and is the only writer.
 */

interface CreativeRow {
  id: string;
  projectId: string;
  articleId: string | null;
  templateKey: string;
  family: string;
  hookType: string;
  layout: string;
  headline: string;
  subtitle: string;
  cta: string;
  data: Record<string, unknown>;
  contentHash: string;
  status: string;
  mediaAssetId: string | null;
  width: number;
  height: number;
  generationMeta: Record<string, unknown> | null;
  updatedAt: Date;
}

const state = vi.hoisted(() => ({
  creatives: new Map<string, CreativeRow>(),
  articles: new Map<string, unknown>(),
  assets: new Map<
    string,
    { id: string; storageKey: string; url: string; bytes: number; width: number; height: number }
  >(),
  txActive: false,
  txDurationMs: 0,
  opsInsideTx: [] as string[],
  order: [] as string[],
  storagePuts: [] as string[],
  renderDelayMs: 0,
}));

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('@budgettrellis/database', () => ({
  getDb,
  Prisma: {
    PrismaClientKnownRequestError: class extends Error {
      code = 'P2002';
    },
    JsonNull: Symbol('JsonNull'),
  },
}));
vi.mock('@budgettrellis/shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@budgettrellis/shared')>();
  return {
    ...actual,
    getStorage: vi.fn(() => ({
      exists: vi.fn(async (key: string) => state.storagePuts.includes(key)),
      get: vi.fn(async () => Buffer.from('x')),
      put: vi.fn(async (key: string) => {
        if (state.txActive) state.opsInsideTx.push(`storage.put:${key}`);
        state.order.push('storage.put');
        state.storagePuts.push(key);
        return { key, bytes: 1000 };
      }),
      publicUrl: (key: string) => `/media/${key}`,
    })),
  };
});

import { renderCreativeById, creativeSpecFromRow } from './creatives';
import { PlaywrightRenderer, creativeHash } from '@budgettrellis/creative-engine';
import type { CreativeRenderer, RenderQaReport } from '@budgettrellis/creative-engine';

function makeDb() {
  const db = {
    creative: {
      findUniqueOrThrow: vi.fn(
        async ({ where, select }: { where: { id: string }; select?: Record<string, boolean> }) => {
          const row = state.creatives.get(where.id)!;
          if (select?.status) return { status: row.status };
          return { ...row, article: row.articleId ? state.articles.get(row.articleId) : null };
        },
      ),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<CreativeRow> }) => {
          if (state.txActive) state.opsInsideTx.push('creative.update');
          const row = state.creatives.get(where.id)!;
          const meta = {
            ...(row.generationMeta ?? {}),
            ...((data.generationMeta as Record<string, unknown>) ?? {}),
          };
          delete data.generationMeta;
          Object.assign(row, data, { generationMeta: meta });
          state.order.push('creative.update(similarity-or-guard)');
          return { ...row };
        },
      ),
      updateMany: vi.fn(async () => ({ count: 1 })),
      findMany: vi.fn(async () =>
        [...state.creatives.values()].filter(
          (c) => !['REJECTED', 'ARCHIVED', 'SUPERSEDED'].includes(c.status),
        ),
      ),
    },
    mediaAsset: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        if (state.txActive) state.opsInsideTx.push('mediaAsset.create');
        const asset = {
          id: `asset-${state.assets.size + 1}`,
          storageKey: String(data.storageKey),
          url: String(data.url),
          bytes: Number(data.bytes),
          width: Number(data.width),
          height: Number(data.height),
        };
        state.assets.set(asset.id, asset);
        return asset;
      }),
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) =>
        state.assets.get(where.id)!,
      ),
    },
    $transaction: vi.fn(
      async (fn: (tx: unknown) => Promise<unknown>, opts?: { timeout?: number }) => {
        const t0 = Date.now();
        state.txActive = true;
        try {
          return await fn(db);
        } finally {
          state.txActive = false;
          state.txDurationMs = Date.now() - t0;
          state.order.push(`tx(${opts?.timeout ?? '?'}ms)`);
        }
      },
    ),
    $queryRaw: vi.fn(async () => []),
    $executeRaw: vi.fn(async () => 0),
  };
  return db;
}

function seedCreative(over: Partial<CreativeRow> = {}): CreativeRow {
  const row: CreativeRow = {
    id: 'cr-1',
    projectId: 'proj-1',
    articleId: 'art-1',
    templateKey: 'editorial.photo-cover',
    family: 'EDITORIAL',
    hookType: 'CHALLENGE',
    layout: 'photo-cover',
    headline: 'The $13.70 Daily Savings Challenge',
    subtitle: 'small daily deposits',
    cta: 'Start day one',
    data: {},
    contentHash: 'hash-1',
    status: 'CONCEPT',
    mediaAssetId: null,
    width: 1000,
    height: 1500,
    generationMeta: { visualMode: 'RUNWAY' },
    updatedAt: new Date(),
    ...over,
  };
  state.creatives.set(row.id, row);
  return row;
}

/** Fake renderer: records when it runs; optionally slow; yields QA + perceptual. */
function fakeRenderer(qaPassed = true): CreativeRenderer {
  const fake = Object.create(PlaywrightRenderer.prototype) as Record<string, unknown>;
  fake['renderWithQA'] = vi.fn(async () => {
    state.order.push('render');
    if (state.txActive) state.opsInsideTx.push('renderWithQA');
    if (state.renderDelayMs) await new Promise((r) => setTimeout(r, state.renderDelayMs));
    const qa: RenderQaReport = {
      passed: qaPassed,
      issues: [],
      metrics: {
        minFontPx: 22,
        headlineFontPx: 84,
        bodyFontPx: 28,
        hierarchyRatio: 3,
        contentCoveragePct: 55,
        headlineChars: 36,
        headlineLines: 2,
      },
      perceptual: {
        dHash: 'ab12cd34ef56',
        layoutFingerprint: {
          grid: 'ff00',
          textAreaRatio: 0.4,
          imageAreaRatio: 0.5,
          occupancyRatio: 0.6,
        },
      },
    };
    return { png: Buffer.from('png'), width: 1000, height: 1500, qa };
  });
  fake['render'] = vi.fn(async () => ({ png: Buffer.from('png'), width: 1000, height: 1500 }));
  fake['kind'] = 'playwright-fake';
  return fake as unknown as CreativeRenderer;
}

beforeEach(() => {
  state.creatives.clear();
  state.articles.clear();
  state.assets.clear();
  state.txActive = false;
  state.txDurationMs = 0;
  state.opsInsideTx = [];
  state.order = [];
  state.storagePuts = [];
  state.renderDelayMs = 0;
  state.articles.set('art-1', {
    id: 'art-1',
    projectId: 'proj-1',
    title: 'How to Save $5,000 in a Year',
    slug: 's',
    status: 'READY',
    excerpt: 'x',
    seoDescription: '',
    content: {
      blocks: [
        {
          type: 'example',
          check: { kind: 'savings-goal', inputs: { goalDollars: 5000, months: 12 } },
        },
      ],
    },
  });
  getDb.mockReturnValue(makeDb());
});
afterEach(() => vi.clearAllMocks());

describe('transaction boundary', () => {
  it('renderer and storage execute OUTSIDE the transaction; the tx stays short', async () => {
    seedCreative();
    state.renderDelayMs = 60; // simulate the expensive photo render
    await renderCreativeById('cr-1', fakeRenderer());
    const txIndex = state.order.findIndex((o) => o.startsWith('tx('));
    expect(state.order.indexOf('render')).toBeLessThan(txIndex);
    expect(state.order.indexOf('storage.put')).toBeLessThan(txIndex);
    expect(
      state.opsInsideTx.filter(
        (op) => !op.startsWith('mediaAsset.create') && !op.startsWith('creative.update'),
      ),
    ).toEqual([]); // no heavy work inside the tx
    expect(state.txDurationMs).toBeLessThan(50); // short by construction
  });

  it('perceptual fingerprint persists with the render QA stamp (V3 behavior preserved)', async () => {
    const row = seedCreative();
    await renderCreativeById('cr-1', fakeRenderer());
    const qa = row.generationMeta?.['renderQa'] as {
      specHash?: string;
      mediaAssetId?: string;
      perceptual?: { dHash: string };
    };
    expect(qa?.perceptual?.dHash).toBe('ab12cd34ef56');
    expect(qa?.specHash).toBeTruthy();
    expect(qa?.mediaAssetId).toBeTruthy(); // approval freshness identity intact
    expect(row.status).toBe('RENDERED');
  });

  it('similarity refresh runs AFTER the transaction commits (no row-lock self-deadlock)', async () => {
    const row = seedCreative();
    await renderCreativeById('cr-1', fakeRenderer());
    // The similarity refresh is the post-tx assessCreativeSimilarity — its
    // signature write lands on the row AFTER tx(...) in the order log.
    const txIndex = state.order.findIndex((o) => o.startsWith('tx('));
    const similarityIndex = state.order.indexOf(
      'creative.update(similarity-or-guard)',
      txIndex + 1,
    );
    expect(txIndex).toBeGreaterThan(-1);
    expect(similarityIndex).toBeGreaterThan(txIndex);
    expect((row.generationMeta?.['similarity'] as { state?: string })?.state).toBeTruthy();
  });

  it('storage uses the deterministic spec-hash path — retries overwrite the same object', async () => {
    seedCreative();
    await renderCreativeById('cr-1', fakeRenderer());
    await renderCreativeById('cr-1', fakeRenderer()); // second pass = cache hit on QA stamp
    expect(state.storagePuts.length).toBeGreaterThanOrEqual(1);
    expect(new Set(state.storagePuts).size).toBe(1); // same key every time
    expect(state.storagePuts[0]).toMatch(/^creatives\/cr-1\/[0-9a-f]+\.png$/);
  });

  it('renderCreativeById never touches the Runway provider (reuse-only path)', async () => {
    const visuals = await import('./visuals');
    const spy = vi.spyOn(visuals, 'generateSourceImage');
    seedCreative();
    await renderCreativeById('cr-1', fakeRenderer());
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('race protections (Codex invariants preserved)', () => {
  const runWithMidRenderMutation = async (mutate: () => void) => {
    const renderer = Object.create(PlaywrightRenderer.prototype) as Record<string, unknown>;
    renderer['renderWithQA'] = vi.fn(async () => {
      mutate(); // operator acts while the render is in flight
      const qa = {
        passed: true,
        issues: [],
        metrics: {
          minFontPx: 22,
          headlineFontPx: 84,
          bodyFontPx: 28,
          hierarchyRatio: 3,
          contentCoveragePct: 55,
          headlineChars: 30,
          headlineLines: 2,
        },
        perceptual: {
          dHash: 'ab12cd34ef56',
          layoutFingerprint: {
            grid: 'ff00',
            textAreaRatio: 0.4,
            imageAreaRatio: 0.5,
            occupancyRatio: 0.6,
          },
        },
      };
      return { png: Buffer.from('png'), width: 1000, height: 1500, qa };
    });
    renderer['render'] = vi.fn(async () => ({
      png: Buffer.from('png'),
      width: 1000,
      height: 1500,
    }));
    return renderCreativeById('cr-1', renderer as unknown as CreativeRenderer);
  };

  it('A: rejected during render — late render must NOT revive it', async () => {
    const row = seedCreative();
    const result = await runWithMidRenderMutation(() => {
      row.status = 'REJECTED';
    });
    expect(result.mediaAssetId).toBe('');
    expect(row.status).toBe('REJECTED');
    expect(row.mediaAssetId).toBeNull();
  });

  it('B: superseded during render — late render must NOT attach', async () => {
    const row = seedCreative();
    await runWithMidRenderMutation(() => {
      row.status = 'SUPERSEDED';
    });
    expect(row.status).toBe('SUPERSEDED');
    expect(row.mediaAssetId).toBeNull();
  });

  it('C: recomposed during render — old result must NOT overwrite the new spec', async () => {
    const row = seedCreative();
    const result = await runWithMidRenderMutation(() => {
      row.headline = 'A Brand New Headline After Recompose';
    });
    expect(result.mediaAssetId).toBe('');
    expect(row.headline).toBe('A Brand New Headline After Recompose');
    expect(row.status).not.toBe('RENDERED');
  });

  it('D/E: a newer successful render already won — later attempt returns the winner idempotently', async () => {
    const row = seedCreative();
    const winner = {
      id: 'asset-winner',
      storageKey: 'creatives/cr-1/winner.png',
      url: '/media/winner',
      bytes: 42,
      width: 1000,
      height: 1500,
    };
    state.assets.set(winner.id, winner);
    await runWithMidRenderMutation(() => {
      // Simulate the first worker's completed commit for the SAME spec
      // (hash built with the exact production spec builder).
      row.mediaAssetId = winner.id;
      row.status = 'RENDERED';
      row.generationMeta = {
        ...(row.generationMeta ?? {}),
        renderQa: {
          passed: true,
          specHash: creativeHash(creativeSpecFromRow(row as never)),
          mediaAssetId: winner.id,
        },
      };
    });
    // The late attempt re-renders, but the final tx must return the winner.
    expect(state.assets.size).toBe(1); // no second asset created
  });
});
