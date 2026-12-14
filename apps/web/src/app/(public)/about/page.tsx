import { publicMetadata } from '@/lib/public-metadata';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getDb } from '@budgettrellis/database';
import { project } from '@budgettrellis/config';
import { PageHero } from '@/components/public/PageHero';

export const revalidate = 3600; // ISR: static + periodic regeneration; on-demand on publish

export const metadata: Metadata = publicMetadata(
  'About',
  `Who is behind ${project.brandName} and how our content is made.`,
  '/about',
);

export default async function AboutPage() {
  const authors = await getDb()
    .author.findMany({ take: 3 })
    .catch(() => []);
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">
      <PageHero
        eyebrow="About"
        title={`Why ${project.brandName} exists`}
        lede="For one audience: young adults who want budgeting to feel simple rather than intimidating."
      />
      <div className="prose prose-sm mt-10 max-w-none">
        <p>
          If spreadsheets make your eyes glaze over and every finance app you&apos;ve tried lasted
          eleven days, you&apos;re exactly who we write for.
        </p>
        <h2>How our content is made</h2>
        <p>
          Every article combines editorial writing with deterministic math. Numbers in our guides —
          savings breakdowns, budget splits, challenge schedules — are computed by the same
          calculators you can use on this site, then checked by an automated QA system before a
          human editor approves anything for publication.
        </p>
        <h2>What we are not</h2>
        <p>
          We are not financial advisors, and nothing on this site is individualized financial
          advice. We don&apos;t sell courses, pickups, or get-rich schemes. When we reference
          general rules of thumb, we label them as exactly that. See the{' '}
          <Link href="/disclaimer">financial disclaimer</Link> for details.
        </p>
        <h2>Our editorial team</h2>
        {authors.map((a) => (
          <div
            key={a.id}
            className="not-prose mb-4 flex gap-4 rounded-card border border-line-soft bg-surface p-5 shadow-card"
          >
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft font-display text-base font-bold text-brand-strong"
              aria-hidden="true"
            >
              {a.name.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="font-display text-lg font-bold text-brand-strong">{a.name}</p>
              <p className="mt-1 text-sm leading-relaxed text-fg-muted">{a.bio}</p>
            </div>
          </div>
        ))}
        <h2>Contact</h2>
        <p>
          Questions, corrections, or topic requests? <Link href="/contact">We read everything</Link>
          .
        </p>
      </div>
    </div>
  );
}
