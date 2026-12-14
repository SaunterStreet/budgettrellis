'use client';

import { useEffect, useState } from 'react';

/**
 * Article engagement layer: Pinterest save button (the core social loop for a
 * Pinterest-driven site), reading-progress indicator, and back-to-top.
 * Client-only, no layout shift (fixed/portal elements).
 */
export function ReadingProgress() {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - doc.clientHeight;
      setProgress(max > 0 ? Math.min(100, (doc.scrollTop / max) * 100) : 0);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <div aria-hidden="true" className="fixed top-0 left-0 right-0 z-50 h-[3px] bg-transparent">
      <div
        className="h-full bg-brand transition-[width] duration-150 ease-out"
        style={{ width: `${progress}%` }}
      />
    </div>
  );
}

export function BackToTop() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 600);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  if (!visible) return null;
  return (
    <button
      type="button"
      aria-label="Back to top"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className="fixed right-4 bottom-4 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-line-soft bg-surface text-brand-strong shadow-soft transition hover:bg-surface-alt"
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        <path d="m18 15-6-6-6 6" />
      </svg>
    </button>
  );
}

/**
 * Pinterest Save button — opens Pinterest's save dialog pre-filled with the
 * article's canonical URL, title, and description. Uses the official pin
 * creation URL (no script tag needed; works with CSP).
 */
export function PinterestSave({
  url,
  title,
  description,
}: {
  url: string;
  title: string;
  description: string;
}) {
  const open = () => {
    const pin = new URL('https://www.pinterest.com/pin/create/button/');
    pin.searchParams.set('url', url);
    pin.searchParams.set('description', `${title} — ${description}`.slice(0, 500));
    window.open(pin.toString(), '_blank', 'noopener,noreferrer,width=780,height=640');
  };
  return (
    <button
      type="button"
      onClick={open}
      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-soft bg-surface px-4 text-sm font-semibold text-brand-strong transition hover:border-brand hover:bg-ok/10"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 0C5.37 0 0 5.37 0 12c0 5.08 3.16 9.43 7.62 11.17-.1-.95-.2-2.4.04-3.44.22-.93 1.4-5.94 1.4-5.94s-.36-.71-.36-1.77c0-1.66.96-2.9 2.16-2.9 1.02 0 1.51.76 1.51 1.68 0 1.02-.65 2.55-.99 3.97-.28 1.19.6 2.16 1.77 2.16 2.12 0 3.76-2.24 3.76-5.47 0-2.86-2.06-4.86-5-4.86-3.4 0-5.39 2.55-5.39 5.18 0 1.03.39 2.13.89 2.73.1.12.11.22.08.34l-.33 1.36c-.05.22-.17.27-.4.16-1.5-.7-2.43-2.89-2.43-4.65 0-3.78 2.75-7.26 7.92-7.26 4.16 0 7.4 2.97 7.4 6.93 0 4.14-2.61 7.47-6.23 7.47-1.22 0-2.36-.63-2.75-1.38l-.75 2.85c-.27 1.04-1 2.35-1.49 3.15 1.12.35 2.31.53 3.55.53 6.63 0 12-5.37 12-12S18.63 0 12 0z" />
      </svg>
      Save
    </button>
  );
}

/** Copy-link button with transient confirmation. */
export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard unavailable — no-op
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-soft bg-surface px-4 text-sm font-semibold text-brand-strong transition hover:border-brand hover:bg-ok/10"
    >
      {copied ? '✓ Copied' : 'Copy link'}
    </button>
  );
}
