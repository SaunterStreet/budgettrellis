'use client';

import { useActionState } from 'react';
import { importCsvAction, previewCsvAction } from '@/app/actions/analytics';

export function CsvImportPanel() {
  const [previewState, previewAction, previewPending] = useActionState(previewCsvAction, null);
  const [importState, importAction, importPending] = useActionState(
    async (_prev: { message?: string; error?: string } | undefined, formData: FormData) =>
      importCsvAction(formData),
    undefined,
  );

  return (
    <div className="grid gap-4 rounded-xl border border-line-soft bg-surface p-5 shadow-soft lg:grid-cols-2">
      <div>
        <h2 className="font-display text-lg font-bold text-brand-strong">Import analytics CSV</h2>
        <p className="mt-1 mb-3 text-xs leading-relaxed text-fg-muted">
          Upload a Pinterest or GA4 CSV. Columns are matched fuzzily (renamed headers usually still
          work), you get a preview first, and re-imports upsert instead of duplicating. Max 5 MB.
        </p>
        <form action={previewAction} className="flex flex-wrap items-center gap-2">
          <input
            type="file"
            name="file"
            accept=".csv,text/csv,text/plain"
            required
            className="text-sm"
            aria-label="CSV file"
          />
          <button
            type="submit"
            disabled={previewPending}
            className="admin-btn-secondary admin-btn-sm"
          >
            {previewPending ? 'Reading…' : 'Preview'}
          </button>
        </form>
        {previewState?.error ? (
          <p role="alert" className="mt-2 text-sm font-medium text-danger-warm">
            {previewState.error}
          </p>
        ) : null}
        {previewState?.message ? (
          <p className="mt-2 rounded-lg bg-ok/15/50 px-3 py-2 text-sm text-brand-strong">
            {previewState.message}
          </p>
        ) : null}
      </div>

      <div className="lg:border-l lg:border-line-soft lg:pl-4">
        <h3 className="text-sm font-bold text-fg">Commit import</h3>
        <p className="mt-1 text-xs text-fg-muted">
          Choose the source and scope. Pin-scoped imports require a Pin ID or title column and
          attach metrics to specific pins.
        </p>
        <form action={importAction} className="mt-3 space-y-2">
          <input type="hidden" name="csvText" value={previewState?.preview ?? ''} />
          <div className="flex flex-wrap items-center gap-2">
            <select
              name="source"
              defaultValue="PINTEREST"
              aria-label="Source"
              className="rounded-lg border border-line-soft bg-surface px-2 py-1.5 text-sm"
            >
              <option value="PINTEREST">Pinterest</option>
              <option value="GA4">GA4</option>
              <option value="MANUAL">Manual</option>
              <option value="OTHER">Other</option>
            </select>
            <label className="flex items-center gap-1.5 text-sm text-fg-muted">
              <input type="checkbox" name="pinScoped" value="1" className="accent-moss-deep" />
              pin-scoped rows
            </label>
            <button
              type="submit"
              disabled={importPending || !previewState?.preview}
              className="admin-btn-primary admin-btn-sm"
            >
              {importPending ? 'Importing…' : 'Import previewed file'}
            </button>
          </div>
          <p className="text-xs text-fg-muted">
            Or upload a different file directly:{' '}
            <input
              type="file"
              name="file"
              accept=".csv,text/csv"
              className="text-xs"
              aria-label="Direct CSV"
            />
          </p>
        </form>
        {importState?.error ? (
          <p role="alert" className="mt-2 text-sm font-medium text-danger-warm">
            {importState.error}
          </p>
        ) : null}
        {importState?.message ? (
          <p className="mt-2 rounded-lg bg-ok/15/50 px-3 py-2 text-sm text-brand-strong">
            {importState.message}
          </p>
        ) : null}
      </div>
    </div>
  );
}
