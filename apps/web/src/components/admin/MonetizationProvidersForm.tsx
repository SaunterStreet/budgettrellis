'use client';

import { useActionState } from 'react';
import {
  saveAnalyticsIntegrationsAction,
  saveMonetizationProvidersAction,
} from '@/app/actions/monetization';

/**
 * Business loop Parts 6-9 admin forms: multi-provider monetization
 * (Coinzilla preferred / Adsterra fallback / AdSense) with explicit status
 * lifecycle, and measurement integrations (GA4, Pinterest Tag). Public ids
 * only — no secrets ever round-trip to the browser.
 */

const STATUSES = [
  'DISABLED',
  'CONFIGURED',
  'PENDING_APPROVAL',
  'ACTIVE',
  'PAUSED',
  'REJECTED',
] as const;
const PLACEMENTS = [
  { key: 'ARTICLE_AFTER_INTRO', label: 'After intro' },
  { key: 'ARTICLE_MID_CONTENT', label: 'Mid content' },
  { key: 'ARTICLE_BOTTOM', label: 'Bottom' },
  { key: 'SIDEBAR_DESKTOP', label: 'Sidebar (desktop)' },
] as const;

type ProviderShape = {
  coinzilla: { status: string; placements: Record<string, string> };
  adsterra: {
    status: string;
    placements: Record<string, { key: string; width: number; height: number }>;
  };
  adsense: { status: string; clientId: string; slots: Record<string, string> };
  monetag?: {
    status: string;
    zoneId: string;
    formats?: { vignette?: boolean; inPagePush?: boolean };
    verificationToken?: string;
    tagUrl?: string;
    cspOrigins?: string[];
  };
};

export function MonetizationProvidersForm({ providers }: { providers: ProviderShape }) {
  const [state, action, pending] = useActionState(
    async (_p: { message?: string; error?: string } | undefined, fd: FormData) =>
      saveMonetizationProvidersAction(fd),
    undefined,
  );
  const statusSelect = (name: string, value: string) => (
    <select name={name} defaultValue={value} className="admin-input text-xs">
      {STATUSES.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );
  return (
    <form action={action} className="space-y-4">
      <p className="text-xs text-fg-muted">
        Ads render ONLY when a provider is ACTIVE with valid typed ids. Coinzilla is the preferred
        finance-focused candidate — apply, configure zones, then flip to ACTIVE. Never more than one
        ACTIVE display provider.
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-2 rounded-lg border border-line-soft p-3">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-sm">Coinzilla</strong>
            {statusSelect('coinzillaStatus', providers.coinzilla.status)}
          </div>
          {PLACEMENTS.map((p) => (
            <label key={p.key} className="flex items-center justify-between gap-2 text-xs">
              <span className="text-fg-muted">{p.label}</span>
              <input
                name={`coinzilla_${p.key}`}
                defaultValue={providers.coinzilla.placements?.[p.key] ?? ''}
                placeholder="zone id (digits)"
                className="admin-input w-32"
              />
            </label>
          ))}
        </div>
        <div className="space-y-2 rounded-lg border border-line-soft p-3">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-sm">Adsterra</strong>
            {statusSelect('adsterraStatus', providers.adsterra.status)}
          </div>
          {PLACEMENTS.map((p) => (
            <label key={p.key} className="flex items-center justify-between gap-2 text-xs">
              <span className="text-fg-muted">{p.label}</span>
              <input
                name={`adsterra_${p.key}`}
                defaultValue={providers.adsterra.placements?.[p.key]?.key ?? ''}
                placeholder="banner key (hex)"
                className="admin-input w-32"
              />
            </label>
          ))}
        </div>
        <div className="space-y-2 rounded-lg border border-line-soft p-3">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-sm">AdSense</strong>
            {statusSelect('adsenseStatus', providers.adsense.status)}
          </div>
          <label className="flex items-center justify-between gap-2 text-xs">
            <span className="text-fg-muted">Client</span>
            <input
              name="adsenseClient"
              defaultValue={providers.adsense.clientId}
              placeholder="ca-pub-…"
              className="admin-input w-40"
            />
          </label>
          {PLACEMENTS.map((p) => (
            <label key={p.key} className="flex items-center justify-between gap-2 text-xs">
              <span className="text-fg-muted">{p.label}</span>
              <input
                name={`adsense_${p.key}`}
                defaultValue={providers.adsense.slots?.[p.key] ?? ''}
                placeholder="slot id"
                className="admin-input w-32"
              />
            </label>
          ))}
        </div>
      </div>
      <div className="space-y-2 rounded-lg border border-line-soft p-3">
        <div className="flex items-center justify-between gap-2">
          <strong className="text-sm">Monetag</strong>
          {statusSelect('monetagStatus', providers.monetag?.status ?? 'DISABLED')}
        </div>
        <label className="flex items-center justify-between gap-2 text-xs">
          <span className="text-fg-muted">
            Zone id (Vignette or In-Page Push zone from the Monetag dashboard)
          </span>
          <input
            name="monetagZone"
            defaultValue={providers.monetag?.zoneId ?? ''}
            placeholder="digits only"
            className="admin-input w-32"
          />
        </label>
        <label className="flex items-center justify-between gap-2 text-xs">
          <span className="text-fg-muted">
            Tag URL (per-zone host from the dashboard tag, e.g. https://nap5k.com/tag.min.js)
          </span>
          <input
            name="monetagTagUrl"
            defaultValue={providers.monetag?.tagUrl ?? ''}
            placeholder="https://…/tag.min.js"
            className="admin-input w-64 font-mono"
          />
        </label>
        <label className="flex items-center justify-between gap-2 text-xs">
          <span className="text-fg-muted">
            CSP origins (space/comma-separated https:// origins observed in the browser network tab)
          </span>
          <input
            name="monetagCspOrigins"
            defaultValue={(providers.monetag?.cspOrigins ?? []).join(' ')}
            placeholder="https://my.rtmark.net https://jhnwr.com"
            className="admin-input w-64 font-mono"
          />
        </label>
        <label className="flex items-center justify-between gap-2 text-xs">
          <span className="text-fg-muted">
            Site verification token (renders as public meta name="monetag"; works while the provider
            is any status)
          </span>
          <input
            name="monetagVerification"
            defaultValue={providers.monetag?.verificationToken ?? ''}
            placeholder="hex token"
            className="admin-input w-64 font-mono"
          />
        </label>
        <div className="flex flex-wrap gap-4 text-xs">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="monetagVignette"
              defaultChecked={providers.monetag?.formats?.vignette ?? false}
              id="mt-vignette"
            />
            <label htmlFor="mt-vignette">Vignette</label>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="monetagInPagePush"
              defaultChecked={providers.monetag?.formats?.inPagePush ?? false}
              id="mt-ipp"
            />
            <label htmlFor="mt-ipp">In-Page Push</label>
          </label>
          <span className="text-fg-muted">
            OnClick and classic Push are intentionally not offered.
          </span>
        </div>
        <p className="text-xs text-fg-muted">
          One site-level smart tag (fpyf8.com) with CSP limited to that origin. No in-content layout
          boxes — zero layout shift on articles.
        </p>
      </div>
      <button type="submit" disabled={pending} className="admin-btn-primary">
        {pending ? 'Saving…' : 'Save providers'}
      </button>
      {state?.message ? (
        <p className="text-xs font-medium text-brand-strong">{state.message}</p>
      ) : null}
      {state?.error ? <p className="text-xs font-medium text-danger-warm">{state.error}</p> : null}
    </form>
  );
}

export function AnalyticsIntegrationsForm({
  ga4MeasurementId,
  tagEnabled,
  tagId,
}: {
  ga4MeasurementId: string;
  tagEnabled: boolean;
  tagId: string;
}) {
  const [state, action, pending] = useActionState(
    async (_p: { message?: string; error?: string } | undefined, fd: FormData) =>
      saveAnalyticsIntegrationsAction(fd),
    undefined,
  );
  return (
    <form action={action} className="space-y-3">
      <p className="text-xs text-fg-muted">
        GA4 runs as the parallel/comparison source (UTMs flow naturally). Pinterest Tag fires
        PageVisit only — no ecommerce events. Both load solely when configured and can never break
        article rendering.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs">
          <span className="font-semibold text-fg">GA4 measurement id</span>
          <input
            name="ga4MeasurementId"
            defaultValue={ga4MeasurementId}
            placeholder="G-XXXXXXXXXX (blank = env/off)"
            className="w-full rounded border border-line-soft px-2 py-1"
          />
        </label>
        <div className="space-y-1 text-xs">
          <span className="font-semibold text-fg">Pinterest Tag</span>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              name="pinterestTagEnabled"
              defaultChecked={tagEnabled}
              id="tag-enabled"
            />
            <label htmlFor="tag-enabled">enabled</label>
            <input
              name="pinterestTagId"
              defaultValue={tagId}
              placeholder="numeric tag id"
              className="admin-input w-32"
            />
          </div>
        </div>
      </div>
      <button type="submit" disabled={pending} className="admin-btn-primary">
        {pending ? 'Saving…' : 'Save integrations'}
      </button>
      {state?.message ? (
        <p className="text-xs font-medium text-brand-strong">{state.message}</p>
      ) : null}
      {state?.error ? <p className="text-xs font-medium text-danger-warm">{state.error}</p> : null}
    </form>
  );
}
