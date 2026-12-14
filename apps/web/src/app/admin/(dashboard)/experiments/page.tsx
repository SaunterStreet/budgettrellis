import { getDb } from '@budgettrellis/database';
import { AdminCard, StatusBadge } from '@/components/admin/ui';

export const dynamic = 'force-dynamic';

export default async function ExperimentsPage() {
  const db = getDb();
  const experiments = await db.experiment.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      variants: {
        include: {
          pins: {
            include: {
              analytics: {
                where: { isDemo: false },
                select: { impressions: true, saves: true, outboundClicks: true },
              },
            },
          },
        },
      },
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <div className="admin-pagehead">
          <div>
            <h1>Experiments</h1>
            <p>A/B tests across creatives and headlines — what the numbers say.</p>
          </div>
        </div>
        <p className="text-sm text-fg-muted">
          Systematic creative testing — judged on aggregates, never single pins. The system
          recommends; humans decide.
        </p>
      </div>

      {experiments.length === 0 ? (
        <AdminCard>
          <p className="text-sm text-fg-muted">No experiments defined yet.</p>
        </AdminCard>
      ) : (
        experiments.map((exp) => (
          <AdminCard key={exp.id} title={exp.name} action={<StatusBadge status={exp.status} />}>
            <p className="mb-1 text-sm text-fg">
              <strong>Hypothesis:</strong> {exp.hypothesis}
            </p>
            <p className="mb-4 text-xs text-fg-muted">
              dimension: {exp.dimension} · metric: {exp.metric} · started{' '}
              {new Date(exp.startedAt).toLocaleDateString()}
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {exp.variants.map((v) => {
                const agg = v.pins
                  .flatMap((p) => p.analytics)
                  .reduce(
                    (a, r) => ({
                      impressions: a.impressions + r.impressions,
                      saves: a.saves + r.saves,
                      outboundClicks: a.outboundClicks + r.outboundClicks,
                    }),
                    { impressions: 0, saves: 0, outboundClicks: 0 },
                  );
                const saveRate =
                  agg.impressions > 0 ? ((agg.saves / agg.impressions) * 100).toFixed(2) : 'n/a';
                return (
                  <div key={v.id} className="rounded-lg border border-line-soft bg-page p-4">
                    <p className="font-semibold text-fg">{v.label}</p>
                    <p className="text-xs text-fg-muted">
                      {v.pins.length} pins · {agg.impressions.toLocaleString()} impressions
                    </p>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                      <MiniStat label="Saves" value={String(agg.saves)} />
                      <MiniStat label="Save rate" value={`${saveRate}%`} />
                      <MiniStat label="Outbound" value={String(agg.outboundClicks)} />
                    </div>
                  </div>
                );
              })}
              {exp.variants.length === 0 ? (
                <p className="text-sm text-fg-muted">No variants assigned yet.</p>
              ) : null}
            </div>
            <p className="mt-4 rounded-lg bg-surface-alt px-3 py-2 text-xs text-fg-muted">
              Recommendation engine note: results need meaningful sample sizes before scaling a
              format. Current data is directional only.
            </p>
          </AdminCard>
        ))
      )}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded bg-surface px-2 py-1.5">
      <p className="text-[10px] font-bold tracking-wider text-fg-muted uppercase">{label}</p>
      <p className="text-sm font-bold text-brand-strong">{value}</p>
    </div>
  );
}
