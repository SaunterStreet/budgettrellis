'use client';

import { useActionState, useTransition } from 'react';
import { readReviewMetadata } from './review-metadata';
import { useRouter } from 'next/navigation';
import type { CreativeSpec, SemanticReadiness } from '@budgettrellis/creative-engine';
import {
  artifactVisibleValue,
  readArtifactReview,
  readArtifactDisplayMetadata,
} from './artifact-review';
import { CreativePreview } from './CreativePreview';
import { portfolioReviewMetadata } from './portfolio-review';
import {
  approveCreativeAction,
  enqueueRenderAction,
  recomposeCreativeAction,
  rejectCreativeAction,
  notSelectCreativeAction,
  reconsiderCreativeAction,
  reworkCreativeAction,
  runGuardsAction,
  publishSafetyAction,
} from '@/app/actions/creatives';

/**
 * One creative in the review batch. PRIMARY actions are the editorial
 * decision — APPROVE / REWORK / REJECT (with reason) — per Phase 22;
 * technical actions (render, QA, publish check) are tucked under details.
 * Previews use the stored PNG (Phase 21) with live-HTML fallback for
 * unrendered CODE creatives.
 */

const readableLabel = (value: string) => value.toLowerCase().replaceAll('_', ' ');

const REJECT_REASONS = [
  'WEAK_HOOK',
  'TOO_SPARSE',
  'TOO_GENERIC',
  'TOO_BUSY',
  'BAD_IMAGE',
  'BAD_HEADLINE',
  'NOT_USEFUL',
  'TOO_SIMILAR',
  'WRONG_VISUAL',
  'OTHER',
] as const;
const REJECT_REASON_LABELS: Record<(typeof REJECT_REASONS)[number], string> = {
  WEAK_HOOK: 'Weak hook',
  TOO_SPARSE: 'Too empty',
  TOO_GENERIC: 'Too generic',
  TOO_BUSY: 'Too busy',
  BAD_IMAGE: 'Weak image',
  BAD_HEADLINE: 'Weak headline',
  NOT_USEFUL: 'Not useful enough',
  TOO_SIMILAR: 'Too similar to another pin',
  WRONG_VISUAL: 'Wrong visual idea',
  OTHER: 'Other',
};
const REWORK_MODES = [
  { mode: 'LAYOUT', hint: 'changes composition; keeps the message where possible' },
  { mode: 'COPY', hint: 'same visual, rewritten headline/sub/CTA' },
  { mode: 'HOOK', hint: 'changes hook and improves batch diversity' },
  { mode: 'VISUAL', hint: 'changes visual treatment using graphic alternatives' },
  { mode: 'FULL_REWORK', hint: 'changes dimensions to reduce hard QA violations' },
] as const;

interface StoredMath {
  status?: string;
  issues?: { reason?: string }[];
  repaired?: string[];
}
interface StoredRender {
  passed?: boolean;
  issues?: { kind: string; detail: string }[];
  metrics?: {
    headlineFontPx?: number | null;
    minFontPx?: number;
    contentCoveragePct?: number;
    hierarchyRatio?: number | null;
  };
}
interface StoredSimilarity {
  state?: string;
  score?: number;
  reason?: string;
  layers?: {
    semantic: number;
    structural: number;
    perceptual: number | null;
    layoutGrid: number | null;
  } | null;
  nearestId?: string | null;
}
interface StoredBoard {
  boardName?: string | null;
  confidence?: number;
  reason?: string;
}

export function CreativeReviewCard({
  articleId,
  creativeId,
  spec,
  html,
  status,
  canApprove,
  readiness,
  hasPng,
  meta: storedMeta,
  previewPlan,
  batchLabel,
  lineageLabel,
  updatedAt,
  qaClean = false,
  awaitingArticleApproval = false,
}: {
  articleId: string;
  creativeId: string;
  spec: CreativeSpec;
  html: string | null;
  status: string;
  canApprove: boolean;
  readiness: { ready: boolean; issues: string[]; semantic?: SemanticReadiness };
  hasPng: boolean;
  meta: Record<string, unknown>;
  previewPlan: 'png' | 'html' | 'placeholder';
  batchLabel?: string | null;
  lineageLabel?: string | null;
  updatedAt?: string;
  qaClean?: boolean;
  awaitingArticleApproval?: boolean;
}) {
  const meta = readReviewMetadata(storedMeta);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [guardState, guardAction] = useActionState(
    async (_p: { message?: string; error?: string } | undefined, fd: FormData) =>
      runGuardsAction(fd),
    undefined,
  );
  const [approveState, approveAction] = useActionState(
    async (_p: { message?: string; error?: string } | undefined, fd: FormData) =>
      approveCreativeAction(fd),
    undefined,
  );
  const [reworkState, reworkAction] = useActionState(
    async (_p: { message?: string; error?: string } | undefined, fd: FormData) =>
      reworkCreativeAction(fd),
    undefined,
  );
  const [rejectState, rejectAction] = useActionState(
    async (_p: { message?: string; error?: string } | undefined, fd: FormData) =>
      rejectCreativeAction(fd),
    undefined,
  );
  const [selectionState, selectionAction] = useActionState(
    async (_p: { message?: string; error?: string } | undefined, form: FormData) =>
      status === 'NOT_SELECTED' ? reconsiderCreativeAction(form) : notSelectCreativeAction(form),
    undefined,
  );
  const [safetyState, safetyAction] = useActionState(
    async (_p: { message?: string } | undefined, fd: FormData) => publishSafetyAction(fd),
    undefined,
  );

  const math = (meta['mathGuard'] as StoredMath | undefined) ?? undefined;
  const render = (meta['renderQa'] as StoredRender | undefined) ?? undefined;
  const sim = (meta['similarity'] as StoredSimilarity | undefined) ?? undefined;
  const board = (meta['board'] as StoredBoard | undefined) ?? undefined;
  const density =
    (meta['density'] as string | undefined) ?? (spec.data.density as string | undefined);
  const mechanism =
    (meta['scrollStopMechanism'] as string | undefined) ??
    (spec.data.scrollStopMechanism as string | undefined);
  const visualMode =
    (meta['visualMode'] as string | undefined) ??
    (spec.data.visualMode as string | undefined) ??
    (spec.data.visualStrategy?.startsWith('RUNWAY') ? 'RUNWAY' : 'CODE');
  const critic = meta['visualCritic'] as
    | {
        state?: string;
        reason?: string;
        note?: string;
        result?: {
          scrollStop?: string;
          saveWorthiness?: string;
          clickWorthiness?: string;
          oneSecondMessage?: string;
          focalPoint?: string;
          problems?: string[];
          evidence?: { dimension: string; observation: string }[];
        };
      }
    | undefined;
  const strengths: string[] = [];
  if (critic?.result?.scrollStop === 'STRONG') strengths.push('strong scroll-stop');
  if (critic?.result?.saveWorthiness === 'HIGH') strengths.push('high save value');
  if (critic?.result?.clickWorthiness === 'HIGH') strengths.push('high click value');
  if (critic?.result?.focalPoint === 'CLEAR') strengths.push('clear focal point');
  const simBlockNote =
    sim?.state === 'DUPLICATE_BLOCKED'
      ? `Too similar to ${
          sim.nearestId ? `another creative (…${sim.nearestId.slice(-6)})` : 'a peer in this batch'
        } — rework it into a genuinely different composition, or resolve the earlier creative first.`
      : undefined;
  const direction = meta['direction'] as
    { creativeIntent?: string; hookType?: string; supportingFactIds?: string[] } | undefined;
  const angle = (meta['candidate'] as { angle?: string } | undefined)?.angle;

  const fd = (extra: Record<string, string> = {}) => {
    const f = new FormData();
    f.set('creativeId', creativeId);
    f.set('articleId', articleId);
    for (const [k, v] of Object.entries(extra)) f.set(k, v);
    return f;
  };
  const run = (fn: (fd: FormData) => Promise<unknown>, extra?: Record<string, string>) =>
    start(async () => {
      await fn(fd(extra));
      router.refresh();
    });

  const artifact = spec.templateKey === 'artifact@1' ? readArtifactReview(spec.data) : null;
  const presentationLabel = artifact
    ? `${readableLabel(spec.layout.split('-')[0] ?? '')} · ${readableLabel(artifact.presentation)}`
    : null;
  const visibleArtifactValue = artifact ? artifactVisibleValue(spec.data) : null;
  const portfolio = portfolioReviewMetadata(storedMeta, spec);
  const { artifactPresentation, artifactNovelty } = readArtifactDisplayMetadata(meta);
  const visualIdea = spec.data.concept as
    { visualMetaphor?: string; scrollStopMechanism?: string } | undefined;

  const pngUrl = `/api/creatives/${creativeId}/png`;
  const previewSrc = previewPlan === 'png' ? pngUrl : null;
  const previewHtml = previewPlan === 'html' ? html : null;

  return (
    <article className="space-y-2 rounded-xl border border-line-soft bg-surface p-3 shadow-soft">
      <div className="flex flex-col items-center gap-2">
        <CreativePreview
          html={previewHtml}
          src={previewSrc}
          maxWidth={236}
          label="236px feed review"
        />
        {previewSrc ? (
          <a
            href={previewSrc}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-fg-muted underline"
          >
            Inspect full-size PNG
          </a>
        ) : null}
      </div>

      {portfolio.portfolio ? (
        <section aria-label="Candidate summary" className="space-y-1 text-xs">
          <p className="font-semibold">
            {portfolio.role ? (
              <span className="mr-2 rounded bg-surface-muted px-2 py-1">{portfolio.role}</span>
            ) : null}
            {readableLabel(portfolio.topology)} · {readableLabel(portfolio.family)}
          </p>
          {portfolio.utility ? <p>{portfolio.utility}</p> : null}
          <p>{qaClean ? 'QA-clean at 236px' : 'Current QA needs review'}</p>
          <p className="text-fg-muted">
            {portfolio.recentDistinctness === true
              ? 'Distinct from recent profile presentations'
              : portfolio.recentDistinctness === false
                ? 'This presentation appeared recently — preference is yours'
                : 'Recent profile comparison unavailable'}
          </p>
        </section>
      ) : null}

      {artifact ? (
        <section
          aria-label="Useful artifact"
          className="rounded border border-line-soft p-3 text-sm"
        >
          <details open={!portfolio.portfolio}>
            <summary className="cursor-pointer text-xs font-semibold">
              Utility and source details
            </summary>
            <p className="text-xs font-semibold uppercase text-fg-muted">
              {readableLabel(artifact.kind)}
            </p>
            <h3 className="font-semibold">{artifact.purpose}</h3>
            <p className="mt-1 text-xs">
              Selected for human review. Current status: {readableLabel(status)}.
            </p>
            <dl className="mt-2 space-y-2 text-xs">
              <div>
                <dt className="font-semibold">Intent</dt>
                <dd>Save and use the artifact. {artifact.continuation.label}.</dd>
              </div>
              <div>
                <dt className="font-semibold">Source provenance</dt>
                <dd>
                  Article source references recorded. Current source checks still apply at approval.
                </dd>
              </div>
              <div>
                <dt className="font-semibold">Presentation</dt>
                <dd>{presentationLabel}</dd>
              </div>
              {(artifactPresentation?.visibleValue ?? visibleArtifactValue) ? (
                <div>
                  <dt className="font-semibold">Useful information on this pin</dt>
                  <dd>{artifactPresentation?.visibleValue ?? visibleArtifactValue}</dd>
                </div>
              ) : null}
              {artifactPresentation?.saveReason ? (
                <div>
                  <dt className="font-semibold">SAVE — why keep it</dt>
                  <dd>{artifactPresentation.saveReason}</dd>
                </div>
              ) : null}
              {artifactPresentation?.openReason ? (
                <div>
                  <dt className="font-semibold">OPEN — why inspect it</dt>
                  <dd>{artifactPresentation.openReason}</dd>
                </div>
              ) : null}
              {artifactNovelty?.result === 'NO_EQUIVALENT_LIVE_VALUE' ? (
                <div>
                  <dt className="font-semibold">Live-history check at selection</dt>
                  <dd>
                    No equivalent useful value found among {artifactNovelty.liveRowsChecked ?? 0}{' '}
                    live creatives. This is selection evidence, not a current approval check.
                  </dd>
                </div>
              ) : null}
              {artifactNovelty?.result !== 'NO_EQUIVALENT_LIVE_VALUE' ? (
                <div>
                  <dt className="font-semibold">Live-history check at selection</dt>
                  <dd>No recorded history evidence. Current checks still apply at approval.</dd>
                </div>
              ) : null}
              <div>
                <dt className="font-semibold">CLICK — what the article adds</dt>
                <dd>{artifact.continuation.label}</dd>
              </div>
            </dl>
            {artifactPresentation?.selectionReasons?.length ? (
              <details className="mt-2 text-xs">
                <summary className="cursor-pointer">Why this presentation was selected</summary>
                <ul className="mt-1 list-inside list-disc">
                  {artifactPresentation.selectionReasons.map((reason, i) => (
                    <li key={i}>{reason}</li>
                  ))}
                </ul>
                <p className="mt-1 text-fg-muted">
                  Selection is a recommendation. Human approval and all current safety checks are
                  still required.
                </p>
              </details>
            ) : null}
            <details className="mt-2 text-xs text-fg-muted">
              <summary className="cursor-pointer">Technical details — article provenance</summary>
              <p>Artifact: {artifact.id}</p>
              <p>Presentation: {artifactPresentation?.id ?? 'unavailable'}</p>
              <p>Article identity: {artifact.articleIdentity}</p>
              <p>Source blocks: {artifact.sources.map((source) => source.blockIndex).join(', ')}</p>
              <p>Continuation blocks: {artifact.continuation.blockIndices.join(', ')}</p>
            </details>
          </details>
        </section>
      ) : null}
      {spec.templateKey === 'artifact@1' && !artifact ? (
        <p role="status" className="text-xs text-warn">
          Artifact details unavailable: stored provenance is incomplete or unsupported. Current
          safety checks still apply; this is not an approval recommendation.
        </p>
      ) : null}
      {!artifact &&
      (
        meta['concept'] as
          { conceptId?: string; fingerprint?: Record<string, string>; source?: string } | undefined
      )?.conceptId ? (
        <section aria-label="Concept" className="rounded border border-line-soft p-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">Creative idea</span>
            <span className="inline-block rounded-md border border-line-soft px-2 py-0.5 text-[11px] font-semibold text-fg-muted">
              {readableLabel(
                (meta['concept'] as { fingerprint?: Record<string, string> }).fingerprint?.[
                  'conceptTerritory'
                ] ?? '',
              )}
            </span>
            <span className="inline-block rounded-md border border-line-soft px-2 py-0.5 text-[11px] text-fg-muted">
              {readableLabel(
                (meta['concept'] as { fingerprint?: Record<string, string> }).fingerprint?.[
                  'creativeAngle'
                ] ?? '',
              )}
            </span>
            <span className="inline-block rounded-md border border-line-soft px-2 py-0.5 text-[11px] text-fg-muted">
              {readableLabel(
                (meta['concept'] as { fingerprint?: Record<string, string> }).fingerprint?.[
                  'compositionArchetype'
                ] ?? '',
              )}
            </span>
            <span
              className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ${meta['mediaTreatment'] === 'PHOTO' ? 'bg-warning/15 text-warn' : 'bg-surface-alt text-fg-muted'}`}
            >
              {meta['mediaTreatment'] === 'PHOTO' ? 'PHOTO' : 'CODE'}
            </span>
            {spec.palette ? (
              <span className="inline-block rounded-md border border-line-soft px-2 py-0.5 text-[11px] font-semibold text-fg-muted">
                {spec.palette}
              </span>
            ) : null}
            <span className="ml-auto text-[11px] text-fg-muted">
              {(meta['concept'] as { source?: string }).source === 'AI_DIRECTOR'
                ? 'AI-planned concept'
                : 'Standard concept'}
            </span>
          </div>
          <details className="mt-1">
            <summary className="cursor-pointer text-fg-muted">
              Technical — visual fingerprint
            </summary>
            <p>Concept ID: {String((meta['concept'] as { conceptId?: string }).conceptId)}</p>
            <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words rounded bg-surface-alt p-2 text-[10px] leading-4">
              {JSON.stringify(
                (meta['concept'] as { fingerprint?: Record<string, string> }).fingerprint,
                null,
                1,
              )}
            </pre>
          </details>
        </section>
      ) : null}
      {visualIdea?.visualMetaphor ? (
        <p className="text-xs text-fg-muted">
          <strong>Visual idea:</strong> {visualIdea.visualMetaphor}
        </p>
      ) : null}
      {visualIdea?.scrollStopMechanism ? (
        <p className="text-xs text-fg-muted">
          <strong>Attention:</strong> {visualIdea.scrollStopMechanism}
        </p>
      ) : null}
      {meta['grammarVersion'] === 'layout-grammar@v4' && (
        <section aria-label="Review status" className="rounded border border-line-soft p-2 text-xs">
          <div className="flex flex-wrap justify-between gap-2 font-semibold">
            <span>
              {meta['source'] === 'AI_DIRECTOR'
                ? 'AI-planned'
                : meta['source'] === 'rework-v3.1'
                  ? 'Rebuilt automatically'
                  : 'Built from the standard planner'}
            </span>
            <span>Hook: {readableLabel(spec.hookType)}</span>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-2">
            Visual treatment:
            <span
              className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-bold ${meta['mediaTreatment'] === 'PHOTO' ? 'bg-warning/15 text-warn' : 'bg-surface-alt text-fg-muted'}`}
            >
              {meta['mediaTreatment'] === 'PHOTO' ? 'PHOTO' : 'CODE'}
            </span>
            {spec.palette && spec.palette !== 'sage' ? (
              <span className="inline-block rounded-md border border-line-soft px-2 py-0.5 text-[11px] font-semibold text-fg-muted">
                {spec.palette}
              </span>
            ) : null}
          </p>
          <p className="mt-2 font-semibold">
            Content checks: {readiness.semantic?.status ?? 'unavailable'}
          </p>
          {readiness.semantic?.issues.map((issue) => (
            <p key={issue.code + issue.message} className="text-danger-warm">
              {issue.message}
            </p>
          ))}
          {readiness.semantic?.repairMode && (
            <p>
              Suggested rework: {readiness.semantic.repairMode}. Existing safety checks still apply.
            </p>
          )}
          {readiness.semantic?.advisories.map((note) => (
            <p key={note} className="text-fg-muted">
              Editorial advisory: {note}
            </p>
          ))}
          <p>
            AI Critic (advisory):{' '}
            <strong>
              {critic?.result?.scrollStop ??
                (critic?.state === 'PENDING' ? 'pending' : 'unavailable')}
            </strong>{' '}
            {critic?.note ? <span className="text-fg-muted">({critic.note})</span> : null}· Human:{' '}
            {status === 'RENDERED' ? 'pending review' : status.replaceAll('_', ' ').toLowerCase()}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {critic?.result?.problems?.map((reason) => (
              <span key={reason} className="rounded bg-warning/15 px-2 py-1">
                {reason.toLowerCase().replaceAll('_', ' ')}
              </span>
            ))}
          </div>
          {critic?.result?.oneSecondMessage ? (
            <p className="mt-1 text-fg-muted">
              One-second read: “{critic.result.oneSecondMessage}”
            </p>
          ) : null}
          {critic?.result?.evidence?.length ? (
            <ul className="mt-1 space-y-0.5 text-[11px] text-fg-muted">
              {critic.result.evidence.slice(0, 3).map((e, i) => (
                <li key={i}>
                  <span className="font-semibold">
                    {e.dimension.toLowerCase().replaceAll('_', ' ')}:
                  </span>{' '}
                  {e.observation}
                </li>
              ))}
            </ul>
          ) : null}
          <details className="mt-2">
            <summary>Intent, repair history and technical details</summary>
            <p>Semantic contract: {readiness.semantic?.version}</p>
            <p>
              Reason codes: {readiness.semantic?.issues.map((i) => i.code).join(', ') || 'none'}
            </p>
            <p>
              Promise: {readiness.semantic?.promise?.kind} / {readiness.semantic?.promise?.cadence}
            </p>
            <p>Rendered cadences: {readiness.semantic?.manifest?.cadences.join(', ')}</p>
            <p>Recipe ID: {String(meta['recipeId'] ?? spec.templateKey)}</p>
            <p>Direction: {direction?.creativeIntent}</p>
            {Boolean(meta['directorFallbackReason']) && (
              <p>Director fallback: {String(meta['directorFallbackReason'])}</p>
            )}
            {critic?.reason && <p>Critic unavailable: {critic.reason}</p>}
            <p>Facts: {direction?.supportingFactIds?.join(', ')}</p>
            <p>
              Save value: {critic?.result?.saveWorthiness ?? 'unavailable'} · Click value:{' '}
              {critic?.result?.clickWorthiness ?? 'unavailable'}
            </p>
            <p>
              AI-assisted repairs: {Number(meta['repairCount'] ?? 0)} · Last mode:{' '}
              {String(meta['reworkMode'] ?? 'none')}
            </p>
            {Boolean(meta['aiRepair']) && (
              <p className="text-warn">
                Automatic repair:{' '}
                {String(
                  (meta['aiRepair'] as { reason?: string }).reason ??
                    'Exhausted; human review required',
                )}
              </p>
            )}
            <ul>
              {(
                (
                  meta['reworkPlan'] as
                    { attempts?: { template: string; reasons: string[] }[] } | undefined
                )?.attempts ?? []
              ).map((a, i) => (
                <li key={i}>
                  {a.template}: {a.reasons.join('; ')}
                </li>
              ))}
            </ul>
            <p>Historical novelty: advisory, separate from current-batch hard QA.</p>
            <p>
              AI advice never overrides the math, layout, render, similarity or human-approval
              gates.
            </p>
          </details>
        </section>
      )}
      <div>
        <p className="text-xs font-bold text-fg">{spec.headline}</p>
        <p className="text-[11px] text-fg-muted">
          {batchLabel ? (
            <span className="font-semibold text-brand-strong">{batchLabel} · </span>
          ) : null}
          {angle ? `${readableLabel(angle)} · ` : ''}
          {readableLabel(visualMode)}
          {density ? ` · ${density.toLowerCase()} density` : ''}
          {mechanism ? ` · ${mechanism.toLowerCase().replace(/_/g, ' ')}` : ''}
        </p>
        {lineageLabel ? <p className="text-[10px] text-fg-muted">{lineageLabel}</p> : null}
      </div>

      <div className="flex flex-wrap gap-1 text-[10px] font-bold uppercase tracking-wide">
        <Chip
          label={`layout QA ${math?.status === 'PASS' ? 'pass' : math?.status === 'BLOCKED' || status === 'MATH_BLOCKED' ? 'failed' : '—'}`}
          tone={
            math?.status === 'PASS'
              ? 'good'
              : math?.status === 'BLOCKED' || status === 'MATH_BLOCKED'
                ? 'bad'
                : 'warn'
          }
          title={math?.issues?.[0]?.reason}
        />
        <Chip
          label={
            render == null
              ? hasPng
                ? 'rendered'
                : 'not rendered yet'
              : render.passed
                ? 'render QA pass'
                : 'render QA failed'
          }
          tone={
            render?.passed === false || status === 'RENDER_BLOCKED'
              ? 'bad'
              : render?.passed
                ? 'good'
                : 'warn'
          }
          title={render?.issues
            ?.slice(0, 3)
            .map((i) => `${i.kind}: ${i.detail}`)
            .join('\n')}
        />
        <Chip
          label={
            sim?.state === 'DUPLICATE_BLOCKED'
              ? 'duplicate — blocked'
              : sim?.state === 'UNIQUE'
                ? 'unique'
                : sim?.state === 'SIMILAR_WARNING'
                  ? 'similar — review'
                  : '—'
          }
          tone={
            sim?.state === 'DUPLICATE_BLOCKED' ? 'bad' : sim?.state === 'UNIQUE' ? 'good' : 'warn'
          }
          title={sim?.reason}
        />
        <Chip
          label={
            board?.boardName
              ? `board: ${board.boardName} (${Math.round((board.confidence ?? 0) * 100)}%)`
              : 'board: none'
          }
          tone={board?.boardName ? 'good' : 'warn'}
          title={board?.reason}
        />
        <span className="rounded bg-surface-alt px-1.5 py-0.5 text-fg-muted">
          {status === 'APPROVED'
            ? 'approved'
            : status === 'RENDERED'
              ? 'awaiting your review'
              : status.toLowerCase().replaceAll('_', ' ')}
        </span>
      </div>

      {math?.status === 'BLOCKED' && math.issues?.length ? (
        <div className="space-y-0.5 text-[11px] text-danger-warm">
          {math.issues.slice(0, 2).map((i, idx) => (
            <p key={idx}>Layout check: {i.reason}</p>
          ))}
        </div>
      ) : null}
      {render?.passed === false && render.issues?.length ? (
        <div className="space-y-0.5 text-[11px] text-danger-warm">
          {render.issues.slice(0, 3).map((i, idx) => (
            <p key={idx}>Render check: {i.detail}</p>
          ))}
        </div>
      ) : null}
      {simBlockNote ? (
        <p className="text-[11px] text-danger-warm">Similarity: {simBlockNote}</p>
      ) : null}

      {strengths.length ? (
        <p className="text-[10px] font-semibold text-ok">Critic likes: {strengths.join(' · ')}</p>
      ) : null}
      {(() => {
        const commMode =
          (spec.data.concept as { communicationMode?: string } | undefined)?.communicationMode ??
          (meta['concept'] as { communicationMode?: string } | undefined)?.communicationMode ??
          undefined;
        if (!commMode) return null;
        return (
          <p className="text-[10px] text-fg-muted">
            {['FULL_INFORMATION', 'REFERENCE_SAVE'].includes(commMode)
              ? 'Save-oriented — the pin carries the full reference.'
              : 'Click-oriented — the pin teaches the hook; the article carries the rest.'}
          </p>
        );
      })()}
      {math?.repaired?.length ? (
        <p className="text-[10px] font-semibold text-brand-strong">
          auto-repaired: {math.repaired.join(', ')}
        </p>
      ) : null}

      {!canApprove && status !== 'APPROVED' && status !== 'NOT_SELECTED' && (
        <div className="text-xs text-danger-warm" aria-label="Approval requirements">
          {awaitingArticleApproval ? (
            <>
              <a className="underline" href={`/admin/articles/${articleId}`}>
                Review and approve the article
              </a>{' '}
              before selecting creatives.
            </>
          ) : (
            <>
              Cannot approve:{' '}
              {readiness.semantic?.status === 'BLOCKED'
                ? 'Resolve the content checks above.'
                : readiness.issues.join('; ')}
            </>
          )}
        </div>
      )}
      {/* PRIMARY: the editorial decision (Phase 22) */}
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        {status !== 'APPROVED' && status !== 'NOT_SELECTED' ? (
          <form action={approveAction}>
            <input type="hidden" name="creativeId" value={creativeId} />
            <input type="hidden" name="articleId" value={articleId} />
            <button
              type="submit"
              disabled={pending || !canApprove}
              className="admin-btn-primary text-xs"
            >
              Approve
            </button>
          </form>
        ) : status === 'APPROVED' ? (
          <span className="rounded-md bg-ok/15 px-2 py-1 text-xs font-bold text-ok">
            Approved ✓
          </span>
        ) : null}
        {updatedAt && (status === 'NOT_SELECTED' || (status === 'RENDERED' && qaClean)) ? (
          <form action={selectionAction}>
            <input type="hidden" name="creativeId" value={creativeId} />
            <input type="hidden" name="articleId" value={articleId} />
            <input type="hidden" name="expectedUpdatedAt" value={updatedAt} />
            <button
              type="submit"
              disabled={pending || !readiness.ready}
              className="admin-btn-secondary text-xs"
            >
              {status === 'NOT_SELECTED' ? 'Reconsider' : 'Not select'}
            </button>
          </form>
        ) : null}
        {status === 'NOT_SELECTED' ? (
          <p className="text-xs text-fg-muted">
            Passed over for preference; no rejection learning.
          </p>
        ) : null}
        {spec.templateKey !== 'artifact@1' && status !== 'NOT_SELECTED' ? (
          <details className="relative">
            <summary className="admin-btn-secondary cursor-pointer list-none text-xs">
              Rework ▾
            </summary>
            <form
              action={reworkAction}
              className="absolute z-10 mt-1 w-64 space-y-1 rounded-lg border border-line-soft bg-surface p-2 shadow-soft"
            >
              <input type="hidden" name="creativeId" value={creativeId} />
              <input type="hidden" name="articleId" value={articleId} />
              {REWORK_MODES.map((m) => (
                <label
                  key={m.mode}
                  className="flex cursor-pointer items-start gap-1.5 rounded px-1 py-0.5 hover:bg-surface-alt"
                >
                  <input
                    type="radio"
                    name="mode"
                    value={m.mode}
                    defaultChecked={m.mode === (readiness.semantic?.repairMode ?? 'LAYOUT')}
                    className="mt-0.5"
                  />
                  <span className="text-[11px] leading-tight">
                    <strong>{readableLabel(m.mode)}</strong> — {m.hint}
                  </span>
                </label>
              ))}
              <p className="text-[11px] text-fg-muted">
                Targeted repairs may use a paid AI visual review. The current creative stays active
                unless its replacement passes.
              </p>
              <button
                type="submit"
                disabled={pending}
                className="admin-btn-primary admin-btn-sm w-full"
              >
                Create reworked version
              </button>
            </form>
          </details>
        ) : !portfolio.portfolio && status !== 'NOT_SELECTED' ? (
          <p className="max-w-sm text-xs text-fg-muted">
            Artifact rework is not available yet. This creative stays unchanged; selecting again
            skips useful artifacts already present in live creatives.
          </p>
        ) : null}
        <details className="relative">
          <summary className="cursor-pointer list-none rounded px-2.5 py-1 text-xs font-semibold text-fg-muted hover:text-danger-warm">
            Reject ▾
          </summary>
          <form
            action={rejectAction}
            className="absolute z-10 mt-1 w-60 space-y-1 rounded-lg border border-line-soft bg-surface p-2 shadow-soft"
          >
            <input type="hidden" name="creativeId" value={creativeId} />
            <input type="hidden" name="articleId" value={articleId} />
            <p className="text-[10px] font-semibold text-fg-muted">Why are you rejecting this?</p>
            <select
              name="reason"
              defaultValue="WEAK_HOOK"
              className="w-full rounded border border-line-soft px-1.5 py-1 text-[11px]"
            >
              {REJECT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {REJECT_REASON_LABELS[r]}
                </option>
              ))}
            </select>
            <input
              name="note"
              placeholder="optional note for the next batch"
              className="w-full rounded border border-line-soft px-1.5 py-1 text-[11px]"
            />
            <button
              type="submit"
              disabled={pending}
              className="w-full rounded bg-danger-warm px-2 py-1 text-xs font-semibold text-page hover:opacity-90 disabled:opacity-50"
            >
              Reject (kept in history)
            </button>
          </form>
        </details>
      </div>

      {approveState?.message ? (
        <p className="text-[11px] font-medium text-brand-strong">{approveState.message}</p>
      ) : null}
      {approveState?.error ? (
        <p className="text-[11px] font-medium text-danger-warm">{approveState.error}</p>
      ) : null}
      {reworkState?.message ? (
        <p className="text-[11px] font-medium text-brand-strong">
          {reworkState.message}{' '}
          <a href="/admin/queue" className="underline">
            Queue: result and failure reasons
          </a>
        </p>
      ) : null}
      {reworkState?.error ? (
        <p className="text-[11px] font-medium text-danger-warm">{reworkState.error}</p>
      ) : null}
      {rejectState?.message ? (
        <p className="text-[11px] font-medium text-fg-muted">{rejectState.message}</p>
      ) : null}
      {rejectState?.error ? (
        <p className="text-[11px] font-medium text-danger-warm">{rejectState.error}</p>
      ) : null}
      {selectionState?.message ? (
        <p role="status" className="text-xs text-fg-muted">
          {selectionState.message}
        </p>
      ) : null}
      {selectionState?.error ? (
        <p role="alert" className="text-xs text-danger-warm">
          {selectionState.error}
        </p>
      ) : null}

      {/* SECONDARY: technical / debug (Phase 22) */}
      <details className="pt-1">
        <summary className="cursor-pointer text-[10px] font-semibold uppercase tracking-wide text-fg-muted">
          Technical details
        </summary>
        <p className="text-xs text-fg-muted">
          Layout ID: {spec.templateKey} · Grammar: {String(meta['grammarVersion'] ?? 'legacy')} ·
          Composition:{' '}
          {String(
            (meta['structuralSignature'] as { compositionArchetype?: string } | undefined)
              ?.compositionArchetype ?? 'unavailable',
          )}
        </p>
        {sim?.layers ? (
          <Chip
            label={`Similarity — text ${sim.layers.semantic.toFixed(2)} · layout ${sim.layers.structural.toFixed(2)}${sim.layers.perceptual != null ? ` · image ${sim.layers.perceptual.toFixed(2)}` : ''}`}
            tone={
              sim.state === 'DUPLICATE_BLOCKED'
                ? 'bad'
                : sim.state === 'SIMILAR_WARNING'
                  ? 'warn'
                  : 'good'
            }
            title={`${sim.reason ?? ''}${sim.nearestId ? ` — nearest …${sim.nearestId.slice(-6)}` : ''}`}
          />
        ) : null}
        {render?.metrics ? (
          <p className="text-[10px] text-fg-muted">
            headline {render.metrics.headlineFontPx ?? '—'}px · min{' '}
            {render.metrics.minFontPx ?? '—'}
            px · hierarchy {render.metrics.hierarchyRatio ?? '—'}× · coverage{' '}
            {render.metrics.contentCoveragePct ?? '—'}%
          </p>
        ) : null}

        <div className="mt-1 flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={pending}
            onClick={() => run(enqueueRenderAction)}
            className="admin-btn-quiet admin-btn-sm"
          >
            Render
          </button>
          <form action={guardAction}>
            <input type="hidden" name="creativeId" value={creativeId} />
            <input type="hidden" name="articleId" value={articleId} />
            <button type="submit" disabled={pending} className="admin-btn-quiet admin-btn-sm">
              Run QA
            </button>
          </form>
          <form action={safetyAction}>
            <input type="hidden" name="creativeId" value={creativeId} />
            <button
              type="submit"
              disabled={pending}
              className="rounded border border-line-soft px-2 py-0.5 text-[11px] font-semibold text-fg-muted hover:border-danger-warm hover:text-danger-warm disabled:opacity-50"
            >
              Publish check
            </button>
          </form>
          <form
            action={async (fd: FormData) =>
              start(async () => {
                await recomposeCreativeAction(fd);
                router.refresh();
              })
            }
          >
            <input type="hidden" name="creativeId" value={creativeId} />
            <input type="hidden" name="articleId" value={articleId} />
            <button
              type="submit"
              name="variant"
              value="next"
              disabled={pending}
              className="rounded border border-line-soft px-2 py-0.5 text-[11px] font-semibold text-fg-muted hover:border-warn hover:text-warn disabled:opacity-50"
            >
              Recompose (in place)
            </button>
          </form>
          {hasPng ? (
            <a
              href={`${pngUrl}?download=1`}
              className="rounded border border-line-soft px-2 py-0.5 text-[11px] font-semibold text-brand hover:underline"
            >
              Download PNG
            </a>
          ) : null}
        </div>
        {guardState?.message ? (
          <p className="mt-1 text-[10px] font-medium text-brand-strong">{guardState.message}</p>
        ) : null}
        {guardState?.error ? (
          <p className="mt-1 text-[10px] font-medium text-danger-warm">{guardState.error}</p>
        ) : null}
        {safetyState?.message ? (
          <p className="mt-1 text-[10px] font-medium text-fg">{safetyState.message}</p>
        ) : null}
      </details>
    </article>
  );
}

function Chip({
  label,
  tone,
  title,
}: {
  label: string;
  tone: 'good' | 'warn' | 'bad';
  title?: string;
}) {
  const cls =
    tone === 'good'
      ? 'bg-ok/15 text-brand-strong'
      : tone === 'bad'
        ? 'bg-danger-warm/10 text-danger-warm'
        : 'bg-warning/15 text-warn';
  return (
    <span className={`rounded px-1.5 py-0.5 ${cls}`} title={title}>
      {label}
    </span>
  );
}
