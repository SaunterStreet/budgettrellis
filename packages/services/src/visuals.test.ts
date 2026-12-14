import { beforeEach, afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  createTask: vi.fn(),
  waitForTask: vi.fn(),
  getSettings: vi.fn(),
  txActive: false,
  settings: { imageDailyLimit: 2, imageMonthlyBudgetUsd: 1, aiAssistedPercent: 20 },
}));
vi.mock('@budgettrellis/database', () => ({ getDb: mocks.getDb }));
vi.mock('./ai-settings', () => ({ getAiSettings: mocks.getSettings }));
vi.mock('@budgettrellis/ai', async (original) => ({
  ...(await original<typeof import('@budgettrellis/ai')>()),
  RunwayImageProvider: class {
    createTask = mocks.createTask;
    waitForTask = mocks.waitForTask;
  },
}));
vi.mock('@budgettrellis/shared', () => ({
  getStorage: () => ({ exists: async () => true, put: async () => ({}) }),
}));
import { generateSourceImage } from './visuals';

type Asset = {
  id: string;
  bytes?: number;
  storageKey: string;
  generationMeta: Record<string, unknown>;
};
let asset: Asset | null;
let purchases: number;
let spent: number;
let db: ReturnType<typeof makeDb>;
function makeDb() {
  const client = {
    aiProviderConfig: { findUnique: vi.fn(async () => ({ model: 'muse_image', enabled: true })) },
    mediaAsset: {
      findMany: vi.fn(async () => []),
      findFirst: vi.fn(async () => asset),
      create: vi.fn(
        async ({ data }: { data: Omit<Asset, 'id'> }) => (asset = { id: 'asset', ...data }),
      ),
      update: vi.fn(async ({ data }: { data: Partial<Asset> }) => {
        Object.assign(asset!, data);
        return asset;
      }),
    },
    generationCost: {
      count: vi.fn(async () => purchases),
      aggregate: vi.fn(async () => ({ _sum: { estimatedCostUsd: spent } })),
      create: vi.fn(async ({ data }: { data: { estimatedCostUsd: number } }) => {
        purchases++;
        spent += data.estimatedCostUsd;
        return { id: 'cost' };
      }),
      update: vi.fn(async () => ({})),
    },
    $executeRaw: vi.fn(async () => 0),
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      mocks.txActive = true;
      try {
        return await fn(client);
      } finally {
        mocks.txActive = false;
      }
    },
  };
  return client;
}
const input = {
  projectId: 'project',
  articleTitle: 'Budget guide',
  concept: {
    id: 'concept',
    headline: 'Make payday work for you',
    angle: 'payday',
    visualStrategy: 'RUNWAY_LIFESTYLE',
  },
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('RUNWAY_API_KEY', 'unit-test-placeholder');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(new Uint8Array([1, 2, 3]))),
  );
  asset = null;
  purchases = 0;
  spent = 0;
  db = makeDb();
  mocks.txActive = false;
  mocks.getDb.mockImplementation(() => {
    if (mocks.txActive) throw new Error('global client inside reservation');
    return db;
  });
  mocks.getSettings.mockImplementation(async (client: unknown) => {
    if (mocks.txActive) expect(client).toBe(db);
    return mocks.settings;
  });
  mocks.createTask.mockResolvedValue({ id: 'task' });
  mocks.waitForTask.mockResolvedValue({
    status: 'SUCCEEDED',
    output: ['https://images.invalid/test'],
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('reserves before POST and never repurchases after an uncertain submission, including bypassCache', async () => {
  mocks.createTask.mockImplementation(async () => {
    expect(asset?.generationMeta['taskStatus']).toBe('SUBMITTING');
    expect(purchases).toBe(1);
    throw new Error('connection lost after provider accepted POST');
  });
  expect((await generateSourceImage(input)).status).toBe('fallback-code');
  expect((await generateSourceImage({ ...input, bypassCache: true })).status).toBe('fallback-code');
  expect(mocks.createTask).toHaveBeenCalledTimes(1);
  expect(purchases).toBe(1);
});

it('resumes the purchased task after a polling timeout and caches only downloaded assets', async () => {
  mocks.waitForTask.mockRejectedValueOnce(new Error('timeout'));
  expect((await generateSourceImage(input)).status).toBe('fallback-code');
  expect((await generateSourceImage(input)).status).toBe('resumed');
  expect((await generateSourceImage(input)).status).toBe('cache-hit');
  expect(mocks.createTask).toHaveBeenCalledTimes(1);
  expect(mocks.waitForTask).toHaveBeenCalledTimes(2);
  expect(purchases).toBe(1);
});

it.each(['daily', 'monthly', 'disabled'])(
  'blocks purchases at the %s boundary',
  async (boundary) => {
    if (boundary === 'daily') purchases = 2;
    if (boundary === 'monthly') spent = 0.995;
    if (boundary === 'disabled')
      db.aiProviderConfig.findUnique.mockResolvedValue({ model: 'muse_image', enabled: false });
    expect(['fallback-code', 'disabled']).toContain((await generateSourceImage(input)).status);
    expect(mocks.createTask).not.toHaveBeenCalled();
  },
);
