import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { creativeHash } from '@budgettrellis/creative-engine';

const state = vi.hoisted(() => ({ active: false, strict: false, getDb: vi.fn(), storageCalls: 0 }));
vi.mock('@budgettrellis/database', () => ({
  getDb: state.getDb,
  Prisma: { PrismaClientKnownRequestError: class extends Error {} },
}));
vi.mock('@budgettrellis/shared', async (original) => ({
  ...(await original<typeof import('@budgettrellis/shared')>()),
  getStorage: () => ({
    exists: async () => {
      state.storageCalls++;
      if (state.strict && state.active) throw new Error('storage inside transaction');
      return true;
    },
  }),
}));
import { createPinFromCreative, planDailyQueue } from './pins';
import { specFromRow } from './creative-guard';

function fixture() {
  const row = {
    id: 'creative',
    projectId: 'project',
    articleId: 'article',
    publicId: null as string | null,
    templateKey: 'curiosity.question-card',
    family: 'CURIOSITY',
    layout: 'question-card',
    hookType: 'QUESTION',
    headline: 'Where Does Your Paycheck Go?',
    subtitle: 'Find the spending that matters',
    cta: 'Read the guide',
    data: {},
    status: 'APPROVED',
    mediaAssetId: 'asset',
    generationMeta: {} as Record<string, unknown>,
    article: {
      id: 'article',
      status: 'PUBLISHED',
      title: 'Budget basics',
      slug: 'budget-basics',
      seoDescription: 'The practical budgeting guide',
      content: { blocks: [] },
      category: { name: 'Budgeting', slug: 'budgeting-tips' },
    },
    mediaAsset: { id: 'asset', width: 1000, height: 1500, storageKey: 'creative.png' },
  };
  const hash = creativeHash(specFromRow(row as never));
  row.generationMeta = {
    qaSpecHash: hash,
    mathGuard: { status: 'PASS' },
    renderQa: { passed: true, specHash: hash, mediaAssetId: 'asset' },
    similarity: { state: 'UNIQUE' },
    board: { boardId: 'board', boardName: 'Budgeting' },
  };
  const board = {
    id: 'board',
    projectId: 'project',
    enabled: true,
    name: 'Budgeting',
    slug: 'budgeting-tips',
    categorySlug: 'budgeting-tips',
    keywords: [],
  };
  let pin: Record<string, unknown> | null = null;
  const client = {
    project: { findFirstOrThrow: vi.fn(async () => ({ id: 'project' })) },
    creative: {
      findUnique: vi.fn(async () => row),
      findUniqueOrThrow: vi.fn(async () => row),
      findMany: vi.fn(async ({ where }: { where: { id?: unknown } }) =>
        where.id && typeof where.id === 'object' ? [] : [row],
      ),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) =>
        Object.assign(row, data),
      ),
    },
    article: { findUnique: vi.fn(async () => row.article) },
    board: {
      findMany: vi.fn(async () => [board]),
      findUnique: vi.fn(async () => board),
      findFirst: vi.fn(async () => board),
    },
    pin: {
      count: vi.fn(async () => (pin ? 1 : 0)),
      findFirst: vi.fn(async () => pin),
      create: vi.fn(
        async ({ data }: { data: Record<string, unknown> }) => (pin = { id: 'pin', ...data }),
      ),
    },
    $executeRaw: vi.fn(async () => 0),
    $queryRaw: vi.fn(async () => []),
  };
  const root = {
    ...client,
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => {
      state.active = true;
      try {
        return await fn(client);
      } finally {
        state.active = false;
      }
    },
  };
  state.getDb.mockImplementation(() => {
    if (state.strict && state.active) throw new Error('global client inside transaction');
    return root;
  });
  return { row, client, pin: () => pin };
}
beforeEach(() => {
  state.active = false;
  state.strict = false;
  state.storageCalls = 0;
});
afterEach(() => vi.clearAllMocks());

it('preserves manual Pin fields, public attribution and retry identity', async () => {
  const f = fixture();
  expect(await createPinFromCreative('creative')).toBe('pin');
  const first = f.pin();
  expect(first).toMatchObject({
    status: 'READY',
    title: f.row.headline,
    description: f.row.article.seoDescription,
    boardId: 'board',
  });
  expect(first?.destinationUrl).toContain(
    `/article/budget-basics?utm_source=pinterest&utm_medium=organic&utm_campaign=pinterest-organic&utm_content=${f.row.publicId}`,
  );
  expect(await createPinFromCreative('creative')).toBe('pin');
  expect(f.client.pin.create).toHaveBeenCalledTimes(1);
});

it.each(['manual', 'planner'])(
  '%s Pin transaction never uses storage or the global client',
  async (mode) => {
    const f = fixture();
    state.strict = true;
    if (mode === 'manual') expect(await createPinFromCreative('creative')).toBe('pin');
    else expect((await planDailyQueue(new Date('2026-09-20T12:00:00Z'))).created).toBe(1);
    expect(f.row.publicId).toBeTruthy();
    expect(state.storageCalls).toBeGreaterThan(0);
  },
);

it('preserves public-id collision retry without leaving the Pin transaction aborted', async () => {
  const f = fixture();
  state.strict = true;
  let aborted = false;
  const { Prisma } = await import('@budgettrellis/database');
  const collision = Object.assign(
    new Prisma.PrismaClientKnownRequestError('collision', { code: 'P2002', clientVersion: 'test' }),
    { code: 'P2002' },
  );
  f.client.creative.update.mockImplementationOnce(async () => {
    aborted = true;
    throw collision;
  });
  f.client.creative.findUniqueOrThrow.mockImplementation(async () => {
    if (aborted) throw new Error('current transaction is aborted');
    return f.row;
  });
  f.client.$executeRaw.mockImplementation(async (...args: unknown[]) => {
    if (String(args[0]).includes('ROLLBACK TO SAVEPOINT')) aborted = false;
    return 0;
  });
  expect(await createPinFromCreative('creative', { boardId: 'board' })).toBe('pin');
  expect(aborted).toBe(false);
  expect(f.client.creative.update).toHaveBeenCalledTimes(2);
});
