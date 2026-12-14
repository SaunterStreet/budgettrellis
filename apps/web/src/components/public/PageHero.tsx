import type { ReactNode } from 'react';

/**
 * Editorial page header shared by all top-level public pages:
 * eyebrow label → display title → lede paragraph → optional meta row.
 * Gives every page the same opening rhythm.
 */
export function PageHero({
  eyebrow,
  title,
  lede,
  meta,
  children,
  size = 'md',
}: {
  eyebrow?: string;
  title: string;
  lede?: ReactNode;
  meta?: ReactNode;
  children?: ReactNode;
  size?: 'md' | 'lg';
}) {
  return (
    <header className="max-w-2xl">
      {eyebrow ? (
        <p className="eyebrow mb-3 flex items-center gap-3 text-brand">
          <span aria-hidden="true" className="h-px w-8 bg-accent-warm" />
          {eyebrow}
        </p>
      ) : null}
      <h1
        className={`font-display font-bold text-balance text-brand-strong ${
          size === 'lg'
            ? 'text-4xl leading-[1.08] sm:text-5xl'
            : 'text-3xl leading-tight sm:text-4xl'
        }`}
      >
        {title}
      </h1>
      {lede ? <p className="mt-4 text-lg leading-relaxed text-fg-muted">{lede}</p> : null}
      {meta ? <div className="mt-4 text-sm text-fg-muted">{meta}</div> : null}
      {children}
    </header>
  );
}
