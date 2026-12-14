import { briefLifecycleLabel } from '@/components/admin/authoring-lifecycle';
import { getDb } from '@budgettrellis/database';
import { AdminCard, StatusBadge, EmptyRow } from '@/components/admin/ui';
import { TopicCreateForm } from '@/components/admin/TopicForms';
import { TopicRowActions } from '@/components/admin/TopicRowActions';

export const dynamic = 'force-dynamic';

export default async function TopicsPage() {
  const db = getDb();
  const [topics, categories, activeJobs, failedJobs] = await Promise.all([
    db.topic.findMany({
      orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
      include: {
        category: { select: { name: true } },
        brief: { select: { id: true, angle: true, generationMeta: true } },
        article: { select: { id: true, title: true } },
      },
    }),
    db.category.findMany({ orderBy: { name: 'asc' }, select: { name: true, slug: true } }),
    // Active generation jobs power the duplicate-safe Generate state in rows.
    db.generationJob.findMany({
      where: {
        type: 'GENERATE_ARTICLE',
        status: { in: ['PENDING', 'RUNNING'] },
        topicId: { not: null },
      },
      select: { topicId: true, status: true },
    }),
    db.generationJob.findMany({
      where: { type: 'GENERATE_ARTICLE', status: 'FAILED', topicId: { not: null } },
      select: { topicId: true, error: true },
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  const activeByTopic = new Map(activeJobs.map((j) => [j.topicId, j.status]));
  const failedTopicIds = new Set(failedJobs.map((j) => j.topicId));

  return (
    <div className="space-y-6">
      <div className="admin-pagehead">
        <div>
          <h1>Topic backlog</h1>
          <p>Plan what the pipeline writes next. Priority topics generate first.</p>
        </div>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <AdminCard title={`${topics.length} topics`}>
          <div className="overflow-x-auto">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Topic</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>Prio</th>
                  <th className="py-2 text-right">Pipeline</th>
                </tr>
              </thead>
              <tbody>
                {topics.length === 0 ? (
                  <EmptyRow colSpan={5}>No topics yet — add your first idea on the right.</EmptyRow>
                ) : (
                  topics.map((t) => (
                    <tr key={t.id} className="border-b border-line/60 align-top last:border-0">
                      <td className="py-3 pr-3">
                        <p className="font-medium text-fg">{t.title}</p>
                        {t.primaryKeyword ? (
                          <p className="text-xs text-fg-muted">kw: {t.primaryKeyword}</p>
                        ) : null}
                        {t.brief ? (
                          <p className="mt-1 line-clamp-2 text-xs text-fg-muted italic">
                            “{t.brief.angle}”
                            {(() => {
                              const label = briefLifecycleLabel(t.brief.generationMeta, {
                                title: t.title,
                                primaryKeyword: t.primaryKeyword,
                                secondaryKeywords: t.secondaryKeywords,
                                notes: t.notes ?? '',
                                searchIntent: t.searchIntent,
                                pinterestIntent: t.pinterestIntent,
                              });
                              return label ? ` · ${label}` : '';
                            })()}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3 pr-3 text-fg-muted">{t.category?.name ?? '—'}</td>
                      <td className="py-3 pr-3">
                        <StatusBadge status={t.status} />
                      </td>
                      <td className="py-3 pr-3">
                        <TopicRowActions
                          topicId={t.id}
                          priority={t.priority}
                          status={t.status}
                          hasBrief={Boolean(t.brief)}
                          hasArticle={Boolean(t.article)}
                          activeJobStatus={activeByTopic.get(t.id) ?? null}
                          hasFailedJob={failedTopicIds.has(t.id)}
                        />
                      </td>
                      <td className="py-3 text-right">
                        {t.article ? (
                          <a
                            href={`/admin/articles/${t.article.id}`}
                            className="text-xs font-semibold text-brand hover:underline"
                          >
                            article →
                          </a>
                        ) : null}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </AdminCard>

        <TopicCreateForm categories={categories.map((c) => ({ name: c.name, slug: c.slug }))} />
      </div>
    </div>
  );
}
