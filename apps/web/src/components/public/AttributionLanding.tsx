'use client';

import { useEffect, useRef } from 'react';

/**
 * Client-side attribution landing: fires LANDING + ARTICLE_VIEW via the
 * beacon endpoint when a Pinterest-tagged URL is visited. The anonymous id
 * is NOT read here — bt_anon is httpOnly (invisible to JavaScript by
 * design); the endpoint derives it from the request cookie server-side.
 * This keeps the article page statically generated (ISR) while attribution
 * stays first-party and idempotent.
 */
export function AttributionLanding({
  articleId,
  articleSlug,
}: {
  articleId: string;
  articleSlug: string;
}) {
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;

    const params = new URLSearchParams(window.location.search);
    if (params.get('utm_source')?.toLowerCase() !== 'pinterest') return;

    const path = `/article/${articleSlug}`;
    // Both events carry the full attribution (incl. utm_content): LANDING
    // credits sessions, ARTICLE_VIEW credits per-creative article views.
    const attribution = {
      source: 'pinterest',
      medium: params.get('utm_medium') ?? 'organic',
      campaign: params.get('utm_campaign') ?? undefined,
      content: params.get('utm_content') ?? undefined,
    };
    const send = (event: string) => {
      try {
        navigator.sendBeacon(
          '/api/attribution/event',
          new Blob([JSON.stringify({ event, path, articleId, attribution })], {
            type: 'application/json',
          }),
        );
      } catch {
        // analytics must never disturb the visitor
      }
    };
    send('LANDING');
    send('ARTICLE_VIEW');
  }, [articleId, articleSlug]);

  return null;
}
