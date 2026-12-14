import { publicMetadata } from '@/lib/public-metadata';
import Link from 'next/link';
import type { Metadata } from 'next';
import { getDb } from '@budgettrellis/database';
import { EmptyArticles } from '@/components/public/EmptyArticles';
import { ArticleCard } from '@/components/public/ArticleCard';

export const revalidate = 300; // ISR: static + periodic regeneration; on-demand on publish

export const metadata: Metadata = publicMetadata(
  'All articles',
  'Every BudgetTrellis guide: budgeting, saving money, challenges, paycheck planning, and more.',
  '/articles',
);

const PAGE_SIZE = 12;

export default async function ArticlesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page } = await searchParams;
  const numeric = Number(page ?? '1');
  const current = Number.isSafeInteger(numeric) && numeric > 0 && numeric <= 100000 ? numeric : 1;
  const db = getDb();
  const [articles, total, categories] = await Promise.all([
    db.article.findMany({
      where: { status: 'PUBLISHED' },
      orderBy: { publishedAt: 'desc' },
      skip: (current - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { category: true },
    }),
    db.article.count({ where: { status: 'PUBLISHED' } }),
    db.category.findMany({
      where: { project: { key: 'budgettrellis' } },
      orderBy: { name: 'asc' },
    }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
      <header className="max-w-2xl">
        <p className="eyebrow mb-3 flex items-center gap-3 text-brand">
          <span aria-hidden="true" className="h-px w-8 bg-accent-warm" />
          The reading list
        </p>
        <h1 className="font-display text-4xl font-bold text-balance text-brand-strong sm:text-5xl">
          All articles
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-fg-muted">
          {total} {total === 1 ? 'guide' : 'guides'} — honest math, small systems, zero judgment.
          Free forever, no sign-up.
        </p>
      </header>
      <nav aria-label="Categories" className="mt-8 flex flex-wrap gap-2">
        {categories.map((c) => (
          <Link
            key={c.id}
            href={`/category/${c.slug}`}
            className="inline-flex min-h-10 items-center rounded-full border border-line-soft bg-surface px-4 text-sm font-medium text-fg-muted shadow-card transition-all hover:-translate-y-0.5 hover:border-brand hover:text-brand"
          >
            {c.name}
          </Link>
        ))}
      </nav>
      <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {articles.map((a) => (
          <ArticleCard key={a.id} article={a} />
        ))}
      </div>
      {articles.length === 0 ? <EmptyArticles /> : null}
      {pages > 1 ? (
        <nav aria-label="Pages" className="mt-10 flex justify-center gap-2">
          {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
            <Link
              key={p}
              href={`/articles?page=${p}`}
              aria-current={p === current ? 'page' : undefined}
              className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold tabular-nums transition-colors ${
                p === current
                  ? 'bg-brand-strong text-page shadow-btn'
                  : 'text-fg-muted hover:bg-surface-alt hover:text-brand-strong'
              }`}
            >
              {p}
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
