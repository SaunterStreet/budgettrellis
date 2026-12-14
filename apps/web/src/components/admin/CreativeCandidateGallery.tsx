import type { Creative } from '@budgettrellis/database';
import {
  currentCreativeBatch,
  previewPlanFor,
  specFromRow,
  validateCreativePublishSafety,
} from '@budgettrellis/services';
import { CreativeReviewCard } from './CreativeReviewCard';
import { readReviewMetadata } from './review-metadata';
import { qaCleanCandidate, previewReadiness } from './portfolio-qa.server';
import { selectionRevision } from './portfolio-review';

/** Article Detail and Studio use stored native-feed previews. Only current,
 * fully rendered QA-clean options get candidate-gallery weight. */
export async function CreativeCandidateGallery({
  articleId,
  rows,
}: {
  articleId: string;
  rows: readonly Creative[];
}) {
  const { creatives } = currentCreativeBatch(rows, articleId);
  const candidates = await Promise.all(
    creatives.map(async (row) => {
      const spec = specFromRow(row);
      if (!qaCleanCandidate(row, spec)) return null;
      const readiness = await validateCreativePublishSafety(
        row.id,
        row.status !== 'APPROVED',
        row.status === 'NOT_SELECTED' ? { reviewStatus: 'NOT_SELECTED' } : {},
      ).catch(() => ({
        ready: false,
        issues: ['Current approval checks unavailable'],
      }));
      if (row.mediaAssetId && spec.data.backgroundImage) {
        spec.data = { ...spec.data, backgroundImage: undefined };
      }
      const preview = previewReadiness(readiness);
      return preview.visible
        ? { row, spec, readiness, awaitingArticleApproval: preview.awaitingArticleApproval }
        : null;
    }),
  );
  const shown = candidates.filter((candidate) => candidate !== null);
  return (
    <section aria-label="Creative candidates" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Creative candidates: {shown.length} QA-clean</h2>
        <a className="text-sm text-brand underline" href={`/admin/studio?articleId=${articleId}`}>
          Open Studio
        </a>
      </div>
      <p className="text-sm text-fg-muted">
        Approve the options you want to use. Pass over other good options with Not select; reject
        only unsuitable work.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map(({ row, spec, readiness, awaitingArticleApproval }) => (
          <CreativeReviewCard
            key={row.id}
            articleId={articleId}
            creativeId={row.id}
            spec={spec}
            html={null}
            status={row.status}
            canApprove={row.status === 'RENDERED' && readiness.ready}
            readiness={readiness}
            hasPng={Boolean(row.mediaAssetId)}
            meta={readReviewMetadata(row.generationMeta)}
            previewPlan={previewPlanFor(row)}
            updatedAt={selectionRevision(row.updatedAt)}
            qaClean
            awaitingArticleApproval={awaitingArticleApproval}
          />
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-fg-muted">
          No QA-clean candidates yet. Studio shows generation progress and candidates needing
          review.
        </p>
      ) : null}
    </section>
  );
}
