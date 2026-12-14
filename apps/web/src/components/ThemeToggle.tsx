'use client';

import { useEffect, useState } from 'react';
import { THEME_STORAGE_KEY, parseThemePreference, type ThemePreference } from '@/lib/theme';

/**
 * Compact Light/Dark/System control. Keyboard accessible, labeled, shared by
 * the public header and the admin shell. One control per surface — never a
 * giant selector on every page.
 */
export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [pref, setPref] = useState<ThemePreference>('system');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setPref(parseThemePreference(localStorage.getItem(THEME_STORAGE_KEY)));
    setMounted(true);
  }, []);

  const apply = (next: ThemePreference) => {
    setPref(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* private mode */
    }
    const dark =
      next === 'dark' ||
      (next === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.dataset.themePref = next;
  };

  // Follow live OS changes while in system mode.
  useEffect(() => {
    if (!mounted || pref !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => document.documentElement.classList.toggle('dark', mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [mounted, pref]);

  const options: { value: ThemePreference; label: string; glyph: string }[] = [
    { value: 'light', label: 'Light theme', glyph: '☀' },
    { value: 'dark', label: 'Dark theme', glyph: '☾' },
    { value: 'system', label: 'System theme', glyph: '◐' },
  ];

  return (
    <div
      role="radiogroup"
      aria-label="Color theme"
      className={`inline-flex items-center gap-0.5 rounded-full border border-line-soft bg-surface-alt/60 p-0.5 ${compact ? 'text-[11px]' : 'text-xs'}`}
    >
      {options.map((o) => {
        const active = mounted && pref === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={o.label}
            title={o.label}
            onClick={() => apply(o.value)}
            className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 font-semibold transition ${
              active ? 'bg-brand-strong text-page' : 'text-fg-muted hover:text-brand-strong'
            }`}
          >
            <span aria-hidden="true">{o.glyph}</span>
          </button>
        );
      })}
    </div>
  );
}
