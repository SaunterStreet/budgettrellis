import { dbHealthCheck, getDb } from '@budgettrellis/database';
import { AdminCard, MetricCard } from '@/components/admin/ui';

export const dynamic = 'force-dynamic';

export default async function HealthPage() {
  const dbOk = await dbHealthCheck();
  const db = getDb();
  const checks: { name: string; ok: boolean; detail: string }[] = [];

  checks.push({ name: 'Database', ok: dbOk, detail: dbOk ? 'reachable' : 'UNREACHABLE' });
  try {
    const pending = await db.generationJob.count({ where: { status: 'PENDING' } });
    const failed = await db.generationJob.count({ where: { status: 'FAILED' } });
    const running = await db.generationJob.count({ where: { status: 'RUNNING' } });
    const staleRunning = await db.generationJob.count({
      where: { status: 'RUNNING', lockedAt: { lt: new Date(Date.now() - 15 * 60_000) } },
    });
    checks.push({
      name: 'Job queue',
      ok: true,
      detail: `${pending} pending · ${running} running · ${failed} failed`,
    });
    checks.push({
      name: 'Stale jobs',
      ok: staleRunning === 0,
      detail:
        staleRunning === 0
          ? 'none'
          : `${staleRunning} running job(s) not heartbeating — worker down?`,
    });
  } catch {
    checks.push({ name: 'Job queue', ok: false, detail: 'query failed' });
  }
  try {
    const missingPng = await db.creative.count({
      where: { status: 'RENDERED', mediaAsset: null },
    });
    checks.push({
      name: 'Rendered creatives',
      ok: missingPng === 0,
      detail: missingPng === 0 ? 'consistent' : `${missingPng} marked RENDERED without PNG`,
    });
  } catch {
    checks.push({ name: 'Rendered creatives', ok: false, detail: 'query failed' });
  }

  // V4 policy parse health (the photo/palettes crash class — now visible
  // read-only instead of surfacing as a page exception).
  try {
    const { getV4PolicySafe } = await import('@budgettrellis/services');
    const policy = await getV4PolicySafe();
    checks.push({
      name: 'Creative engine config',
      ok: policy.error === null,
      detail: policy.error ?? 'parses',
    });
  } catch {
    checks.push({ name: 'Creative engine config', ok: false, detail: 'reader unavailable' });
  }
  try {
    const uncertain = await db.pin.count({
      where: { status: { in: ['SUBMITTING', 'UNCERTAIN', 'RECONCILING'] } },
    });
    checks.push({
      name: 'Uncertain submissions',
      ok: true,
      detail: uncertain === 0 ? 'none' : `${uncertain} pin(s) awaiting reconciliation`,
    });
    const badPublished = await db.pin.count({
      where: {
        status: 'PUBLISHED',
        OR: [{ publishedAt: null }, { creative: { status: { not: 'APPROVED' } } }],
      },
    });
    checks.push({
      name: 'Published-pin invariants',
      ok: badPublished === 0,
      detail:
        badPublished === 0
          ? 'consistent'
          : `${badPublished} published pin(s) with invalid creative/timestamp`,
    });
  } catch {
    checks.push({ name: 'Pin invariants', ok: false, detail: 'query failed' });
  }

  const workerUrl = process.env['WORKER_HEALTH_URL'] ?? 'http://worker:3100/health';
  let worker: { ok: boolean; detail: string } = {
    ok: false,
    detail: `not reachable at ${workerUrl} (worker runs on the Docker network; locally run apps/worker)`,
  };
  try {
    const res = await fetch(workerUrl, { signal: AbortSignal.timeout(2000) });
    if (res.ok) {
      const body = (await res.json()) as { processed?: number; lastJobAt?: string };
      worker = {
        ok: true,
        detail: `processed ${body.processed ?? 0} jobs · last ${body.lastJobAt ?? 'never'}`,
      };
    }
  } catch {
    // keep default
  }

  const allOk = checks.every((c) => c.ok) && worker.ok;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="admin-pagehead">
          <div>
            <h1>System health</h1>
            <p>Providers, queues, and integrations at a glance.</p>
          </div>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-sm font-bold ${allOk ? 'bg-ok/15 text-brand-strong' : 'bg-warning/15 text-warn'}`}
        >
          {allOk ? 'HEALTHY' : 'ATTENTION'}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Database" value={dbOk ? 'OK' : 'DOWN'} tone={dbOk ? 'good' : 'bad'} />
        <MetricCard
          label="Worker"
          value={worker.ok ? 'OK' : 'unknown'}
          tone={worker.ok ? 'good' : 'warn'}
          hint={worker.detail}
        />
        <MetricCard label="App uptime endpoint" value="/api/health" hint="public liveness probe" />
      </div>

      <AdminCard title="Checks">
        <ul className="space-y-2 text-sm">
          {[...checks, { name: 'Worker', ok: worker.ok, detail: worker.detail }].map((c) => (
            <li
              key={c.name}
              className="flex items-center justify-between gap-4 rounded-lg bg-page px-3 py-2"
            >
              <span className="font-semibold text-fg">
                {c.ok ? '✓' : '✕'} {c.name}
              </span>
              <span className="text-xs text-fg-muted">{c.detail}</span>
            </li>
          ))}
        </ul>
      </AdminCard>
    </div>
  );
}
