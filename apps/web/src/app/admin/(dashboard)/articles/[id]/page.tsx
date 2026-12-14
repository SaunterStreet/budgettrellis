import { ContentPlanSummary } from '@/components/admin/ContentPlanSummary';
import { notFound } from 'next/navigation';
import type { Block, QaReport } from '@budgettrellis/content-engine';
import { contentIntent, creativeReadiness } from '@budgettrellis/content-engine';
import { getDb } from '@budgettrellis/database';
import { getQaRepairView } from '@budgettrellis/services';
import { siteUrl } from '@budgettrellis/config';
import { AdminCard, StatusBadge } from '@/components/admin/ui';
import { QaReportView } from '@/components/admin/QaReportView';
import { ArticleActions } from '@/components/admin/ArticleActions';
import { SourceVerifyRow } from '@/components/admin/SourceVerifyRow';
import { RepairPanel } from '@/components/admin/RepairPanel';
import { RepairResultView, type RepairResultData } from '@/components/admin/RepairResultView';
import { ArticleBlocks } from '@/components/public/ArticleBlocks';
import { CreativeCandidateGallery } from '@/components/admin/CreativeCandidateGallery';

export const dynamic = 'force-dynamic';

const REVISION_SOURCE_LABELS: Record<string, string> = {
  GENERATION: 'generated',
  AI_QA_REPAIR: 'AI QA repair',
  HUMAN_EDIT: 'manual edit',
};

export default async function ArticleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const article = await db.article.findUnique({
    where: { id },
    include: {
      category: true,
      author: true,
      topic: { include: { brief: true } },
      sources: true,
      revisions: { orderBy: { version: 'desc' }, take: 5 },
      creatives: { orderBy: { createdAt: 'desc' } },
    },
  });
  if (!article) notFound();

  const blocks = ((article.content as { blocks?: Block[] } | null)?.blocks ?? []) as Block[];
  // Creative readiness: pre-approval workflow view (intent + canonical
  // utilities). Distinct from article QA — a valid article can lack utility.
  const readiness = creativeReadiness(
    (article.content as { contentPlan?: unknown } | null)?.contentPlan,
    contentIntent(article.topic?.pinterestIntent ?? ''),
  );
  const qa = article.qaReport as unknown as QaReport | null;
  const repairView = await getQaRepairView(article.id);
  const currentVersion = article.revisions[0]?.version ?? 0;
  const lastRepair = article.lastQaRepair as unknown as (RepairResultData & { at?: string }) | null;
  const related = await db.article.findMany({
    where: {
      status: 'PUBLISHED',
      id: { not: article.id },
      OR: article.categoryId ? [{ categoryId: article.categoryId }] : undefined,
    },
    select: { id: true, title: true, slug: true },
    take: 6,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <StatusBadge status={article.status} />
            <span className="text-xs text-fg-muted">
              QA {article.qaScore ?? '—'} · revision v{currentVersion}
              {article.qaRevisionVersion != null && article.qaRevisionVersion !== currentVersion ? (
                <span className="ml-1 font-semibold text-warn">
                  (QA report is stale — v{article.qaRevisionVersion})
                </span>
              ) : null}{' '}
              · {article.readingMinutes} min ·{' '}
              {article.publishedAt
                ? `published ${new Date(article.publishedAt).toLocaleDateString()}`
                : 'unpublished'}
            </span>
          </div>
          <h1 className="mt-2 font-display text-xl font-bold text-brand-strong">{article.title}</h1>
          <p className="text-sm text-fg-muted">
            /{article.slug} · {article.category?.name ?? 'uncategorized'} ·{' '}
            <a
              href={`${siteUrl()}/article/${article.slug}`}
              target="_blank"
              rel="noreferrer"
              className="text-brand hover:underline"
            >
              preview ↗
            </a>
          </p>
        </div>
        <ArticleActions articleId={article.id} status={article.status} />
      </div>

      <ContentPlanSummary
        content={article.content}
        status={article.status}
        qa={article.qaReport}
        repair={article.lastQaRepair}
      />
      <CreativeCandidateGallery articleId={article.id} rows={article.creatives} />
      <section
        aria-label="Creative readiness"
        className={`rounded border p-3 text-sm ${
          readiness.state === 'READY'
            ? 'border-success/40 bg-success/10'
            : readiness.state === 'ARTIFACT_OPTIONAL'
              ? 'border-line-soft bg-surface'
              : 'border-warning/40 bg-warning/10'
        }`}
      >
        <p className="font-semibold">
          Creative readiness:{' '}
          {readiness.state === 'READY'
            ? 'READY'
            : readiness.state === 'ARTIFACT_OPTIONAL'
              ? 'ARTIFACT OPTIONAL (editorial)'
              : readiness.state === 'PRESENTATION_UNSUPPORTED'
                ? 'PRESENTATION UNSUPPORTED'
                : 'NEEDS UTILITY'}
        </p>
        <p className="mt-1 text-xs text-fg-muted">
          {readiness.intent === 'PINTEREST_ORIENTED'
            ? 'Pinterest-oriented workflow'
            : 'Editorial workflow — visual utility optional'}{' '}
          · {readiness.canonicalUtilities.length} canonical utilit
          {readiness.canonicalUtilities.length === 1 ? 'y' : 'ies'}
          {readiness.canonicalUtilities.length > 0
            ? ` (${readiness.canonicalUtilities.map((u) => u.family).join(', ')})`
            : ''}
        </p>
        {readiness.reasons.length ? (
          <ul className="mt-1 list-inside list-disc text-xs text-fg-muted">
            {readiness.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        ) : null}
      </section>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-6">
          <AdminCard
            title="Content preview"
            description="Exactly what readers see — rendered with the live public renderer."
          >
            <div className="max-h-[600px] overflow-y-auto pr-2">
              {blocks.length === 0 ? (
                <p className="text-sm text-fg-muted">No content yet.</p>
              ) : (
                <ArticleBlocks blocks={blocks} />
              )}
            </div>
          </AdminCard>

          <AdminCard title={`Claim ledger (${article.sources.length})`}>
            <table className="admin-table">
              <tbody>
                {article.sources.map((s) => (
                  <SourceVerifyRow key={s.id} source={s} />
                ))}
              </tbody>
            </table>
          </AdminCard>

          <AdminCard title="Internal link suggestions">
            <p className="mb-3 text-xs text-fg-muted">
              Suggested from shared category — copy a link into the editor as
              <code className="mx-1 rounded bg-surface-alt px-1">[label](/article/slug)</code>.
            </p>
            <ul className="space-y-1 text-sm">
              {related.length === 0 ? (
                <li className="text-fg-muted">No related published articles yet.</li>
              ) : null}
              {related.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-fg">{r.title}</span>
                  <code className="break-all rounded bg-surface-alt px-1.5 py-0.5 text-xs text-fg-muted">
                    /article/{r.slug}
                  </code>
                </li>
              ))}
            </ul>
          </AdminCard>
        </div>

        <div className="min-w-0 space-y-6">
          {qa ? (
            <QaReportView report={qa} issues={repairView?.issues ?? []} />
          ) : (
            <AdminCard>
              <p className="text-sm text-fg-muted">
                No QA report is retained for this revision. Re-run QA to verify the current article.
              </p>
            </AdminCard>
          )}

          {repairView && article.status !== 'PUBLISHED' ? (
            <RepairPanel
              articleId={article.id}
              revisionVersion={repairView.revisionVersion}
              eligibleCount={repairView.repairableCount}
              passesUsed={repairView.passesUsed}
              maxPasses={repairView.maxPasses}
              maxPassesReached={repairView.maxPassesReached}
            />
          ) : null}

          {lastRepair ? (
            <AdminCard
              title={`Last repair (${lastRepair.at ? new Date(lastRepair.at).toLocaleString() : ''})`}
            >
              <RepairResultView result={lastRepair} />
            </AdminCard>
          ) : null}

          <AdminCard title="Generation metadata">
            <dl className="space-y-1.5 text-sm">
              {Object.entries((article.generationMeta as Record<string, unknown> | null) ?? {}).map(
                ([k, v]) => (
                  <div key={k} className="flex flex-wrap justify-between gap-3">
                    <dt className="break-words text-fg-muted">{k}</dt>
                    <dd className="min-w-0 max-w-full break-words text-right font-medium text-fg">
                      {v !== null && typeof v === 'object' ? (
                        <details className="text-left">
                          <summary className="cursor-pointer text-xs text-fg-muted">
                            View details
                          </summary>
                          <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs">
                            {JSON.stringify(v, null, 2)}
                          </pre>
                        </details>
                      ) : (
                        String(v ?? '—')
                      )}
                    </dd>
                  </div>
                ),
              )}
              {article.topic?.brief ? (
                <>
                  <div className="flex justify-between gap-3">
                    <dt className="text-fg-muted">brief angle</dt>
                    <dd className="text-right text-fg">{article.topic.brief.angle}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-fg-muted">prompt version</dt>
                    <dd className="text-fg">{article.topic.brief.promptVersion}</dd>
                  </div>
                </>
              ) : null}
            </dl>
          </AdminCard>

          <AdminCard title={`Revisions (${article.revisions.length})`}>
            <ul className="space-y-1.5 text-sm">
              {article.revisions.map((r) => (
                <li key={r.id} className="flex justify-between gap-3">
                  <span className="text-fg">
                    v{r.version} · {r.note}
                    <span className="ml-1.5 rounded bg-surface-alt px-1.5 py-0.5 text-[10px] font-bold uppercase text-fg-muted">
                      {REVISION_SOURCE_LABELS[r.source] ?? r.source}
                    </span>
                  </span>
                  <span className="text-xs text-fg-muted">
                    {new Date(r.createdAt).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          </AdminCard>
        </div>
      </div>
    </div>
  );
}
