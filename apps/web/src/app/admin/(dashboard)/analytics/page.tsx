import { getDb } from '@budgettrellis/database';
import {
  businessReport,
  learningSummaries,
  pinterestConnectionState,
  type BusinessDimension,
} from '@budgettrellis/services';
import { analyticsDateWindow, formatUsdCents } from '@budgettrellis/shared';
import { AdminCard, MetricCard, EmptyRow } from '@/components/admin/ui';
import { CsvImportPanel } from '@/components/admin/CsvImportPanel';
import { PinterestSyncButton } from '@/components/admin/BusinessLoopPanels';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

const DIMENSIONS: { key: BusinessDimension; label: string }[] = [
  { key: 'creative', label: 'Creative' },
  { key: 'article', label: 'Article' },
  { key: 'board', label: 'Board' },
  { key: 'templateFamily', label: 'Template family' },
  { key: 'compositionArchetype', label: 'Composition' },
  { key: 'hookType', label: 'Hook' },
  { key: 'visualStrategy', label: 'CODE/RUNWAY' },
  { key: 'experimentFamily', label: 'Experiment family' },
];

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; dim?: string }>;
}) {
  const { days: daysParam, dim } = await searchParams;
  const days = [7, 30, 90].includes(Number(daysParam)) ? Number(daysParam) : 30;
  const dimension = (DIMENSIONS.find((d) => d.key === dim)?.key ?? 'creative') as BusinessDimension;

  const db = getDb();
  const now = new Date();
  const window = analyticsDateWindow(days, now);
  const from = window.gte.toISOString().slice(0, 10);
  const to = new Date(window.lt.getTime() - 86400000).toISOString().slice(0, 10);
  const [daily, pinRows, imports, report, learning, pinterest] = await Promise.all([
    db.analyticsDaily.findMany({
      where: { isDemo: false, date: window },
      orderBy: { date: 'asc' },
    }),
    db.pinAnalyticsDaily.findMany({
      where: { isDemo: false, date: window },
      include: {
        pin: {
          select: {
            id: true,
            title: true,
            publishedAt: true,
            board: { select: { slug: true } },
            creative: {
              select: {
                id: true,
                family: true,
                headline: true,
                templateKey: true,
                layout: true,
                mediaAsset: { select: { storageKey: true } },
                article: { select: { title: true, slug: true } },
              },
            },
          },
        },
      },
    }),
    db.analyticsImport.findMany({ orderBy: { createdAt: 'desc' }, take: 10 }),
    businessReport({ days, dimension, now }),
    learningSummaries({ days: 90 }),
    pinterestConnectionState(),
  ]);

  const success = pinterest.lastSuccessfulSync;
  const coverage = success?.coverage;
  const availability = coverage?.days.filter((d) => d.date >= from && d.date <= to) ?? [];
  const unavailable = availability.filter((d) => d.availablePins < coverage!.pinsRequested);

  const ga4Available = daily.some((d) => d.source === 'GA4');
  const sessions30 = daily.filter((d) => d.source === 'GA4').reduce((s, r) => s + r.sessions, 0);
  const pageviews30 = daily.filter((d) => d.source === 'GA4').reduce((s, r) => s + r.pageviews, 0);

  // Performance by creative family (top) — recommendations, not verdicts.
  const byFamily = new Map<
    string,
    { impressions: number; saves: number; outboundClicks: number }
  >();
  for (const row of pinRows) {
    const key = row.pin.creative.family;
    const agg = byFamily.get(key) ?? { impressions: 0, saves: 0, outboundClicks: 0 };
    agg.impressions += row.impressions;
    agg.saves += row.saves;
    agg.outboundClicks += row.outboundClicks;
    byFamily.set(key, agg);
  }
  const families = [...byFamily.entries()]
    .map(([family, agg]) => ({
      family,
      ...agg,
      saveRate: agg.impressions > 0 ? (agg.saves / agg.impressions) * 100 : null,
    }))
    .sort((a, b) => (b.saveRate ?? -1) - (a.saveRate ?? -1) || b.impressions - a.impressions);

  const pinterestValue = (value: number) => (pinRows.length ? value.toLocaleString() : '—');
  const totalImpr = pinRows.reduce((s, r) => s + r.impressions, 0);
  const totalSaves = pinRows.reduce((s, r) => s + r.saves, 0);
  const totalOut = pinRows.reduce((s, r) => s + r.outboundClicks, 0);
  const totalEngagements = pinRows.reduce((s, r) => s + r.pinClicks, 0);

  // ---- Pinterest time series (daily totals) -------------------------------
  const byDay = new Map<string, { impressions: number; saves: number; outboundClicks: number }>();
  for (const row of pinRows) {
    const key = row.date.toISOString().slice(0, 10);
    const agg = byDay.get(key) ?? { impressions: 0, saves: 0, outboundClicks: 0 };
    agg.impressions += row.impressions;
    agg.saves += row.saves;
    agg.outboundClicks += row.outboundClicks;
    byDay.set(key, agg);
  }
  const series = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-days);

  // ---- Top pins by impressions ---------------------------------------------
  type PinRow = (typeof pinRows)[number];
  type PinAgg = {
    pin: PinRow['pin'];
    impressions: number;
    saves: number;
    outboundClicks: number;
    engagements: number;
  };
  const perPin = new Map<string, PinAgg>();
  for (const row of pinRows) {
    const agg = perPin.get(row.pin.id) ?? {
      pin: row.pin,
      impressions: 0,
      saves: 0,
      outboundClicks: 0,
      engagements: 0,
    };
    agg.impressions += row.impressions;
    agg.saves += row.saves;
    agg.outboundClicks += row.outboundClicks;
    agg.engagements += row.pinClicks;
    perPin.set(row.pin.id, agg);
  }
  const topPins = [...perPin.values()].sort((a, b) => b.impressions - a.impressions).slice(0, 10);

  // ---- First-party funnel (clearly separated from Pinterest-reported) -----
  const funnelEvents = await db.attributionEvent.findMany({
    where: { day: window },
    select: { event: true, anonId: true },
  });
  const firstParty = (kind: string) =>
    new Set(funnelEvents.filter((e) => e.event === kind).map((e) => e.anonId)).size;
  const funnel = [
    { label: 'Pinterest impressions', value: totalImpr, source: 'Pinterest-reported' },
    { label: 'Pinterest pin clicks', value: totalEngagements, source: 'Pinterest-reported' },
    { label: 'Pinterest outbound clicks', value: totalOut, source: 'Pinterest-reported' },
    { label: 'Attributed landing visitors', value: firstParty('LANDING'), source: 'First-party' },
    { label: 'Article-view visitors', value: firstParty('ARTICLE_VIEW'), source: 'First-party' },
    { label: 'Engaged visitors', value: firstParty('ENGAGED'), source: 'First-party' },
    { label: '75% scroll visitors', value: firstParty('SCROLL_75'), source: 'First-party' },
  ];
  const sourceMax = (source: string) =>
    Math.max(1, ...funnel.filter((f) => f.source === source).map((f) => f.value));

  const demoRevenue = await db.revenueDaily.count({ where: { isDemo: true } });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="admin-pagehead">
            <div>
              <h1>Analytics</h1>
              <p>
                Pinterest performance and first-party article visits. GA4 appears only when
                imported.
              </p>
            </div>
          </div>
          {demoRevenue > 0 ? (
            <p className="text-xs text-warn">
              Demo revenue rows exist ({demoRevenue}) — they are excluded from all real totals and
              marked where shown.
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1 text-xs">
          {[7, 30, 90].map((d) => (
            <Link
              key={d}
              href={`/admin/analytics?days=${d}&dim=${dimension}`}
              className={`rounded-full px-3 py-1 font-semibold shadow-soft ${d === days ? 'bg-brand-strong text-page' : 'bg-surface text-fg'}`}
            >
              {d}d
            </Link>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-1 text-xs">
        {DIMENSIONS.map((d) => (
          <Link
            key={d.key}
            href={`/admin/analytics?days=${days}&dim=${d.key}`}
            className={`rounded-full px-3 py-1 font-semibold shadow-soft ${d.key === dimension ? 'bg-brand-strong text-page' : 'bg-surface text-fg'}`}
          >
            {d.label}
          </Link>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label={`GA4 sessions (${days}d)`}
          value={ga4Available ? sessions30.toLocaleString() : '—'}
          hint={ga4Available ? 'Imported GA4 data' : 'No GA4 data imported'}
        />
        <MetricCard
          label={`GA4 pageviews (${days}d)`}
          value={ga4Available ? pageviews30.toLocaleString() : '—'}
          hint={ga4Available ? 'Imported GA4 data' : 'No GA4 data imported'}
        />
        <MetricCard label={`Impressions (${days}d)`} value={pinterestValue(totalImpr)} />
        <MetricCard
          label="Save rate"
          value={totalImpr > 0 ? `${((totalSaves / totalImpr) * 100).toFixed(2)}%` : 'n/a'}
          hint={`outbound CTR ${totalImpr > 0 ? ((totalOut / totalImpr) * 100).toFixed(2) : '—'}${totalImpr > 0 ? '%' : ''}`}
          tone="good"
        />
      </div>

      <CsvImportPanel />

      <AdminCard title={`Pinterest overview (${days}d — Pinterest-reported)`}>
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-muted">
          <span>
            Connection:{' '}
            <strong className={pinterest.connected ? 'text-fg' : 'text-warn'}>
              {pinterest.connected
                ? `connected${pinterest.identity?.username ? ` as @${pinterest.identity.username}` : ''}`
                : 'not connected'}
            </strong>
          </span>
          {pinterest.scopes?.length ? <span>Scopes: {pinterest.scopes.join(', ')}</span> : null}
          {pinterest.accessTier ? <span>Account type: {pinterest.accessTier}</span> : null}
          <span>
            Requested window:{' '}
            <strong>
              {from} → {to} UTC
            </strong>{' '}
            (inclusive)
          </span>
          <span>
            Last successful sync:{' '}
            <strong>
              {success ? `${success.at.replace('T', ' ').replace('Z', ' UTC')}` : 'never'}
            </strong>
          </span>
          <span>
            Newest Pinterest READY date:{' '}
            <strong>{coverage?.newestReadyDate ?? 'not recorded — sync to check'}</strong>
          </span>
          {coverage ? (
            <>
              <span>
                Published Pins:{' '}
                <strong>
                  {coverage.matchedPins} matched / {coverage.unmatchedPins} unmatched
                </strong>
              </span>
              <span>{coverage.unmatchedRemotePins} remote Pins are not mapped locally</span>
              <span>
                Last successful request: {coverage.from} → {coverage.to} UTC
              </span>
              <span>
                {coverage.fetchedPinDays} fetched Pin-days · {coverage.readyPinDays} READY ·{' '}
                {coverage.parsedPinDays} complete · {coverage.upsertedPinDays} upserted ·{' '}
                {coverage.unchangedPinDays} unchanged
              </span>
              {coverage.newestCompleteDate !== coverage.newestReadyDate ? (
                <span>Newest complete metrics: {coverage.newestCompleteDate ?? 'unavailable'}</span>
              ) : null}
            </>
          ) : null}
          {pinterest.lastSync?.status !== 'synced' && pinterest.lastSync ? (
            <span>
              Last attempt: {pinterest.lastSync.at} — {pinterest.lastSync.status}:{' '}
              {pinterest.lastSync.reason?.slice(0, 140)}
            </span>
          ) : null}
        </div>
        {coverage ? (
          <div
            className="mb-3 rounded-lg border border-line-soft bg-surface-alt p-3 text-xs text-fg-muted"
            aria-label="Pinterest data availability"
          >
            <p>
              Totals include stored available Pin-days. A successful request does not mean Pinterest
              has finished recent days. Pending or missing metrics are unavailable, not zero.
            </p>
            {unavailable.map((d) => (
              <p key={d.date} className="mt-1">
                <strong>{d.date}</strong>:{' '}
                {Object.entries(d.statuses)
                  .map(([status, count]) => `${status}: ${count} Pins`)
                  .join(' · ')}
                {d.missingMetricPins
                  ? ` · ${d.missingMetricPins} READY Pins missing requested metrics`
                  : ''}
                {d.missingPins ? ` · ${d.missingPins} Pins not returned` : ''}
                {' · '}
                {d.availablePins}/{coverage.pinsRequested} Pins have complete READY metrics
              </p>
            ))}
            {availability.length < days ? (
              <p className="mt-1">
                {days - availability.length} viewed day(s) were outside the last successful request;
                current API availability is not recorded for them.
              </p>
            ) : null}
          </div>
        ) : (
          <p className="mb-3 text-xs text-fg-muted">
            API availability was not recorded by the previous sync. Sync this window to check
            recent-day status.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <MetricCard label="Impressions" value={pinterestValue(totalImpr)} />
          <MetricCard label="Saves" value={pinterestValue(totalSaves)} />
          <MetricCard label="Outbound clicks" value={pinterestValue(totalOut)} />
          <MetricCard label="Pin clicks" value={pinterestValue(totalEngagements)} />
          <MetricCard
            label="Save rate"
            value={totalImpr > 0 ? `${((totalSaves / totalImpr) * 100).toFixed(2)}%` : '—'}
          />
          <MetricCard
            label="Outbound CTR"
            value={totalImpr > 0 ? `${((totalOut / totalImpr) * 100).toFixed(2)}%` : '—'}
          />
        </div>
      </AdminCard>

      <AdminCard title={`Pinterest time series (${days}d — impressions / saves / outbound clicks)`}>
        {series.length === 0 ? (
          <EmptyRow colSpan={1}>
            No Pinterest daily data in range — sync above or import a CSV.
          </EmptyRow>
        ) : (
          <div className="space-y-2">
            {(
              [
                ['Impressions', 'impressions', '#2E5E42'],
                ['Saves', 'saves', '#5B8A72'],
                ['Outbound clicks', 'outboundClicks', '#B08968'],
              ] as const
            ).map(([label, key, color]) => {
              const max = Math.max(1, ...series.map(([, v]) => v[key]));
              return (
                <div key={key} className="flex items-center gap-3">
                  <span className="w-28 shrink-0 text-xs font-semibold text-fg-muted">{label}</span>
                  <div className="flex h-12 flex-1 items-end gap-[2px]">
                    {series.map(([date, v]) => (
                      <div
                        key={date}
                        title={`${date}: ${v[key].toLocaleString()}`}
                        className="min-w-[3px] flex-1 rounded-t"
                        style={{
                          height: `${Math.max(3, (v[key] / max) * 100)}%`,
                          background: color,
                          opacity: v[key] > 0 ? 1 : 0.25,
                        }}
                      />
                    ))}
                  </div>
                  <span className="w-20 shrink-0 text-right text-xs text-fg">
                    {series.reduce((sum, [, v]) => sum + v[key], 0).toLocaleString()}
                  </span>
                </div>
              );
            })}
            <p className="text-[11px] text-fg-muted">
              {series.length} stored day(s) · {series[0]?.[0]} → {series[series.length - 1]?.[0]}
            </p>
          </div>
        )}
      </AdminCard>

      <AdminCard title={`Top Pins (${days}d — Pinterest-reported)`}>
        {topPins.length === 0 ? (
          <EmptyRow colSpan={8}>
            No per-pin Pinterest data in range — sync or import first.
          </EmptyRow>
        ) : (
          <div className="overflow-x-auto">
            <div className="overflow-x-auto">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Pin</th>
                    <th>Article</th>
                    <th>Creative</th>
                    <th>Family · layout</th>
                    <th>Board</th>
                    <th className="py-2 text-right">Published</th>
                    <th className="py-2 text-right">Impr.</th>
                    <th className="py-2 text-right">Saves</th>
                    <th className="py-2 text-right">Outbound</th>
                    <th className="py-2 text-right">Save rate</th>
                    <th className="py-2 text-right">Outbound CTR</th>
                  </tr>
                </thead>
                <tbody>
                  {topPins.map(({ pin, impressions, saves, outboundClicks }) => (
                    <tr key={pin.id} className="border-b border-line/60 last:border-0">
                      <td className="py-2 pr-3">
                        {pin.creative?.id ? (
                          <img
                            src={`/api/creatives/${pin.creative.id}/png`}
                            alt={pin.creative.headline}
                            width={64}
                            height={96}
                            className="rounded border border-line-soft"
                            loading="lazy"
                          />
                        ) : (
                          <span className="text-fg-muted">—</span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-xs text-fg">
                        {pin.creative?.article?.title ?? '—'}
                      </td>
                      <td className="py-2 pr-3 text-xs font-medium text-fg">
                        {pin.creative?.headline ?? pin.title}
                      </td>
                      <td className="py-2 pr-3 text-xs text-fg-muted">
                        {pin.creative?.family ?? '—'}
                        {pin.creative?.layout
                          ? ` · ${pin.creative.layout.replace(/-object$/, '')}`
                          : ''}
                      </td>
                      <td className="py-2 pr-3 text-xs text-fg-muted">{pin.board?.slug ?? '—'}</td>
                      <td className="py-2 text-right text-xs text-fg-muted">
                        {pin.publishedAt ? new Date(pin.publishedAt).toLocaleDateString() : '—'}
                      </td>
                      <td className="py-2 text-right">{impressions.toLocaleString()}</td>
                      <td className="py-2 text-right">{saves.toLocaleString()}</td>
                      <td className="py-2 text-right">{outboundClicks.toLocaleString()}</td>
                      <td className="py-2 text-right font-semibold text-brand-strong">
                        {impressions > 0 ? `${((saves / impressions) * 100).toFixed(2)}%` : '—'}
                      </td>
                      <td className="py-2 text-right text-xs text-fg-muted">
                        {impressions > 0
                          ? `${((outboundClicks / impressions) * 100).toFixed(2)}%`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </AdminCard>

      <AdminCard title={`Funnel: Pinterest → website (${days}d)`}>
        <p className="mb-3 text-xs text-fg-muted">
          Unique first-party visitors by cookie, not reconstructed sessions; a visitor may return on
          multiple days. Missing creative identities stay unattributed. Bars scale within each
          source. Two clearly separated sources: Pinterest-reported metrics come from the Pinterest
          API/CSV (their denominator is Pinterest impressions). On-site steps are BudgetTrellis
          first-party attribution events (anonymous <code>bt_anon</code> cookie, Pinterest-tagged
          landings only). Rates across the boundary are not computed — the join is directional, not
          exact.
        </p>
        <div className="space-y-1.5">
          {funnel.map((step) => (
            <div key={step.label} className="flex items-center gap-3">
              <span
                className={`w-40 shrink-0 text-xs sm:w-56 font-semibold ${step.source === 'First-party' ? 'text-brand-strong' : 'text-fg'}`}
              >
                {step.label}
                <span className="ml-1 font-normal text-fg-muted">({step.source})</span>
              </span>
              <div className="h-6 flex-1 rounded bg-surface">
                <div
                  className={`h-6 rounded ${step.source === 'First-party' ? 'bg-brand' : 'bg-brand-soft'}`}
                  style={{ width: `${Math.max(1, (step.value / sourceMax(step.source)) * 100)}%` }}
                />
              </div>
              <span className="w-16 shrink-0 text-right text-xs font-bold text-fg">
                {step.value.toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </AdminCard>

      <AdminCard
        title={`Business metrics by ${DIMENSIONS.find((d) => d.key === dimension)?.label} (${days}d)`}
      >
        <p className="mb-3 text-xs text-fg-muted">{report.methodology}</p>
        <div className="overflow-x-auto">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Key</th>
                <th className="text-right">Impr.</th>
                <th className="text-right">Saves</th>
                <th className="text-right">Outbound</th>
                <th className="text-right">Outbound CTR</th>
                <th className="text-right">Landing visitors</th>
                <th className="text-right">Engaged visitors</th>
                <th className="text-right">Attributed views</th>
                <th className="py-2 text-right">Est. revenue</th>
              </tr>
            </thead>
            <tbody>
              {report.rows.length === 0 ? (
                <EmptyRow colSpan={9}>
                  No Pinterest analytics in range — import a CSV above. Estimated revenue needs
                  attribution events (first landing from a Pin).
                </EmptyRow>
              ) : (
                report.rows.slice(0, 20).map((row) => (
                  <tr key={row.key} className="border-b border-line/60 last:border-0">
                    <td className="py-2 pr-3 font-medium text-fg">
                      {row.key}
                      {row.sample === 'INSUFFICIENT_DATA' ? (
                        <span className="ml-2 rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-bold text-warn">
                          INSUFFICIENT_DATA
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2 pr-3 text-right">{row.impressions.toLocaleString()}</td>
                    <td className="py-2 pr-3 text-right">{row.saves.toLocaleString()}</td>
                    <td className="py-2 pr-3 text-right">{row.outboundClicks.toLocaleString()}</td>
                    <td className="py-2 pr-3 text-right font-semibold text-brand-strong">
                      {row.sample === 'OK' && row.impressions > 0
                        ? `${((row.outboundClicks / row.impressions) * 100).toFixed(2)}%`
                        : '—'}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {row.attributedSessions.toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 text-right">{row.engagedSessions.toLocaleString()}</td>
                    <td className="py-2 pr-3 text-right">
                      {row.monetizedPageviews.toLocaleString()}
                    </td>
                    <td className="py-2 text-right font-semibold text-fg">
                      {report.revenueAvailable
                        ? `≈${formatUsdCents(row.estimatedRevenueCents)}`
                        : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-fg-muted">
          {report.revenueAvailable ? (
            <>
              Actual provider revenue in range:{' '}
              <strong>{formatUsdCents(report.totals.actualRevenueCents)}</strong> · estimated
              attributed: ≈{formatUsdCents(report.totals.estimatedRevenueCents)}.
            </>
          ) : (
            'No provider revenue in range; revenue estimates are unavailable.'
          )}{' '}
          {report.unmatchedAttributionEvents > 0
            ? `${report.unmatchedAttributionEvents} first-party event(s) cannot be assigned to this dimension; no identity was guessed.`
            : ''}
        </p>
      </AdminCard>

      <AdminCard title="Learning summaries (90d — fixed rules, you decide)">
        <p className="mb-3 text-xs text-fg-muted">
          Plain rates with sample gates: under 100 impressions rates read INSUFFICIENT_DATA; under
          500 impressions nothing is called a winner.
        </p>
        <div className="max-h-64 overflow-y-auto">
          <div className="overflow-x-auto">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Dimension</th>
                  <th>Key</th>
                  <th className="text-right">Impr.</th>
                  <th className="text-right">Save rate</th>
                  <th className="text-right">Outbound CTR</th>
                  <th>Verdict</th>
                </tr>
              </thead>
              <tbody>
                {learning.length === 0 ? (
                  <EmptyRow colSpan={6}>No data yet.</EmptyRow>
                ) : (
                  learning.slice(0, 15).map((l) => (
                    <tr
                      key={`${l.dimension}-${l.key}`}
                      className="border-b border-line/60 last:border-0"
                    >
                      <td className="py-2 pr-3 text-fg-muted">{l.dimension}</td>
                      <td className="py-2 pr-3 font-medium text-fg">{l.key}</td>
                      <td className="py-2 pr-3 text-right">{l.impressions.toLocaleString()}</td>
                      <td className="py-2 pr-3 text-right">
                        {l.saveRate != null ? `${(l.saveRate * 100).toFixed(2)}%` : '—'}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {l.outboundCtr != null ? `${(l.outboundCtr * 100).toFixed(2)}%` : '—'}
                      </td>
                      <td
                        className={`py-2 text-xs font-bold ${l.verdict === 'WINNER_CANDIDATE' ? 'text-brand-strong' : l.verdict === 'INSUFFICIENT_DATA' ? 'text-warn' : 'text-fg-muted'}`}
                      >
                        {l.verdict}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </AdminCard>

      <AdminCard title="Pinterest analytics source">
        <PinterestSyncButton days={days} apiConfigured={pinterest.connected} />
      </AdminCard>

      <AdminCard title="Performance by creative family">
        <div className="overflow-x-auto">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Family</th>
                <th className="text-right">Impressions</th>
                <th className="text-right">Saves</th>
                <th className="text-right">Save rate</th>
                <th className="py-2 text-right">Outbound</th>
              </tr>
            </thead>
            <tbody>
              {families.length === 0 ? (
                <EmptyRow colSpan={5}>
                  No pin analytics yet — import a Pinterest CSV above.
                </EmptyRow>
              ) : (
                families.map((f) => (
                  <tr key={f.family} className="border-b border-line/60 last:border-0">
                    <td className="py-2 pr-3 font-medium text-fg">{f.family}</td>
                    <td className="py-2 pr-3 text-right">{f.impressions.toLocaleString()}</td>
                    <td className="py-2 pr-3 text-right">{f.saves.toLocaleString()}</td>
                    <td className="py-2 pr-3 text-right font-semibold text-brand-strong">
                      {f.saveRate === null ? '—' : `${f.saveRate.toFixed(2)}%`}
                    </td>
                    <td className="py-2 text-right text-fg-muted">
                      {f.outboundClicks.toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </AdminCard>

      <AdminCard title="Import history">
        <div className="overflow-x-auto">
          <table className="admin-table">
            <thead>
              <tr>
                <th>File</th>
                <th>Source</th>
                <th className="text-right">Imported</th>
                <th className="text-right">Skipped</th>
                <th className="py-2 text-right">When</th>
              </tr>
            </thead>
            <tbody>
              {imports.length === 0 ? (
                <EmptyRow colSpan={5}>No imports yet.</EmptyRow>
              ) : (
                imports.map((imp) => (
                  <tr key={imp.id} className="border-b border-line/60 last:border-0">
                    <td className="py-2 pr-3 text-fg">{imp.filename}</td>
                    <td className="py-2 pr-3 text-fg-muted">{imp.source}</td>
                    <td className="py-2 pr-3 text-right">{imp.rowsImported}</td>
                    <td className="py-2 pr-3 text-right">{imp.rowsSkipped}</td>
                    <td className="py-2 text-right text-xs text-fg-muted">
                      {new Date(imp.createdAt).toLocaleString()}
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
