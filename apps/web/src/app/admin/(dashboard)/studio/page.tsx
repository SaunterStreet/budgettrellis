import { ContentPlanSummary } from '@/components/admin/ContentPlanSummary';
import { ArticleRepairSummary } from '@/components/admin/ArticleRepairSummary';
import { readReviewMetadata } from '@/components/admin/review-metadata';
import { creativeJobDisplay } from '@/components/admin/creative-job-display';
import { CreativeJobFeedback } from '@/components/admin/CreativeJobFeedback';
import { getDb } from '@budgettrellis/database';
import {
  studioMediaLabel,
  readArtifactSelectionSummary,
  artifactPromiseTier,
  photoPolicy,
  runwayStatus,
  finalBatchReadiness,
} from '@budgettrellis/services';
import {
  renderCreative,
  CERTIFIED_RECIPE_IDS,
  type VisualArtifact,
} from '@budgettrellis/creative-engine';
import {
  validateCreativePublishSafety,
  previewPlanFor,
  specFromRow,
  currentCreativeBatch,
  creativeBatchSequence,
  getV4PolicySafe,
  readStudioBatchContext,
} from '@budgettrellis/services';
import { AdminCard } from '@/components/admin/ui';
import { CreativePreview } from '@/components/admin/CreativePreview';
import { StudioControls } from '@/components/admin/StudioControls';
import { CreativeReviewCard } from '@/components/admin/CreativeReviewCard';
import { portfolioReviewMetadata, selectionRevision } from '@/components/admin/portfolio-review';
import { qaCleanCandidate, previewReadiness } from '@/components/admin/portfolio-qa.server';

export const dynamic = 'force-dynamic';

/**
 * Creative Studio — the editorial review workflow.
 *
 * PRIMARY surface is the CURRENT REVIEW BATCH: validated creatives that are
 * candidates for approval. History (rejected / superseded / legacy archived)
 * is a collapsed reference with rejection reasons and lineage — source
 * concepts never appear with review-creative weight, and an unvalidated
 * concept is never publishable (the approval state machine enforces it).
 * Previews use stored render PNGs (Phase 21), so the page payload stays
 * small even with Runway photography in the batch.
 */
export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ articleId?: string }>;
}) {
  const { articleId } = await searchParams;
  const db = getDb();
  const { policy: v4Policy, error: v4PolicyError } = await getV4PolicySafe();
  const articles = await db.article.findMany({
    where: { status: { in: ['DRAFT', 'QA', 'READY', 'PUBLISHED'] } },
    orderBy: { updatedAt: 'desc' },
    select: { id: true, title: true, status: true },
  });
  const selectedId = articleId ?? articles[0]?.id;
  const article = selectedId
    ? await db.article.findUnique({
        where: { id: selectedId },
        include: {
          topic: true,
          creatives: {
            orderBy: { createdAt: 'desc' },
            include: { mediaAsset: true },
          },
        },
      })
    : null;
  const history = selectedId
    ? await db.creative.findMany({
        where: { articleId: selectedId, status: { in: ['ARCHIVED', 'REJECTED', 'SUPERSEDED'] } },
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          headline: true,
          templateKey: true,
          status: true,
          generationMeta: true,
          updatedAt: true,
        },
        take: 40,
      })
    : [];

  const { batchSeq: latestBatch, creatives: batchMembers } = currentCreativeBatch(
    article?.creatives ?? [],
    selectedId ?? '',
  );
  const terminal = ['ARCHIVED', 'REJECTED', 'SUPERSEDED'];
  for (const c of article?.creatives ?? []) {
    if (!terminal.includes(c.status) && creativeBatchSequence(c.generationMeta) < latestBatch)
      history.push(c);
  }
  const [photo, runwayInfo] = await Promise.all([photoPolicy(), runwayStatus().catch(() => null)]);
  const mediaLabel = studioMediaLabel(
    photo,
    runwayInfo?.model ?? 'muse_image',
    ((runwayInfo?.model ?? 'muse_image') === 'muse_image' ? 1 : 2) * 0.01,
  );
  const cards = await Promise.all(
    batchMembers.map(async (c) => {
      const meta = readReviewMetadata(c.generationMeta);
      const spec = specFromRow(c);
      const readiness = await validateCreativePublishSafety(
        c.id,
        c.status !== 'APPROVED',
        c.status === 'NOT_SELECTED' ? { reviewStatus: 'NOT_SELECTED' } : {},
      ).catch(() => ({
        ready: false,
        issues: [
          'Current approval checks unavailable. Review the stored creative and resolve its metadata before approval.',
        ],
        semantic: undefined,
      }));
      const canApprove = c.status === 'RENDERED' && readiness.ready;
      const preview = previewReadiness(readiness);
      const qaClean = qaCleanCandidate(c, spec) && preview.visible;
      // PNG-previewed creatives don't need the multi-MB base64 Runway
      // background in the client payload — the stored render has it baked in.
      if (c.mediaAsset && spec.data.backgroundImage) {
        spec.data = { ...spec.data, backgroundImage: undefined };
      }
      // Live HTML preview only for unrendered CODE creatives (Runway HTML
      // embeds multi-MB base64 — those wait for their PNG).
      const html =
        previewPlanFor(c) === 'html'
          ? (() => {
              try {
                return renderCreative(spec);
              } catch {
                return null;
              }
            })()
          : null;
      return {
        row: c,
        spec,
        html,
        meta,
        canApprove,
        awaitingArticleApproval: preview.awaitingArticleApproval,
        readiness,
        qaClean,
      };
    }),
  );

  const mathBlocked = cards.filter(
    (c) =>
      (c.meta['mathGuard'] as { status?: string } | undefined)?.status === 'BLOCKED' ||
      c.row.status === 'MATH_BLOCKED',
  ).length;
  const renderBlocked = cards.filter(
    (c) =>
      (c.meta['renderQa'] as { passed?: boolean } | undefined)?.passed === false ||
      c.row.status === 'RENDER_BLOCKED',
  ).length;
  const approved = cards.filter((c) => c.row.status === 'APPROVED').length;
  const passedOver = cards.filter((c) => c.row.status === 'NOT_SELECTED').length;
  const cleanCards = cards.filter((c) => c.qaClean);
  const diagnosticCards = cards.filter((c) => !c.qaClean);
  const currentBatch = cards.reduce((max, c) => Math.max(max, creativeBatchSequence(c.meta)), 0);
  // Completion counts the FULL batch cohort: human decisions (APPROVED /
  // REJECTED) and repair supersessions are forward transitions, never
  // removals from a batch that already completed and passed hard QA.
  const batchCohort = (article?.creatives ?? []).filter(
    (c) => creativeBatchSequence(c.generationMeta) === currentBatch,
  );
  const cohortCount = batchCohort.length;
  const humanSummary = `${approved} approved · ${batchCohort.filter((c) => c.status === 'REJECTED').length} rejected · ${passedOver} not selected · ${cards.length - approved - passedOver} in review`;

  const { context, error: contextError } = selectedId
    ? readStudioBatchContext(article?.creatives ?? [], selectedId)
    : { context: null, error: null };
  const jobs = selectedId
    ? await db.generationJob.findMany({
        where: {
          type: 'GENERATE_CREATIVE',
          OR: [
            { payload: { path: ['articleId'], equals: selectedId } },
            ...batchMembers.map((c) => ({ payload: { path: ['creativeId'], equals: c.id } })),
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 12,
        select: { id: true, status: true, payload: true, error: true },
      })
    : [];
  const v4Jobs = jobs.filter((j) =>
    ['V4_BATCH', 'ARTIFACT_BATCH', 'V4_CRITIC'].includes(
      String((j.payload as { operation?: string })?.operation),
    ),
  );
  const activeJobs = v4Jobs.some((j) => ['PENDING', 'RUNNING'].includes(j.status));
  const requested = Number(
    creativeBatchSequence({ batchSeq: cards[0]?.meta['batchRequestedCount'] }) ||
      context?.expectedCount ||
      cards.length,
  );
  // AUTHORITATIVE final batch state: actual rows (mediaTreatment), never
  // metadata assertions; and live approval eligibility so a PASS label can
  // never coexist with hard-blocked members without explanation.
  const cohortReadiness = finalBatchReadiness(
    (article?.creatives ?? [])
      .filter((c) => creativeBatchSequence(c.generationMeta) === currentBatch)
      .map((c) => ({
        id: c.id,
        status: c.status,
        templateKey: c.templateKey,
        generationMeta: c.generationMeta,
      })),
  );
  const blockedCards = cards.filter(
    (c) =>
      !c.canApprove &&
      !c.awaitingArticleApproval &&
      !['APPROVED', 'NOT_SELECTED'].includes(c.row.status),
  );
  const blockedBySimilarity = blockedCards.filter((c) =>
    (c.readiness?.issues ?? []).some((i) => i.includes('current-similarity')),
  ).length;

  const batchLabel = (meta: Record<string, unknown>) => {
    const seq = creativeBatchSequence(meta);
    return seq > 0 ? `Batch ${seq}` : null;
  };
  const lineage = (meta: Record<string, unknown>) => {
    const parent =
      typeof meta['parentCreativeId'] === 'string' ? meta['parentCreativeId'] : undefined;
    const mode = typeof meta['reworkMode'] === 'string' ? meta['reworkMode'] : undefined;
    if (!parent) return null;
    return `successor of ${parent.slice(-6)} via ${mode ?? 'rework'}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {v4PolicyError ? (
            <div
              className="rounded-lg border border-danger-warm bg-danger-warm/10 p-4 text-sm text-danger-warm"
              role="alert"
            >
              <b>Creative AI settings error.</b> {v4PolicyError} — fix the values in Settings;
              nothing was reset.
            </div>
          ) : null}
          <div className="admin-pagehead">
            <div>
              <div className="flex flex-wrap items-baseline gap-3">
                <div className="admin-pagehead">
                  <div>
                    <h1>Creative Studio</h1>
                    <p>Generate and curate pin creatives with reviewed, reusable layouts.</p>
                  </div>
                </div>
                <span
                  className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ${photo.enabled ? 'bg-warning/15 text-warn' : 'bg-surface-alt text-fg-muted'}`}
                  data-testid="media-mode-label"
                >
                  {v4Policy?.grammar ? 'Artifact selection · no photo purchases' : mediaLabel}
                </span>
              </div>
              <p className="mt-0.5 max-w-2xl text-sm text-fg-muted">
                Reader promise → brief → sealed plan → article → central utility → creative review.
                Review every recommendation before use.
              </p>
            </div>
          </div>
          <p className="text-sm text-fg-muted">
            For every creative, answer honestly:{' '}
            <strong className="text-fg">would I stop scrolling for this?</strong>
          </p>
        </div>
        <StudioControls
          articles={articles}
          selectedId={selectedId}
          mediaMode={mediaLabel}
          hasActiveBatch={cards.length > 0}
          activeJobs={activeJobs}
          v4={{
            enabled: v4Policy?.grammar ?? false,
            director: v4Policy?.director ?? false,
            critic: v4Policy?.critic ?? false,
            certifiedRecipes: CERTIFIED_RECIPE_IDS.length,
          }}
        />
      </div>

      {article ? (
        <>
          <ContentPlanSummary
            creativeOutcome={
              v4Jobs.map((j) => readArtifactSelectionSummary(j.payload)).find(Boolean) ?? null
            }
            topic={
              article.topic
                ? {
                    title: article.topic.title,
                    primaryKeyword: article.topic.primaryKeyword,
                    secondaryKeywords: article.topic.secondaryKeywords,
                    notes: article.topic.notes ?? '',
                    searchIntent: article.topic.searchIntent,
                    pinterestIntent: article.topic.pinterestIntent,
                  }
                : undefined
            }
            selectedUtilities={batchMembers.map((c) => {
              const artifact = (c.data as { artifact?: VisualArtifact } | null)?.artifact;
              try {
                const ranked = artifact
                  ? artifactPromiseTier(artifact, {
                      id: article.id,
                      title: article.title,
                      content: article.content as {
                        blocks: Record<string, unknown>[];
                        contentPlan?: unknown;
                      },
                    })
                  : null;
                return {
                  objectIds: artifact?.payload?.planSource?.objectIds ?? [],
                  reason: ranked?.central
                    ? 'Complete central promise, bound to the canonical source.'
                    : ranked?.reasons.join('; ') ||
                      'This retained creative has no canonical utility binding.',
                };
              } catch {
                return {
                  objectIds: [],
                  reason:
                    'Source or promise validation failed; current selection cannot claim fulfillment.',
                };
              }
            })}
            content={article.content}
            status={article.status}
            qa={article.qaReport}
            repair={article.lastQaRepair}
          />
          <ArticleRepairSummary
            id={article.id}
            title={article.title}
            repair={article.lastQaRepair}
          />
          <div className="flex flex-wrap gap-3 text-xs">
            <span className="rounded-full bg-surface px-3 py-1 font-semibold text-fg shadow-soft">
              {cards.length} in current batch {currentBatch || '—'}
            </span>
            <span className="rounded-full bg-surface px-3 py-1 font-semibold text-brand-strong shadow-soft">
              {approved} approved
            </span>
            {mathBlocked > 0 ? (
              <span className="rounded-full bg-danger-warm/10 px-3 py-1 font-semibold text-danger-warm shadow-soft">
                {mathBlocked} failed layout QA
              </span>
            ) : null}
            {renderBlocked > 0 ? (
              <span className="rounded-full bg-warning/15 px-3 py-1 font-semibold text-warn shadow-soft">
                {renderBlocked} render-blocked
              </span>
            ) : null}
            <span className="rounded-full bg-surface px-3 py-1 text-fg-muted shadow-soft">
              {history.length} in history / earlier batches
            </span>
          </div>

          {v4Jobs.length > 0 ? (
            <section
              aria-label="Creative job progress"
              className="rounded-xl border border-line-soft bg-surface p-4 text-sm"
            >
              <h2 className="font-semibold">Creative workflow</h2>
              <p className="text-xs text-fg-muted">
                New batches run separately; the current review batch remains available until a
                complete replacement batch passes QA.
              </p>
              <ul className="mt-2 space-y-1">
                {v4Jobs.slice(0, 8).map((j, ji, arr) => {
                  const {
                    progress: p,
                    selection,
                    artifact: isArtifactSelection,
                    operation,
                    stage,
                  } = creativeJobDisplay(j.payload, j.status);
                  // Provenance: any batch job other than the NEWEST is history —
                  // clearly labelled so an old failure can never read as current.
                  const isHistoricalBatch =
                    ['V4_BATCH', 'ARTIFACT_BATCH'].includes(operation) &&
                    ji >
                      arr.findIndex((x) =>
                        ['V4_BATCH', 'ARTIFACT_BATCH'].includes(
                          String((x.payload as { operation?: string })?.operation),
                        ),
                      );
                  return (
                    <li key={j.id}>
                      {isHistoricalBatch ? `Previous batch — ` : ''}
                      {operation === 'V4_CRITIC'
                        ? 'Visual review (advisory)'
                        : isArtifactSelection
                          ? 'Artifact selection'
                          : 'Creative generation'}
                      : {stage.replaceAll('_', ' ')} {j.status === 'PENDING' ? '(queued)' : ''}
                      <CreativeJobFeedback
                        payload={j.payload}
                        error={j.status === 'FAILED' ? j.error : null}
                      />
                      {p && p.total > 1 && !selection ? ` · ${p.completed}/${p.total}` : ''}{' '}
                      {j.status === 'FAILED' ? (
                        <a className="underline" href="/admin/queue">
                          View failure details
                        </a>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          {contextError ? (
            <p role="alert" className="rounded-xl border border-warning p-4 text-sm text-warn">
              Batch diagnostics unavailable: {contextError}. Stored creatives and job results remain
              available below. This does not change the job outcome or grant approval.
            </p>
          ) : null}
          {context && cards.length > 0 ? (
            <section
              aria-label="Current batch quality"
              className="rounded-xl border border-line-soft bg-surface p-4 text-sm"
            >
              <h2 className="font-semibold">
                Batch {currentBatch}: {cohortCount}/{requested} completed · {cohortReadiness.label}{' '}
                · {humanSummary} · {cohortReadiness.photoCount} PHOTO / {cohortReadiness.codeCount}{' '}
                CODE
                {cohortReadiness.photoRequired && !cohortReadiness.photoRequirementMet
                  ? ` — ${cohortReadiness.reason ?? 'required PHOTO member missing'}`
                  : ''}
              </h2>
              {cohortReadiness.complete && blockedCards.length > 0 ? (
                <p className="mt-1 text-sm text-warn">
                  Batch QA passed within the batch, but {blockedCards.length} of {cards.length}{' '}
                  member(s) are currently hard-blocked from approval
                  {blockedBySimilarity > 0
                    ? ` (${blockedBySimilarity} cross-batch duplicate vs an earlier live batch — resolve or reject the earlier batch first)`
                    : ''}
                  . This is a hard approval gate, not advisory.
                </p>
              ) : null}
              {!cohortReadiness.complete &&
              cohortReadiness.photoRequired &&
              !cohortReadiness.photoRequirementMet ? (
                <p className="mt-1 text-sm text-danger-warm">
                  This batch cannot be reviewed or approved until its required final PHOTO member
                  exists.{' '}
                  {typeof cohortReadiness.reason === 'string' ? cohortReadiness.reason : null}
                </p>
              ) : null}
              <ul>
                {context.qa.violations.map((v) => (
                  <li key={v}>{v}.</li>
                ))}
              </ul>
              {(() => {
                // Concept diversity summary — compact, from persisted
                // concept fingerprints (legacy rows simply have none).
                const fingerprints = cards
                  .map(
                    (c) =>
                      c.meta['concept'] as
                        { fingerprint?: Record<string, string>; conceptId?: string } | undefined,
                  )
                  .filter(Boolean);
                if (!fingerprints.length) return null;
                const distinct = (key: string) =>
                  new Set(fingerprints.map((f) => String(f!.fingerprint?.[key] ?? ''))).size;
                // ONE authoritative media cohort: PHOTO/CODE counts come from
                // the FINAL PERSISTED creative rows (cohortReadiness — live
                // rows of the current batch), never from the concept plan's
                // intended mediaTreatment, which stays CODE when the final
                // media became PHOTO (and vice versa). Both the header and
                // this summary must show the same number.
                const photo = cohortReadiness.photoCount;
                const diversity = cards
                  .map((c) => c.meta['conceptDiversity'] as { passed?: boolean } | undefined)
                  .find(Boolean);
                return (
                  <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">
                    <span>{fingerprints.length} concepts</span>
                    <span>{distinct('compositionArchetype')} compositions</span>
                    <span>{distinct('creativeAngle')} angles</span>
                    <span>{distinct('typographyArchetype')} typography styles</span>
                    <span>{distinct('conceptTerritory')} subject areas</span>
                    <span>{photo} PHOTO</span>
                    <span
                      className={diversity?.passed === false ? 'text-danger-warm' : 'text-success'}
                    >
                      {diversity?.passed === false
                        ? 'Too repetitive — see issues above'
                        : 'Enough variety'}
                    </span>
                  </p>
                );
              })()}
              <p className="mt-2 text-xs text-fg-muted">
                Historical novelty is advisory and is shown separately in the batch QA preview.
                Passing machine QA still requires human approval. Semantic readiness:{' '}
                {cards.filter((c) => c.readiness.semantic?.status === 'PASS').length} ready /{' '}
                {cards.filter((c) => c.readiness.semantic?.status === 'BLOCKED').length} blocked.
              </p>
            </section>
          ) : null}

          <section aria-label="Creative candidates" className="space-y-3">
            <h2 className="font-semibold">Creative candidates: {cleanCards.length} QA-clean</h2>
            <p className="text-sm text-fg-muted">
              Choose one or more good options to approve. Not select records a preference; Reject
              records unsuitable work.
            </p>
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {cleanCards.map(
                ({
                  row,
                  spec,
                  html,
                  meta,
                  canApprove,
                  readiness,
                  qaClean,
                  awaitingArticleApproval,
                }) => (
                  <CreativeReviewCard
                    key={row.id}
                    articleId={article.id}
                    creativeId={row.id}
                    spec={spec}
                    html={html}
                    status={row.status}
                    canApprove={canApprove}
                    awaitingArticleApproval={awaitingArticleApproval}
                    readiness={readiness}
                    hasPng={Boolean(row.mediaAsset)}
                    meta={meta}
                    previewPlan={previewPlanFor(row)}
                    batchLabel={batchLabel(meta)}
                    lineageLabel={lineage(meta)}
                    updatedAt={selectionRevision(row.updatedAt)}
                    qaClean={qaClean}
                  />
                ),
              )}
              {cleanCards.length === 0 ? (
                <p className="col-span-full rounded-xl border border-dashed border-line-soft bg-surface p-8 text-center text-sm text-fg-muted">
                  No active creatives — every rejection is kept as learning data, so{' '}
                  <strong>Find useful pins</strong> evaluates source-supported candidates. Legacy
                  controls can propose successors.
                </p>
              ) : null}
            </div>
          </section>
          {diagnosticCards.length ? (
            <details className="rounded border border-line-soft p-3">
              <summary className="cursor-pointer text-sm">
                {diagnosticCards.length} candidates needing review or current QA
              </summary>
              <div className="mt-3 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {diagnosticCards.map(({ row, spec, html, meta, canApprove, readiness }) => (
                  <CreativeReviewCard
                    key={row.id}
                    articleId={article.id}
                    creativeId={row.id}
                    spec={spec}
                    html={html}
                    status={row.status}
                    canApprove={canApprove}
                    readiness={readiness}
                    hasPng={Boolean(row.mediaAsset)}
                    meta={meta}
                    previewPlan={previewPlanFor(row)}
                    updatedAt={selectionRevision(row.updatedAt)}
                  />
                ))}
              </div>
            </details>
          ) : null}

          {cleanCards.length >= 2 ? (
            <AdminCard title="Batch contact sheet">
              <p className="mb-3 text-xs text-fg-muted">
                Side-by-side view for spotting repetition — duplication is much easier to see across
                the whole batch. Feed-size previews check mobile readability.
              </p>
              <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-6">
                {cleanCards.map(({ row, spec, html, meta }) => (
                  <figure key={row.id} className="space-y-1">
                    {row.mediaAsset ? (
                      <img
                        src={`/api/creatives/${row.id}/png`}
                        alt={row.headline}
                        width={190}
                        height={285}
                        className="w-full rounded-lg border border-line-soft shadow-soft"
                        loading="lazy"
                      />
                    ) : html ? (
                      <CreativePreview html={html} maxWidth={190} label="feed size" />
                    ) : (
                      <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-line-soft bg-surface-alt p-2 text-center text-[10px] font-semibold text-fg-muted">
                        render pending
                      </div>
                    )}
                    <figcaption className="text-[10px] leading-tight text-fg-muted">
                      <span className="font-semibold text-fg">
                        {portfolioReviewMetadata(meta, spec)
                          .topology.toLowerCase()
                          .replaceAll('_', ' ')}
                      </span>
                      <br />
                      {row.headline.slice(0, 42)}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </AdminCard>
          ) : null}

          {history.length > 0 ? (
            <details className="rounded-xl border border-line-soft bg-surface p-4 shadow-soft">
              <summary className="cursor-pointer text-sm font-bold text-fg">
                History — {history.length} rejected/superseded/earlier batches
              </summary>
              <ul className="mt-3 space-y-1.5">
                {history.map((h) => {
                  const meta = (h.generationMeta as Record<string, unknown> | null) ?? {};
                  const rejection = meta['rejection'] as
                    { reason?: string; note?: string; at?: string } | undefined;
                  const supersededBy =
                    typeof meta['supersededByCreativeId'] === 'string'
                      ? meta['supersededByCreativeId']
                      : undefined;
                  return (
                    <li
                      key={h.id}
                      className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[11px] text-fg-muted"
                    >
                      <span className="font-semibold text-fg">{h.headline.slice(0, 60)}</span>
                      <span className="rounded bg-surface-alt px-1.5 py-0.5 text-[10px] uppercase">
                        {h.status.toLowerCase()}
                      </span>
                      <span>{h.templateKey}</span>
                      {h.status === 'NOT_SELECTED' ? (
                        <span>
                          Acceptable option passed over for preference; no rejection learning.
                        </span>
                      ) : null}
                      {rejection?.reason ? (
                        <span className="font-semibold text-danger-warm">
                          rejected: {String(rejection.reason)}
                          {rejection.note ? ` — “${rejection.note}”` : ''}
                        </span>
                      ) : null}
                      {supersededBy ? (
                        <span className="text-brand-strong">
                          → succeeded by …{supersededBy.slice(-6)}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </details>
          ) : null}
        </>
      ) : (
        <AdminCard>
          <p className="text-sm text-fg-muted">
            No articles available yet. Create a topic and generate an article first.
          </p>
        </AdminCard>
      )}
    </div>
  );
}
