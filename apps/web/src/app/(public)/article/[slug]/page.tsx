import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getDb } from '@budgettrellis/database';
import type { Block } from '@budgettrellis/content-engine';
import { project, siteUrl } from '@budgettrellis/config';
import { ArticleBlocks, extractHeadings } from '@/components/public/ArticleBlocks';
import { AdSlot, InArticleAd } from '@/components/public/AdSlot';
import {
  ReadingProgress,
  BackToTop,
  PinterestSave,
  CopyLink,
} from '@/components/public/ArticleEngagement';
import { AttributionLanding } from '@/components/public/AttributionLanding';
import { AttributionBeacon } from '@/components/public/AttributionBeacon';
import { Breadcrumb } from '@/components/public/Breadcrumb';

export const dynamic = 'force-static';
export const revalidate = 300;

// Pre-render known articles at build; ISR revalidates at runtime. On a
// build without a reachable DB this returns [] and pages render on first
// request then cache.
export async function generateStaticParams() {
  try {
    const articles = await getDb().article.findMany({
      where: { status: 'PUBLISHED' },
      select: { slug: true },
    });
    return articles.map((a) => ({ slug: a.slug }));
  } catch {
    return [];
  }
} // ISR: regenerate at most every 5 minutes; on-demand via revalidatePath on publish

async function getArticle(slug: string) {
  return getDb()
    .article.findFirst({
      where: { slug, status: 'PUBLISHED' },
      include: {
        category: true,
        author: true,
        topic: { select: { primaryKeyword: true } },
      },
    })
    .catch(() => null);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await getArticle(slug);
  if (!article) return {};
  // Canonical is always THIS site's clean article URL (never a tracking
  // variant, and never a stale stored host from another environment).
  const canonicalPath = `/article/${article.slug}`;
  const stored = article.canonicalUrl;
  const canonical = stored && stored.startsWith(`${siteUrl()}/`) ? stored : canonicalPath;
  return {
    title: article.seoTitle || article.title,
    description: article.seoDescription || article.excerpt,
    alternates: { canonical },
    openGraph: {
      type: 'article',
      url: article.canonicalUrl ?? `${siteUrl()}/article/${article.slug}`,
      title: article.seoTitle || article.title,
      description: article.seoDescription || article.excerpt,
      publishedTime: article.publishedAt?.toISOString(),
      modifiedTime: article.updatedAt.toISOString(),
      siteName: project.brandName,
    },
    twitter: {
      card: 'summary_large_image',
      title: article.seoTitle || article.title,
      description: article.seoDescription || article.excerpt,
    },
  };
}

function fmtDate(d: Date | null): string {
  return d
    ? new Date(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : '';
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = await getArticle(slug);
  if (!article) notFound();

  // Attribution is recorded client-side (AttributionLanding component) so
  // this page can be statically generated and served from the edge cache.
  const articleId = article.id;
  const articleSlug = article.slug;

  const blocks = ((article.content as { blocks?: Block[] } | null)?.blocks ?? []) as Block[];
  const headings = extractHeadings(blocks);
  let prev: { title: string; slug: string } | null = null;
  let next: { title: string; slug: string } | null = null;
  try {
    const [p, n] = await getDb().$transaction([
      getDb().article.findFirst({
        where: {
          status: 'PUBLISHED',
          publishedAt: { lt: article.publishedAt ?? article.updatedAt },
        },
        orderBy: { publishedAt: 'desc' },
        select: { title: true, slug: true },
      }),
      getDb().article.findFirst({
        where: {
          status: 'PUBLISHED',
          publishedAt: { gt: article.publishedAt ?? article.updatedAt },
        },
        orderBy: { publishedAt: 'asc' },
        select: { title: true, slug: true },
      }),
    ]);
    prev = p as { title: string; slug: string } | null;
    next = n as { title: string; slug: string } | null;
  } catch {
    /* DB-less build — prev/next render as absent */
  }
  const related = await getDb().article.findMany({
    where: {
      status: 'PUBLISHED',
      id: { not: article.id },
      OR: article.category
        ? [{ categoryId: article.category.id }, { category: { slug: 'saving-money' } }]
        : undefined,
    },
    orderBy: { publishedAt: 'desc' },
    take: 3,
    include: { category: true },
  });

  const url = `${siteUrl()}/article/${article.slug}`;
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: article.title,
      description: article.seoDescription || article.excerpt,
      datePublished: article.publishedAt?.toISOString(),
      dateModified: article.updatedAt.toISOString(),
      author: { '@type': 'Organization', name: article.author?.name ?? project.brandName },
      publisher: {
        '@type': 'Organization',
        name: project.brandName,
        url: siteUrl(),
      },
      mainEntityOfPage: url,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: siteUrl() },
        { '@type': 'ListItem', position: 2, name: 'Articles', item: `${siteUrl()}/articles` },
        ...(article.category
          ? [
              {
                '@type': 'ListItem',
                position: 3,
                name: article.category.name,
                item: `${siteUrl()}/category/${article.category.slug}`,
              },
            ]
          : []),
        { '@type': 'ListItem', position: article.category ? 4 : 3, name: article.title, item: url },
      ],
    },
  ];

  const canonicalArticleUrl = `${siteUrl()}/article/${article.slug}`;
  const shareDescription = article.seoDescription || article.excerpt || '';

  return (
    <>
      <ReadingProgress />
      <BackToTop />
      {jsonLd.map((schema, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }}
        />
      ))}
      <AttributionLanding articleId={articleId} articleSlug={articleSlug} />
      <AttributionBeacon articleId={articleId} />

      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
        <Breadcrumb
          items={[
            { href: '/', label: 'Home' },
            { href: '/articles', label: 'Articles' },
            ...(article.category
              ? [{ href: `/category/${article.category.slug}`, label: article.category.name }]
              : []),
          ]}
        />

        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_300px]">
          <article className="min-w-0 max-w-3xl">
            <header>
              <div className="flex flex-wrap items-center gap-2">
                {article.category ? (
                  <Link
                    href={`/category/${article.category.slug}`}
                    className="inline-flex items-center rounded-full bg-ok-soft px-3 py-1 text-[11px] font-bold tracking-wide text-ok uppercase transition-colors hover:bg-ok hover:text-page"
                  >
                    {article.category.name}
                  </Link>
                ) : null}
                <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-alt px-3 py-1 text-[11px] font-bold tracking-wide text-fg-muted uppercase">
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <path d="M12 6v6l4 2" />
                  </svg>
                  {article.readingMinutes} min read
                </span>
              </div>
              <h1 className="mt-5 font-display text-3xl leading-[1.12] font-bold break-words text-balance text-brand-strong sm:text-[2.75rem]">
                {article.title}
              </h1>
              <p className="mt-4 text-lg leading-relaxed text-fg-muted">{article.excerpt}</p>
              <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-line-soft py-3.5 text-sm text-fg-muted">
                {article.author ? (
                  <span className="flex items-center gap-2 font-medium text-fg">
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand-strong"
                      aria-hidden="true"
                    >
                      {article.author.name.slice(0, 1).toUpperCase()}
                    </span>
                    By <span itemProp="author">{article.author.name}</span>
                  </span>
                ) : null}
                {article.publishedAt ? (
                  <span>
                    Published{' '}
                    <time dateTime={article.publishedAt.toISOString()}>
                      {fmtDate(article.publishedAt)}
                    </time>
                  </span>
                ) : null}
                <span className="text-fg-subtle">
                  Updated{' '}
                  <time dateTime={article.updatedAt.toISOString()}>
                    {fmtDate(article.updatedAt)}
                  </time>
                </span>
              </div>
            </header>

            {/* Mobile TOC — collapsible; the desktop sticky TOC lives in the sidebar */}
            {headings.length >= 3 ? (
              <details className="mt-6 rounded-card border border-line-soft bg-surface-alt/60 p-4 lg:hidden">
                <summary className="cursor-pointer text-sm font-bold tracking-wide text-fg-muted uppercase">
                  On this page ({headings.length} sections)
                </summary>
                <ul className="mt-3 space-y-2 text-sm">
                  {headings.map((h) => (
                    <li key={h.id}>
                      <a href={`#${h.id}`} className="text-brand-strong hover:text-brand">
                        {h.text}
                      </a>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}

            <div className="mt-10">
              <ArticleBlocks blocks={blocks} />
            </div>

            <InArticleAd />

            {/* Engagement: the Pinterest loop — save back to Pinterest, copy the clean link */}
            <div className="mt-10 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line-soft bg-surface-alt/60 px-5 py-4">
              <span className="eyebrow text-fg-muted">Found this useful?</span>
              <div className="flex flex-wrap gap-2">
                <PinterestSave
                  url={canonicalArticleUrl}
                  title={article.title}
                  description={shareDescription}
                />
                <CopyLink url={canonicalArticleUrl} />
              </div>
            </div>

            {article.author ? (
              <aside className="mt-12 flex gap-4 rounded-card border border-line-soft bg-surface p-6 shadow-card">
                <span
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-soft font-display text-lg font-bold text-brand-strong"
                  aria-hidden="true"
                >
                  {article.author.name.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="eyebrow text-fg-subtle">Written by</p>
                  <p className="mt-0.5 font-display text-lg font-bold text-brand-strong">
                    {article.author.name}
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">
                    {article.author.bio}
                  </p>
                </div>
              </aside>
            ) : null}

            {prev || next ? (
              <nav aria-label="More articles" className="mt-10 grid gap-3 sm:grid-cols-2">
                {prev ? (
                  <Link
                    href={`/article/${prev.slug}`}
                    className="group flex flex-col rounded-card border border-line-soft bg-surface p-5 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift"
                  >
                    <p className="flex items-center gap-1.5 text-xs font-bold tracking-widest text-fg-subtle uppercase">
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        aria-hidden="true"
                      >
                        <path d="M19 12H5M12 19l-7-7 7-7" />
                      </svg>
                      Read earlier
                    </p>
                    <p className="mt-2 font-display font-bold leading-snug text-brand-strong group-hover:text-brand">
                      {prev.title}
                    </p>
                  </Link>
                ) : (
                  <span aria-hidden="true" />
                )}
                {next ? (
                  <Link
                    href={`/article/${next.slug}`}
                    className="group flex flex-col rounded-card border border-line-soft bg-surface p-5 text-right shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift"
                  >
                    <p className="flex flex-row-reverse items-center gap-1.5 text-xs font-bold tracking-widest text-fg-subtle uppercase">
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
                      Read next
                    </p>
                    <p className="mt-2 font-display font-bold leading-snug text-brand-strong group-hover:text-brand">
                      {next.title}
                    </p>
                  </Link>
                ) : (
                  <span aria-hidden="true" />
                )}
              </nav>
            ) : null}

            <aside className="mt-8 rounded-card border-l-4 border-warn bg-surface-alt p-5 text-sm leading-relaxed text-fg-muted">
              <strong className="text-fg">Educational information only.</strong> This article is not
              individualized financial, tax, or legal advice. Calculations are illustrative examples
              computed from the inputs shown. Consult a qualified professional before making
              financial decisions. See our{' '}
              <Link href="/disclaimer" className="underline">
                full disclaimer
              </Link>
              .
            </aside>
          </article>

          <aside className="space-y-8 lg:sticky lg:top-28 lg:self-start">
            {headings.length >= 3 ? (
              <nav
                aria-label="Table of contents"
                className="rounded-card border border-line-soft bg-surface p-5 shadow-card"
              >
                <p className="eyebrow mb-3 text-fg-muted">On this page</p>
                <ul className="space-y-1 text-sm">
                  {headings.map((h) => (
                    <li key={h.id}>
                      <a
                        href={`#${h.id}`}
                        className="block border-l-2 border-line-soft py-1 pl-3 text-fg-muted transition-all hover:border-brand hover:text-brand-strong"
                      >
                        {h.text}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}
            <AdSlot name="article-sidebar" minHeight={280} />
            {related.length > 0 ? (
              <section aria-label="Related articles" className="space-y-3">
                <p className="eyebrow text-fg-muted">Keep reading</p>
                {related.map((r) => (
                  <Link
                    key={r.id}
                    href={`/article/${r.slug}`}
                    className="group block rounded-card border border-line-soft bg-surface p-4 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift"
                  >
                    <p className="font-display font-bold leading-snug text-brand-strong group-hover:text-brand">
                      {r.title}
                    </p>
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs text-fg-muted">
                      <svg
                        width="11"
                        height="11"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="12" r="10" />
                        <path d="M12 6v6l4 2" />
                      </svg>
                      {r.readingMinutes} min read
                    </p>
                  </Link>
                ))}
              </section>
            ) : null}
          </aside>
        </div>
      </div>
    </>
  );
}
