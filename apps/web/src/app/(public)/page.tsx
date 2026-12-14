import { publicMetadata } from '@/lib/public-metadata';
import Link from 'next/link';
import type { Metadata } from 'next';
import { getDb } from '@budgettrellis/database';
import { CALCULATORS } from '@budgettrellis/finance';
import { project, siteUrl } from '@budgettrellis/config';
import { EmptyArticles } from '@/components/public/EmptyArticles';
import { ArticleCard } from '@/components/public/ArticleCard';

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  return {
    ...publicMetadata(
      `${project.brandName} — ${project.tagline}`,
      'Practical budgeting guides, savings challenges, and free calculators. Small systems, honest math, zero judgment.',
      '/',
    ),
    title: { absolute: `${project.brandName} — ${project.tagline}` },
  };
}

async function getData() {
  try {
    const db = getDb();
    const [articles, categories] = await Promise.all([
      db.article.findMany({
        where: { status: 'PUBLISHED' },
        orderBy: { publishedAt: 'desc' },
        take: 7,
        include: { category: true },
      }),
      db.category.findMany({
        where: { project: { key: project.key } },
        orderBy: { name: 'asc' },
      }),
    ]);
    return { articles, categories };
  } catch {
    return { articles: [], categories: [] };
  }
}

/** Section header: eyebrow + display title, shared rhythm across the homepage. */
function SectionHead({
  eyebrow,
  title,
  href,
  linkLabel,
}: {
  eyebrow: string;
  title: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="eyebrow text-brand">{eyebrow}</p>
        <h2 className="font-display mt-1 text-3xl font-bold tracking-tight text-brand-strong sm:text-4xl">
          {title}
        </h2>
      </div>
      {href && linkLabel ? (
        <Link
          href={href}
          className="group inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-bold whitespace-nowrap text-brand"
        >
          {linkLabel}
          <svg
            className="transition-transform duration-200 group-hover:translate-x-1"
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
      ) : null}
    </div>
  );
}

export default async function HomePage() {
  const { articles, categories } = await getData();
  const [lead, ...rest] = articles;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: project.brandName,
    url: siteUrl(),
    description: project.tagline,
    publisher: { '@type': 'Organization', name: project.brandName, url: siteUrl() },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />

      {/* ============ HERO — editorial, warm, confident ============ */}
      <section className="lattice-bg relative overflow-hidden border-b border-line-soft">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, color-mix(in srgb, var(--bt-brand-soft) 30%, transparent) 0%, transparent 60%)',
          }}
        />
        <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:py-28">
          <p className="eyebrow mb-6 flex items-center gap-3 text-brand">
            <span aria-hidden="true" className="h-px w-8 bg-accent-warm" />
            Budgeting for humans
          </p>

          <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr] lg:items-end lg:gap-16">
            <h1 className="font-display max-w-2xl text-5xl leading-[1.05] font-bold tracking-tight text-balance text-brand-strong sm:text-6xl xl:text-7xl">
              Simple systems to make your money{' '}
              <span className="relative inline-block">
                <span className="relative z-10">grow</span>
                <svg
                  className="absolute -bottom-1 left-0 z-0 w-full"
                  viewBox="0 0 120 8"
                  fill="none"
                  aria-hidden="true"
                  style={{ height: '6px' }}
                >
                  <path
                    d="M2 6C20 2 40 2 60 4s40 2 58-2"
                    stroke="var(--bt-accent)"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              .
            </h1>

            <div className="max-w-xl lg:pb-3">
              <div className="hidden border-l-2 border-line-strong lg:block lg:pl-8">
                <p className="text-lg leading-relaxed text-fg-muted">
                  {project.brandName} is for people who are bad at budgeting — the ones who&apos;ve
                  quit three apps and abandoned every spreadsheet. Small systems, honest math, zero
                  judgment.
                </p>
              </div>
              <p className="text-lg leading-relaxed text-fg-muted lg:hidden">
                {project.brandName} is for people who are bad at budgeting. Small systems, honest
                math, zero judgment.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link
                  href="/calculators"
                  className="group inline-flex min-h-12 items-center gap-2 rounded-full bg-brand-strong px-7 py-3 text-base font-bold text-page shadow-[0_4px_14px_color-mix(in_srgb,var(--bt-brand-strong)_25%,transparent)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-brand"
                >
                  Try the calculators
                  <svg
                    className="transition-transform duration-200 group-hover:translate-x-1"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    aria-hidden="true"
                  >
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                </Link>
                <Link
                  href="#categories"
                  className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-brand-strong underline-offset-4 transition-colors hover:underline"
                >
                  Explore topics
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    aria-hidden="true"
                  >
                    <path d="M12 5v14M5 12l7 7 7-7" />
                  </svg>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============ LATEST ARTICLES ============ */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6" aria-labelledby="latest">
        <SectionHead
          eyebrow="The blog"
          title="Fresh from the garden"
          href="/articles"
          linkLabel="All articles"
        />
        {articles.length === 0 ? (
          <EmptyArticles />
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {lead ? <ArticleCard article={lead} featured /> : null}
            {rest.map((a) => (
              <ArticleCard key={a.id} article={a} />
            ))}
          </div>
        )}
      </section>

      {/* ============ CATEGORIES ============ */}
      <section className="border-y border-line-soft bg-surface-alt" aria-labelledby="categories">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <SectionHead eyebrow="Topics" title="Pick your thing" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {categories.map((c) => (
              <Link
                key={c.id}
                href={`/category/${c.slug}`}
                className="group relative overflow-hidden rounded-xl border border-line-soft bg-surface p-6 shadow-card transition-all duration-300 hover:-translate-y-1 hover:shadow-lift"
              >
                <div
                  aria-hidden="true"
                  className="absolute top-0 left-0 h-full w-[3px] bg-brand opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                />
                <h3 className="font-display text-lg font-bold tracking-tight text-brand-strong transition-colors group-hover:text-brand">
                  {c.name}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-fg-muted">{c.description}</p>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-brand opacity-0 transition-all duration-300 group-hover:opacity-100">
                  Explore
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    aria-hidden="true"
                  >
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ============ CALCULATORS ============ */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6" aria-labelledby="calcs">
        <SectionHead
          eyebrow="Free tools"
          title="Calculators that do the math for you"
          href="/calculators"
          linkLabel="All calculators"
        />
        <p className="-mt-4 mb-8 max-w-xl text-base leading-relaxed text-fg-muted">
          A clear starting point for your next money decision. No sign-up, no email — just your
          numbers.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CALCULATORS.slice(0, 8).map((c) => (
            <Link
              key={c.id}
              href={c.path}
              className="group relative overflow-hidden rounded-xl border border-line-soft bg-surface p-6 shadow-card transition-all duration-300 hover:-translate-y-1 hover:shadow-lift"
            >
              <div
                aria-hidden="true"
                className="absolute top-0 left-0 h-full w-[3px] bg-accent-warm opacity-0 transition-opacity duration-300 group-hover:opacity-100"
              />
              <p className="font-display text-lg font-bold tracking-tight text-brand-strong transition-colors group-hover:text-brand">
                {c.name}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-fg-muted">{c.description}</p>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
