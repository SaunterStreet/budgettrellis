import { getDb } from '@budgettrellis/database';
import { AdminCard, StatusBadge, MetricCard } from '@/components/admin/ui';
import { TopicPipelineForm } from '@/components/admin/TopicPipelineForm';

export const dynamic = 'force-dynamic';

/**
 * Content Pipeline: the full funnel on one page.
 * Topics → Articles → Creatives → Pins → Revenue, with batch generation.
 */
export default async function PipelinePage() {
  const db = getDb();
  const [topics, articles, creatives, pins, revenue] = await Promise.all([
    db.topic.findMany({
      orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
      take: 30,
      include: { article: { select: { id: true, status: true, title: true } } },
    }),
    db.article.groupBy({ by: ['status'], _count: true }),
    db.creative.groupBy({ by: ['status'], _count: true }),
    db.pin.groupBy({ by: ['status'], _count: true }),
    db.revenueDaily.aggregate({ _sum: { revenueCents: true }, where: { isDemo: false } }),
  ]);

  const articleCount = (status: string) => articles.find((a) => a.status === status)?._count ?? 0;
  const creativeCount = (status: string) => creatives.find((c) => c.status === status)?._count ?? 0;
  const pinCount = (status: string) => pins.find((p) => p.status === status)?._count ?? 0;
  const ideaTopics = topics.filter((t) => t.status === 'IDEA' || t.status === 'PRIORITIZED');

  return (
    <div className="space-y-6">
      <div className="admin-pagehead">
        <div>
          <h1>Content Pipeline</h1>
          <p>
            The full funnel: topic ideas → generated articles → approved creatives → published pins
            → revenue.
          </p>
        </div>
      </div>

      {/* Funnel overview */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <MetricCard
          label="Topic ideas ready"
          value={String(ideaTopics.length)}
          hint="IDEA + PRIORITIZED topics with no article yet"
        />
        <MetricCard
          label="Articles in QA"
          value={String(articleCount('QA'))}
          hint="awaiting review or repair"
        />
        <MetricCard
          label="Ready to publish"
          value={String(articleCount('READY'))}
          hint="passed QA, awaiting human approval"
        />
        <MetricCard
          label="Creatives awaiting review"
          value={String(creativeCount('RENDERED'))}
          hint="rendered, in Creative Studio"
        />
        <MetricCard
          label="Pins ready to publish"
          value={String(pinCount('READY') + pinCount('SCHEDULED'))}
          hint="approved + scheduled, in Publishing Station"
        />
      </div>

      {/* Batch generation */}
      <TopicPipelineForm
        topics={ideaTopics.map((t) => ({
          id: t.id,
          title: t.title,
          priority: t.priority,
          status: t.status,
        }))}
      />

      {/* Topic queue */}
      <AdminCard title={`Topic queue (${topics.length})`}>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Priority</th>
              <th>Topic</th>
              <th>Status</th>
              <th>Article</th>
            </tr>
          </thead>
          <tbody>
            {topics.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-sm text-fg-muted">
                  No topics yet — add topic ideas to start the pipeline.
                </td>
              </tr>
            ) : (
              topics.map((t) => (
                <tr key={t.id}>
                  <td className="num font-bold">{t.priority}</td>
                  <td className="font-medium">{t.title}</td>
                  <td>
                    <StatusBadge status={t.status} />
                  </td>
                  <td>
                    {t.article ? (
                      <span className="text-sm text-brand">
                        <StatusBadge status={t.article.status} /> {t.article.title.slice(0, 40)}
                      </span>
                    ) : (
                      <span className="text-xs text-fg-muted">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </AdminCard>

      {/* Article funnel */}
      <AdminCard title="Article funnel">
        <div className="flex flex-wrap gap-3 text-sm">
          {['DRAFT', 'QA', 'READY', 'PUBLISHED', 'ARCHIVED'].map((st) => (
            <span
              key={st}
              className="rounded-lg border border-line-soft bg-surface-alt/50 px-3 py-2"
            >
              <b className="text-fg">{articleCount(st)}</b>{' '}
              <span className="text-fg-muted">{st}</span>
            </span>
          ))}
        </div>
      </AdminCard>

      {/* Creative funnel */}
      <AdminCard title="Creative funnel">
        <div className="flex flex-wrap gap-3 text-sm">
          {['RENDERED', 'APPROVED', 'REJECTED', 'SUPERSEDED'].map((st) => (
            <span
              key={st}
              className="rounded-lg border border-line-soft bg-surface-alt/50 px-3 py-2"
            >
              <b className="text-fg">{creativeCount(st)}</b>{' '}
              <span className="text-fg-muted">{st}</span>
            </span>
          ))}
        </div>
      </AdminCard>

      {/* Revenue summary */}
      <AdminCard title="Lifetime revenue (real, non-demo)">
        <p className="text-3xl font-bold text-brand-strong">
          ${(revenue._sum.revenueCents ? revenue._sum.revenueCents / 100 : 0).toFixed(2)}
        </p>
        <p className="mt-1 text-sm text-fg-muted">
          Across all providers, all time. Import revenue data in Admin → Revenue.
        </p>
      </AdminCard>
    </div>
  );
}
