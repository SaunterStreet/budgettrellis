'use client';

import { useActionState } from 'react';
import { recordRevenueAction } from '@/app/actions/analytics';

export function RevenueForm({ defaultDate }: { defaultDate: string }) {
  const [state, action, pending] = useActionState(
    async (_prev: { message?: string; error?: string } | undefined, formData: FormData) =>
      recordRevenueAction(formData),
    undefined,
  );
  return (
    <form
      action={action}
      className="flex flex-wrap items-end gap-3 rounded-xl border border-line-soft bg-surface p-5 shadow-soft"
    >
      <div>
        <label
          htmlFor="rev-date"
          className="mb-1 block text-xs font-semibold text-fg-muted uppercase"
        >
          Date
        </label>
        <input
          id="rev-date"
          type="date"
          name="dateKey"
          defaultValue={defaultDate}
          required
          className="admin-input"
        />
      </div>
      <div>
        <label
          htmlFor="rev-dollars"
          className="mb-1 block text-xs font-semibold text-fg-muted uppercase"
        >
          Revenue ($)
        </label>
        <input
          id="rev-dollars"
          type="number"
          name="dollars"
          min="0"
          step="0.01"
          required
          placeholder="12.34"
          className="admin-input w-28"
        />
      </div>
      <div>
        <label
          htmlFor="rev-pv"
          className="mb-1 block text-xs font-semibold text-fg-muted uppercase"
        >
          Pageviews
        </label>
        <input
          id="rev-pv"
          type="number"
          name="pageviews"
          min="0"
          defaultValue="0"
          className="admin-input w-28"
        />
      </div>
      <div>
        <label
          htmlFor="rev-sessions"
          className="mb-1 block text-xs font-semibold text-fg-muted uppercase"
        >
          Sessions
        </label>
        <input
          id="rev-sessions"
          type="number"
          name="sessions"
          min="0"
          defaultValue="0"
          className="admin-input w-28"
        />
      </div>
      <div>
        <label
          htmlFor="rev-provider"
          className="mb-1 block text-xs font-semibold text-fg-muted uppercase"
        >
          Provider
        </label>
        <input
          id="rev-provider"
          name="provider"
          defaultValue="manual"
          maxLength={60}
          className="admin-input w-28"
        />
      </div>
      <button type="submit" disabled={pending} className="admin-btn-primary">
        {pending ? 'Saving…' : 'Save'}
      </button>
      {state?.error ? (
        <p role="alert" className="w-full text-sm font-medium text-danger-warm">
          {state.error}
        </p>
      ) : null}
      {state?.message ? (
        <p className="w-full text-sm font-medium text-brand-strong">{state.message}</p>
      ) : null}
    </form>
  );
}
