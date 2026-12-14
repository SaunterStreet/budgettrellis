import Link from 'next/link';

export function EmptyArticles({
  title = 'A little room to grow',
  description = 'Our first guides are on the way. In the meantime, put a plan into numbers with a free calculator.',
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-card border border-line-soft bg-surface px-6 py-10 text-center shadow-card sm:px-10">
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-brand via-accent-warm to-brand opacity-60"
      />
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand-strong">
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 22V8" />
          <path d="M12 8C12 5.79 9.76 4 7 4v2c0 2.21 2.24 4 5 4Z" />
          <path d="M12 14c0-2.21 2.24-4 5-4v2c0 2.21-2.24 4-5 4Z" />
          <path d="M12 8c0-2.21-2.24-4-5-4v2c0 2.21 2.24 4 5 4Z" />
        </svg>
      </span>
      <p className="eyebrow mt-4 text-fg-subtle">The reading list</p>
      <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-brand-strong">
        {title}
      </h2>
      <p className="mx-auto mt-3 max-w-md leading-relaxed text-fg-muted">{description}</p>
      <Link
        href="/calculators"
        className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-strong px-5 text-sm font-semibold text-page shadow-btn transition-all hover:bg-brand hover:shadow-lift"
      >
        Explore the calculators
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          aria-hidden="true"
        >
          <path d="M5 12h14M12 5l7 7-7 7" />
        </svg>
      </Link>
    </div>
  );
}
