import { articlePlanIssues, ContentPlanError } from '@budgettrellis/content-engine';
import { packageInformationDesignIssues } from '../../../creative-engine/src/artifact/package-presentation';
import {
  artifactUsefulValueIdentity,
  equivalentLiveArtifact,
} from '../../../creative-engine/src/artifact/equivalence';
/** Bounded source-bound artifacts. No providers, approvals or publication. */
import { randomUUID } from 'node:crypto';
import { getDb, type Creative } from '@budgettrellis/database';
import { getStorage } from '@budgettrellis/shared';
import {
  PlaywrightRenderer,
  creativeHash,
  evaluateCurrentBatch,
  evaluateVisualQuality,
  structuralSignature,
  validateCreativeSemanticReadiness,
  validateCreativeSpecMath,
  compareCreatives,
  compareCreativeSemantics,
  perceptualFromGenerationMeta,
  V3_SIMILARITY_THRESHOLDS,
  compatibleTopologies,
  parseTopologyLayoutId,
  photoSuitability,
  REPETITION_WINDOW,
  selectPresentationTopology,
  presentationSignature,
  presentationSimilarity,
  type ArtifactTopologyId,
  type CreativeSpec,
  type RenderQaReport,
  type TopologyHistoryEntry,
  type CreativePortfolioIdentity,
  sealedArtifactUtility,
  certifiedPortfolioPackage,
  certifiedPortfolioMember,
} from '@budgettrellis/creative-engine';
import {
  artifactClaimsNumbers,
  classifyRejection,
  creativeReadiness,
  extractVisualArtifacts,
  selectArtifactCandidates,
  terminalStateOf,
  validateArtifact,
  type ArtifactArticle,
  type ArtifactCandidateEvidence,
  type RejectionClass,
} from '../../../creative-engine/src/artifact/model';
import { renderArtifact } from '../../../creative-engine/src/artifact/presentation';
import { buildArtifactSpec } from '../../../creative-engine/src/artifact/spec';

/** Recent profile history for the presentation-diversity model: most recent
 * first, live AND recently rejected — a rejected creative teaches "do not
 * immediately propose essentially the same composition again". */
export function topologyHistory(rows: readonly Creative[]): TopologyHistoryEntry[] {
  const ordered = [...rows].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  const entries: TopologyHistoryEntry[] = [];
  for (const row of ordered) {
    const topology = row.layout ? parseTopologyLayoutId(row.layout) : null;
    if (topology)
      entries.push({
        topology,
        rejected: ['REJECTED', 'ARCHIVED', 'SUPERSEDED'].includes(row.status),
      });
    if (entries.length >= 12) break;
  }
  return entries;
}

/** Presentation-retryable rejection reasons: weaknesses of ONE composition,
 * not of the artifact. Truth/provenance/history/semantic failures are never
 * presentation-retryable — another topology cannot change what the copy says. */
const PRESENTATION_RETRYABLE =
  /^(?:feed-|tiny-text|clipped|text-collision|ARTIFACT_CANVAS_BALANCE|repeated-identical|information-value|reason-to-click|dead-space|FEED_UNREADABLE|marked-overlap|empty-significant)/;

/** Bounded presentation attempts per candidate: the history-aware choice,
 * then at most two materially different alternatives. */
const MAX_PRESENTATION_ATTEMPTS = 3;
/** Total render budget for one selection pass (12 candidates + retries). */
const MAX_RENDERS = 16;

import {
  artifactPromiseTier,
  promiseSelectionDiagnostic,
  articleReaderPromise,
} from './reader-promise-selection';
import { deriveReaderPromise, type ReaderPromise } from '@budgettrellis/content-engine';
import { rankArtifactUtility } from './utility-ranking';
import { factSheetFor, specFromRow, HISTORY_STATUSES } from '../creative-state';
import { buildBatchContext } from '../creative-repair';
import { recommendBoardForCreative } from '../creative-guard';
import { newCreativePublicId } from '../attribution';
import type { GeneratedCreativeResult } from '../creatives';
import { fingerprint } from './contracts';
import {
  artifactSelectionSummarySchema,
  artifactCohortMetadata,
  type ArtifactSelectionSummary,
} from './artifact-workflow';

type Render = (html: string) => Promise<{ png: Buffer; qa: RenderQaReport }>;
type Prepared = {
  id: string;
  spec: CreativeSpec;
  png: Buffer;
  generationMeta: {
    renderQa: RenderQaReport;
    utilityRank?: ReturnType<typeof rankArtifactUtility>;
    presentationAttempts?: { topology: ArtifactTopologyId; reasons: string[] }[];
    portfolio?: CreativePortfolioIdentity;
  };
  evidence: ArtifactCandidateEvidence;
};
const publicArticle = (a: { id: string; title: string; content: unknown }): ArtifactArticle => ({
  id: a.id,
  title: a.title,
  content: a.content as ArtifactArticle['content'],
});

/** Actual live population, never silently truncated to an incomplete novelty view. */
function liveReasons(
  candidate: { spec: CreativeSpec; generationMeta?: unknown },
  live: readonly Creative[],
): string[] {
  if (live.length > 300) return ['LIVE_CONTEXT_CAPACITY'];
  const reasons: string[] = [];
  const ownArtifact = candidate.spec.data.artifact as ArtifactCandidateEvidence['artifact'];
  for (const row of live) {
    const otherArtifact = (row.data as { artifact?: ArtifactCandidateEvidence['artifact'] } | null)
      ?.artifact;
    if (
      otherArtifact &&
      equivalentLiveArtifact(
        ownArtifact,
        candidate.spec.data.artifactArticle!.id,
        otherArtifact,
        row.articleId,
      )
    )
      reasons.push('LIVE_ARTIFACT_OCCUPIED');
    const semantic = compareCreativeSemantics(
      {
        headline: candidate.spec.headline,
        subtitle: candidate.spec.subtitle,
        spec: candidate.spec,
        perceptual: perceptualFromGenerationMeta(candidate.generationMeta),
      },
      {
        headline: row.headline,
        subtitle: row.subtitle,
        spec: specFromRow(row),
        perceptual: perceptualFromGenerationMeta(row.generationMeta),
      },
    );
    // Across older batches STRUCT/VIS are advisory; semantic blocking remains authoritative.
    if (semantic >= V3_SIMILARITY_THRESHOLDS.semanticBlock)
      reasons.push(`LIVE_SEMANTIC_DUPLICATE:${row.id}`);
  }
  return [...new Set(reasons)];
}

export async function prepareSingleArtifactSelection(
  article: ArtifactArticle,
  live: readonly Creative[],
  render: Render,
  history: readonly TopologyHistoryEntry[] = [],
  promiseOverride?: ReaderPromise,
  options: {
    portfolio?: boolean;
    artifactId?: string;
    topology?: ArtifactTopologyId;
    packageSecondary?: { primary: Prepared };
  } = {},
) {
  const planIssues = articlePlanIssues(article);
  const integrityIssues = planIssues.filter(
    (reason) => !/READER_PROMISE_(?:PARTIAL|MISSING):/.test(reason),
  );
  if (integrityIssues.length) throw new ContentPlanError(integrityIssues.join('; '));
  const promise = articleReaderPromise(article, promiseOverride).promise;
  const diagnostic = promiseSelectionDiagnostic(article, promiseOverride);
  // Historical low-level replays have no original Topic contract. Their old
  // source/QA behavior remains available; the production worker supplies the
  // complete Topic promise, and all future plans seal the original promise.
  const promiseGateApplied = Boolean(
    promiseOverride || articleReaderPromise(article).plan?.readerPromise,
  );
  const facts = factSheetFor(article);
  const artifacts = extractVisualArtifacts(article, { sourceOperations: true })
    .filter((a) => !options.artifactId || a.id === options.artifactId)
    .map((artifact, index) => ({ artifact, index }))
    .sort(
      (a, b) =>
        // Structural-evidence ranking: the artifact closest to the article's
        // promise (title alignment, plan role, completeness, prominence)
        // precedes peripheral utilities. Extraction order is the stable
        // tiebreak — diversity never lets a peripheral artifact jump a
        // clearly stronger central utility.
        Number(artifactPromiseTier(b.artifact, article, promise).central) -
          Number(artifactPromiseTier(a.artifact, article, promise).central) ||
        rankArtifactUtility(b.artifact, article, promise).score -
          rankArtifactUtility(a.artifact, article, promise).score ||
        a.index - b.index,
    )
    .map(({ artifact }) => artifact);
  const evidence: ArtifactCandidateEvidence[] = [],
    accepted: Prepared[] = [];
  const presentationTrace: {
    id: string;
    attempts: { topology: ArtifactTopologyId; reasons: string[] }[];
  }[] = [];
  const renderedIds = new Set<string>();
  let renders = 0;
  const funnel = {
    canonicalUtilities: 0,
    interpretations: artifacts.length,
    presentationAttempts: 0,
    presentationRetries: 0,
    rendered: 0,
    qaPassed: 0,
    historyRejected: 0,
    truthRejected: 0,
    visualRejected: 0,
    recommended: 0,
  };
  // Session feedback: every accepted or rejected presentation joins the
  // history the NEXT candidate is selected against, so one batch cannot
  // collapse into a single repeated composition.
  const sessionHistory: TopologyHistoryEntry[] = [...history];
  const readiness = creativeReadiness((article.content as { contentPlan?: unknown }).contentPlan);
  funnel.canonicalUtilities = new Set(readiness.utilities.map((u) => u.object)).size;
  const classOf = (reasons: string[]): RejectionClass[] => reasons.map(classifyRejection);
  for (const artifact of artifacts.slice(0, 12)) {
    const id = artifact.id;
    const e: ArtifactCandidateEvidence = {
      id,
      artifact,
      presentation: 'OBJECT',
      hardReasons: validateArtifact(artifact, article),
      renderPassed: false,
      readableAt236: false,
      review: {
        standaloneValue: false,
        visualThesis: false,
        saveValue: false,
        explanation:
          'Not certified for automatic presentation selection; human review remains mandatory.',
      },
    };
    evidence.push(e);
    const semantic = artifactPromiseTier(artifact, article, promise);
    const primary = options.packageSecondary?.primary;
    const primaryIdentity = primary ? certifiedPortfolioMember(primary) : null;
    const secondary = Boolean(
      primary &&
      primaryIdentity?.utilityRole === 'PRIMARY' &&
      primary.spec.data.artifactArticle?.id === article.id &&
      primaryIdentity.articleIdentity === artifact.payload.planSource?.revisionIdentity &&
      primaryIdentity.sourceSeal === artifact.payload.planSource?.planId &&
      primary.generationMeta.renderQa.passed &&
      primary.evidence.readableAt236 &&
      sealedArtifactUtility(artifact, article)?.role === 'SECONDARY',
    );
    if (options.packageSecondary && !secondary)
      e.hardReasons.push('UNBOUND_SECONDARY_PACKAGE_SOURCE');
    if (promiseGateApplied && !semantic.central && !secondary) {
      e.hardReasons.push(
        promise.kind === 'ARTIFACT_OPTIONAL' ? 'ARTIFACT_OPTIONAL' : 'READER_PROMISE_NOT_FULFILLED',
      );
      e.review.explanation = semantic.reasons.join('; ');
      continue;
    }
    if (
      ![
        'CALCULATION',
        'COMPARISON',
        'WORKSHEET',
        // Certified with the category-card grammar: labelled source groups
        // with short labels render as a bounded card grid, not checkbox rows.
        'CHECKLIST',
        'ACTION_CHECKLIST',
        'DECISION',
        'TRACKER',
        'SCHEDULE',
      ].includes(artifact.kind)
    ) {
      e.hardReasons.push('PRESENTATION_NOT_CERTIFIED');
      continue;
    }
    // Binding and presentation capability are separate contracts. A verified weekly
    // operation must not be relabeled as monthly to fit the current renderer.
    const operation = artifact.payload.sourceOperation;
    if (
      artifact.kind === 'CALCULATION' &&
      !operation &&
      !artifact.payload.challenge &&
      !artifact.payload.checkedCalculation &&
      !artifact.payload.expenseLabel?.trim()
    ) {
      e.hardReasons.push('UNNAMED_SOURCE_OPERATION');
      e.review.explanation =
        'No certified source operation, checked calculation or legacy named expense can be bound.';
      continue;
    }
    if (operation && operation.cadence !== 'MONTHLY') {
      e.hardReasons.push('PRESENTATION_OPERATION_UNSUPPORTED');
      e.review.explanation =
        'Verified source operation; the current calculation presentation supports monthly allocations only.';
      continue;
    }
    // Certification is a bounded presentation capability, not an AI/editorial quality claim.
    e.review = {
      standaloneValue: true,
      visualThesis: true,
      saveValue: true,
      explanation:
        'Source-bound useful operation with complete source copy in a bounded OBJECT presentation. Render and feed gates establish eligibility for human review, never human approval.',
    };
    if (
      accepted.some((c) =>
        equivalentLiveArtifact(artifact, article.id, c.evidence.artifact, article.id),
      )
    ) {
      e.hardReasons.push('SAME_UNDERLYING_ARTIFACT');
      continue;
    }
    if (
      artifact.version === 'article-artifact@1' &&
      !artifact.payload.planSource &&
      !facts &&
      !artifact.payload.facts
    ) {
      // Digit-free presentations carry no numeric claim and need no fact sheet;
      // anything with a digit or {fact:} token still requires checked context.
      // Plan-bound artifacts carry plan-verified numbers by construction
      // (articlePlanIssues sealed them), and a challenge payload is its own
      // plan-verified fact sheet.
      if (artifactClaimsNumbers(artifact) && !artifact.payload.challenge) {
        e.hardReasons.push('NO_CHECKED_FACT_CONTEXT');
        continue;
      }
    }
    if (e.hardReasons.length) continue;
    // Presentation selection: history-aware deterministic topology, then
    // bounded recovery through materially different compatible topologies
    // when the failure is presentation-only. Truth, provenance, history and
    // semantic failures are never presentation-retryable.
    const compatible = compatibleTopologies(artifact);
    // Capacity is a truthful presentation zero, not an undefined topology.
    if (!compatible.length) {
      e.hardReasons.push('PRESENTATION_STRUCTURE_LIMIT');
      continue;
    }
    const itemCount = (() => {
      const p = artifact.payload as ArtifactCandidateEvidence['artifact']['payload'] & {
        tracker?: { entries: unknown[] };
        worksheet?: { fields: unknown[] };
      };
      return (
        p.tracker?.entries.length ??
        p.worksheet?.fields.length ??
        (p.items ?? artifact.payload.checklist?.items ?? []).length
      );
    })();
    const choice = selectPresentationTopology(artifact, sessionHistory);
    // Recovery order: nearest structural alternative FIRST, topologies used
    // within the recent-profile window LAST — a presentation retry must not
    // fall back onto the very composition the profile is fatigued of while a
    // fresh compatible alternative remains. (Production incident: worksheet
    // recovery landed back on legacy FORM one attempt after avoiding it.)
    const usedInWindow = new Set(
      sessionHistory.slice(0, REPETITION_WINDOW).map((entry) => entry.topology),
    );
    const chosenSignature = presentationSignature(choice.topology, itemCount);
    const orderedTopologies: ArtifactTopologyId[] = options.topology
      ? [options.topology]
      : [
          choice.topology,
          ...compatible
            .filter((t) => t !== choice.topology)
            .sort((a, b) => {
              const usedA = usedInWindow.has(a) ? 1 : 0;
              const usedB = usedInWindow.has(b) ? 1 : 0;
              if (usedA !== usedB) return usedA - usedB;
              // If every alternative is recent, still avoid immediately repeating
              // the last released/rejected composition before structural ties.
              const immediateA = sessionHistory[0]?.topology === a ? 1 : 0;
              const immediateB = sessionHistory[0]?.topology === b ? 1 : 0;
              if (immediateA !== immediateB) return immediateA - immediateB;
              return (
                presentationSimilarity(chosenSignature, presentationSignature(a, itemCount)) -
                presentationSimilarity(chosenSignature, presentationSignature(b, itemCount))
              );
            }),
        ];
    let candidate: (Prepared & { evidence: ArtifactCandidateEvidence }) | null = null;
    const attemptLog: string[] = [];
    const presentationAttempts: { topology: ArtifactTopologyId; reasons: string[] }[] = [];
    presentationTrace.push({ id, attempts: presentationAttempts });
    const baseReasons = [...e.hardReasons];
    for (
      let attempt = 0;
      attempt < Math.min(orderedTopologies.length, MAX_PRESENTATION_ATTEMPTS) &&
      renders < MAX_RENDERS;
      attempt++
    ) {
      // Each attempt starts from the candidate-level verdicts only — the
      // previous composition's failures must not veto the next one's checks.
      e.hardReasons = [...baseReasons];
      const topology = orderedTopologies[attempt]!;
      if (attempt > 0) funnel.presentationRetries++;
      funnel.presentationAttempts++;
      // The topology id is the single source of truth; worksheet-* ids carry
      // their own field-level compatibility inside the catalog.
      const topologyOpts = { topology } as const;
      let spec: CreativeSpec;
      try {
        spec = buildArtifactSpec(artifact, article, 'OBJECT', topologyOpts);
      } catch (error) {
        if (error instanceof Error && error.message.startsWith('ARTIFACT_PRESENTATION_CAPACITY:')) {
          e.hardReasons.push(error.message);
          presentationAttempts.push({ topology, reasons: [error.message] });
          attemptLog.push(`attempt:${topology}:${error.message}`);
          sessionHistory.unshift({ topology, rejected: true });
          sessionHistory.length = Math.min(sessionHistory.length, 12);
          continue; // Node budgets vary across certified presentations; keep the original bound.
        }
        // Bounded source-copy failures are candidate rejections, not infrastructure failures.
        if (
          error instanceof Error &&
          /^(ARTIFACT_CAPACITY|ARTIFACT_SOURCE_COPY_CHANGED)/.test(error.message)
        ) {
          e.hardReasons.push(error.message);
          break; // payload-shape bound: identical for every topology
        }
        throw error;
      }
      const semantic = validateCreativeSemanticReadiness(spec, facts);
      if (semantic.status !== 'PASS') e.hardReasons.push(...semantic.issues.map((i) => i.code));
      const math = validateCreativeSpecMath(spec, artifact.payload.facts ?? facts);
      if (math.status !== 'PASS') e.hardReasons.push('MATH_BLOCKED');
      e.hardReasons.push(...liveReasons({ spec }, live));
      const preflight = evaluateCurrentBatch([...accepted, { id, spec }]);
      if (!preflight.passed) e.hardReasons.push(...preflight.violations);
      if (accepted.length >= 3) e.hardReasons.push('BOUNDED_SELECTION_FULL');
      if (
        accepted.some(
          (c) =>
            compareCreatives(
              { headline: spec.headline, subtitle: spec.subtitle, spec },
              { headline: c.spec.headline, subtitle: c.spec.subtitle, spec: c.spec },
            ).semantic >= V3_SIMILARITY_THRESHOLDS.semanticBlock,
        )
      )
        e.hardReasons.push('SAME_BATCH_SEMANTIC_DUPLICATE');
      if (e.hardReasons.length) {
        presentationAttempts.push({ topology, reasons: [...e.hardReasons] });
        break; // content-level: identical for every topology
      }
      const compiled = renderArtifact(artifact, article, 'OBJECT', topologyOpts);
      renders++; // total render invocations (ops visibility only)
      renderedIds.add(id); // funnel.rendered counts DISTINCT candidates
      const out = await render(compiled.html);
      const measured = out.qa.metrics as RenderQaReport['metrics'] & {
        ctaFontPx?: number | null;
        heroFontPx?: number | null;
      };
      const visual = evaluateVisualQuality({
        ...measured,
        ...compiled.quality,
        ctaFontPx: measured.ctaFontPx ?? null,
        heroFontPx: measured.heroFontPx ?? null,
        concept: compiled.concept,
      });
      const informationIssues = packageInformationDesignIssues(artifact, out.qa);
      e.renderPassed = out.qa.passed && Boolean(out.qa.perceptual);
      e.readableAt236 = visual.hardPassed && informationIssues.length === 0;
      const attemptReasons: string[] = [
        ...((compiled.quality as { packageSourceIssues?: string[] }).packageSourceIssues ?? []),
        ...informationIssues,
      ];
      if (!visual.hardPassed)
        attemptReasons.push(...visual.hard.filter((g) => !g.passed).map((g) => g.gate));
      // Canvas balance distinguishes intentional whitespace (passes) from an
      // accidentally dead half-canvas (fails). Measured from the composed plan,
      // calibrated against released artifact renders, not a single screenshot.
      const balance = (compiled.quality as { canvas?: { passed: boolean; detail: string } }).canvas;
      if (balance && !balance.passed) {
        attemptReasons.push('ARTIFACT_CANVAS_BALANCE');
        e.review.explanation = balance.detail;
      }
      const nextCandidate = {
        id,
        spec,
        png: out.png,
        generationMeta: {
          renderQa: out.qa,
          utilityRank: rankArtifactUtility(artifact, article, promise),
          presentationAttempts,
        },
        evidence: e,
      };
      attemptReasons.push(...liveReasons(nextCandidate, live));
      const qa = evaluateCurrentBatch([...accepted, nextCandidate]);
      if (!qa.passed) attemptReasons.push(...qa.violations);
      const selection = selectArtifactCandidates([e]);
      const selectionReasons = selection.rejected.find((r) => r.id === id)?.reasons ?? [];
      const failures = [
        ...new Set([
          ...attemptReasons,
          ...selectionReasons.filter((r) => r !== 'BOUNDED_SELECTION_FULL'),
        ]),
      ];
      presentationAttempts.push({ topology, reasons: failures });
      if (!failures.length && selection.selected.length) {
        sessionHistory.unshift({ topology, rejected: false });
        sessionHistory.length = Math.min(sessionHistory.length, 12);
        candidate = nextCandidate;
        accepted.push(nextCandidate);
        break;
      }
      // Record the honest attempt reasons; the last attempt's verdict stands.
      e.hardReasons = [...new Set([...e.hardReasons, ...failures])];
      attemptLog.push(`attempt:${topology}:${failures.join(',') || 'unclassified'}`);
      sessionHistory.unshift({ topology, rejected: true });
      sessionHistory.length = Math.min(sessionHistory.length, 12);
      // Bounded presentation recovery: only when EVERY failure is a
      // composition weakness (visual/layout gates), never truth/history.
      const retryable =
        failures.length > 0 &&
        failures.every(
          (r) =>
            PRESENTATION_RETRYABLE.test(r) ||
            (r === 'RENDER_BLOCKED' &&
              out.qa.issues.length > 0 &&
              out.qa.issues.every((i) =>
                [
                  'clipped-text',
                  'tiny-text',
                  'text-collision',
                  'marked-overlap',
                  'out-of-canvas',
                  'past-safe-edge',
                  'zero-size',
                  'empty-significant-container',
                  'repeated-identical-panels',
                ].includes(i.kind),
              )),
        );
      if (!retryable) break;
    }
    if (!candidate && attemptLog.length > 1)
      e.hardReasons.push(`PRESENTATION_RECOVERY_EXHAUSTED(${attemptLog.length})`);
    // Funnel units are SEMANTIC CANDIDATES: a presentation retry is an
    // attempt (funnel.presentationAttempts/presentationRetries), never a new
    // candidate. Each candidate renders/passes QA at most once in accounting.
    if (renderedIds.has(id)) funnel.rendered++;
    if (candidate || (e.renderPassed && e.readableAt236)) funnel.qaPassed++;
  }
  const selection = selectArtifactCandidates(evidence);
  funnel.recommended = selection.selected.length;
  for (const r of selection.rejected) {
    const classes = classOf(r.reasons);
    if (classes.includes('HISTORY_DUPLICATE')) funnel.historyRejected++;
    else if (classes.includes('TRUTH_PROVENANCE')) funnel.truthRejected++;
    else if (classes.includes('VISUAL_QA') || classes.includes('RENDERER')) funnel.visualRejected++;
  }
  // Missing render evidence means NOT EVALUATED, not a proven pixel failure.
  selection.rejected = selection.rejected.map((r) =>
    renderedIds.has(r.id)
      ? r
      : { id: r.id, reasons: evidence.find((e) => e.id === r.id)!.hardReasons },
  );
  // renders = total render invocations (incl. retries); renderedCandidates =
  // DISTINCT candidates that reached the renderer — the persisted funnel unit.
  return {
    accepted,
    selection,
    renders,
    renderedCandidates: renderedIds.size,
    presentationTrace,
    funnel,
    readiness,
    readerPromise: {
      ...diagnostic,
      gateApplied: promiseGateApplied,
      selectedObjectIds: [
        ...new Set(
          accepted.flatMap(
            (c) => artifactPromiseTier(c.evidence.artifact, article, promise).objectIds,
          ),
        ),
      ],
      zeroReason: accepted.length
        ? null
        : promise.kind === 'ARTIFACT_OPTIONAL'
          ? 'ARTIFACT_OPTIONAL'
          : diagnostic.articleState !== 'FULFILLED'
            ? 'PROMISE_BLOCKER'
            : 'PRESENTATION_ZERO',
    },
    utilityRanking: artifacts.map((artifact) => ({
      id: artifact.id,
      ...rankArtifactUtility(artifact, article, promise),
    })),
    portfolio: undefined as import('./artifact-portfolio').PortfolioSummary | undefined,
  };
}

/** Historical low-level selection remains reproducible; production queue
 * opts explicitly into the new versioned portfolio contract. */
export async function prepareArtifactSelection(
  article: ArtifactArticle,
  live: readonly Creative[],
  render: Render,
  history: readonly TopologyHistoryEntry[] = [],
  promiseOverride?: ReaderPromise,
  options: { portfolio?: boolean; artifactId?: string; topology?: ArtifactTopologyId } = {},
): Promise<Awaited<ReturnType<typeof prepareSingleArtifactSelection>>> {
  if (options.portfolio) {
    const { prepareArtifactPortfolio } = await import('./artifact-portfolio');
    return prepareArtifactPortfolio(article, live, render, history, promiseOverride);
  }
  return prepareSingleArtifactSelection(article, live, render, history, promiseOverride, options);
}

/** Explicit operator operation; idempotent request, zero-to-three outputs is successful. */
export async function generateArtifactBatch(
  articleId: string,
  requestId: string,
  expectedArticleIdentity?: string,
  mode: 'ARTIFACT_SELECTION' | 'ARTIFACT_PORTFOLIO' = 'ARTIFACT_SELECTION',
): Promise<GeneratedCreativeResult & { artifactSelection: ArtifactSelectionSummary }> {
  if (!requestId || requestId.length > 100)
    throw new Error('Stable worker request identity required');
  const db = getDb();
  const prior = await db.creative.findMany({
    where: { articleId, generationMeta: { path: ['artifactRequestId'], equals: requestId } },
  });
  if (prior.length)
    return {
      created: prior,
      duplicatesSkipped: 0,
      similarityWarnings: [],
      summary: 'Artifact selection already committed for this request.',
      artifactSelection: artifactSelectionSummarySchema.parse(
        (prior[0]!.generationMeta as { artifactSelection: unknown }).artifactSelection,
      ),
    };
  const article = await db.article.findUniqueOrThrow({
    where: { id: articleId },
    include: { topic: true },
  });
  const topicPromise = article.topic
    ? deriveReaderPromise({
        title: article.topic.title,
        primaryKeyword: article.topic.primaryKeyword,
        secondaryKeywords: article.topic.secondaryKeywords,
        notes: article.topic.notes ?? '',
        searchIntent: article.topic.searchIntent,
        pinterestIntent: article.topic.pinterestIntent,
      })
    : deriveReaderPromise({ title: article.title });
  const topicPromiseIdentity = topicPromise?.id;
  const identity = fingerprint(publicArticle(article));
  if (expectedArticleIdentity && identity !== expectedArticleIdentity)
    throw new Error('STALE_STATE: article changed after enqueue');
  const rows = await db.creative.findMany({ where: { articleId }, orderBy: { createdAt: 'asc' } });
  const snapshot = buildBatchContext(rows, articleId);
  const live = await db.creative.findMany({
    where: { projectId: article.projectId, status: { notIn: [...HISTORY_STATUSES] } },
    orderBy: { createdAt: 'desc' },
    take: 301,
  });
  // Recently REJECTED creatives teach the diversity model "do not immediately
  // propose essentially the same composition again". Bounded, most recent first.
  const rejectedRows = await db.creative.findMany({
    where: { projectId: article.projectId, status: { in: [...HISTORY_STATUSES] } },
    orderBy: { createdAt: 'desc' },
    take: 12,
  });
  const history = topologyHistory([...live, ...rejectedRows]);
  // Watermark for the in-transaction live re-check: the newest live row at
  // snapshot time. Everything at or before it was checked pre-render; only
  // later commits need the atomic re-check.
  const historyWatermark: Date = live[0]?.createdAt ?? new Date(0);
  const renderer = new PlaywrightRenderer();
  let result: Awaited<ReturnType<typeof prepareArtifactSelection>>;
  try {
    result = await prepareArtifactSelection(
      publicArticle(article),
      live,
      (html) => renderer.renderWithQA(html, { failOnQa: false }),
      history,
      topicPromise,
      { portfolio: mode === 'ARTIFACT_PORTFOLIO' },
    );
  } finally {
    await renderer.close();
  }
  // Mixed-media suitability: deterministic, never photo-for-diversity. When a
  // behavioral artifact with long-but-simple text would benefit and the recent
  // profile is heavily typographic, the existing budget-gated PHOTO enhancer
  // converts at most the policy-capped number of finals — the artifact path
  // itself still purchases nothing directly.
  const recentMedia = [...live, ...rejectedRows].slice(0, 10);
  const typographicFraction = recentMedia.length
    ? recentMedia.filter(
        (row) =>
          (row.generationMeta as { mediaTreatment?: string } | null)?.mediaTreatment !== 'PHOTO',
      ).length / recentMedia.length
    : 1;
  const photoRecommendations = result.accepted
    .map((c) => ({
      id: c.id,
      kind: c.evidence.artifact.kind,
      ...photoSuitability({
        artifact: c.evidence.artifact,
        recentTypographicFraction: typographicFraction,
        recentCount: recentMedia.length,
      }),
    }))
    .filter((r) => r.suitable && !result.portfolio);
  const rejectionClasses = result.selection.rejected.flatMap((r) =>
    r.reasons.map(classifyRejection),
  );
  const terminal =
    result.readerPromise.zeroReason === 'PROMISE_BLOCKER'
      ? 'CONTENT_UTILITY_INSUFFICIENT'
      : result.readerPromise.zeroReason === 'ARTIFACT_OPTIONAL'
        ? 'ARTIFACT_POOR'
        : terminalStateOf({
            selected: result.accepted.length,
            candidateCount: result.selection.considered,
            utilityCount: result.funnel.canonicalUtilities,
            // Articles reaching this worker path are Pinterest-oriented by workflow;
            // the artifact-poor terminal state is reserved for explicitly editorial
            // topics, which the readiness funnel identifies via zero utilities.
            pinterestOriented: true,
            rejectionClasses,
          });
  const escalationCopy: Record<string, string> = {
    HISTORY_OCCUPIED:
      'All of this article\u2019s useful values already exist as live creatives. Review or reject the existing pins before generating more.',
    RECOVERABLE_ZERO:
      'Useful source material exists, but every candidate failed presentation, visual or certification gates. Inspect the rejection reasons below before retrying.',
    CONTENT_UTILITY_INSUFFICIENT:
      'The content plan retained no canonical reader utility (nothing to do, decide, track, fill in or calculate). Augment the plan upstream before creative generation.',
    HARD_BLOCK:
      'Truth, provenance or source-integrity checks blocked every candidate. Do not re-run creative generation until the article content is repaired.',
    ARTIFACT_POOR:
      'This topic is editorial: no visual utility is expected. This is a valid outcome, not a failure.',
  };
  const report = artifactSelectionSummarySchema.parse({
    version: result.portfolio ? 'artifact-portfolio@1' : 'artifact-selection@1',
    ...(result.portfolio ? { portfolio: result.portfolio } : {}),
    outcome: result.accepted.length ? 'SELECTED_FOR_REVIEW' : 'NO_QUALIFIED_OUTPUT',
    terminalState: terminal,
    ...(terminal !== 'SUCCESS'
      ? {
          escalation:
            result.readerPromise.zeroReason === 'PROMISE_BLOCKER'
              ? `Reader promise ${result.readerPromise.kind}: ${result.readerPromise.articleState}. ${result.readerPromise.reasons.join('; ')}`.slice(
                  0,
                  280,
                )
              : escalationCopy[terminal],
        }
      : {}),
    readerPromise: result.readerPromise,
    funnel: result.funnel,
    considered: result.selection.considered,
    rendered: result.renderedCandidates,
    selected: result.accepted.length,
    maxFinals: result.portfolio ? 8 : 3,
    rejected: result.selection.rejected.map((r) => ({
      candidateId: r.id,
      reason: r.reasons.join('; ').slice(0, 400),
    })),
  });
  if (!result.accepted.length)
    return {
      created: [],
      duplicatesSkipped: 0,
      similarityWarnings: [],
      summary: `No qualified artifact output; ${report.considered} candidates considered.`,
      artifactSelection: report,
    };
  const storage = getStorage();
  const prepared: (Prepared & {
    hash: string;
    board: Awaited<ReturnType<typeof recommendBoardForCreative>>;
    file: Awaited<ReturnType<typeof storage.put>>;
    url: string;
  })[] = [];
  const ownedKeys: string[] = [];
  const removeOwned = async (keys: readonly string[]) => {
    // Cleanup is best effort and must never replace the original failure.
    await Promise.allSettled(keys.map((key) => storage.delete(key)));
  };
  try {
    for (const candidate of result.accepted) {
      const id = randomUUID(),
        hash = creativeHash(candidate.spec),
        key = `creatives/${id}/${hash}.png`;
      ownedKeys.push(key); // a failed put may still have written a partial file
      const board = await recommendBoardForCreative(
        {
          projectId: article.projectId,
          articleId,
          headline: candidate.spec.headline,
          subtitle: candidate.spec.subtitle,
          hookType: candidate.spec.hookType,
        },
        db,
      );
      const file = await storage.put(key, candidate.png, 'image/png');
      prepared.push({ ...candidate, id, hash, board, file, url: storage.publicUrl(key) });
    }
  } catch (error) {
    await removeOwned(ownedKeys);
    throw error;
  }
  const committed = await db
    .$transaction(
      async (tx) => {
        // Artifact meaning is project-wide: serialize final selections across articles.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`artifact-selection:${article.projectId}`}))`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`creative-batch:${articleId}`}))`;
        await tx.$queryRaw`SELECT id FROM "Article" WHERE id=${articleId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM "Creative" WHERE "articleId"=${articleId} ORDER BY id FOR UPDATE`;
        const freshArticle = await tx.article.findUniqueOrThrow({
          where: { id: articleId },
          include: { topic: true },
        });
        const freshRows = await tx.creative.findMany({
          where: { articleId },
          orderBy: { createdAt: 'asc' },
        });
        const existing = freshRows.filter(
          (c) =>
            (c.generationMeta as { artifactRequestId?: string })?.artifactRequestId === requestId,
        );
        if (existing.length) return { created: existing, stale: false };
        // Cheapest authoritative source comparison: the article fingerprint
        // computed BEFORE the transaction is compared against the locked row's
        // fingerprint. Equality proves the spec re-validation already performed
        // before the transaction still holds (specs are immutable inputs).
        const freshTopic = freshArticle.topic;
        if (
          topicPromiseIdentity &&
          freshTopic &&
          deriveReaderPromise({
            title: freshTopic.title,
            primaryKeyword: freshTopic.primaryKeyword,
            secondaryKeywords: freshTopic.secondaryKeywords,
            notes: freshTopic.notes ?? '',
            searchIntent: freshTopic.searchIntent,
            pinterestIntent: freshTopic.pinterestIntent,
          }).id !== topicPromiseIdentity
        )
          return { created: [], stale: 'topic promise' };
        if (fingerprint(publicArticle(freshArticle)) !== identity)
          return { created: [], stale: 'article source' };
        if (buildBatchContext(freshRows, articleId).identity !== snapshot.identity)
          return { created: [], stale: 'review batch' };
        // Live novelty re-check, WATERMARK-BOUNDED: every live row at or before
        // the pre-transaction snapshot timestamp was already checked against
        // these candidates before rendering; rows are immutable except status,
        // and a status flip to a history state only removes blockers. Only rows
        // committed AFTER the watermark — the concurrent-write window — are
        // re-checked in full here. This keeps the atomic invariant without the
        // multi-megabyte full-profile fetch inside the transaction.
        const newerLive = await tx.creative.findMany({
          where: {
            projectId: article.projectId,
            createdAt: { gt: historyWatermark },
            status: { notIn: [...HISTORY_STATUSES] },
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
        });
        const freshFacts = factSheetFor(freshArticle);
        if (
          prepared.some(
            (c) =>
              liveReasons(c, newerLive).length ||
              validateCreativeSemanticReadiness(c.spec, freshFacts).status !== 'PASS',
          )
        )
          return { created: [], stale: 'live novelty or source validation' };
        if (
          !evaluateCurrentBatch(prepared).passed ||
          (result.portfolio && !certifiedPortfolioPackage(prepared))
        )
          return { created: [], stale: 'batch QA or primary package candidate' };
        // Duplicate-content guard against CONCURRENT live work. History
        // tombstones (operator-rejected or superseded rows) must not block a
        // supervised reject-and-rerun of the same useful object: the
        // presentation layer intentionally preserves spec identity, so the new
        // candidate's content hash legitimately equals the tombstone's.
        const hashes = await tx.creative.findMany({
          where: {
            projectId: article.projectId,
            contentHash: { in: prepared.map((c) => c.hash) },
            status: { notIn: [...HISTORY_STATUSES] },
          },
          select: { id: true },
        });
        if (hashes.length) return { created: [], stale: 'duplicate live content' };
        const boardIds = [
          ...new Set(
            prepared.map((c) => c.board.boardId).filter((id): id is string => Boolean(id)),
          ),
        ];
        const freshBoards = await tx.board.findMany({
          where: { id: { in: boardIds }, projectId: article.projectId, enabled: true },
          select: { id: true },
        });
        if (boardIds.some((id) => !freshBoards.some((b) => b.id === id)))
          return { created: [], stale: 'board assignment' };
        const batchId = randomUUID(),
          batchSeq = snapshot.batchSeq + 1,
          created = [];
        for (const c of prepared) {
          const asset = await tx.mediaAsset.create({
            data: {
              projectId: article.projectId,
              kind: 'IMAGE',
              provider: 'local',
              model: 'html-renderer',
              storageKey: c.file.key,
              url: c.url,
              bytes: c.file.bytes,
              width: 1000,
              height: 1500,
              mimeType: 'image/png',
              altText: `${c.spec.headline}. ${c.spec.subtitle}`.slice(0, 240),
            },
          });
          const semantic = validateCreativeSemanticReadiness(c.spec, freshFacts);
          const generationMeta = {
            board: c.board,
            artifactRequestId: requestId,
            artifactNovelty: {
              version: 'useful-value@1',
              identity: artifactUsefulValueIdentity(c.evidence.artifact),
              // The novelty population checked before rendering; the commit
              // transaction re-checks only the post-watermark window.
              liveRowsChecked: live.length,
              result: 'NO_EQUIVALENT_LIVE_VALUE',
            },
            artifactSelection: report,
            ...(c.generationMeta.portfolio ? { portfolio: c.generationMeta.portfolio } : {}),
            artifact: {
              version: c.evidence.artifact.version,
              kind: c.evidence.artifact.kind,
              distinctnessKey: c.evidence.artifact.distinctnessKey,
              continuation: c.evidence.artifact.continuation,
              editorialBasis: c.evidence.review.explanation,
            },
            articleIdentity: identity,
            source: 'ARTICLE_ARTIFACT',
            palette: c.spec.palette,
            batchId,
            batchSeq,
            ...artifactCohortMetadata(report),
            creativeRootId: c.id,
            qaSpecHash: c.hash,
            mathGuard: { status: 'PASS', issues: [] },
            semantic,
            structuralSignature: structuralSignature(c.spec),
            renderQa: { ...c.generationMeta.renderQa, specHash: c.hash, mediaAssetId: asset.id },
            similarity: {
              state: 'UNIQUE',
              reason: 'Source-bound artifact passed current selection and live novelty gates',
            },
            batch: { passed: true, violations: [] },
            visualCritic: { state: 'AI_VISUAL_QA_UNAVAILABLE' },
          };
          created.push(
            await tx.creative.create({
              data: {
                id: c.id,
                publicId: newCreativePublicId(),
                projectId: article.projectId,
                articleId,
                status: 'RENDERED',
                family: c.spec.family,
                hookType: c.spec.hookType,
                templateKey: c.spec.templateKey,
                layout: c.spec.layout,
                headline: c.spec.headline,
                subtitle: c.spec.subtitle,
                cta: c.spec.cta,
                data: JSON.parse(JSON.stringify(c.spec.data)),
                contentHash: c.hash,
                mediaAssetId: asset.id,
                width: 1000,
                height: 1500,
                generationMeta: JSON.parse(JSON.stringify(generationMeta)),
              },
            }),
          );
        }
        return { created, stale: null };
      },
      // Headroom for advisory-lock waits only — the body itself is the minimal
      // atomic commit contract (no rendering, extraction or profile analysis).
      { timeout: 10_000 },
    )
    .catch(async (error: unknown) => {
      // An acknowledgment failure can mean the commit actually succeeded. Read
      // references outside the failed transaction before deleting owned media.
      // If the DB is unavailable, retain files for recovery rather than break a
      // possibly committed creative. Never delete unrelated storage keys.
      try {
        const referenced = await db.mediaAsset.findMany({
          where: { projectId: article.projectId, storageKey: { in: ownedKeys } },
          select: { storageKey: true },
        });
        const keep = new Set(referenced.map((asset) => asset.storageKey));
        await removeOwned(ownedKeys.filter((key) => !keep.has(key)));
      } catch {
        /* uncertain commit: retain owned artifacts for recovery */
      }
      throw error;
    });
  await removeOwned(
    prepared
      .filter((candidate) => !committed.created.some((c) => c.id === candidate.id))
      .map((candidate) => candidate.file.key),
  );
  if (committed.stale) throw new Error(`STALE_STATE: ${committed.stale} changed before commit`);
  const committedReport = artifactSelectionSummarySchema.parse(
    (committed.created[0]?.generationMeta as { artifactSelection?: unknown } | null)
      ?.artifactSelection ?? report,
  );
  // Deterministic mixed-media routing: when the suitability model says PHOTO
  // would materially help AND the operator enabled the photo policy, convert
  // through the SAME durable budget-gated enhancer the V4 batch uses. Every
  // purchase cap, fingerprint cache and policy check applies unchanged; a
  // disabled policy or unsuitable artifact spends nothing. The batch is
  // already committed — an enhancement failure can never undo it.
  let photoEnhanced = 0;
  let photoRoutingNote: string | undefined;
  if (photoRecommendations.length) {
    try {
      const { photoPolicy } = await import('./photo-policy');
      if ((await photoPolicy()).enabled) {
        const { enhanceBatchWithPhoto } = await import('./photo-batch');
        const enhancement = await enhanceBatchWithPhoto(articleId);
        photoEnhanced = enhancement.converted.length;
      } else {
        photoRoutingNote = 'PHOTO suitable but policy disabled — CODE-only release';
      }
    } catch (error) {
      photoRoutingNote = `PHOTO enhancement unavailable: ${String(error).slice(0, 120)}`;
    }
  }
  return {
    created: committed.created,
    duplicatesSkipped: 0,
    similarityWarnings: [],
    summary: `${committed.created.length} useful artifacts selected from ${committedReport.considered} candidates; human review required.`,
    artifactSelection: committedReport,
    ...(photoRecommendations.length
      ? {
          photoRouting: {
            recommended: photoRecommendations.map((r) => ({
              id: r.id,
              kind: r.kind,
              reasons: r.reasons,
            })),
            converted: photoEnhanced,
            ...(photoRoutingNote ? { note: photoRoutingNote } : {}),
          },
        }
      : {}),
  };
}
