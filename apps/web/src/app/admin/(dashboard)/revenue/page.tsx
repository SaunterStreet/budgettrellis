import { getDb } from '@budgettrellis/database';
import { AdminCard, MetricCard, EmptyRow } from '@/components/admin/ui';
import { RevenueForm } from '@/components/admin/RevenueForm';
import { RevenueCsvForm } from '@/components/admin/BusinessLoopPanels';
import { analyticsDateWindow, formatUsdCents } from '@budgettrellis/shared';
import { revenueSummary } from '@budgettrellis/analytics';

export const dynamic = 'force-dynamic';

export default async function RevenuePage() {
  const db = getDb();
  const window = analyticsDateWindow(30);
  const [real, demo, recent, articleViews] = await Promise.all([
    db.revenueDaily.findMany({
      where: { date: window, isDemo: false },
      orderBy: { date: 'desc' },
    }),
    db.revenueDaily.count({ where: { isDemo: true } }),
    db.revenueDaily.findMany({ orderBy: { date: 'desc' }, take: 15 }),
    // Per-article attributed views (last 30 days) — joins revenue share.
    db.attributionEvent.groupBy({
      by: ['articleId'],
      where: { day: window, event: 'ARTICLE_VIEW' },
      _count: true,
      orderBy: { _count: { articleId: 'desc' } },
      take: 10,
    }),
  ]);

  const summary = revenueSummary(real);
  const todayKey = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div>
        <div className="admin-pagehead">
          <div>
            <h1>Revenue</h1>
            <p>Monetag and attribution revenue, reconciled daily.</p>
          </div>
        </div>
        {demo > 0 ? (
          <p className="text-xs text-warn">
            {demo} demo rows exist (seed data). They are never included in real totals.
          </p>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Revenue 30d (real)"
          value={formatUsdCents(summary.revenueCents)}
          tone="good"
        />
        <MetricCard
          label="Page RPM"
          value={formatUsdCents(Math.round(summary.pageRpmCents))}
          hint={`${summary.pageviews.toLocaleString()} pageviews`}
        />
        <MetricCard
          label="Session RPM"
          value={formatUsdCents(Math.round(summary.sessionRpmCents))}
          hint={`${summary.sessions.toLocaleString()} sessions`}
        />
        <MetricCard
          label="Demo rows"
          value={String(demo)}
          hint="excluded from totals"
          tone={demo > 0 ? 'warn' : 'default'}
        />
      </div>

      <RevenueForm defaultDate={todayKey} />

      <AdminCard title="CSV import (idempotent)">
        <RevenueCsvForm />
        <p className="mt-2 text-xs text-fg-muted">
          Upserts by (provider, site, date) — re-importing the same file never double-counts.
        </p>
      </AdminCard>

      <AdminCard title="Top articles by attributed Pinterest views (30d)">
        <p className="mb-3 text-xs text-fg-muted">
          Estimated revenue = total 30d revenue × (article attributed views ÷ total attributed
          views). Estimates are labeled — actual provider revenue is never split exactly.
        </p>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Article ID</th>
              <th className="num">Attributed views</th>
              <th className="num">Share</th>
              <th className="num">Est. revenue</th>
            </tr>
          </thead>
          <tbody>
            {articleViews.length === 0 ? (
              <EmptyRow colSpan={4}>
                No attributed Pinterest visits yet — publish pins and import analytics.
              </EmptyRow>
            ) : (
              articleViews.map((av) => {
                const views = av._count;
                const totalViews = articleViews.reduce(
                  (sum: number, a: { _count: number }) => sum + a._count,
                  0,
                );
                const share = totalViews > 0 ? views / totalViews : 0;
                const est = Math.round(summary.revenueCents * share);
                return (
                  <tr key={av.articleId ?? 'unknown'}>
                    <td className="font-mono text-xs">{av.articleId?.slice(0, 8) ?? '—'}</td>
                    <td className="num">{views.toLocaleString()}</td>
                    <td className="num">{(share * 100).toFixed(1)}%</td>
                    <td className="num font-semibold text-brand-strong">≈{formatUsdCents(est)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </AdminCard>

      <AdminCard title="Recent entries">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Provider</th>
              <th>Site</th>
              <th className="text-right">Revenue</th>
              <th className="text-right">Pageviews</th>
              <th className="text-right">Source</th>
              <th className="py-2 text-right">Flag</th>
            </tr>
          </thead>
          <tbody>
            {recent.length === 0 ? (
              <EmptyRow colSpan={7}>No revenue recorded yet.</EmptyRow>
            ) : (
              recent.map((r) => (
                <tr key={r.id} className="border-b border-line/60 last:border-0">
                  <td className="py-2 pr-3 text-fg">{new Date(r.date).toLocaleDateString()}</td>
                  <td className="py-2 pr-3 text-fg-muted">{r.provider}</td>
                  <td className="py-2 pr-3 text-fg-muted">{r.site}</td>
                  <td className="py-2 pr-3 text-right font-semibold text-brand-strong">
                    {formatUsdCents(r.revenueCents)}
                  </td>
                  <td className="py-2 pr-3 text-right text-fg-muted">
                    {r.pageviews.toLocaleString()}
                  </td>
                  <td className="py-2 pr-3 text-right text-xs text-fg-muted">{r.source}</td>
                  <td className="py-2 text-right text-xs">
                    {r.isDemo ? (
                      <span className="rounded bg-warning/15 px-1.5 py-0.5 font-bold text-warn">
                        DEMO
                      </span>
                    ) : (
                      <span className="text-fg-muted">real</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </AdminCard>
    </div>
  );
}
