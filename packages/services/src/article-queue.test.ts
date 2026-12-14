import { afterEach, expect, it, vi } from 'vitest';

/**
 * Duplicate-safe GENERATE_ARTICLE enqueue.
 *
 * The advisory lock and partial unique index live in PostgreSQL; this mock
 * mirrors their semantics (serialized transactions, P2002 on unique
 * violation) to verify the service logic on top of them.
 */

const state = vi.hoisted(() => {
  class KnownRequestError extends Error {
    code: string;
    constructor(code: string) {
      super(`mock ${code}`);
      this.code = code;
    }
  }
  return {
    KnownRequestError,
    jobs: [] as {
      id: string;
      type: string;
      status: string;
      topicId: string | null;
      attempts: number;
    }[],
    idSeq: 0,
    createShouldViolate: false,
  };
});

function activeWhere(topicId: string) {
  return (j: { type: string; topicId: string | null; status: string }) =>
    j.type === 'GENERATE_ARTICLE' &&
    j.topicId === topicId &&
    (j.status === 'PENDING' || j.status === 'RUNNING');
}

const makeDb = () => {
  const client = {
    generationJob: {
      findFirst: vi.fn(
        async ({ where }: { where: { topicId: string } }) =>
          state.jobs
            .filter(activeWhere(where.topicId))
            .sort((a, b) => Number(b.id) - Number(a.id))[0] ?? null,
      ),
      create: vi.fn(
        async ({ data }: { data: { type: string; topicId: string; status?: string } }) => {
          if (state.createShouldViolate) {
            // Simulate the partial unique index: another transaction won the race.
            throw new state.KnownRequestError('P2002');
          }
          const job = {
            id: String(++state.idSeq),
            type: data.type,
            status: data.status ?? 'PENDING',
            topicId: data.topicId,
            attempts: 0,
          };
          state.jobs.push(job);
          return job;
        },
      ),
    },
  };
  let txQueue: Promise<unknown> = Promise.resolve();
  const db = {
    ...client,
    $executeRaw: vi.fn(async () => []),
    // Mirror pg_advisory_xact_lock: transactions serialize. The transaction
    // client sees the same surface ($executeRaw + generationJob).
    $transaction: vi.fn(async (fn: (tx: typeof db) => Promise<unknown>) => {
      const run = txQueue.then(() => fn(db));
      txQueue = run.catch(() => {});
      return run;
    }),
  };
  return db;
};

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('@budgettrellis/database', () => ({
  getDb,
  Prisma: { PrismaClientKnownRequestError: state.KnownRequestError, JsonNull: Symbol('JsonNull') },
}));

import { enqueueArticleGeneration } from './articles';

afterEach(() => {
  vi.clearAllMocks();
  state.jobs = [];
  state.idSeq = 0;
  state.createShouldViolate = false;
});

it('creates exactly one job for a sequential duplicate request', async () => {
  getDb.mockReturnValue(makeDb());
  const first = await enqueueArticleGeneration('topic-1');
  const second = await enqueueArticleGeneration('topic-1');
  expect(first.created).toBe(true);
  expect(second.created).toBe(false);
  expect(second.job.id).toBe(first.job.id);
  expect(state.jobs).toHaveLength(1);
});

it('a rapid double-click equivalent produces exactly one active job', async () => {
  getDb.mockReturnValue(makeDb());
  const [a, b] = await Promise.all([
    enqueueArticleGeneration('topic-2'),
    enqueueArticleGeneration('topic-2'),
  ]);
  expect([a.created, b.created].sort()).toEqual([false, true]);
  expect(state.jobs).toHaveLength(1);
});

it('a running retry attempt never creates a second job', async () => {
  getDb.mockReturnValue(makeDb());
  await enqueueArticleGeneration('topic-3');
  state.jobs[0]!.status = 'RUNNING'; // worker claimed it
  const again = await enqueueArticleGeneration('topic-3');
  expect(again.created).toBe(false);
  expect(state.jobs).toHaveLength(1);
});

it('recovers when the unique index backstop fires (unlocked racing writer)', async () => {
  const db = makeDb();
  getDb.mockReturnValue(db);
  // The racing writer's committed row exists when we re-query.
  db.generationJob.create.mockImplementation(async () => {
    state.jobs.push({
      id: '99',
      type: 'GENERATE_ARTICLE',
      status: 'PENDING',
      topicId: 'topic-4',
      attempts: 0,
    });
    throw new state.KnownRequestError('P2002');
  });
  const result = await enqueueArticleGeneration('topic-4');
  expect(result.created).toBe(false);
  expect(result.job.id).toBe('99');
});

it('after terminal FAILED, exactly one deliberate retry job may be created', async () => {
  getDb.mockReturnValue(makeDb());
  await enqueueArticleGeneration('topic-5');
  state.jobs[0]!.status = 'FAILED'; // exhausted attempts — historical record kept
  const retry = await enqueueArticleGeneration('topic-5');
  expect(retry.created).toBe(true);
  expect(state.jobs).toHaveLength(2);
  expect(state.jobs.filter((j) => j.status === 'FAILED')).toHaveLength(1);
  expect(state.jobs.filter(activeWhere('topic-5'))).toHaveLength(1);
});

it('stores topicId on the job and payload for the worker', async () => {
  const db = makeDb();
  getDb.mockReturnValue(db);
  await enqueueArticleGeneration('topic-6');
  const createCall = db.generationJob.create.mock.calls[0]![0] as {
    data: { type: string; topicId: string; payload: { topicId: string } };
  };
  expect(createCall.data.type).toBe('GENERATE_ARTICLE');
  expect(createCall.data.topicId).toBe('topic-6');
  expect(createCall.data.payload.topicId).toBe('topic-6');
});
