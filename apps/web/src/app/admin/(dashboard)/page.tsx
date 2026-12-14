import Link from 'next/link';
import { getDb } from '@budgettrellis/database';
import { analyticsDateWindow, dateKeyInZone } from '@budgettrellis/shared';
import { project } from '@budgettrellis/config';
import { costSummary, revenueSummary } from '@budgettrellis/analytics';
import { formatUsdCents } from '@budgettrellis/shared';
import { MetricCard, AdminCard, StatusBadge, EmptyRow } from '@/components/admin/ui';
import { PlanQueueButton } from '@/components/admin/PlanQueueButton';

export const dynamic = 'force-dynamic';

async function loadDashboard() {
  const db = getDb();
  const now = new Date();
  const todayKey = dateKeyInZone(now, project.timezone);
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

  const [
    awaitingApproval,
    qaBlocked,
    failedJobs,
    todayPins,
    scheduledPins,
    recentArticles,
    revenue30,
    costs30,
    analytics30,
    topPins,
    renderableCreatives,
    actionablePins,
    unapprovedArticles,
  ] = await Promise.all([
    db.article.count({ where: { status: 'READY' } }),
    db.article.count({ where: { status: 'QA', qaReport: { not: undefined } } }),
    db.generationJob.count({ where: { status: 'FAILED' } }),
    db.pin.findMany({
      where: { status: { in: ['PUBLISHED'] }, publishedAt: { gte: daysAgo(1) } },
      select: { id: true },
    }),
    db.pin.findMany({
      where: { status: 'SCHEDULED' },
      orderBy: { scheduledFor: 'asc' },
      take: 8,
      include: { creative: { select: { family: true, headline: true } } },
    }),
    db.article.findMany({
      orderBy: { updatedAt: 'desc' },
      take: 6,
      select: { id: true, title: true, slug: true, status: true, qaScore: true, updatedAt: true },
    }),
    db.revenueDaily.findMany({
      where: { date: analyticsDateWindow(30, now), isDemo: false },
      select: { revenueCents: true, pageviews: true, sessions: true },
    }),
    db.generationCost.findMany({
      where: { createdAt: { gte: daysAgo(30) } },
      select: { estimatedCostUsd: true },
    }),
    db.analyticsDaily.findMany({
      where: { isDemo: false, date: analyticsDateWindow(30, now), source: 'GA4' },
      select: { sessions: true, pageviews: true, date: true },
    }),
    db.pinAnalyticsDaily.findMany({
      where: { isDemo: false },
      select: {
        impressions: true,
        saves: true,
        outboundClicks: true,
        pin: { select: { id: true, title: true } },
      },
    }),
    db.creative.count({ where: { status: 'RENDERED', article: { status: 'PUBLISHED' } } }),
    db.pin.count({ where: { status: { in: ['READY', 'SCHEDULED'] } } }),
    db.article.count({ where: { status: 'QA', qaScore: 100 } }),
  ]);

  const revenueTodayRows = await db.revenueDaily.findMany({
    where: { date: { gte: new Date(`${todayKey}T00:00:00Z`) }, isDemo: false },
    select: { revenueCents: true, pageviews: true, sessions: true },
  });

  const pinAgg = topPins.reduce(
    (acc, row) => ({
      impressions: acc.impressions + row.impressions,
      saves: acc.saves + row.saves,
      outboundClicks: acc.outboundClicks + row.outboundClicks,
    }),
    { impressions: 0, saves: 0, outboundClicks: 0 },
  );
  const byPin = new Map<string, { title: string; impressions: number; saves: number }>();
  for (const row of topPins) {
    const entry = byPin.get(row.pin.id) ?? { title: row.pin.title, impressions: 0, saves: 0 };
    entry.impressions += row.impressions;
    entry.saves += row.saves;
    byPin.set(row.pin.id, entry);
  }
  const top = [...byPin.values()]
    .sort((a, b) => b.saves - a.saves || b.impressions - a.impressions)
    .slice(0, 5);

  return {
    awaitingApproval,
    qaBlocked,
    failedJobs,
    publishedToday: todayPins.length,
    scheduledPins,
    recentArticles,
    revenue: revenueSummary(revenue30),
    revenueToday: revenueSummary(revenueTodayRows),
    cost30: costSummary(costs30),
    unknownCosts: costs30.filter((r) => r.estimatedCostUsd === null).length,
    ga4Available: analytics30.length > 0,
    revenueAvailable: revenue30.length > 0,
    sessions30: analytics30.reduce((s, r) => s + r.sessions, 0),
    pageviews30: analytics30.reduce((s, r) => s + r.pageviews, 0),
    pinAgg,
    topPins: top,
    renderableCreatives,
    actionablePins,
    unapprovedArticles,
    hasDemoRevenue: await db.revenueDaily.count({ where: { isDemo: true } }),
  };
}

export default async function AdminDashboard() {
  const d = await loadDashboard();
  // Operator next actions — tell the human what to do next, in priority order.
  const actions: { label: string; href: string; tone: 'primary' | 'secondary'; detail: string }[] =
    [];
  if (d.awaitingApproval > 0)
    actions.push({
      label: `Approve ${d.awaitingApproval} article(s)`,
      href: '/admin/articles',
      tone: 'primary',
      detail: 'articles passed QA and wait for a human decision',
    });
  if (d.renderableCreatives > 0)
    actions.push({
      label: `Review ${d.renderableCreatives} creative(s)`,
      href: '/admin/studio',
      tone: 'primary',
      detail: 'rendered creatives in Creative Studio awaiting your review',
    });
  if (d.actionablePins > 0)
    actions.push({
      label: `Publish ${d.actionablePins} pin(s)`,
      href: '/admin/publishing',
      tone: 'primary',
      detail: 'approved pins ready in Publishing Station',
    });
  if (d.failedJobs > 0)
    actions.push({
      label: `Inspect ${d.failedJobs} failed job(s)`,
      href: '/admin/queue',
      tone: 'secondary',
      detail: 'check the Content Queue for recoverable failures',
    });
  if (actions.length === 0)
    actions.push({
      label: 'Generate a new batch',
      href: '/admin/studio',
      tone: 'secondary',
      detail: 'nothing pending — keep the pipeline flowing',
    });

  const saveRate =
    d.pinAgg.impressions > 0 ? ((d.pinAgg.saves / d.pinAgg.impressions) * 100).toFixed(2) : '0';
  const outboundCtr =
    d.pinAgg.impressions > 0
      ? ((d.pinAgg.outboundClicks / d.pinAgg.impressions) * 100).toFixed(2)
      : '0';

  return (
    <div className="space-y-6">
      <div className="admin-pagehead">
        <div>
          <h1>Dashboard</h1>
          <p>The state of the loop today — what needs you, what runs itself.</p>
          <p className="mt-2 text-sm text-fg-muted">
            {d.awaitingApproval + d.qaBlocked + d.failedJobs > 0 ? (
              <>
                <Link
                  href="/admin/articles?status=READY"
                  className="font-semibold text-brand-strong hover:underline"
                >
                  {d.awaitingApproval + d.qaBlocked} article(s) waiting for approval/QA
                </Link>
                {d.failedJobs > 0 ? (
                  <>
                    {' · '}
                    <Link
                      href="/admin/queue"
                      className="font-semibold text-danger-warm hover:underline"
                    >
                      {d.failedJobs} failed job(s)
                    </Link>
                  </>
                ) : null}
              </>
            ) : (
              'Nothing needs attention right now.'
            )}
          </p>
        </div>
        <PlanQueueButton />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Revenue today"
          value={formatUsdCents(d.revenueToday.revenueCents)}
          hint={
            d.hasDemoRevenue > 0 && d.revenue.revenueCents === 0
              ? 'only demo data so far'
              : undefined
          }
        />
        <MetricCard
          label="Revenue 30d (real)"
          value={formatUsdCents(d.revenue.revenueCents)}
          hint={`Page RPM ${formatUsdCents(Math.round(d.revenue.pageRpmCents))}`}
          tone="good"
        />
        <MetricCard
          label="Sessions 30d"
          value={d.ga4Available ? d.sessions30.toLocaleString() : '—'}
          hint={
            d.ga4Available
              ? `${d.pageviews30.toLocaleString()} GA4 pageviews`
              : 'No GA4 data imported'
          }
        />
        <MetricCard
          label="AI cost 30d (est.)"
          value={`$${d.cost30.toFixed(4)}`}
          hint={
            d.unknownCosts
              ? `${d.unknownCosts} calls with unknown cost excluded`
              : 'Known estimates, not invoices'
          }
        />
        <MetricCard label="Pins published (24h)" value={String(d.publishedToday)} />
        <MetricCard label="Scheduled ahead" value={String(d.scheduledPins.length)} />
        <MetricCard
          label="Impressions (all pin data)"
          value={d.pinAgg.impressions.toLocaleString()}
          hint={`save rate ${saveRate}% · outbound CTR ${outboundCtr}%`}
        />
        <MetricCard
          label="Gross profit 30d (est.)"
          value={
            d.unknownCosts || !d.revenueAvailable
              ? 'Unavailable'
              : formatUsdCents(Math.round(d.revenue.revenueCents - d.cost30 * 100))
          }
          tone={d.revenue.revenueCents - d.cost30 * 100 >= 0 ? 'good' : 'bad'}
          hint="revenue − tracked generation costs"
        />
      </div>

      <AdminCard title="Next actions" className="border-brand/40">
        <ul className="space-y-2">
          {actions.map((a) => (
            <li
              key={a.href + a.label}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-soft bg-surface-alt/50 px-3 py-2"
            >
              <div>
                <Link
                  href={a.href}
                  className={`text-sm font-bold ${a.tone === 'primary' ? 'text-brand-strong' : 'text-fg'}`}
                >
                  {a.label} →
                </Link>
                <p className="text-xs text-fg-muted">{a.detail}</p>
              </div>
              <Link href={a.href} className="admin-btn-secondary text-xs">
                Open
              </Link>
            </li>
          ))}
        </ul>
      </AdminCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <AdminCard
          title="Publishing today"
          action={
            <Link href="/admin/pins" className="text-sm font-semibold text-brand hover:underline">
              Queue →
            </Link>
          }
        >
          <table className="admin-table">
            <tbody>
              {d.scheduledPins.length === 0 ? (
                <EmptyRow colSpan={3}>Nothing scheduled — run the planner.</EmptyRow>
              ) : (
                d.scheduledPins.map((pin) => (
                  <tr key={pin.id} className="border-b border-line/60 last:border-0">
                    <td className="py-2 pr-3">
                      {pin.scheduledFor
                        ? new Date(pin.scheduledFor).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '—'}
                    </td>
                    <td className="py-2 pr-3 font-medium text-fg">{pin.creative.headline}</td>
                    <td className="py-2 text-right text-xs text-fg-muted">{pin.creative.family}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </AdminCard>

        <AdminCard
          title="Best performing pins"
          action={
            <Link
              href="/admin/analytics"
              className="text-sm font-semibold text-brand hover:underline"
            >
              Analytics →
            </Link>
          }
        >
          <table className="admin-table">
            <tbody>
              {d.topPins.length === 0 ? (
                <EmptyRow colSpan={3}>No pin analytics imported yet.</EmptyRow>
              ) : (
                d.topPins.map((p) => (
                  <tr key={p.title} className="border-b border-line/60 last:border-0">
                    <td className="py-2 pr-3 font-medium text-fg">{p.title}</td>
                    <td className="py-2 text-right text-fg-muted">
                      {p.impressions.toLocaleString()} impr
                    </td>
                    <td className="py-2 text-right font-semibold text-brand-strong">
                      {p.saves.toLocaleString()} saves
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </AdminCard>
      </div>

      <AdminCard
        title="Recent articles"
        action={
          <Link href="/admin/articles" className="text-sm font-semibold text-brand hover:underline">
            All articles →
          </Link>
        }
      >
        <table className="admin-table">
          <tbody>
            {d.recentArticles.map((a) => (
              <tr key={a.id} className="border-b border-line/60 last:border-0">
                <td className="py-2 pr-3">
                  <Link
                    href={`/admin/articles/${a.id}`}
                    className="font-medium text-fg hover:text-brand"
                  >
                    {a.title}
                  </Link>
                </td>
                <td className="py-2 pr-3">
                  <StatusBadge status={a.status} />
                </td>
                <td className="py-2 text-right text-xs text-fg-muted">
                  QA {a.qaScore ?? '—'} · {new Date(a.updatedAt).toLocaleDateString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </AdminCard>
    </div>
  );
}
