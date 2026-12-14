'use client';

import { useEffect } from 'react';

/**
 * Ad overlay guard (bug-hunt finding 2026-09-23).
 *
 * Monetag's In-Page Push injects a fixed-position iframe into the top-right
 * corner. When it has no creative to show it still sits there — an invisible
 * 420×190 click-catcher directly over the search bar and theme toggle.
 *
 * This guard watches for fixed iframes that land inside the sticky header's
 * strip and nudges them below the header (measured at runtime). It only
 * changes geometry — never pointer-events or visibility — so genuine ad
 * clicks and impressions are unaffected.
 */
export function AdOverlayGuard() {
  useEffect(() => {
    const HEADER_SELECTOR = 'header';
    const isFixedAdFrame = (f: HTMLIFrameElement): boolean => {
      if (f.dataset.adNudged === '1') return false;
      const s = getComputedStyle(f);
      if (s.position !== 'fixed' || s.display === 'none' || s.visibility === 'hidden') return false;
      const r = f.getBoundingClientRect();
      // Corner-notification sizes only: banner-ish box touching the top strip.
      return r.top < 64 && r.height >= 60 && r.height <= 400 && r.width >= 200 && r.width <= 640;
    };

    const adjust = () => {
      const header = document.querySelector(HEADER_SELECTOR);
      const headerBottom = header ? Math.ceil(header.getBoundingClientRect().bottom) : 72;
      for (const f of document.querySelectorAll<HTMLIFrameElement>('iframe')) {
        if (!isFixedAdFrame(f)) continue;
        f.dataset.adNudged = '1';
        f.style.top = `${headerBottom + 8}px`;
      }
    };

    const mo = new MutationObserver(() => adjust());
    mo.observe(document.body, { childList: true, subtree: true });
    adjust();
    return () => mo.disconnect();
  }, []);

  return null;
}
