import { ArticleRepairSummary } from '@/components/admin/ArticleRepairSummary';
import { CreativeJobFeedback } from '@/components/admin/CreativeJobFeedback';
import { getDb } from '@budgettrellis/database';
import { AdminCard, StatusBadge, EmptyRow, MetricCard } from '@/components/admin/ui';

export const dynamic = 'force-dynamic';

function relTime(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const future = diffMs < 0;
  const min = Math.round(Math.abs(diffMs) / 60_000);
  let label: string;
  if (min < 1) label = future ? 'in a moment' : 'just now';
  else if (min < 60) label = future ? `in ${min}m` : `${min}m ago`;
  else if (min < 1440)
    label = future ? `in ${Math.round(min / 60)}h` : `${Math.round(min / 60)}h ago`;
  else label = future ? `in ${Math.round(min / 1440)}d` : `${Math.round(min / 1440)}d ago`;
  return label;
}

/** Friendly key highlights from a job payload instead of raw JSON. */
function payloadChips(payload: unknown): { k: string; v: string }[] {
  if (typeof payload !== 'object' || payload === null) return [];
  const chips: { k: string; v: string }[] = [];
  for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
    if (v === null || v === undefined || v === '') continue;
    if (['v4Progress', 'artifactSelection', 'articleIdentity', 'selectionMode'].includes(k))
      continue;
    const displayValue =
      k === 'operation'
        ? ({
            V4_BATCH: 'Creative generation',
            ARTIFACT_BATCH: 'Artifact selection',
            V4_CRITIC: 'Visual review',
            REWORK: 'Creative rework',
          }[String(v)] ?? v)
        : v;
    const vs = typeof displayValue === 'string' ? displayValue : JSON.stringify(displayValue);
    chips.push({
      k: k.replace(/([A-Z])/g, ' $1').toLowerCase(),
      v: vs.length > 28 ? vs.slice(0, 26) + '…' : vs,
    });
  }
  return chips.slice(0, 3);
}

export default async function ContentQueuePage() {
  const db = getDb();
  const [jobs, counts, repairs] = await Promise.all([
    db.generationJob.findMany({ orderBy: { createdAt: 'desc' }, take: 60 }),
    db.generationJob.groupBy({ by: ['status'], _count: true }),
    db.article.findMany({
      where: { revisions: { some: { source: 'AI_QA_REPAIR' } } },
      select: { id: true, title: true, lastQaRepair: true },
      orderBy: { updatedAt: 'desc' },
      take: 10,
    }),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;

  return (
    <div className="space-y-6">
      <div className="admin-pagehead">
        <div>
          <h1>Content queue</h1>
          <p>The generation pipeline in real time — jobs, retries, and failures.</p>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <MetricCard label="Pending" value={String(count('PENDING'))} />
        <MetricCard label="Running" value={String(count('RUNNING'))} tone="warn" />
        <MetricCard label="Completed" value={String(count('COMPLETED'))} tone="good" />
        <MetricCard
          label="Failed"
          value={String(count('FAILED'))}
          tone={count('FAILED') > 0 ? 'bad' : 'default'}
        />
      </div>
      {repairs.length ? (
        <AdminCard title="Recent article repairs">
          <div className="space-y-2">
            {repairs.map((article) => (
              <ArticleRepairSummary
                key={article.id}
                id={article.id}
                title={article.title}
                repair={article.lastQaRepair}
              />
            ))}
          </div>
        </AdminCard>
      ) : null}
      <AdminCard title="Recent jobs" description="Last 60, newest first.">
        <div className="overflow-x-auto">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Status</th>
                <th>Payload</th>
                <th className="num">Attempts</th>
                <th>Created</th>
                <th>Next run / error</th>
              </tr>
            </thead>
            <tbody>
              {jobs.length === 0 ? (
                <EmptyRow colSpan={6}>
                  No jobs yet — generate an article or creative to see the pipeline work.
                </EmptyRow>
              ) : (
                jobs.map((job) => (
                  <tr key={job.id} className="align-top">
                    <td className="font-medium text-fg">{job.type}</td>
                    <td>
                      <StatusBadge status={job.status} />
                    </td>
                    <td className="max-w-[260px]">
                      <div className="flex flex-wrap gap-1">
                        {payloadChips(job.payload).map((c) => (
                          <span
                            key={c.k}
                            className="inline-flex max-w-full items-center gap-1 rounded bg-surface-alt px-1.5 py-0.5 text-[11px] text-fg-muted"
                            title={`${c.k}: ${c.v}`}
                          >
                            <span className="font-semibold text-fg-subtle">{c.k}</span>
                            <span className="truncate">{c.v}</span>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="num text-fg-muted">
                      {job.attempts}/{job.maxAttempts}
                    </td>
                    <td
                      className="text-xs whitespace-nowrap text-fg-muted"
                      title={new Date(job.createdAt).toLocaleString()}
                    >
                      {relTime(job.createdAt)}
                    </td>
                    <td className="text-xs">
                      {job.status === 'FAILED' && job.error ? (
                        <CreativeJobFeedback payload={job.payload} error={job.error} />
                      ) : job.status === 'PENDING' ? (
                        <span className="text-fg-muted">{relTime(job.runAt)}</span>
                      ) : (
                        <CreativeJobFeedback payload={job.payload} />
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </AdminCard>
    </div>
  );
}
