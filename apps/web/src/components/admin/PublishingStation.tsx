'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Publishing Station Focus Mode (G3/G5): one pin at a time, keyboard-first,
 * copy/download/open-Pinterest actions. Navigation only — Pinterest's own UI
 * does the actual publishing; nothing here automates Pinterest.
 */

export interface FocusPin {
  pinId: string;
  sequence: number | null;
  scheduledFor: string | null;
  boardName: string | null;
  title: string;
  description: string;
  destinationUrl: string;
  imageUrl: string | null;
  imageFilename: string | null;
  articleTitle: string | null;
  angle: string | null;
  status: string;
  externalId: string | null;
  failedReason: string | null;
  boardHasExternalId: boolean;
}

export function PublishingStation({ pins }: { pins: FocusPin[] }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  // Handled pins are removed from the actionable list on refresh — clamp the
  // cursor so navigation can never point past (or at) a handled pin.
  const safeIndex = Math.min(index, Math.max(pins.length - 1, 0));
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pin = pins[safeIndex];

  const flash = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 1600);
  }, []);

  const copy = useCallback(
    async (text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text);
        flash(`${label} copied ✓`);
      } catch {
        flash('clipboard blocked — copy manually');
      }
    },
    [flash],
  );

  const packageText = useMemo(() => {
    if (!pin) return '';
    return [
      `Board: ${pin.boardName ?? '(choose board)'}`,
      `Title: ${pin.title}`,
      `Description:`,
      pin.description,
      ``,
      `Link: ${pin.destinationUrl}`,
    ].join('\n');
  }, [pin]);

  const act = useCallback(
    async (action: 'scheduled' | 'published' | 'skip' | 'attention') => {
      if (!pin) return;
      setBusy(true);
      const body = new FormData();
      body.set('pinId', pin.pinId);
      body.set('action', action);
      try {
        const { pinAction } = await import('@/app/actions/publishing');
        await pinAction(body);
        flash(`${action} ✓`);
        // The server will drop the handled pin on refresh; advance first so
        // the operator lands on the NEXT actionable pin (clamped at the end).
        setIndex((i) => Math.min(i + 1, pins.length - 2 < 0 ? 0 : pins.length - 2));
        router.refresh();
      } finally {
        setBusy(false);
      }
    },
    [pin, flash, router],
  );

  const apiAct = useCallback(
    async (kind: 'submit' | 'reconcile') => {
      if (!pin) return;
      setBusy(true);
      try {
        const actions = await import('@/app/actions/pinterest');
        const result =
          kind === 'submit'
            ? await actions.submitPinAction(pin.pinId)
            : await actions.reconcilePinAction(pin.pinId);
        setToast(result.message);
        setTimeout(() => setToast(null), 5200);
        router.refresh();
      } finally {
        setBusy(false);
      }
    },
    [pin, router],
  );

  const download = useCallback(() => {
    if (!pin?.imageUrl) return;
    const a = document.createElement('a');
    a.href = pin.imageUrl;
    a.download = pin.imageFilename ?? 'pin.png';
    a.click();
    flash('downloading image…');
  }, [pin, flash]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      )
        return;
      if (!pin) return;
      switch (e.key.toLowerCase()) {
        case 'c':
          void copy(packageText, 'Package');
          break;
        case 'i':
          download();
          break;
        case 'p':
          window.open('https://www.pinterest.com/pin-builder/', '_blank', 'noopener');
          break;
        case 's':
          if (!busy) void act('scheduled');
          break;
        case 'n':
          setIndex((i) => Math.min(i + 1, pins.length - 1));
          break;
        case 'b':
          setIndex((i) => Math.max(i - 1, 0));
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pin, pins.length, packageText, copy, download, act, busy]);

  if (!pin) {
    return (
      <p className="text-sm text-fg-muted">
        All pins handled — nothing left to publish in this session. History and analytics keep every
        published pin.
      </p>
    );
  }

  const done = pins.filter((p) => p.status === 'SCHEDULED' || p.status === 'PUBLISHED').length;

  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-sm">
        <span className="font-semibold text-fg">
          {safeIndex + 1} / {pins.length} · {done} handled
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setIndex((i) => Math.max(i - 1, 0))}
            className="rounded border border-line-soft px-2 py-1 text-xs"
          >
            ← back (B)
          </button>
          <button
            type="button"
            onClick={() => setIndex((i) => Math.min(i + 1, pins.length - 1))}
            className="rounded border border-line-soft px-2 py-1 text-xs"
          >
            next (N) →
          </button>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-[320px_1fr]">
        <div>
          {pin.imageUrl ? (
            <img
              src={pin.imageUrl}
              alt={pin.title}
              className="w-full rounded-xl border border-line-soft"
              width={320}
              height={480}
            />
          ) : (
            <div
              className="flex h-480 w-full items-center justify-center rounded-xl border border-dashed border-line-soft text-xs text-fg-muted"
              style={{ height: 480 }}
            >
              image not rendered yet
            </div>
          )}
          <button
            type="button"
            onClick={download}
            className="admin-btn-primary admin-btn-sm mt-2 w-full"
          >
            Download PNG (I)
          </button>
        </div>

        <div className="space-y-3">
          <div className="rounded-lg border border-line-soft bg-surface p-3">
            <p className="text-xs uppercase tracking-wider text-fg-muted">
              {pin.scheduledFor
                ? new Date(pin.scheduledFor).toLocaleString(undefined, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })
                : 'unscheduled'}
              {pin.angle ? ` · angle: ${pin.angle}` : ''} · status {pin.status}
            </p>
            <p className="mt-1 font-display text-xl font-bold text-brand-strong">{pin.title}</p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-fg">{pin.description}</p>
            <p className="mt-2 break-all text-xs text-brand">{pin.destinationUrl}</p>
            {pin.articleTitle ? (
              <p className="mt-1 text-xs text-fg-muted">article: {pin.articleTitle}</p>
            ) : null}
            {pin.externalId ? (
              <p className="mt-1 text-xs text-brand">Pinterest pin id: {pin.externalId}</p>
            ) : null}
            {pin.failedReason ? (
              <p className="mt-1 text-xs text-danger-warm">last error: {pin.failedReason}</p>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              onClick={() => copy(pin.boardName ?? '', 'Board')}
              className="rounded border border-line-soft px-3 py-1.5 font-semibold hover:border-brand"
            >
              Copy board
            </button>
            <button
              type="button"
              onClick={() => copy(pin.title, 'Title')}
              className="rounded border border-line-soft px-3 py-1.5 font-semibold hover:border-brand"
            >
              Copy title
            </button>
            <button
              type="button"
              onClick={() => copy(pin.description, 'Description')}
              className="rounded border border-line-soft px-3 py-1.5 font-semibold hover:border-brand"
            >
              Copy description
            </button>
            <button
              type="button"
              onClick={() => copy(pin.destinationUrl, 'URL')}
              className="rounded border border-line-soft px-3 py-1.5 font-semibold hover:border-brand"
            >
              Copy URL
            </button>
            <button
              type="button"
              onClick={() => copy(packageText, 'Package')}
              className="admin-btn-primary admin-btn-sm"
            >
              Copy package (C)
            </button>
            <a
              href="https://www.pinterest.com/pin-builder/"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded border border-danger-warm px-3 py-1.5 font-semibold text-danger-warm hover:bg-danger-warm/10"
            >
              Open Pinterest (P) ↗
            </a>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              disabled={busy}
              onClick={() => act('scheduled')}
              className="admin-btn-primary admin-btn-sm"
            >
              Mark scheduled in Pinterest (S)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => act('published')}
              className="admin-btn-primary admin-btn-sm"
            >
              Mark published
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => act('skip')}
              className="rounded border border-line-soft px-3 py-1.5 font-semibold text-fg-muted hover:border-danger-warm hover:text-danger-warm"
            >
              Skip
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => act('attention')}
              className="rounded border border-line-soft px-3 py-1.5 font-semibold text-fg-muted hover:border-warn"
            >
              Needs edit
            </button>
          </div>

          <div className="rounded-lg border border-line-soft bg-surface-alt/70 p-3">
            <p className="text-xs font-bold uppercase tracking-wider text-fg-muted">
              Official API publication
            </p>
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <button
                type="button"
                disabled={
                  busy || !['READY', 'SCHEDULED', 'NEEDS_ATTENTION', 'FAILED'].includes(pin.status)
                }
                onClick={() => apiAct('submit')}
                className="rounded bg-danger-warm px-3 py-1.5 font-semibold text-page hover:bg-danger-warm/90 disabled:opacity-40"
              >
                Publish via official API
              </button>
              <button
                type="button"
                disabled={busy || !['UNCERTAIN', 'SUBMITTING', 'RECONCILING'].includes(pin.status)}
                onClick={() => apiAct('reconcile')}
                className="rounded border border-danger-warm px-3 py-1.5 font-semibold text-danger-warm hover:bg-danger-warm/10 disabled:opacity-40"
              >
                Reconcile uncertain submission
              </button>
            </div>
            {!pin.boardHasExternalId ? (
              <p className="mt-2 text-xs text-warn">
                This pin&apos;s board has no Pinterest board id yet — run Board sync (top banner)
                after creating the board on Pinterest.
              </p>
            ) : null}
            <p className="mt-2 text-xs text-fg-muted">
              Idempotent by design: a claimed submission is never re-POSTed; uncertain outcomes are
              reconciled by matching the destination URL before any retry. Nothing auto-publishes.
            </p>
          </div>

          <p className="text-xs text-fg-muted">
            Keyboard: C copy package · I download · P open Pinterest · S mark scheduled · N next · B
            back. Manual publishing happens in Pinterest&apos;s own UI — the API buttons above use
            the official Pinterest API.
          </p>
        </div>
      </div>
      {toast ? (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 rounded-full bg-brand-strong px-4 py-2 text-sm font-semibold text-page shadow-lg">
          {toast}
        </div>
      ) : null}
    </div>
  );
}
