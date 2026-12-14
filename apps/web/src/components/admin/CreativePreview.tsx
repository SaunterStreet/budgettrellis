'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Admin preview of a creative, in two modes:
 * - `src` (preferred): the STORED render PNG streamed from
 *   /api/creatives/:id/png — keeps page HTML small (no multi-MB base64).
 * - `html`: the live renderer HTML (only for unrendered CODE creatives; the
 *   exact same HTML the worker renders to PNG), scaled responsively.
 *
 * `feed` width (236px primary review) gives the Pinterest-feed-scale readability check.
 * Internal design QA only — it does not predict Pinterest performance.
 */
export function CreativePreview({
  html,
  src,
  maxWidth = 320,
  label,
}: {
  html?: string | null;
  src?: string | null;
  maxWidth?: number;
  label?: string;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(maxWidth);

  useEffect(() => {
    const el = holder.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      setWidth(Math.max(60, Math.min(maxWidth, el.clientWidth)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [maxWidth]);

  return (
    <div
      ref={holder}
      style={{ width: '100%', maxWidth }}
      className="overflow-hidden rounded-lg border border-line-soft bg-surface shadow-soft"
    >
      {label ? (
        <p className="border-b border-line/60 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-fg-muted">
          {label}
        </p>
      ) : null}
      {src ? (
        <img
          src={src}
          alt={`Creative render${label ? ` (${label})` : ''}`}
          width={1000}
          height={1500}
          style={{ width, height: 'auto', display: 'block' }}
          loading="lazy"
        />
      ) : html ? (
        <div
          style={{ width, height: Math.round(1500 * (width / 1000)) }}
          role="img"
          aria-label={`Creative preview${label ? ` (${label})` : ''}`}
        >
          <iframe
            title={`preview-${label ?? 'full'}`}
            srcDoc={html}
            width={1000}
            height={1500}
            style={{
              width: 1000,
              height: 1500,
              transform: `scale(${width / 1000})`,
              transformOrigin: 'top left',
              border: 'none',
              pointerEvents: 'none',
            }}
            sandbox=""
            loading="lazy"
          />
        </div>
      ) : (
        <div
          style={{ width, height: Math.round(1500 * (width / 1000)) }}
          className="flex items-center justify-center bg-surface-alt p-3 text-center text-[10px] font-semibold text-fg-muted"
        >
          render pending — preview after render
        </div>
      )}
    </div>
  );
}
