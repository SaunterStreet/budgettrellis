import { ProviderResponseError, isTransientProviderError } from '@budgettrellis/ai';
import {
  getDb,
  type GenerationJob,
  type JobStatus,
  type JobType,
  Prisma,
} from '@budgettrellis/database';

/**
 * PostgreSQL-backed job queue.
 *
 * Uses `FOR UPDATE SKIP LOCKED` for safe multi-worker claiming and a
 * `lockedAt` heartbeat for crash recovery. No Redis: one less stateful
 * service, and Postgres handles this scale (tens of jobs/day) trivially.
 */

export interface EnqueueInput {
  type: JobType;
  payload: Record<string, unknown>;
  runAt?: Date;
  maxAttempts?: number;
}

export async function enqueue(input: EnqueueInput): Promise<GenerationJob> {
  return getDb().generationJob.create({
    data: {
      type: input.type,
      payload: input.payload as Prisma.InputJsonValue,
      runAt: input.runAt ?? new Date(),
      maxAttempts: input.maxAttempts ?? 3,
    },
  });
}

export async function enqueueMany(inputs: EnqueueInput[]): Promise<GenerationJob[]> {
  if (inputs.length === 0) return [];
  return getDb().$transaction(inputs.map((i) => getDb().generationJob.create({ data: toData(i) })));
  function toData(i: EnqueueInput) {
    return {
      type: i.type,
      payload: i.payload as Prisma.InputJsonValue,
      runAt: i.runAt ?? new Date(),
      maxAttempts: i.maxAttempts ?? 3,
    };
  }
}

interface RawJob {
  id: string;
  type: JobType;
  payload: unknown;
  attempts: number;
  maxAttempts: number;
}

/**
 * Atomically claim the next due job. Returns null when the queue is empty.
 */
export async function claimNext(workerId: string): Promise<GenerationJob | null> {
  const db = getDb();
  const rows = await db.$queryRaw<RawJob[]>`
    UPDATE "GenerationJob" SET
      status = 'RUNNING',
      "lockedAt" = (now() AT TIME ZONE 'UTC'),
      "lockedBy" = ${workerId},
      "startedAt" = COALESCE("startedAt", (now() AT TIME ZONE 'UTC')),
      attempts = attempts + 1
    WHERE id = (
      SELECT id FROM "GenerationJob"
      WHERE status = 'PENDING' AND attempts < "maxAttempts" AND "runAt" <= (now() AT TIME ZONE 'UTC')
      ORDER BY "runAt" ASC, "createdAt" ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING id, type, payload, attempts, "maxAttempts"`;
  const raw = rows[0];
  if (!raw) return null;
  return db.generationJob.findUniqueOrThrow({ where: { id: raw.id } });
}

function lease(job: GenerationJob) {
  return { id: job.id, status: 'RUNNING' as const, lockedBy: job.lockedBy, attempts: job.attempts };
}

export async function heartbeat(job: GenerationJob): Promise<boolean> {
  return (
    (await getDb().generationJob.updateMany({ where: lease(job), data: { lockedAt: new Date() } }))
      .count === 1
  );
}

export async function complete(job: GenerationJob): Promise<void> {
  const result = await getDb().generationJob.updateMany({
    where: lease(job),
    data: {
      status: 'COMPLETED',
      completedAt: new Date(),
      error: null,
      lockedAt: null,
      lockedBy: null,
    },
  });
  if (!result.count) throw new Error('Job lease lost before completion');
}

/** Article retries must represent a transient transport/provider failure, never new content guesses.
 * Other job types retain their existing policy; this fix does not alter creative workflows.
 */
export function shouldRetryArticleFailure(error: unknown): boolean {
  return (
    isTransientProviderError(error) ||
    (error instanceof ProviderResponseError && error.message.endsWith('network failure or timeout'))
  );
}

/** Failure with bounded exponential backoff; never infinite retries. */
export async function fail(job: GenerationJob, error: unknown): Promise<'RETRYING' | 'FAILED'> {
  const db = getDb();
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const articleJob = job.type === 'GENERATE_ARTICLE' || job.type === 'GENERATE_BRIEF';
  const willRetry =
    job.attempts < job.maxAttempts && (!articleJob || shouldRetryArticleFailure(error));
  const backoffMs = Math.min(60_000 * 2 ** (job.attempts - 1), 15 * 60_000);
  await db.generationJob.updateMany({
    where: lease(job),
    data: {
      status: willRetry ? 'PENDING' : 'FAILED',
      lockedAt: null,
      lockedBy: null,
      error: message.slice(0, 2000),
      runAt: willRetry ? new Date(Date.now() + backoffMs) : job.runAt,
      completedAt: willRetry ? null : new Date(),
    },
  });
  return willRetry ? 'RETRYING' : 'FAILED';
}

/** Recover jobs whose worker died mid-run (RUNNING with a stale lock). */
export async function requeueStale(staleMinutes = 15): Promise<number> {
  const db = getDb();
  if (!Number.isFinite(staleMinutes) || staleMinutes <= 0) throw new Error('Invalid stale timeout');
  const rows = await db.$queryRaw<{ id: string }[]>`
    UPDATE "GenerationJob" SET
      status = CASE WHEN attempts >= "maxAttempts" THEN 'FAILED'::"JobStatus" ELSE 'PENDING'::"JobStatus" END,
      "completedAt" = CASE WHEN attempts >= "maxAttempts" THEN (now() AT TIME ZONE 'UTC') ELSE NULL END,
      error = 'Worker lease expired',
      "runAt" = (now() AT TIME ZONE 'UTC') + interval '1 minute',
      "lockedAt" = NULL, "lockedBy" = NULL
    WHERE status = 'RUNNING' AND "lockedAt" < (now() AT TIME ZONE 'UTC') - ${staleMinutes} * interval '1 minute'
    RETURNING id`;
  return rows.length;
}

export async function cancel(jobId: string): Promise<void> {
  await getDb().generationJob.updateMany({
    where: { id: jobId, status: { in: ['PENDING' as JobStatus, 'RUNNING' as JobStatus] } },
    data: { status: 'CANCELLED', completedAt: new Date() },
  });
}

export async function pendingCount(): Promise<number> {
  return getDb().generationJob.count({ where: { status: 'PENDING' } });
}
