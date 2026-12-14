'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

/**
 * GA4 client-side navigation page views. The server-rendered gtag snippet
 * already sends the INITIAL page_view exactly once (via gtag config); this
 * component sends nothing on first load and only emits a page_view for
 * subsequent App-Router navigations, so history does not silently lose
 * views and the initial load is never double-counted.
 *
 * Rendered only inside the public layout (never admin), and only when a
 * valid measurement id is configured. BudgetTrellis first-party attribution
 * (bt_anon + AttributionEvent) is fully independent of this.
 */
export function Ga4RouteViews({ measurementId: _measurementId }: { measurementId: string }) {
  const pathname = usePathname();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const gtag = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
    const dataLayer = (window as unknown as { dataLayer?: unknown[] }).dataLayer;
    if (typeof gtag === 'function') {
      gtag('event', 'page_view', { page_path: pathname, page_location: window.location.href });
    } else if (Array.isArray(dataLayer)) {
      // gtag is defined by the loaded snippet; if the library is blocked or
      // still loading, queue through dataLayer in the standard shape.
      dataLayer.push([
        'event',
        'page_view',
        { page_path: pathname, page_location: window.location.href },
      ]);
    }
  }, [pathname]);

  return null;
}
