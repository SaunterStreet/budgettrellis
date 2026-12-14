import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { dbHealthCheck, getDb } from '@budgettrellis/database';
import {
  claimNext,
  complete,
  fail,
  heartbeat,
  pendingCount,
  requeueStale,
} from '@budgettrellis/queue';
import { handlerFor } from '@budgettrellis/services';

/**
 * BudgetTrellis worker.
 *
 * Polls the PostgreSQL job queue, executes typed handlers (AI generation,
 * QA, creative rendering via Playwright, analytics imports), retries with
 * bounded backoff, and reclaims jobs from crashed workers. A tiny HTTP
 * health endpoint exposes liveness for Docker/compose healthchecks.
 */

const WORKER_ID = process.env['WORKER_ID'] ?? `worker-${randomUUID()}`;
const POLL_INTERVAL = Number(process.env['WORKER_POLL_INTERVAL_MS'] ?? 5000);
const HEALTH_PORT = Number(process.env['WORKER_HEALTH_PORT'] ?? 3100);

let processed = 0;
let failed = 0;
let lastJobAt: string | null = null;
let running = true;

const health = createServer((req, res) => {
  if (req.url !== '/health') {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(dbOk ? 200 : 503, { 'content-type': 'application/json' });
  res.end(
    JSON.stringify({
      ok: dbOk,
      workerId: WORKER_ID,
      processed,
      failed,
      lastJobAt,
      pending: pendingCountMemo,
      db: dbOk,
      uptimeSec: Math.round(process.uptime()),
    }),
  );
});

let pendingCountMemo = 0;
let dbOk = true;

async function tick(): Promise<void> {
  const job = await claimNext(WORKER_ID);
  if (!job) return;
  lastJobAt = new Date().toISOString();
  console.log(`[${WORKER_ID}] ${job.type} ${job.id} (attempt ${job.attempts}/${job.maxAttempts})`);
  const timer = setInterval(() => {
    heartbeat(job)
      .then((owned) => {
        if (!owned) console.error('Job lease lost', job.id);
      })
      .catch(() => console.error('Job heartbeat failed', job.id));
  }, 30_000);
  timer.unref();
  try {
    const handler = handlerFor(job.type);
    const result = await handler({
      ...((job.payload ?? {}) as Record<string, unknown>),
      __jobId: job.id,
    });
    await complete(job);
    processed++;
    console.log(`[${WORKER_ID}] ✔ ${job.type} ${job.id} done`, summarize(result));
  } catch (error) {
    const status = await fail(job, error);
    if (status === 'FAILED') failed++;
    console.error(
      `[${WORKER_ID}] ✖ ${job.type} ${job.id} ${status}:`,
      error instanceof Error ? error.message : error,
    );
  } finally {
    clearInterval(timer);
  }
}

function summarize(result: unknown): string {
  if (result === undefined) return '';
  try {
    const json = JSON.stringify(result);
    return json && json.length > 140 ? `${json.slice(0, 140)}...` : (json ?? '');
  } catch {
    return '';
  }
}

async function loop(): Promise<void> {
  while (running) {
    try {
      dbOk = await dbHealthCheck();
      if (!dbOk) console.error(`[${WORKER_ID}] database unreachable`);
      await tick();
      await requeueStale(15);
      pendingCountMemo = await pendingCount();
    } catch (error) {
      console.error(`[${WORKER_ID}] loop error:`, error instanceof Error ? error.message : error);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL));
  }
  await getDb().$disconnect();
}

function shutdown(): void {
  console.log(`[${WORKER_ID}] shutting down`);
  running = false;
  health.close();
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

health.listen(HEALTH_PORT, () => {
  console.log(`[${WORKER_ID}] health endpoint on :${HEALTH_PORT}/health`);
});
console.log(`[${WORKER_ID}] starting (poll ${POLL_INTERVAL}ms)`);
loop().catch((err) => {
  console.error('fatal:', err);
  process.exit(1);
});
