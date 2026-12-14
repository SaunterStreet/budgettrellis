'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  markPinFailedAction,
  markPinPublishedAction,
  reschedulePinAction,
} from '@/app/actions/pins';
import { useState } from 'react';

export interface PinKit {
  id: string;
  title: string;
  description: string;
  destinationUrl: string;
  altText: string;
  imageUrl: string | null;
  hasPng: boolean;
  status: string;
  externalId: string | null;
  recommendedBoard: { name: string; slug: string; reason: string } | null;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          // Clipboard API unavailable — user can select manually.
        }
      }}
      className="rounded border border-line-soft bg-surface px-2 py-1 text-xs font-semibold text-fg-muted transition hover:border-brand hover:text-brand"
    >
      {copied ? 'Copied ✓' : `Copy ${label}`}
    </button>
  );
}

/**
 * Manual publish kit: everything needed to post a pin on Pinterest in
 * seconds — image download, one-click copies, board hint. Pinterest API
 * credentials are not configured in V1, so this IS the publishing path.
 */
export function PublishKit({ pin }: { pin: PinKit }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [externalId, setExternalId] = useState('');
  const done = pin.status === 'PUBLISHED';

  return (
    <div className="mt-4 rounded-lg bg-page p-3">
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={`/api/pins/${pin.id}/image`}
          download
          aria-disabled={!pin.hasPng}
          className={`rounded px-2.5 py-1 text-xs font-semibold ${
            pin.hasPng
              ? 'bg-brand-strong text-page hover:bg-brand'
              : 'pointer-events-none bg-surface-alt text-fg-muted'
          }`}
        >
          {pin.hasPng ? 'Download image' : 'Image not rendered yet'}
        </a>
        <CopyButton text={pin.title} label="title" />
        <CopyButton text={pin.description} label="description" />
        <CopyButton text={pin.destinationUrl} label="URL" />
        <CopyButton text={pin.altText} label="alt text" />
      </div>
      <p className="mt-2 break-all text-xs text-fg-muted">{pin.destinationUrl}</p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!done ? (
          <>
            <form
              className="flex items-center gap-2"
              action={(fd) =>
                start(async () => {
                  await markPinPublishedAction(fd);
                  router.refresh();
                })
              }
            >
              <input type="hidden" name="pinId" value={pin.id} />
              <input
                type="text"
                name="externalId"
                value={externalId}
                onChange={(e) => setExternalId(e.target.value)}
                placeholder="Pinterest pin ID (optional)"
                className="w-44 rounded border border-line-soft px-2 py-1 text-xs"
              />
              <button type="submit" disabled={pending} className="admin-btn-primary admin-btn-sm">
                Mark published
              </button>
            </form>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                const fd = new FormData();
                fd.set('pinId', pin.id);
                fd.set('reason', 'manual skip');
                start(async () => {
                  await markPinFailedAction(fd);
                  router.refresh();
                });
              }}
              className="rounded px-2 py-1 text-xs text-fg-muted hover:text-danger-warm"
            >
              Skip
            </button>
            <form
              className="flex items-center gap-2"
              action={(fd) =>
                start(async () => {
                  await reschedulePinAction(fd);
                  router.refresh();
                })
              }
            >
              <input type="hidden" name="pinId" value={pin.id} />
              <input
                type="datetime-local"
                name="scheduledFor"
                className="rounded border border-line-soft px-2 py-1 text-xs"
                aria-label="Reschedule"
              />
              <button
                type="submit"
                disabled={pending}
                className="rounded border border-line-soft px-2 py-1 text-xs font-semibold text-fg-muted hover:border-brand hover:text-brand"
              >
                Reschedule
              </button>
            </form>
          </>
        ) : (
          <span className="text-xs font-semibold text-brand-strong">
            Published{pin.externalId ? ` · ${pin.externalId}` : ''}
          </span>
        )}
      </div>
    </div>
  );
}
