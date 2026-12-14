import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="lattice-bg flex min-h-[70vh] flex-col items-center justify-center px-4 py-24 text-center">
      <p className="eyebrow mb-4 flex items-center gap-3 text-brand">
        <span aria-hidden="true" className="h-px w-8 bg-accent-warm" />
        Error 404
        <span aria-hidden="true" className="h-px w-8 bg-accent-warm" />
      </p>
      <p className="font-display text-7xl font-bold tracking-tight text-brand-strong sm:text-8xl">
        404
      </p>
      <h1 className="mt-4 max-w-lg font-display text-2xl font-bold text-balance text-brand-strong sm:text-3xl">
        This page skipped its budget
      </h1>
      <p className="mt-3 max-w-md leading-relaxed text-fg-muted">
        The link you followed doesn&apos;t exist (or moved). The good news: everything worth reading
        is one click away.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/" className="btn-primary">
          Go home
        </Link>
        <Link href="/articles" className="btn-outline">
          Browse articles
        </Link>
        <Link href="/calculators" className="btn-outline">
          Calculators
        </Link>
      </div>
    </div>
  );
}
