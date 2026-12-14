'use client';

import { useActionState } from 'react';
import { savePhotoPolicyAction } from '@/app/actions/creative-v4';
import type { PhotoPolicy } from '@budgettrellis/services';

export function PhotoPolicyCard({ policy }: { policy: PhotoPolicy }) {
  const [state, action, pending] = useActionState(
    async (_p: { error?: string; message?: string } | undefined, fd: FormData) =>
      savePhotoPolicyAction(fd),
    undefined,
  );
  return (
    <div className="rounded-lg border border-line-soft bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-fg">Mixed media — PHOTO / Runway</p>
        <span
          className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ${policy.enabled ? 'bg-ok/15 text-brand-strong' : 'bg-surface-alt text-fg-muted'}`}
        >
          {policy.enabled ? 'ENABLED · MAY SPEND' : 'OFF · CODE ONLY'}
        </span>
      </div>
      <form action={action} className="mt-3 space-y-3">
        <div className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={policy.enabled}
            id="photo-enabled"
          />
          <label htmlFor="photo-enabled">
            Enable PHOTO (Runway source images for selected finals)
          </label>
        </div>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <label className="space-y-1">
            <span className="text-fg-muted">Max PHOTO / batch (0–2)</span>
            <input
              name="maxPhotoPerBatch"
              type="number"
              min={0}
              max={2}
              defaultValue={policy.maxPhotoPerBatch}
              className="admin-input"
            />
          </label>
          <label className="space-y-1">
            <span className="text-fg-muted">Max purchases / batch</span>
            <input
              name="maxRunwayPurchases"
              type="number"
              min={0}
              max={2}
              defaultValue={policy.maxRunwayPurchasesPerBatch}
              className="admin-input"
            />
          </label>
          <label className="space-y-1">
            <span className="text-fg-muted">Budget cap $ / batch</span>
            <input
              name="budgetCapUsd"
              type="number"
              min={0.01}
              max={5}
              step={0.01}
              defaultValue={policy.runwayBudgetCapUsd}
              className="admin-input"
            />
          </label>
        </div>
        <button type="submit" disabled={pending} className="admin-btn-primary text-xs">
          {pending ? 'Saving…' : 'Save PHOTO policy'}
        </button>
      </form>
      <p className="mt-2 text-xs text-fg-muted">
        Minimum 4 of 6 finals stay CODE. 0/1/2 PHOTO are all valid outcomes; a batch never requires
        a purchase. Disabled (default) = exactly CODE-only behavior with zero Runway reservations.
      </p>
      {state?.message ? (
        <p className="mt-2 text-xs font-medium text-brand-strong">{state.message}</p>
      ) : null}
      {state?.error ? (
        <p className="mt-2 text-xs font-medium text-danger-warm">{state.error}</p>
      ) : null}
    </div>
  );
}
