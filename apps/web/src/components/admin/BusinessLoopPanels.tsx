'use client';

import { useActionState } from 'react';
import { importRevenueCsvAction, syncPinterestAnalyticsAction } from '@/app/actions/analytics';

/** Revenue CSV import (business loop Part 10) — idempotent by provider+site+date. */
export function RevenueCsvForm() {
  const [state, action, pending] = useActionState(
    async (_p: { message?: string; error?: string } | undefined, fd: FormData) =>
      importRevenueCsvAction(fd),
    undefined,
  );
  return (
    <form action={action} className="space-y-2">
      <p className="text-xs text-fg-muted">
        Columns: date, provider, site, revenue (dollars), impressions, clicks, pageviews, sessions,
        currency — header or headerless in that order. Upserts by (provider, site, date):
        re-importing never double-counts.
      </p>
      <textarea
        name="csvText"
        rows={4}
        placeholder={'2026-09-18,coinzilla,main,12.34,41000,310,9800,7200,USD'}
        className="w-full rounded-lg border border-line-soft px-3 py-2 font-mono text-xs"
      />
      <button type="submit" disabled={pending} className="admin-btn-primary admin-btn-sm">
        {pending ? 'Importing…' : 'Import revenue CSV'}
      </button>
      {state?.message ? (
        <p className="text-xs font-medium text-brand-strong">{state.message}</p>
      ) : null}
      {state?.error ? <p className="text-xs font-medium text-danger-warm">{state.error}</p> : null}
    </form>
  );
}

/** Pinterest analytics source status/sync (official API only, credential-gated). */
export function PinterestSyncButton({
  apiConfigured,
  days = 30,
}: {
  apiConfigured: boolean;
  days?: number;
}) {
  const [state, action, pending] = useActionState(
    async () => syncPinterestAnalyticsAction(days),
    undefined,
  );
  return (
    <div className="space-y-1">
      <p className="text-xs text-fg-muted">
        Pinterest metrics arrive via idempotent CSV import (default) or the OFFICIAL Pinterest API
        when credentials exist. Current API status:{' '}
        <strong>{apiConfigured ? 'credentials present' : 'not configured — CSV mode'}</strong>.
      </p>
      <form action={action}>
        <button type="submit" disabled={pending} className="admin-btn-secondary admin-btn-sm">
          {pending ? 'Checking…' : `Sync analytics now (${days}d)`}
        </button>
      </form>
      {state?.message ? (
        <p className="text-xs font-medium text-brand-strong">{state.message}</p>
      ) : null}
      {state?.error ? <p className="text-xs font-medium text-danger-warm">{state.error}</p> : null}
    </div>
  );
}
