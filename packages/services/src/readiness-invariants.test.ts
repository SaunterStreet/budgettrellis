import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/**
 * render-file-exists readiness invariants (Section 2): valid render passes;
 * missing file, wrong owner, hash/spec mismatch and stale render block.
 * The production incident root cause was a stale bind-mount inode in the
 * web container (storage existed but web saw an empty unlinked directory);
 * these tests pin the LOGIC so every failure mode stays a hard block.
 */

const state = vi.hoisted(() => ({
  creative: null as Record<string, unknown> | null,
  files: new Map<string, Buffer>(),
}));

vi.mock('@budgettrellis/database', () => {
  const client = {
    creative: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === state.creative?.id ? state.creative : null,
      ),
      findMany: vi.fn(async () => (state.creative ? [state.creative] : [])),
    },
    pin: { findFirst: vi.fn(async () => null) },
    board: { findMany: vi.fn(async () => [{ id: 'board', projectId: 'project', enabled: true }]) },
    $transaction: vi.fn(),
    $queryRaw: vi.fn(async () => []),
  };
  return { getDb: () => client, Prisma: { PrismaClientKnownRequestError: class extends Error {} } };
});

vi.mock('@budgettrellis/shared', async (original) => ({
  ...(await original<typeof import('@budgettrellis/shared')>()),
  getStorage: () => ({
    exists: async (key: string) => state.files.has(key),
    get: async (key: string) => {
      const b = state.files.get(key);
      if (!b) throw new Error('missing');
      return b;
    },
  }),
}));

import { validateCreativePublishSafety } from './creative-readiness';
import { creativeHash } from '@budgettrellis/creative-engine';
import { specFromRow } from './creative-state';

function makeCreative(overrides: Record<string, unknown> = {}) {
  const base = {
    id: 'creative-1',
    projectId: 'project',
    articleId: 'article-1',
    mediaAssetId: 'asset-1',
    status: 'RENDERED',
    family: 'INFOGRAPHIC',
    templateKey: 'number-hook.giant-number',
    layout: 'giant-number',
    hookType: 'NUMBER',
    headline: 'Build a $1,000 emergency fund',
    subtitle: 'One small transfer every payday keeps the fund growing',
    cta: 'See the routine',
    data: {
      visualMode: 'CODE',
      visualStrategy: 'CODE_BIG_NUMBER',
      bigValue: 1000,
      numbers: [1000],
    },
    generationMeta: {
      batchSeq: 1,
      mathGuard: { status: 'PASS', issues: [] },
      renderQa: { passed: true, specHash: '', mediaAssetId: 'asset-1' },
      similarity: { state: 'UNIQUE' },
      board: { boardId: 'board', boardName: 'Saving Money' },
      direction: { promise: null },
    },
    article: {
      id: 'article-1',
      status: 'READY',
      title: 'How to Build a $1,000 Emergency Fund Without Feeling Broke',
      slug: 'emergency-fund',
      content: {
        blocks: [
          {
            type: 'example',
            check: { kind: 'savings-goal', inputs: { goalDollars: 1000, months: 12 } },
          },
        ],
      },
    },
    mediaAsset: {
      id: 'asset-1',
      width: 1000,
      height: 1500,
      storageKey: 'creatives/creative-1/abc.png',
    },
  };
  const creative = { ...base, ...overrides } as never as Record<string, unknown>;
  // Fresh spec hash so current-spec-qa/current-render-qa pass by default.
  const hash = creativeHash(specFromRow(creative as never));
  (creative.generationMeta as Record<string, unknown>)['qaSpecHash'] = hash;
  ((creative.generationMeta as Record<string, unknown>)['renderQa'] as Record<string, unknown>)[
    'specHash'
  ] = hash;
  return creative;
}

beforeEach(() => {
  state.files.clear();
  state.creative = makeCreative();
  state.files.set('creatives/creative-1/abc.png', Buffer.from('png-bytes'));
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function checkNamed(name: string): Promise<boolean | undefined> {
  const r = await validateCreativePublishSafety('creative-1', true);
  return r.checks.find((c) => c.name === name)?.passed;
}

it('1. valid RENDERED creative with its correct PNG => render-file readiness PASSES (eligible)', async () => {
  const r = await validateCreativePublishSafety('creative-1', true);
  expect(
    r.checks.find((c) => c.name === 'render-file-exists')?.passed,
    JSON.stringify(r.checks.filter((c) => !c.passed)),
  ).toBe(true);
  expect(r.ready, JSON.stringify(r.issues)).toBe(true);
});

it('2. missing PNG file => render-file-exists BLOCKS approval', async () => {
  state.files.clear();
  expect(await checkNamed('render-file-exists')).toBe(false);
});

it('3. hash/bytes mismatch: render QA certifies a different spec hash => blocked (stale render)', async () => {
  const creative = makeCreative();
  (creative.generationMeta as Record<string, unknown>)['qaSpecHash'] = 'different-hash';
  state.creative = creative;
  expect(await checkNamed('current-spec-qa')).toBe(false);
});

it('3b. render QA spec hash differs from stored asset render => current-render-qa blocks', async () => {
  const creative = makeCreative();
  ((creative.generationMeta as Record<string, unknown>)['renderQa'] as Record<string, unknown>)[
    'specHash'
  ] = 'not-the-current-spec';
  state.creative = creative;
  expect(await checkNamed('current-render-qa')).toBe(false);
});

it('4. wrong MediaAsset owner: render QA certifies another asset id => blocked', async () => {
  const creative = makeCreative();
  ((creative.generationMeta as Record<string, unknown>)['renderQa'] as Record<string, unknown>)[
    'mediaAssetId'
  ] = 'asset-OTHER';
  state.creative = creative;
  expect(await checkNamed('current-render-qa')).toBe(false);
});

it('5. stale render/spec identity: render certifies an old spec while qaSpecHash moved on => current-render-qa blocks', async () => {
  const creative = makeCreative();
  ((creative.generationMeta as Record<string, unknown>)['renderQa'] as Record<string, unknown>)[
    'specHash'
  ] = 'old-spec-hash';
  state.creative = creative;
  expect(await checkNamed('current-render-qa')).toBe(false);
});

it('6. fresh server approval re-checks storage live: a stale UI state cannot bypass it', async () => {
  // UI saw the file once; the file is gone server-side now.
  state.files.clear();
  const first = await validateCreativePublishSafety('creative-1', true);
  expect(first.ready).toBe(false);
  expect(first.issues.join(' ')).toContain('render-file-exists');
});
