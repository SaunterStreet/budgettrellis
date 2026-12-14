import { notFound } from 'next/navigation';
import type { Block } from '@budgettrellis/content-engine';
import { getDb } from '@budgettrellis/database';
import { AdminCard } from '@/components/admin/ui';
import { ArticleEditor } from '@/components/admin/ArticleEditor';

export const dynamic = 'force-dynamic';

/**
 * Minimal structured manual editor: title/excerpt/SEO fields plus a
 * block-by-block editor. No arbitrary HTML — everything is validated against
 * the canonical block schema server-side, and saving creates a new
 * HUMAN_EDIT revision that invalidates stale QA.
 */
export default async function EditArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const article = await db.article.findUnique({
    where: { id },
    include: { revisions: { orderBy: { version: 'desc' }, take: 1 } },
  });
  if (!article) notFound();
  if (article.status === 'PUBLISHED') {
    return (
      <AdminCard title="Article is published">
        <p className="text-sm text-fg-muted">
          Editing published articles is disabled. Archive or unpublish first.
        </p>
      </AdminCard>
    );
  }
  const blocks = ((article.content as { blocks?: Block[] } | null)?.blocks ?? []) as Block[];
  const revisionVersion = article.revisions[0]?.version ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-bold text-brand-strong">Edit article</h1>
        <p className="text-sm text-fg-muted">
          {article.title} · editing revision v{revisionVersion}. Saving creates a new revision and
          requires a QA re-run.
        </p>
      </div>
      <ArticleEditor
        articleId={article.id}
        revisionVersion={revisionVersion}
        initial={{
          title: article.title,
          excerpt: article.excerpt,
          seoTitle: article.seoTitle,
          seoDescription: article.seoDescription,
          blocks,
        }}
      />
    </div>
  );
}
