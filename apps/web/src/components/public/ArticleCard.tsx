import Link from 'next/link';
import type { Article, Category } from '@budgettrellis/database';

type ArticleWithCategory = Pick<
  Article,
  'title' | 'slug' | 'excerpt' | 'readingMinutes' | 'publishedAt' | 'updatedAt'
> & { category: Pick<Category, 'name' | 'slug'> | null };

export function ArticleCard({
  article,
  featured = false,
}: {
  article: ArticleWithCategory;
  featured?: boolean;
}) {
  const date = article.publishedAt ?? article.updatedAt;
  return (
    <article
      className={`group relative flex flex-col overflow-hidden rounded-2xl border border-line-soft bg-surface p-6 shadow-card transition-all duration-300 hover:-translate-y-1 hover:shadow-lift ${
        featured ? 'md:col-span-2 md:p-10' : ''
      }`}
    >
      {/* Subtle top gradient accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-brand to-accent-warm opacity-0 transition-opacity duration-300 group-hover:opacity-100"
      />

      {/* Category chip */}
      {article.category ? (
        <Link
          href={`/category/${article.category.slug}`}
          className="mb-4 inline-flex w-fit items-center gap-1.5 rounded-full bg-ok-soft px-3 py-1 text-[11px] font-bold tracking-wide text-ok uppercase transition-colors hover:bg-ok hover:text-page"
        >
          {article.category.name}
        </Link>
      ) : null}

      {/* Title */}
      <h3
        className={`font-display font-bold leading-[1.15] tracking-tight text-brand-strong transition-colors duration-200 group-hover:text-brand ${
          featured ? 'text-3xl sm:text-4xl' : 'text-xl'
        }`}
      >
        <Link href={`/article/${article.slug}`} className="after:absolute after:inset-0">
          {article.title}
        </Link>
      </h3>

      {/* Excerpt */}
      <p
        className={`mt-3 flex-1 leading-relaxed text-fg-muted ${
          featured ? 'mt-4 text-lg' : 'text-sm'
        }`}
      >
        {article.excerpt}
      </p>

      {/* Meta row */}
      <div className="mt-5 flex items-center gap-3 border-t border-line-soft pt-4 text-xs font-medium text-fg-subtle">
        <time dateTime={(date ?? new Date()).toISOString()}>
          {date
            ? new Date(date).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })
            : ''}
        </time>
        <span aria-hidden="true" className="text-line-strong">
          ·
        </span>
        <span className="flex items-center gap-1">
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <path d="M12 6v6l4 2" />
          </svg>
          {article.readingMinutes} min
        </span>
        <span className="ml-auto flex items-center gap-1 font-semibold text-brand opacity-0 transition-opacity duration-300 group-hover:opacity-100">
          Read
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            aria-hidden="true"
          >
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </span>
      </div>
    </article>
  );
}
