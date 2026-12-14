import { publicMetadata } from '@/lib/public-metadata';
import Link from 'next/link';
import type { Metadata } from 'next';
import { CALCULATORS } from '@budgettrellis/finance';
import { PageHero } from '@/components/public/PageHero';

export const metadata: Metadata = publicMetadata(
  'Free budgeting calculators',
  'Savings goal, 50/30/20 budget, emergency fund, and weekly savings calculators — free, fast, and honest.',
  '/calculators',
);

const CALC_ICONS: Record<string, React.ReactNode> = {
  'savings-goal': (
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
      <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
    </svg>
  ),
  'fifty-thirty-twenty': (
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
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a10 10 0 0 1 8.66 5H12V2Z" fill="currentColor" stroke="none" opacity="0.35" />
      <path
        d="M12 12 3.34 7a10 10 0 0 1 17.32 0L12 12Z"
        fill="currentColor"
        stroke="none"
        opacity="0.6"
      />
      <path d="M12 12v10a10 10 0 0 1-8.66-15L12 12Z" fill="currentColor" stroke="none" />
    </svg>
  ),
  'emergency-fund': (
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
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  ),
  'weekly-savings': (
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
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  ),
  'debt-payoff': (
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
      <path d="M3 18h14a4 4 0 0 0 0-8 6 6 0 0 0-11.6-1.6A3.5 3.5 0 0 0 3 18Z" />
      <path d="m8 12-3 3 3 3" />
    </svg>
  ),
  'compound-growth': (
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
      <path d="M3 21h18" />
      <path d="M5 21V13M10 21V9M15 21V6M20 21V3" />
    </svg>
  ),
  'purchase-cost': (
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
      <circle cx="12" cy="12" r="10" />
      <path d="M12 8v4l2.5 2.5" />
      <path d="M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18M3 12h18" />
    </svg>
  ),
  'savings-rate': (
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
      <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
      <path d="m19 9 2 2-2 2" />
    </svg>
  ),
  'skip-habit': (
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
      <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
      <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
      <path d="M6 2v2M10 2v2M14 2v2" />
    </svg>
  ),
  'paycheck-planner': (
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
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
      <path d="M6 15h4" />
    </svg>
  ),
};

export default function CalculatorsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
      <PageHero
        eyebrow="Free tools"
        title="Calculators that do the math for you"
        lede="The same deterministic math that powers our articles. No sign-up, no tracking scripts beyond optional analytics, no nonsense."
      />
      <div className="mt-10 grid gap-5 md:grid-cols-2">
        {CALCULATORS.map((c) => (
          <Link
            key={c.id}
            href={c.path}
            className="group relative overflow-hidden rounded-card border border-line-soft bg-surface p-7 shadow-card transition-all hover:-translate-y-1 hover:shadow-lift"
          >
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[3px] origin-left scale-x-0 bg-gradient-to-r from-brand to-accent-warm transition-transform duration-300 group-hover:scale-x-100"
            />
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand-strong transition-colors group-hover:bg-brand group-hover:text-page">
              {CALC_ICONS[c.id] ?? CALC_ICONS['savings-goal']}
            </span>
            <p className="mt-4 font-display text-2xl font-bold tracking-tight text-brand-strong group-hover:text-brand">
              {c.name}
            </p>
            <p className="mt-2 leading-relaxed text-fg-muted">{c.description}</p>
            <p className="mt-4 flex items-center gap-1.5 text-sm font-semibold text-brand">
              Open calculator
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                className="transition-transform duration-200 group-hover:translate-x-1"
                aria-hidden="true"
              >
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </p>
          </Link>
        ))}
      </div>
    </div>
  );
}
