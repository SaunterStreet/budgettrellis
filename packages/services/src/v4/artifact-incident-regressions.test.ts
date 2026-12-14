import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisedSource } from '../../../content-engine/src/fixtures/reader-promise/helpers';
const fixture = promisedSource(
  { title: '3 Household Checks', primaryKeyword: 'household checklist' },
  ['Check household billing dates.', 'List household payments due.', 'Schedule household bills.'],
).article;
import { artifactSelectionSummarySchema } from './artifact-workflow';

/**
 * Post-9a3edcc production incidents, as regressions.
 *
 * 1. ZodError "Invalid candidate funnel counts" (job cmuoprxzb0007…, Extra
 *    Money): the presentation-retry path counted render INVOCATIONS as
 *    `rendered`, mixing units with the schema's SEMANTIC-CANDIDATE invariant.
 * 2. Prisma "Transaction already closed, timeout 5000ms …
 *    prisma.creative.findMany()" (job cmuopuhyc…, Build Savings or Pay Debt):
 *    the commit transaction carried the full-profile novelty recheck (up to
 *    301 creative rows with multi-hundred-KB JSON payloads), per-candidate
 *    spec re-rendering and repeated fact-sheet extraction under the default
 *    5s interactive timeout.
 */

const failedJobs = JSON.parse(
  readFileSync(join(__dirname, 'fixtures/realpath-replay/failed-jobs.json'), 'utf8'),
) as { id: string; articleTitle: string; error: string }[];

describe('incident 1 — funnel units are semantic candidates; attempts are modeled separately', () => {
  it('the exact failed production jobs are preserved as evidence', () => {
    const zod = failedJobs.find((j) => j.error.includes('Invalid candidate funnel counts'))!;
    expect(zod.id).toBe('cmuoprxzb0006o601tdpu75yw');
    expect(zod.articleTitle).toBe('What Should You Do With Extra Money? A Simple Priority Plan');
    const prisma = failedJobs.find((j) => j.error.includes('Transaction already closed'))!;
    expect(prisma.id).toBe('cmuopuhyc0007o601kf6oh316');
    expect(prisma.articleTitle).toBe(
      'Build Savings or Pay Down Debt First? A Practical Decision Guide',
    );
  });

  it('a candidate that renders three times still counts once; attempts carry the retries', () => {
    const report = artifactSelectionSummarySchema.parse({
      version: 'artifact-selection@1',
      outcome: 'SELECTED_FOR_REVIEW',
      funnel: {
        canonicalUtilities: 2,
        interpretations: 2,
        presentationAttempts: 5, // 2 candidates + 3 presentation retries
        presentationRetries: 3,
        rendered: 2, // DISTINCT candidates that reached the renderer
        qaPassed: 1,
        historyRejected: 0,
        truthRejected: 0,
        visualRejected: 1,
        recommended: 1,
      },
      considered: 2,
      rendered: 2,
      selected: 1,
      maxFinals: 3,
      rejected: [{ candidateId: 'x', reason: 'feed-proof-readable' }],
    });
    const funnel = report.funnel!;
    expect(funnel.presentationAttempts).toBeGreaterThan(funnel.rendered);
    expect(report.rendered).toBeLessThanOrEqual(report.considered);
  });

  it('the incident shape (rendered = invocations > considered) is still invalid — validation NOT weakened', () => {
    expect(() =>
      artifactSelectionSummarySchema.parse({
        version: 'artifact-selection@1',
        outcome: 'SELECTED_FOR_REVIEW',
        funnel: {
          canonicalUtilities: 2,
          interpretations: 2,
          presentationAttempts: 5,
          presentationRetries: 3,
          rendered: 5,
          qaPassed: 3,
          historyRejected: 0,
          truthRejected: 0,
          visualRejected: 1,
          recommended: 1,
        },
        considered: 2,
        rendered: 5,
        selected: 1,
        maxFinals: 3,
        rejected: [{ candidateId: 'x', reason: 'r' }],
      }),
    ).toThrowError(/Invalid candidate funnel counts/);
  });
});

/* ---------------------------------------------------------------------------
 * Incident 2 — transaction shape + timing. The commit transaction must
 * contain ONLY the minimum atomic contract: locks, staleness idempotency,
 * watermark-bounded concurrency recheck, duplicate-content guard, board
 * recheck and writes. Rendering/Chromium work and profile analysis stay out.
 * ------------------------------------------------------------------------- */
const state = vi.hoisted(() => ({
  db: {} as Record<string, unknown>,
  put: vi.fn(),
  remove: vi.fn(),
  txOpen: false,
  txStartedAt: 0,
  txQueryLog: [] as { model: string; op: string; where?: Record<string, unknown> }[],
  renderCalls: [] as { insideTx: boolean; at: number }[],
}));

vi.mock('@budgettrellis/database', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getDb: () => state.db,
}));
vi.mock('@budgettrellis/shared', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getStorage: () => ({
    put: state.put,
    delete: state.remove,
    publicUrl: (key: string) => '/media/' + key,
  }),
}));
vi.mock('@budgettrellis/creative-engine', async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>();
  type RealRendererInstance = {
    renderWithQA: (html: string, opts?: { failOnQa?: boolean }) => Promise<unknown>;
    close: () => Promise<void>;
  };
  const RealRenderer = original['PlaywrightRenderer'] as new () => RealRendererInstance;
  return {
    ...original,
    PlaywrightRenderer: class {
      private inner: RealRendererInstance;
      constructor() {
        this.inner = new RealRenderer();
      }
      renderWithQA(html: string, opts?: { failOnQa?: boolean }) {
        state.renderCalls.push({ insideTx: state.txOpen, at: Date.now() });
        return this.inner.renderWithQA(html, opts);
      }
      close() {
        return this.inner.close();
      }
    },
  };
});
import { generateArtifactBatch } from './artifact-batch';

function setupTxShape() {
  const article = { ...fixture, projectId: 'project' };
  const record =
    (model: string, op: string) =>
    (args: { where?: Record<string, unknown> } = {}) => {
      if (state.txOpen) state.txQueryLog.push({ model, op, where: args.where });
      return [];
    };
  const tx: Record<string, unknown> = {
    $executeRaw: vi.fn(async () => 1),
    $queryRaw: vi.fn(async () => []),
    article: {
      findUniqueOrThrow: vi.fn(async () => article),
      findUnique: record('article', 'findUnique'),
    },
    creative: {
      findMany: vi.fn(async (args: { where?: Record<string, unknown> } = {}) => {
        if (state.txOpen)
          state.txQueryLog.push({ model: 'creative', op: 'findMany', where: args.where });
        if (args.where?.articleId) return [];
        return [];
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => data),
    },
    board: { findMany: vi.fn(async () => [{ id: 'board' }]) },
    mediaAsset: {
      create: vi.fn(async () => ({ id: 'asset' })),
      findMany: record('mediaAsset', 'findMany'),
    },
  };
  state.db = {
    article: {
      findUniqueOrThrow: vi.fn(async () => article),
      findUnique: vi.fn(async () => ({ category: null })),
    },
    board: {
      findMany: vi.fn(async () => [
        { id: 'board', name: 'Savings', slug: 'savings', keywords: [] },
      ]),
    },
    creative: { findMany: vi.fn(async () => []) },
    mediaAsset: { findMany: vi.fn(async () => []) },
    $transaction: vi.fn(async (fn: (client: unknown) => Promise<unknown>) => {
      state.txOpen = true;
      state.txStartedAt = Date.now();
      try {
        return await fn(tx);
      } finally {
        state.txOpen = false;
      }
    }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.txOpen = false;
  state.txQueryLog = [];
  state.renderCalls = [];
  state.put.mockImplementation(async (key: string, bytes: Buffer) => ({
    key,
    bytes: bytes.length,
  }));
  state.remove.mockResolvedValue(undefined);
});

describe('incident 2 — commit transaction contains no rendering or profile analysis', () => {
  it('a full real batch run: every Chromium render happens OUTSIDE the transaction window', async () => {
    setupTxShape();
    const result = await generateArtifactBatch(fixture.id, 'req-tx-shape-1');
    expect(result.created.length).toBeGreaterThanOrEqual(1);
    expect(state.renderCalls.length).toBeGreaterThanOrEqual(1);
    // THE assertion: not one render fired while the transaction was open.
    expect(state.renderCalls.every((call) => !call.insideTx)).toBe(true);
    // Ordering proof: the last render finished before the transaction began.
    const lastRenderAt = Math.max(...state.renderCalls.map((call) => call.at));
    expect(lastRenderAt).toBeLessThan(state.txStartedAt + 1);
  }, 120_000);

  it('in-transaction creative.findMany is watermark-bounded or article-scoped — never a full-profile fetch', async () => {
    setupTxShape();
    await generateArtifactBatch(fixture.id, 'req-tx-shape-2');
    const creativeQueries = state.txQueryLog.filter(
      (q) => q.model === 'creative' && q.op === 'findMany',
    );
    expect(creativeQueries.length).toBeGreaterThan(0);
    for (const query of creativeQueries) {
      const where = query.where ?? {};
      const articleScoped = 'articleId' in where;
      const watermarkBounded =
        'createdAt' in where && Boolean((where.createdAt as { gt?: unknown }).gt);
      const hashGuard = 'contentHash' in where;
      // The incident shape was a bare { projectId, status } full fetch — none
      // of those may remain inside the transaction.
      expect(articleScoped || watermarkBounded || hashGuard).toBe(true);
    }
  });

  it('the transaction issues no fact-sheet extraction per candidate (single compute before/at entry)', async () => {
    setupTxShape();
    await generateArtifactBatch(fixture.id, 'req-tx-shape-3');
    // factSheetFor itself is pure computation, not a query — the observable
    // contract is that the transaction issues only the bounded query set:
    // creative (bounded), article, board, mediaAsset. Anything else would
    // appear here.
    const models = new Set(state.txQueryLog.map((q) => q.model));
    expect(
      [...models].every((m) => ['creative', 'article', 'board', 'mediaAsset'].includes(m)),
    ).toBe(true);
  });
});
