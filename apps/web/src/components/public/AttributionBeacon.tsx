'use client';

import { useEffect } from 'react';
import { engagementBucket } from './engagement';

/**
 * First-party engagement beacon for Pinterest-attributed sessions. Sends
 * exactly two tiny events — scroll depth 75% (once) and an engaged-seconds
 * bucket (once, capped at 60s) — via sendBeacon so it never blocks or slows
 * the page. Active ONLY for Pinterest-tagged URLs (utm_source=pinterest);
 * nothing runs for organic visitors. The anonymous id is derived from the
 * httpOnly bt_anon cookie by the endpoint — never read here. utm_content is
 * forwarded so engagement credits the same creative as the landing.
 */
export function AttributionBeacon({ articleId }: { articleId: string | null }) {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('utm_source')?.toLowerCase() !== 'pinterest') return;
    const attribution = {
      source: 'pinterest',
      medium: params.get('utm_medium') ?? 'organic',
      campaign: params.get('utm_campaign') ?? undefined,
      content: params.get('utm_content') ?? undefined,
    };
    const path = window.location.pathname;
    const send = (payload: Record<string, unknown>) => {
      try {
        navigator.sendBeacon(
          '/api/attribution/event',
          new Blob([JSON.stringify(payload)], { type: 'application/json' }),
        );
      } catch {
        // analytics must never disturb the visitor
      }
    };

    let scrolled = false;
    const onScroll = () => {
      if (scrolled) return;
      const doc = document.documentElement;
      const scrolled75 =
        (window.scrollY + window.innerHeight) / Math.max(1, doc.scrollHeight) >= 0.75;
      if (scrolled75) {
        scrolled = true;
        send({ event: 'SCROLL_75', path, articleId, attribution });
        window.removeEventListener('scroll', onScroll);
      }
    };
    window.addEventListener('scroll', onScroll);

    let activeMilliseconds = 0;
    let startedAt: number | null =
      document.visibilityState === 'visible' ? performance.now() : null;
    let sentEngaged = false;
    const sendEngaged = () => {
      if (sentEngaged) return;
      if (startedAt !== null) {
        activeMilliseconds += performance.now() - startedAt;
        startedAt = null;
      }
      const bucket = engagementBucket(activeMilliseconds);
      if (bucket === null) return;
      sentEngaged = true;
      send({ event: 'ENGAGED', path, articleId, secondsBucket: bucket, attribution });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') sendEngaged();
      else if (!sentEngaged) startedAt = performance.now();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', sendEngaged);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', sendEngaged);
      sendEngaged();
    };
  }, [articleId]);

  return null;
}
