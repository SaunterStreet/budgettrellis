import { CreativeAiSettings } from '@/components/admin/CreativeAiSettings';
import { getV4PolicySafe } from '@budgettrellis/services';
import { getDb } from '@budgettrellis/database';
import {
  listProviderConfigs,
  getRouting,
  getAiSettings,
  circuitStates,
  PROVIDER_IDS,
  runwayStatus,
  checkTextBudgets,
} from '@budgettrellis/services';
import { adsConfig } from '@/components/public/AdSlot';
import {
  ProviderCard,
  RoutingRow,
  BudgetsForm,
  RunwayCard,
} from '@/components/admin/AiControlPlane';
import {
  MonetizationProvidersForm,
  AnalyticsIntegrationsForm,
} from '@/components/admin/MonetizationProvidersForm';
import { analyticsIntegrations } from '@/components/public/AnalyticsIntegrations';
import { project } from '@budgettrellis/config';
import { AdminCard } from '@/components/admin/ui';
import { PinterestSettingsCard } from '@/components/admin/PinterestConnection';
import { PhotoPolicyCard } from '@/components/admin/PhotoPolicyCard';
import { PalettePolicyToggle } from '@/components/admin/PalettePolicyToggle';
import { photoPolicy, studioMediaLabel, palettePolicy } from '@budgettrellis/services';
import { PALETTE_IDS } from '@budgettrellis/creative-engine';
import {
  pinterestConnectionState,
  MONETAG_ZONE_RE,
  MONETAG_FORMATS,
  normalizeAdsConfig,
} from '@budgettrellis/services';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const db = getDb();
  const { policy: v4Policy, error: v4PolicyError } = await getV4PolicySafe();
  const [providers, routing, aiSettings, circuits, runway, budgets, ads, integrations] =
    await Promise.all([
      listProviderConfigs(),
      getRouting(),
      getAiSettings(),
      circuitStates(),
      runwayStatus(),
      checkTextBudgets(),
      adsConfig(),
      analyticsIntegrations(),
    ]);
  const providerShape = {
    coinzilla: ads.providers.coinzilla ?? { status: 'DISABLED', placements: {} },
    adsterra: ads.providers.adsterra ?? { status: 'DISABLED', placements: {} },
    adsense: ads.providers.adsense ?? {
      status: ads.enabled ? 'ACTIVE' : 'DISABLED',
      clientId: ads.adsense?.clientId ?? '',
      slots: ads.adsense?.slots ?? {},
    },
    monetag: ads.providers.monetag ?? { status: 'DISABLED', zoneId: '', formats: {} },
  };
  const boards = await db.board.findMany({
    where: { project: { key: project.key } },
    orderBy: { name: 'asc' },
  });
  const categories = await db.category.findMany({
    where: { project: { key: project.key } },
    orderBy: { name: 'asc' },
  });
  const pinterestConnection = await pinterestConnectionState();
  const [photo, runwayInfo, palPolicy] = await Promise.all([
    photoPolicy(),
    runwayStatus().catch(() => null),
    palettePolicy(),
  ]);

  const planner = project.planner;

  return (
    <div className="space-y-6">
      <div className="admin-pagehead">
        <div>
          <h1>Settings</h1>
          <p>
            Generation, mixed media, providers, analytics, monetization and integrations. Changes
            apply immediately after save.
          </p>
        </div>
      </div>

      {v4PolicyError ? (
        <div
          className="rounded-lg border border-danger-warm bg-danger-warm/10 p-4 text-sm text-danger-warm"
          role="alert"
        >
          <b>Creative AI settings error.</b> {v4PolicyError} — fix the values below and save again;
          nothing was reset.
        </div>
      ) : null}
      <p className="admin-section-title">Creative AI</p>
      {v4Policy ? (
        <AdminCard title="Creative AI">
          <CreativeAiSettings policy={v4Policy} />
        </AdminCard>
      ) : null}

      <p className="admin-section-title">Mixed media · PHOTO / Runway</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <PhotoPolicyCard policy={photo} />
        <AdminCard title="Media mode (Studio)">
          <p className="text-sm text-fg" data-testid="media-mode-label">
            {studioMediaLabel(
              photo,
              runwayInfo?.model ?? 'muse_image',
              ((runwayInfo?.model ?? 'muse_image') === 'muse_image' ? 1 : 2) * 0.01,
            )}
          </p>
          <p className="admin-help">
            Photo hero and photo split layouts are reviewed for production. Photo overlay is still
            awaiting visual approval and is excluded from generation.
          </p>
          <dl className="mt-3 space-y-1.5 text-sm">
            <Row
              k="Runway provider"
              v={
                runwayInfo
                  ? `${runwayInfo.configured ? 'configured' : 'not configured'} · ${runwayInfo.enabled ? 'enabled' : 'disabled'}`
                  : 'status unavailable'
              }
            />
            <Row k="Runway model" v={runwayInfo?.model ?? '—'} />
            <Row
              k="Est. cost / image"
              v={`$${(((runwayInfo?.model ?? 'muse_image') === 'muse_image' ? 1 : 2) * 0.01).toFixed(2)} (list)`}
            />
          </dl>
        </AdminCard>
      </div>

      <AdminCard
        title="Palettes (curated library)"
        action={<PalettePolicyToggle enabled={palPolicy.enabled} />}
      >
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <span>
            System:{' '}
            <b className={palPolicy.enabled ? 'text-brand-strong' : 'text-fg-muted'}>
              {palPolicy.enabled ? 'enabled' : 'disabled (all new creatives use sage)'}
            </b>
          </span>
          <span>
            Machine-valid palettes: <b>{PALETTE_IDS.length}</b>
          </span>
          <span>
            Operator-certified pool: <b>{palPolicy.certifiedPool.length}</b>
          </span>
          <span>
            Production pool:{' '}
            <b>
              {palPolicy.enabled ? palPolicy.certifiedPool.join(', ') : 'sage (legacy default)'}
            </b>
          </span>
        </div>
        <p className="admin-help">
          Palettes pass automated contrast checks before review. Review their contact sheet before
          adding them to the production palette pool.
        </p>
      </AdminCard>

      <p className="admin-section-title">Site · Planner</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <AdminCard title="Site">
          <dl className="space-y-1.5 text-sm">
            <Row k="Brand" v={project.brandName} />
            <Row k="Domain" v={project.domain} />
            <Row k="Tagline" v={project.tagline} />
            <Row k="Locale" v={project.locale} />
            <Row k="Timezone" v={project.timezone} />
            <Row k="Site URL" v={process.env['NEXT_PUBLIC_SITE_URL'] ?? '(not set)'} />
            <Row
              k="GA4"
              v={
                process.env['NEXT_PUBLIC_GA_ID'] ? 'configured' : 'not configured (no script loads)'
              }
            />
          </dl>
        </AdminCard>

        <AdminCard title="Production planner">
          <dl className="space-y-1.5 text-sm">
            <Row k="Daily pin target" v={String(planner.dailyPinTarget)} />
            <Row k="Articles per week" v={String(planner.articlesPerWeek)} />
            <Row k="Experimental share" v={`${planner.experimentalCreativeShare * 100}%`} />
            <Row k="Established share" v={`${planner.establishedCreativeShare * 100}%`} />
            <Row k="Max pins / article / day" v={String(planner.maxPinsPerArticlePerDay)} />
            <Row k="Max pins / family / day" v={String(planner.maxPinsPerFamilyPerDay)} />
            <Row
              k="Schedule window"
              v={`${planner.scheduleStartHour}:00–${planner.scheduleEndHour}:00 ${planner.timezone}`}
            />
          </dl>
        </AdminCard>

        <p className="admin-section-title">Providers · Routing · Budgets</p>
        <div className="xl:col-span-2 space-y-4">
          <AdminCard title="AI Control Plane — Providers">
            <p className="mb-4 text-sm text-fg-muted">
              Keys are encrypted (AES-256-GCM) server-side and never return to the browser. Text
              spend today: ${budgets.spentTodayUsd.toFixed(4)} · this month: $
              {budgets.spentMonthUsd.toFixed(4)}.
            </p>
            <div className="grid gap-4 md:grid-cols-3">
              {providers.map((p) => (
                <ProviderCard
                  key={p.provider}
                  provider={p.provider}
                  configured={p.configured}
                  source={p.source}
                  model={p.model}
                  enabled={p.enabled}
                  keyHint={p.keyHint}
                />
              ))}
            </div>
            <div className="mt-4">
              <RunwayCard
                configured={runway.configured}
                source={runway.source}
                enabled={runway.enabled}
                model={runway.model}
                balance={runway.balance}
              />
            </div>
          </AdminCard>

          <AdminCard title="Task Routing">
            <p className="mb-2 text-xs text-fg-muted">
              Primary → fallback 1 → fallback 2. Fallback fires only on transient provider failures
              (capacity, timeout, 5xx); validation and auth errors never silently reroute.
            </p>
            {routing.map((r) => (
              <RoutingRow
                key={r.task}
                task={r.task}
                model={r.model}
                primary={r.primary}
                fallbacks={r.fallbacks}
                providers={[...PROVIDER_IDS]}
              />
            ))}
          </AdminCard>

          <AdminCard title="Budgets & Image Policy">
            <BudgetsForm
              dailyTextBudgetUsd={aiSettings.dailyTextBudgetUsd}
              monthlyTextBudgetUsd={aiSettings.monthlyTextBudgetUsd}
              perTaskMaxUsd={aiSettings.perTaskMaxUsd}
              imageDailyLimit={aiSettings.imageDailyLimit}
              imageMonthlyBudgetUsd={aiSettings.imageMonthlyBudgetUsd}
              aiAssistedPercent={aiSettings.aiAssistedPercent}
            />
            <p className="mt-3 text-xs text-fg-muted">
              Budgets are enforced server-side before every generation; image budget exhaustion
              falls back to code-rendered creatives, never stopping the pipeline.
            </p>
          </AdminCard>

          <AdminCard title="Provider Health (Circuits)">
            {circuits.length === 0 ? (
              <p className="text-sm text-fg-muted">
                No failures recorded. Circuits open automatically after repeated transient failures
                and half-open after 10 minutes.
              </p>
            ) : (
              <table className="admin-table">
                <thead>
                  <tr className="border-b border-line-soft text-left text-xs uppercase text-fg-muted">
                    <th className="py-1 pr-3">Provider</th>
                    <th className="py-1 pr-3">Model</th>
                    <th className="py-1 pr-3">Circuit</th>
                    <th className="py-1 pr-3">Consecutive fails</th>
                    <th className="py-1 pr-3">Last success</th>
                    <th className="py-1">Last failure</th>
                  </tr>
                </thead>
                <tbody>
                  {circuits.map((c) => (
                    <tr key={`${c.provider}-${c.model}`} className="border-b border-line/50">
                      <td className="py-1.5 pr-3 font-medium">{c.provider}</td>
                      <td className="py-1.5 pr-3 text-fg-muted">{c.model}</td>
                      <td className="py-1.5 pr-3 font-semibold">
                        {c.state}
                        {c.effective.state !== c.state ? ` (acting ${c.effective.state})` : ''}
                      </td>
                      <td className="py-1.5 pr-3">{c.consecutiveFailures}</td>
                      <td className="py-1.5 pr-3 text-fg-muted">
                        {c.lastSuccessAt
                          ? new Date(c.lastSuccessAt).toISOString().slice(0, 16).replace('T', ' ')
                          : '—'}
                      </td>
                      <td className="py-1.5 text-fg-muted" title={c.lastFailureReason ?? ''}>
                        {c.lastFailureAt
                          ? new Date(c.lastFailureAt).toISOString().slice(0, 16).replace('T', ' ')
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </AdminCard>
        </div>

        <div className="xl:col-span-2 space-y-6">
          <AdminCard title="Monetization providers">
            <MonetizationProvidersForm providers={providerShape} />
          </AdminCard>
          <AdminCard title="Analytics integrations (GA4 · Pinterest Tag)">
            <AnalyticsIntegrationsForm
              ga4MeasurementId={integrations.ga4?.measurementId ?? ''}
              tagEnabled={integrations.pinterestTag?.enabled === true}
              tagId={integrations.pinterestTag?.tagId ?? ''}
            />
          </AdminCard>
        </div>

        <p className="admin-section-title">Integrations · Pinterest</p>
        <div className="xl:col-span-2 grid gap-4 md:grid-cols-2">
          <PinterestSettingsCard connection={pinterestConnection} />
          <AdminCard title="Pinterest status">
            <dl className="space-y-1.5 text-sm">
              <Row
                k="Analytics source"
                v={
                  pinterestConnection.connected
                    ? 'official API v5 (when pins carry external ids) + CSV import'
                    : 'CSV import (no token)'
                }
              />
              <Row
                k="Publishing"
                v="operator-triggered official API + manual kit; nothing auto-publishes"
              />
              <Row
                k="Monetag formats"
                v={MONETAG_FORMATS.join(', ') + ' (OnClick/Push intentionally not implemented)'}
              />
              <Row k="Monetag zone pattern" v={MONETAG_ZONE_RE.source} />
              <Row k="Active ads provider" v={normalizeAdsConfig(ads).provider} />
            </dl>
          </AdminCard>
        </div>

        <p className="admin-section-title">Analytics · Taxonomy</p>
        <AdminCard title="Taxonomy">
          <p className="mb-2 text-xs font-bold tracking-wider text-fg-muted uppercase">
            Categories ({categories.length})
          </p>
          <p className="text-sm text-fg">{categories.map((c) => c.name).join(', ')}</p>
          <p className="mt-4 mb-2 text-xs font-bold tracking-wider text-fg-muted uppercase">
            Boards ({boards.length})
          </p>
          <ul className="space-y-1 text-sm text-fg">
            {boards.map((b) => (
              <li key={b.id}>
                {b.name}
                {b.url ? ` · ${b.url}` : ''}
              </li>
            ))}
          </ul>
        </AdminCard>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
      <dt className="text-fg-muted">{k}</dt>
      <dd className="min-w-0 break-words font-medium text-fg sm:text-right">{v}</dd>
    </div>
  );
}
