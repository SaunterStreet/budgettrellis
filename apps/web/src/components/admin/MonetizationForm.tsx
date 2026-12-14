'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveMonetizationAction } from '@/app/actions/monetization';
import type { AdPlacement } from '@/components/public/AdSlot';

export function MonetizationForm({
  enabled,
  clientId,
  slots,
}: {
  enabled: boolean;
  clientId: string;
  slots: Partial<Record<AdPlacement, string>>;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  const field = (name: string, label: string, value: string, placeholder: string) => (
    <label className="flex flex-col gap-1 text-xs text-fg-muted">
      {label}
      <input
        name={name}
        defaultValue={value}
        placeholder={placeholder}
        className="admin-input w-48 font-mono"
      />
    </label>
  );
  return (
    <form
      action={(fd) =>
        start(async () => {
          const res = await saveMonetizationAction(fd);
          setMsg(res.error ? `✗ ${res.error}` : '✓ saved');
          router.refresh();
        })
      }
      className="space-y-3"
    >
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="enabled" defaultChecked={enabled} /> Ads enabled
        </label>
        {field('clientId', 'AdSense client id', clientId, 'ca-pub-1234567890123456')}
        {field('afterIntro', 'Slot: after intro', slots.ARTICLE_AFTER_INTRO ?? '', '1234567890')}
        {field('midContent', 'Slot: mid content', slots.ARTICLE_MID_CONTENT ?? '', '1234567890')}
        {field('bottom', 'Slot: article bottom', slots.ARTICLE_BOTTOM ?? '', '1234567890')}
        {field('sidebar', 'Slot: sidebar', slots.SIDEBAR_DESKTOP ?? '', '1234567890')}
        <button
          type="submit"
          disabled={pending}
          className="self-end admin-btn-primary admin-btn-sm"
        >
          save
        </button>
      </div>
      <p className="text-xs text-fg-muted">
        Disabled (default) = zero third-party requests on the public site. Only Google AdSense is
        wired; slot ids are validated server-side and no custom HTML/JS is accepted.
      </p>
      {msg ? <p className="text-xs text-fg">{msg}</p> : null}
    </form>
  );
}
