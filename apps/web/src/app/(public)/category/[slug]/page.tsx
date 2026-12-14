import { publicMetadata } from '@/lib/public-metadata';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getDb } from '@budgettrellis/database';
import { EmptyArticles } from '@/components/public/EmptyArticles';
import { ArticleCard } from '@/components/public/ArticleCard';
import { Breadcrumb } from '@/components/public/Breadcrumb';

export const revalidate = 300; // ISR: static + periodic regeneration; on-demand on publish

async function getCategory(slug: string) {
  return getDb()
    .category.findFirst({ where: { slug, project: { key: 'budgettrellis' } } })
    .catch(() => null);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategory(slug);
  if (!category) return {};
  return publicMetadata(
    category.name,
    category.description || `${category.name} guides from BudgetTrellis.`,
    `/category/${category.slug}`,
  );
}

export default async function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const category = await getCategory(slug);
  if (!category) notFound();
  const articles = await getDb().article.findMany({
    where: { status: 'PUBLISHED', categoryId: category.id },
    orderBy: { publishedAt: 'desc' },
    include: { category: true },
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
      <Breadcrumb
        items={[
          { href: '/', label: 'Home' },
          { href: '/articles', label: 'Articles' },
          { label: category.name },
        ]}
      />
      <header className="max-w-2xl">
        <p className="eyebrow mb-3 flex items-center gap-3 text-brand">
          <span aria-hidden="true" className="h-px w-8 bg-accent-warm" />
          Topic
        </p>
        <h1 className="font-display text-4xl font-bold text-balance text-brand-strong sm:text-5xl">
          {category.name}
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-fg-muted">{category.description}</p>
        <p className="mt-4">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand-strong">
            {articles.length} {articles.length === 1 ? 'article' : 'articles'}
          </span>
        </p>
      </header>
      <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {articles.map((a) => (
          <ArticleCard key={a.id} article={a} />
        ))}
      </div>
      {articles.length === 0 ? <EmptyArticles /> : null}
    </div>
  );
}
