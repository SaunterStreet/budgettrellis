/** Primary-first material presentations of exact sealed package utilities. */
import {
  articlePlanIssues,
  ContentPlanError,
  type ReaderPromise,
} from '@budgettrellis/content-engine';
import {
  portfolioTopologies,
  evaluateCurrentBatch,
  portfolioIdentity,
  selectPresentationTopology,
  sealedArtifactUtility,
  type TopologyHistoryEntry,
  type ArtifactTopologyId,
  type RenderQaReport,
} from '@budgettrellis/creative-engine';
import { artifactUsefulValueIdentity } from '../../../creative-engine/src/artifact/equivalence';
import {
  extractVisualArtifacts,
  classifyRejection,
  type ArtifactArticle,
} from '../../../creative-engine/src/artifact/model';
import {
  artifactPromiseTier,
  articleReaderPromise,
  promiseSelectionDiagnostic,
} from './reader-promise-selection';
import { rankArtifactUtility } from './utility-ranking';
import { prepareSingleArtifactSelection } from './artifact-batch';
import { buildArtifactSpec } from '../../../creative-engine/src/artifact/spec';
import type { Creative } from '@budgettrellis/database';

export interface PortfolioSummary {
  utilityId: string | null;
  utilityLabel: string;
  centralObjectIds: string[];
  compatiblePresentations: number;
  materiallyDistinct: number;
  structurallyPossible: boolean;
  primaryCandidates?: number;
  secondaryCandidates?: number;
  secondaryUtilityIds?: string[];
  secondaryObjectIds?: string[];
  /** Computed from complete source compatibility before any visual QA. */
  opportunities?: {
    utilityId: string;
    utilityRole: 'PRIMARY' | 'SECONDARY';
    sourceObjectIds: string[];
    presentations: { topology: ArtifactTopologyId; materialKey: string }[];
  }[];
}
type Render = (html: string) => Promise<{ png: Buffer; qa: RenderQaReport }>;
type PreparedSelection = Awaited<ReturnType<typeof prepareSingleArtifactSelection>>;

export async function prepareArtifactPortfolio(
  article: ArtifactArticle,
  live: readonly Creative[],
  render: Render,
  history: readonly TopologyHistoryEntry[] = [],
  promiseOverride?: ReaderPromise,
): Promise<PreparedSelection> {
  const issues = articlePlanIssues(article).filter(
    (r) => !/READER_PROMISE_(?:PARTIAL|MISSING):/.test(r),
  );
  if (issues.length) throw new ContentPlanError(issues.join('; '));
  const promise = articleReaderPromise(article, promiseOverride).promise;
  const allRanked = extractVisualArtifacts(article, { sourceOperations: true })
    .map((artifact, index) => ({
      artifact,
      index,
      rank: rankArtifactUtility(artifact, article, promise),
      central: artifactPromiseTier(artifact, article, promise),
      utility: sealedArtifactUtility(artifact, article),
    }))
    .sort((a, b) => b.rank.score - a.rank.score || a.index - b.index);
  const ranked = allRanked.filter((c) => c.central.central);
  const chosen = ranked[0];
  if (!chosen) {
    const empty = await prepareSingleArtifactSelection(
      article,
      live,
      render,
      history,
      promiseOverride,
      { artifactId: '__no-central-utility__' },
    );
    empty.portfolio = {
      utilityId: null,
      utilityLabel: promise.subject,
      centralObjectIds: [],
      compatiblePresentations: 0,
      materiallyDistinct: 0,
      structurallyPossible: false,
      primaryCandidates: 0,
      secondaryCandidates: 0,
      secondaryUtilityIds: [],
      secondaryObjectIds: [],
      opportunities: [],
    };
    return empty;
  }
  const orderedTopologies = (artifact: typeof chosen.artifact) => {
    const remaining = [...portfolioTopologies(artifact)],
      ordered: ArtifactTopologyId[] = [],
      recent = [...history];
    while (remaining.length) {
      const choice = selectPresentationTopology(artifact, recent).topology;
      const next = remaining.includes(choice) ? choice : remaining[0]!;
      ordered.push(next);
      remaining.splice(remaining.indexOf(next), 1);
      recent.unshift({ topology: next, rejected: false });
    }
    return ordered;
  };
  const primaryTopologies = orderedTopologies(chosen.artifact);
  const secondary = allRanked
    .filter(
      (c) =>
        c.utility?.role === 'SECONDARY' &&
        c.rank.components.maintenance === 0 &&
        c.rank.components.continuationDependence === 0,
    )
    .filter(
      (c, index, list) =>
        list.findIndex(
          (other) =>
            JSON.stringify(other.utility!.sourceObjectIds) ===
            JSON.stringify(c.utility!.sourceObjectIds),
        ) === index,
    )
    .slice(0, 3)
    .map((c) => ({ ...c, topologies: orderedTopologies(c.artifact) }));
  const opportunities = [chosen, ...secondary].flatMap((source) => {
    if (!source.utility) return [];
    const presentations = orderedTopologies(source.artifact).flatMap((topology) => {
      try {
        const identity = portfolioIdentity(
          buildArtifactSpec(source.artifact, article, 'OBJECT', { topology }),
        );
        return identity ? [{ topology, materialKey: identity.materialKey }] : [];
      } catch {
        return [];
      }
    });
    return [
      {
        utilityId: artifactUsefulValueIdentity(source.artifact),
        utilityRole: source.utility.role,
        sourceObjectIds: source.utility.sourceObjectIds,
        presentations,
      },
    ];
  });
  const attempts: PreparedSelection[] = [],
    accepted: PreparedSelection['accepted'] = [];
  const rejected: { id: string; reasons: string[] }[] = [];
  const presentationTrace: PreparedSelection['presentationTrace'] = [];
  let rendered = 0;
  const attemptPresentation = async (source: typeof chosen, topology: ArtifactTopologyId) => {
    if (attempts.length >= 12 || accepted.length >= 6) return;
    const role = source.utility?.role ?? 'PRIMARY';
    const primary = accepted.find((c) => c.generationMeta.portfolio?.utilityRole === 'PRIMARY');
    if (role === 'SECONDARY' && !primary) return;
    const attempt = await prepareSingleArtifactSelection(
      article,
      live,
      render,
      history,
      promiseOverride,
      {
        artifactId: source.artifact.id,
        topology,
        ...(role === 'SECONDARY' ? { packageSecondary: { primary: primary! } } : {}),
      },
    );
    attempts.push(attempt);
    const id = `${source.artifact.id}:${topology}`;
    presentationTrace.push(...attempt.presentationTrace.map((t) => ({ ...t, id })));
    if (attempt.renderedCandidates) rendered++;
    const candidate = attempt.accepted[0];
    if (!candidate) {
      rejected.push({ id, reasons: attempt.selection.rejected.flatMap((r) => r.reasons) });
      return;
    }
    const identity = portfolioIdentity(candidate.spec, history);
    if (!identity || identity.topology !== topology || identity.utilityRole !== role) {
      rejected.push({ id, reasons: ['PORTFOLIO_SOURCE_IDENTITY_INVALID'] });
      return;
    }
    const member = {
      ...candidate,
      id,
      evidence: { ...candidate.evidence, id },
      generationMeta: { ...candidate.generationMeta, portfolio: identity },
    };
    const qa = evaluateCurrentBatch([...accepted, member]);
    if (!qa.passed) {
      rejected.push({ id, reasons: qa.violations });
      return;
    }
    accepted.push(member);
  };
  // Establish strong primary choices first. A failed primary is an honest
  // zero; a secondary is never rendered to cover it.
  const usedPrimary = new Set<ArtifactTopologyId>();
  for (const topology of primaryTopologies) {
    if (accepted.length >= 3 || attempts.length >= 12) break;
    usedPrimary.add(topology);
    await attemptPresentation(chosen, topology);
  }
  if (accepted.length) {
    // Give each useful companion a chance before expanding any one utility.
    const triedSecondary = new Map<string, Set<ArtifactTopologyId>>();
    for (let round = 0; round < 2; round++)
      for (const source of secondary) {
        const tried = triedSecondary.get(source.artifact.id) ?? new Set<ArtifactTopologyId>();
        const occupied = new Set(accepted.map((c) => c.generationMeta.portfolio!.topology));
        const topology = source.topologies.find((t) => !tried.has(t) && !occupied.has(t));
        if (!topology) continue;
        tried.add(topology);
        triedSecondary.set(source.artifact.id, tried);
        await attemptPresentation(source, topology);
      }
    for (const topology of primaryTopologies.filter((t) => !usedPrimary.has(t)))
      await attemptPresentation(chosen, topology);
  }
  const base =
    attempts[0] ??
    (await prepareSingleArtifactSelection(article, live, render, history, promiseOverride, {
      artifactId: chosen.artifact.id,
    }));
  const diagnostic = promiseSelectionDiagnostic(article, promiseOverride);
  const selection = {
    outcome: accepted.length ? 'RECOMMENDED_FOR_HUMAN_REVIEW' : 'NO_QUALIFIED_OUTPUT',
    considered: attempts.length,
    selected: accepted.map((c) => c.evidence),
    rejected,
    approved: false as const,
  };
  const classes = rejected.map((r) => r.reasons.map(classifyRejection));
  return {
    ...base,
    accepted,
    selection,
    presentationTrace,
    renderedCandidates: rendered,
    renders: attempts.reduce((n, a) => n + a.renders, 0),
    funnel: {
      ...base.funnel,
      interpretations: attempts.length,
      presentationAttempts: attempts.reduce((n, a) => n + a.funnel.presentationAttempts, 0),
      presentationRetries: 0,
      rendered,
      qaPassed: accepted.length,
      recommended: accepted.length,
      historyRejected: classes.filter((c) => c.includes('HISTORY_DUPLICATE')).length,
      truthRejected: classes.filter((c) => c.includes('TRUTH_PROVENANCE')).length,
      visualRejected: classes.filter((c) => c.includes('VISUAL_QA') || c.includes('RENDERER'))
        .length,
    },
    readerPromise: {
      ...base.readerPromise,
      selectedObjectIds: accepted.length ? chosen.central.objectIds : [],
      zeroReason: accepted.length
        ? null
        : diagnostic.articleState !== 'FULFILLED'
          ? 'PROMISE_BLOCKER'
          : 'PRESENTATION_ZERO',
    },
    utilityRanking: allRanked.map((c) => ({
      id: c.artifact.id,
      ...c.rank,
      utilityRole: c.utility?.role ?? null,
    })),
    portfolio: {
      utilityId: artifactUsefulValueIdentity(chosen.artifact),
      utilityLabel: accepted[0]?.generationMeta.portfolio?.utilityLabel ?? promise.subject,
      centralObjectIds: chosen.central.objectIds,
      compatiblePresentations: opportunities.reduce((n, o) => n + o.presentations.length, 0),
      materiallyDistinct: accepted.length,
      structurallyPossible:
        new Set(opportunities.flatMap((o) => o.presentations.map((p) => p.topology))).size >= 3,
      opportunities,
      primaryCandidates: accepted.filter(
        (c) => c.generationMeta.portfolio?.utilityRole === 'PRIMARY',
      ).length,
      secondaryCandidates: accepted.filter(
        (c) => c.generationMeta.portfolio?.utilityRole === 'SECONDARY',
      ).length,
      secondaryUtilityIds: [
        ...new Set(
          accepted
            .filter((c) => c.generationMeta.portfolio?.utilityRole === 'SECONDARY')
            .map((c) => c.generationMeta.portfolio!.utilityId),
        ),
      ],
      secondaryObjectIds: [
        ...new Set(
          accepted
            .filter((c) => c.generationMeta.portfolio?.utilityRole === 'SECONDARY')
            .flatMap((c) => c.generationMeta.portfolio!.sourceObjectIds ?? []),
        ),
      ],
    },
  };
}
