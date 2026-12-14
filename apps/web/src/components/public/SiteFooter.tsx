import Link from 'next/link';
import { project } from '@budgettrellis/config';

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-line-soft bg-surface-alt">
      <div className="border-b border-line-soft bg-surface">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-5 sm:px-6">
          <svg width="28" height="28" viewBox="0 0 48 48" aria-hidden="true">
            <rect x="4" y="4" width="40" height="40" rx="11" fill="var(--bt-brand-strong)" />
            <path d="M24 36 V18" stroke="var(--bt-page)" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M24 24 C24 18 19 15 14 15 C14 21 18 24 24 24 Z" fill="var(--bt-page)" />
            <path d="M24 21 C24 16 28 13 33 13 C33 19 30 21 24 21 Z" fill="#d4933a" />
          </svg>
          <div className="font-display text-xl font-bold tracking-tight text-brand-strong">
            {project.brandName}
          </div>
          <div className="ml-auto hidden gap-2 sm:flex">
            <span className="rounded-full bg-ok-soft px-3 py-1 text-[11px] font-bold tracking-wide text-ok">
              Free forever
            </span>
            <span className="rounded-full bg-info-soft px-3 py-1 text-[11px] font-bold tracking-wide text-info">
              No sign-up
            </span>
          </div>
        </div>
      </div>
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-10 px-4 py-12 sm:px-6 md:grid-cols-4">
        <div className="col-span-2">
          <p className="font-display text-2xl font-bold tracking-tight text-brand-strong">
            {project.brandName}
          </p>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-fg-muted">{project.tagline}</p>
          <p className="mt-4 max-w-md text-xs leading-relaxed text-fg-subtle">
            {project.brandName} provides educational information only — not individualized
            financial, tax, or legal advice. See our{' '}
            <Link
              href="/disclaimer"
              className="font-semibold text-brand underline underline-offset-2"
            >
              disclaimer
            </Link>
            .
          </p>
        </div>
        {[
          {
            label: 'Explore',
            links: [
              { href: '/articles', label: 'All articles' },
              { href: '/calculators', label: 'Calculators' },
              { href: '/about', label: 'About' },
              { href: '/contact', label: 'Contact' },
            ],
          },
          {
            label: 'Legal',
            links: [
              { href: '/privacy', label: 'Privacy policy' },
              { href: '/terms', label: 'Terms of use' },
              { href: '/disclaimer', label: 'Financial disclaimer' },
              { href: '/rss.xml', label: 'RSS feed' },
            ],
          },
        ].map((col) => (
          <nav key={col.label} aria-label={col.label} className="text-sm">
            <p className="eyebrow mb-3 text-fg">{col.label}</p>
            <ul className="space-y-2.5 text-fg-muted">
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="inline-flex min-h-8 items-center transition-colors hover:text-brand hover:underline"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-line-soft py-4 text-center text-xs text-fg-subtle">
        © {new Date().getFullYear()} {project.brandName} · {project.domain}
      </div>
    </footer>
  );
}
