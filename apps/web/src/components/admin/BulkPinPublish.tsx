'use client';

import { useState, useTransition, useCallback } from 'react';
import { useRouter } from 'next/navigation';

export interface BulkPin {
  pinId: string;
  title: string;
  boardName: string | null;
  status: string;
  boardHasExternalId: boolean;
}

/**
 * Bulk publish: submits all READY pins through the official Pinterest API.
 * Each pin goes through the same idempotent claim/POST/reconcile path as
 * the individual button; uncertain outcomes are reported, never retried
 * blindly. Operator-initiated only — this button spends nothing until the
 * operator clicks it.
 */
export function BulkPinPublish({ pins, connected }: { pins: BulkPin[]; connected: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<
    { pinId: string; title: string; outcome: string; message: string }[]
  >([]);
  const [summary, setSummary] = useState<string | null>(null);

  const publishAll = useCallback(async () => {
    if (busy || pins.length === 0) return;
    setBusy(true);
    setResults([]);
    setSummary('Publishing…');
    const { submitPinAction } = await import('@/app/actions/pinterest');
    const collected: typeof results = [];
    for (const pin of pins) {
      const result = await submitPinAction(pin.pinId);
      collected.push({
        pinId: pin.pinId.slice(0, 8),
        title: pin.title.slice(0, 40),
        outcome: result.ok ? '✓' : '✗',
        message: result.message.slice(0, 120),
      });
      setResults([...collected]);
    }
    const published = collected.filter((r) => r.outcome === '✓').length;
    setSummary(`${published}/${collected.length} published successfully.`);
    setBusy(false);
    startTransition(() => router.refresh());
  }, [busy, pins, router]);

  if (pins.length === 0) return null;

  return (
    <div className="rounded-lg border border-line-soft bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-fg">Bulk publish via official API</p>
          <p className="mt-0.5 text-xs text-fg-muted">
            {pins.length} pin(s) ready. Each goes through the same idempotent path — uncertain
            outcomes reconcile, never blind-retry.
            {!connected ? ' Pinterest OAuth must be connected first (Settings → Pinterest).' : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={publishAll}
          disabled={busy || pending || !connected}
          className="admin-btn-primary text-sm"
        >
          {busy
            ? `Publishing… (${results.length}/${pins.length})`
            : `Publish all ${pins.length} pin(s)`}
        </button>
      </div>
      {results.length > 0 ? (
        <ul className="mt-3 space-y-1 text-xs">
          {results.map((r) => (
            <li key={r.pinId} className="flex items-start gap-2">
              <span className={r.outcome === '✓' ? 'text-brand' : 'text-danger-warm'}>
                {r.outcome}
              </span>
              <span className="font-medium text-fg">{r.title}</span>
              <span className="text-fg-muted">{r.message}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {summary && results.length === pins.length ? (
        <p className="mt-2 text-sm font-bold text-brand-strong">{summary}</p>
      ) : null}
    </div>
  );
}
