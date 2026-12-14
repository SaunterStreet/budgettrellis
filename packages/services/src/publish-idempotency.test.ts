import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/**
 * Official-API publication idempotency (Sections 3, 20): the Pin row is the
 * durable operation identity; uncertain outcomes reconcile by destination
 * URL; nothing is ever blindly re-POSTed.
 */

const state = vi.hoisted(() => ({
  pin: null as Record<string, unknown> | null,
  posts: [] as { url: string; body: unknown }[],
  fetchImpl: null as ((url: string, init?: RequestInit) => Promise<Response>) | null,
  updates: [] as Record<string, unknown>[],
}));

vi.mock('@budgettrellis/database', () => {
  const client = {
    pin: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === state.pin?.id ? state.pin : null,
      ),
      findUniqueOrThrow: vi.fn(async () => state.pin),
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.updates.push(data);
        Object.assign(state.pin!, data);
        return state.pin;
      }),
      updateMany: vi.fn(async () => ({ count: 0 })),
    },
    aiProviderConfig: { findUnique: vi.fn(async () => null), upsert: vi.fn(async () => ({})) },
    auditLog: { create: vi.fn(async () => ({})) },
    project: { findFirstOrThrow: vi.fn(async () => ({ id: 'project' })) },
    board: { findMany: vi.fn(async () => []), findUnique: vi.fn(async () => null) },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(client)),
    $queryRaw: vi.fn(async () => []),
    $executeRaw: vi.fn(async () => 0),
  };
  return { getDb: () => client, Prisma: { PrismaClientKnownRequestError: class extends Error {} } };
});

import { submitPin, reconcilePin } from './pinterest-publish';

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

function makePin(overrides: Record<string, unknown> = {}) {
  state.updates = [];
  state.pin = {
    id: 'pin1',
    projectId: 'project',
    status: 'READY',
    destinationUrl:
      'https://example.com/article/a?utm_source=pinterest&utm_medium=organic&utm_campaign=pinterest-organic&utm_content=abc1234567',
    title: 'Save $5,000 this year',
    description: 'A realistic plan',
    altText: 'alt',
    overrideTitle: null,
    overrideDescription: null,
    externalId: null,
    publishedAt: null,
    failedReason: null,
    board: {
      id: 'board1',
      externalId: 'pinterest-board-1',
      enabled: true,
      name: 'Saving Money',
      projectId: 'project',
    },
    creative: { mediaAsset: { storageKey: 'creatives/x.png' } },
    article: { id: 'article', status: 'PUBLISHED' },
    ...overrides,
  };
}

beforeEach(() => {
  process.env['PINTEREST_ACCESS_TOKEN'] = 'token-1';
  vi.mock('./publishing', async (original) => ({
    ...(await original<typeof import('./publishing')>()),
    validatePinReady: async () => ({ pinId: 'pin1', ready: true, issues: [] }),
  }));
});

afterEach(() => {
  delete process.env['PINTEREST_ACCESS_TOKEN'];
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('happy path: READY -> SUBMITTING -> PUBLISHED with external id, exactly one POST', async () => {
  makePin();
  state.posts = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/v5/pins') && init?.method === 'POST') {
        state.posts.push({ url: String(url), body: JSON.parse(String(init.body)) });
        return json(201, { id: 'pin-external-9' });
      }
      throw new Error(`unexpected fetch ${url}`);
    }),
  );
  const result = await submitPin('pin1');
  expect(result).toEqual({ outcome: 'PUBLISHED', externalId: 'pin-external-9' });
  expect(state.posts).toHaveLength(1);
  expect(state.posts[0]!.body).toMatchObject({
    board_id: 'pinterest-board-1',
    link: state.pin!.destinationUrl,
    media_source: {
      source_type: 'image_url',
      url: expect.stringContaining('/media/creatives/x.png'),
    },
  });
  expect(state.pin!.status).toBe('PUBLISHED');
  expect(state.pin!.externalId).toBe('pin-external-9');
});

it('already published: no POST at all', async () => {
  makePin({ status: 'PUBLISHED', externalId: 'ext-1' });
  const fetchSpy = vi.fn();
  vi.stubGlobal('fetch', fetchSpy);
  const result = await submitPin('pin1');
  expect(result).toEqual({ outcome: 'ALREADY_PUBLISHED', externalId: 'ext-1' });
  expect(fetchSpy).not.toHaveBeenCalled();
});

it('network timeout during POST -> UNCERTAIN; a retry does NOT re-POST (claims guard)', async () => {
  makePin();
  state.posts = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/v5/pins') && init?.method === 'POST') {
        state.posts.push({ url: String(url), body: JSON.parse(String(init.body)) });
        return Promise.reject(new Error('fetch failed (network timeout)'));
      }
      throw new Error(`unexpected ${url}`);
    }),
  );
  const first = await submitPin('pin1');
  expect(first.outcome).toBe('UNCERTAIN');
  expect(state.pin!.status).toBe('UNCERTAIN');
  // Worker "retry" while UNCERTAIN must not blind-POST.
  const retry = await submitPin('pin1');
  expect(retry.outcome).toBe('NOT_READY');
  expect(state.posts).toHaveLength(1);
});

it('reconcile: pin found by destination URL -> PUBLISHED, no re-POST', async () => {
  makePin({ status: 'UNCERTAIN' });
  state.posts = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (String(url).includes('/v5/pins?')) {
        return json(200, {
          items: [
            { id: 'other-pin', link: 'https://elsewhere' },
            { id: 'found-1', link: state.pin!.destinationUrl },
          ],
        });
      }
      throw new Error(`unexpected ${url}`);
    }),
  );
  const result = await reconcilePin('pin1');
  expect(result).toEqual({ outcome: 'PUBLISHED', externalId: 'found-1' });
  expect(state.posts).toHaveLength(0);
  expect(state.pin!.status).toBe('PUBLISHED');
});

it('reconcile: not found -> back to READY (safe resubmit), still no POST', async () => {
  makePin({ status: 'UNCERTAIN' });
  state.posts = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => json(200, { items: [{ id: 'x', link: 'https://elsewhere' }] })),
  );
  const result = await reconcilePin('pin1');
  expect(result.outcome).toBe('NOT_FOUND_READY');
  expect(state.pin!.status).toBe('READY');
  expect(state.posts).toHaveLength(0);
  // After reconciliation proved nothing landed, resubmission POSTs again — once.
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      state.posts.push({ url: String(url), body: JSON.parse(String(init?.body ?? '{}')) });
      return json(201, { id: 'created-2' });
    }),
  );
  const again = await submitPin('pin1');
  expect(again).toEqual({ outcome: 'PUBLISHED', externalId: 'created-2' });
  expect(state.posts).toHaveLength(1);
});

it('4xx validation -> FAILED with actionable reason (never retried as transient)', async () => {
  makePin();
  state.posts = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      state.posts.push({ url: String(url), body: JSON.parse(String(init?.body ?? '{}')) });
      return json(400, { message: 'board_id is invalid' });
    }),
  );
  const result = await submitPin('pin1');
  expect(result.outcome).toBe('FAILED');
  if (result.outcome === 'FAILED') expect(result.reason).toContain('board_id is invalid');
  expect(state.pin!.status).toBe('FAILED');
  expect(state.posts).toHaveLength(1); // no built-in retry on 4xx
});

it('429 honors Retry-After once, then succeeds', async () => {
  makePin();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  state.posts = [];
  let calls = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/v5/pins') && init?.method === 'POST') {
        calls++;
        state.posts.push({ url: String(url), body: JSON.parse(String(init.body)) });
        if (calls === 1) return json(429, { message: 'rate limited' }, { 'retry-after': '0' });
        return json(201, { id: 'after-429' });
      }
      throw new Error(`unexpected ${url}`);
    }),
  );
  const result = await submitPin('pin1');
  vi.useRealTimers();
  expect(result).toEqual({ outcome: 'PUBLISHED', externalId: 'after-429' });
});

it('SUBMITTING pin (crashed mid-flight) is not re-POSTed; reconcile resolves it', async () => {
  makePin({ status: 'SUBMITTING', submittedAt: new Date() });
  const fetchSpy = vi.fn();
  vi.stubGlobal('fetch', fetchSpy);
  const blocked = await submitPin('pin1');
  expect(blocked.outcome).toBe('NOT_READY');
  expect(fetchSpy).not.toHaveBeenCalled();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => json(200, { items: [] })),
  );
  const reconciled = await reconcilePin('pin1');
  expect(reconciled.outcome).toBe('NOT_FOUND_READY');
  expect(state.pin!.status).toBe('READY');
});

it('not connected -> NOT_READY without touching Pinterest', async () => {
  makePin();
  delete process.env['PINTEREST_ACCESS_TOKEN'];
  const fetchSpy = vi.fn();
  vi.stubGlobal('fetch', fetchSpy);
  const result = await submitPin('pin1');
  expect(result.outcome).toBe('NOT_READY');
  if (result.outcome === 'NOT_READY') expect(result.reason).toContain('not connected');
  expect(fetchSpy).not.toHaveBeenCalled();
});

it('board without Pinterest id blocks submission with an actionable reason', async () => {
  makePin();
  state.pin!.board = { ...(state.pin!.board as object), externalId: null } as never;
  const fetchSpy = vi.fn();
  vi.stubGlobal('fetch', fetchSpy);
  const result = await submitPin('pin1');
  expect(result.outcome).toBe('NOT_READY');
  if (result.outcome === 'NOT_READY') expect(result.reason).toContain('board id');
  expect(fetchSpy).not.toHaveBeenCalled();
});
