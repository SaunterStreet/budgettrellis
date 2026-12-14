import { publicMetadata } from '@/lib/public-metadata';
import { SearchBar } from '@/components/public/SearchBar';
import { EmptyArticles } from '@/components/public/EmptyArticles';
import type { Metadata } from 'next';
import { getDb } from '@budgettrellis/database';
import { ArticleCard } from '@/components/public/ArticleCard';

export const metadata: Metadata = {
  ...publicMetadata('Search', 'Search BudgetTrellis articles.', '/search'),
  robots: { index: false },
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const query = (q ?? '').trim().slice(0, 100);
  const articles = query
    ? await getDb()
        .article.findMany({
          where: {
            status: 'PUBLISHED',
            OR: [
              { title: { contains: query, mode: 'insensitive' } },
              { excerpt: { contains: query, mode: 'insensitive' } },
              { seoDescription: { contains: query, mode: 'insensitive' } },
            ],
          },
          orderBy: { publishedAt: 'desc' },
          take: 24,
          include: { category: true },
        })
        .catch(() => [])
    : [];

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
      <header className="max-w-2xl">
        <p className="eyebrow mb-3 flex items-center gap-3 text-brand">
          <span aria-hidden="true" className="h-px w-8 bg-accent-warm" />
          Search
        </p>
        <h1 className="font-display text-4xl font-bold text-brand-strong">
          Find your exact question
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-fg-muted">
          Search for a topic, a saving goal, or a budgeting question.
        </p>
      </header>
      <div className="mt-8 max-w-xl">
        <SearchBar id="page-search" defaultQuery={query} key={query} />
      </div>
      {query ? (
        <p className="mt-4 break-words text-sm text-fg-muted">
          {articles.length} result{articles.length === 1 ? '' : 's'} for{' '}
          <span className="font-semibold text-fg">“{query}”</span>
        </p>
      ) : null}
      {query && articles.length === 0 ? (
        <div className="mt-8">
          <EmptyArticles
            title="No guides found just yet"
            description="Try a different word or explore our calculators while the reading list grows."
          />
        </div>
      ) : null}
      <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {articles.map((a) => (
          <ArticleCard key={a.id} article={a} />
        ))}
      </div>
    </div>
  );
}
