/**
 * Deterministic presentation-diversity model for article artifacts.
 *
 * A Pinterest profile must look intentionally designed, not like one template
 * with different text. This module gives every certified artifact a set of
 * MATERIALLY different compatible presentations (topologies), derives a
 * structural signature for each, and selects deterministically — penalizing
 * presentations structurally similar to recent LIVE and recently REJECTED
 * creatives, with the most recent output weighted highest.
 *
 * Contracts:
 * - Compatibility is SEMANTIC: a topology is only ever compatible when the
 *   artifact's actual payload supports it. Diversity never outranks truth or
 *   fit; it only chooses among already-certified presentations.
 * - Deterministic inputs produce deterministic choices (stable hash rotation
 *   + recency-weighted penalties; no randomness, no clocks).
 * - Presentation identity is separate from useful-value identity: changing a
 *   topology never changes the artifact, its equivalence or its provenance.
 */
import type { VisualArtifact } from './model';
import { TIMING_SIGNAL } from './grammar';
import { packageCapacityIssues } from './package-capacity';

/* ---------------------------------------------------------------------------
 * Topology catalog. Ids are `family-variant`; the family prefix drives
 * structural comparison, the variant the concrete composition.
 * ------------------------------------------------------------------------- */

export type ArtifactTopologyId =
  /** ACTION_CHECKLIST, exactly 2 ordered steps. */
  | 'two-step-cards'
  | 'two-step-split'
  /** ACTION_CHECKLIST, 3–5 ordered steps. */
  | 'steps-numbered-rail'
  | 'steps-action-cards'
  | 'steps-flow'
  | 'steps-timeline'
  /** ACTION_CHECKLIST, 6–8 steps. */
  | 'rows-checklist'
  | 'rows-checklist-poster'
  | 'rows-checklist-grid'
  /** CHECKLIST family, 2–4 labelled category groups. */
  | 'category-cards'
  | 'category-grid'
  | 'category-numbered-rail'
  /** Generic labelled items without a stronger shape. */
  | 'ideas-list'
  | 'reference-stacked'
  /** WORKSHEET — the three certified topologies plus two new ones. */
  | 'worksheet-form'
  | 'worksheet-card-grid'
  | 'worksheet-ledger-split'
  | 'worksheet-split'
  | 'worksheet-fill-in-card'
  /** DECISION. */
  | 'decision-condition-panels'
  | 'decision-split-register'
  | 'decision-tree'
  | 'decision-condition-cards'
  | 'decision-branch-flow'
  /** CALCULATION (verified monthly operation / expense). */
  | 'calculation-equation'
  | 'calculation-ledger'
  | 'calculation-result-first'
  /** CALCULATION challenge payload. */
  | 'challenge-equation-hero'
  /** COMPARISON. */
  | 'comparison-split'
  | 'comparison-plan-split'
  | 'comparison-table'
  | 'comparison-record-cards'
  | 'comparison-dimension-ledger'
  /** TRACKER. */
  | 'tracker-rail'
  | 'tracker-calendar'
  | 'tracker-checkoff'
  /** SCHEDULE — certified payday cards (single topology today). */
  | 'schedule-payday-cards';

export const TOPOLOGY_FAMILY = (topology: string): string => topology.split('-')[0]!;

/**
 * Legacy persisted layout names map onto the catalog so retained history
 * participates in diversity selection. The DEFAULT topology of each shape
 * keeps its historical layout name — retained creatives must re-render
 * pixel-stable and their persisted layout ids must stay valid.
 */
export const LEGACY_LAYOUT_TOPOLOGY: Record<string, ArtifactTopologyId> = {
  'two-step-flow': 'two-step-cards',
  'numbered-steps': 'steps-numbered-rail',
  'checklist-rows': 'rows-checklist',
  'category-cards': 'category-cards',
  'ideas-list': 'ideas-list',
  worksheet: 'worksheet-form',
  decision: 'decision-condition-panels',
  calculation: 'calculation-equation',
  comparison: 'comparison-split',
  tracker: 'tracker-rail',
  schedule: 'schedule-payday-cards',
};

/** Layout id fragment for a topology ('steps-action-cards-object' etc.). */
export const topologyLayoutId = (topology: ArtifactTopologyId): string => {
  switch (topology) {
    // Defaults keep their historical layout names (pixel/hash stability for
    // retained creatives and their persisted specs).
    case 'two-step-cards':
      return 'two-step-flow';
    case 'steps-numbered-rail':
      return 'numbered-steps';
    case 'rows-checklist':
      return 'checklist-rows';
    case 'worksheet-form':
      return 'worksheet-form';
    case 'decision-condition-panels':
      return 'decision';
    case 'calculation-equation':
      return 'calculation';
    case 'comparison-split':
      return 'comparison';
    case 'tracker-rail':
      return 'tracker';
    case 'schedule-payday-cards':
      return 'schedule';
    default:
      return topology;
  }
};

export const TOPOLOGIES: readonly ArtifactTopologyId[] = [
  'two-step-cards',
  'two-step-split',
  'steps-numbered-rail',
  'steps-action-cards',
  'steps-flow',
  'steps-timeline',
  'rows-checklist',
  'rows-checklist-poster',
  'rows-checklist-grid',
  'category-cards',
  'category-grid',
  'category-numbered-rail',
  'ideas-list',
  'reference-stacked',
  'worksheet-form',
  'worksheet-card-grid',
  'worksheet-ledger-split',
  'worksheet-split',
  'worksheet-fill-in-card',
  'decision-condition-panels',
  'decision-split-register',
  'decision-tree',
  'decision-condition-cards',
  'decision-branch-flow',
  'calculation-equation',
  'calculation-ledger',
  'calculation-result-first',
  'challenge-equation-hero',
  'comparison-split',
  'comparison-plan-split',
  'comparison-table',
  'comparison-record-cards',
  'comparison-dimension-ledger',
  'tracker-rail',
  'tracker-calendar',
  'tracker-checkoff',
  'schedule-payday-cards',
];

/** Persisted layout fragment → catalog topology (legacy names included, so
 * retained creative history participates in diversity selection). */
const LAYOUT_FRAGMENT_TO_TOPOLOGY: Record<string, ArtifactTopologyId> = {
  ...LEGACY_LAYOUT_TOPOLOGY,
  ...Object.fromEntries(TOPOLOGIES.map((t) => [t, t])),
};

/** Parse a persisted layout id ('steps-flow-object', legacy 'numbered-steps-object')
 * into its catalog topology, or null when the layout is not an artifact layout. */
export function parseTopologyLayoutId(layout: string): ArtifactTopologyId | null {
  const head = layout.split(/-object/)[0] ?? layout;
  return LAYOUT_FRAGMENT_TO_TOPOLOGY[head] ?? null;
}

/* ---------------------------------------------------------------------------
 * Compatibility — semantic, payload-shape based. A topology enters the
 * candidate set only when the artifact's actual material supports it.
 * ------------------------------------------------------------------------- */

const TIMING_ITEM = /^(?:on|at|before|after|during|each|every|first|then|next|day|week|month)\b/i;

/** Ordered presentation of the steps carries timing (day/week/first/then…). */
function itemsCarryTiming(items: { label: string; detail: string }[]): boolean {
  if (!items.length) return false;
  const timed = items.filter(
    (item) => TIMING_ITEM.test(item.label) || TIMING_SIGNAL.test(item.detail),
  ).length;
  return timed >= Math.ceil(items.length / 2);
}

/** Every item label short enough to headline a compact poster cell. */
const compactLabels = (items: { label: string }[], max: number) =>
  items.length > 0 && items.every((i) => i.label.length <= max);

export function compatibleTopologies(artifact: VisualArtifact): ArtifactTopologyId[] {
  if (artifact.payload.sourceDesign === 'PACKAGE') {
    const p = artifact.payload;
    const proposed: ArtifactTopologyId[] =
      p.reference || p.utilityRole === 'CATEGORY_SET'
        ? ['category-grid', 'category-cards']
        : p.record
          ? ['tracker-rail', 'tracker-calendar']
          : p.branches
            ? ['decision-split-register']
            : p.checkedCalculation
              ? ['calculation-equation', 'calculation-ledger']
              : p.alternativeNames && p.rows
                ? ['comparison-plan-split']
                : p.actionOrder === 'ORDERED'
                  ? ['steps-numbered-rail', 'steps-action-cards']
                  : p.actionOrder === 'UNORDERED'
                    ? ['rows-checklist', 'rows-checklist-grid']
                    : [];
    // Worksheets retain their label-specific certified alternatives below.
    if (!p.worksheet && proposed.length)
      return proposed.filter((t) => !packageCapacityIssues(artifact, t).length);
  }
  const p = artifact.payload as VisualArtifact['payload'] & {
    decision?: unknown;
    tracker?: { entries: { period: string; label: string }[] };
    worksheet?: { fields: { label: string; hint: string }[] };
  };
  const items = (p.items ?? p.checklist?.items ?? []).slice(0, 8);

  // Calculation challenge: single certified equation hero.
  if (artifact.kind === 'CALCULATION' && p.challenge) return ['challenge-equation-hero'];

  if (p.actionOrder === 'UNORDERED') {
    const n = items.length;
    if (n < 2 || n > 8) return [];
    return n >= 6 && compactLabels(items, 50)
      ? ['rows-checklist', 'rows-checklist-grid']
      : ['rows-checklist'];
  }
  if (p.reference)
    return p.reference.entries.length >= 2 && p.reference.entries.length <= 8
      ? ['category-grid', 'category-cards']
      : [];
  if (p.record) {
    if (p.record.rows.length < 2 || p.record.rows.length > 8 || p.record.columns.length > 4)
      return [];
    return p.record.rows.length <= 6 && p.record.columns.length <= 3
      ? ['tracker-rail', 'tracker-calendar']
      : ['tracker-rail'];
  }
  if (p.branches)
    return p.branches.length >= 2 && p.branches.length <= 4 ? ['decision-split-register'] : [];
  if (artifact.kind === 'CALCULATION') return ['calculation-equation', 'calculation-ledger'];

  if (artifact.kind === 'COMPARISON')
    return p.planSource && p.alternativeNames ? ['comparison-plan-split'] : ['comparison-split'];

  if (artifact.kind === 'WORKSHEET' && p.worksheet) {
    const fields = p.worksheet.fields;
    const out: ArtifactTopologyId[] = ['worksheet-form'];
    if (fields.length >= 4 && fields.length <= 6 && fields.every((f) => f.label.length <= 22))
      out.push('worksheet-card-grid');
    if (fields.length >= 3 && fields.length <= 6 && fields.every((f) => f.label.length <= 26))
      out.push('worksheet-ledger-split');
    if (fields.length >= 3 && fields.length <= 6 && fields.every((f) => f.label.length <= 18))
      out.push('worksheet-split');
    if (fields.length >= 3 && fields.length <= 5) out.push('worksheet-fill-in-card');
    return out.filter((t) => !packageCapacityIssues(artifact, t).length);
  }

  if (artifact.kind === 'DECISION' && p.decision) {
    const d = p.decision as { conditions?: string[]; noConditions?: string[] };
    if (d.noConditions?.length) return ['decision-split-register'];
    const conditions = d.conditions ?? [];
    if (conditions.length >= 2 && conditions.length <= 3)
      return ['decision-condition-panels', 'decision-tree', 'decision-condition-cards'];
    return ['decision-condition-panels', 'decision-condition-cards'];
  }

  if (artifact.kind === 'TRACKER' && p.tracker) {
    const entries = p.tracker.entries;
    const numericPeriods = entries.filter((e) => /\d/.test(e.period)).length;
    const out: ArtifactTopologyId[] = ['tracker-rail'];
    if (entries.length >= 4 && entries.length <= 8 && numericPeriods === entries.length)
      out.push('tracker-calendar');
    if (entries.length >= 3 && entries.length <= 7 && compactLabels(entries, 46))
      out.push('tracker-checkoff');
    return out;
  }

  if (artifact.kind === 'SCHEDULE') return ['schedule-payday-cards'];

  if (artifact.kind === 'ACTION_CHECKLIST') {
    if (items.length === 2) {
      const out: ArtifactTopologyId[] = ['two-step-cards'];
      // A split (side-by-side) reads when both steps compress to short heads.
      if (compactLabels(items, 42)) out.push('two-step-split');
      return out;
    }
    if (items.length >= 3 && items.length <= 5) {
      const out: ArtifactTopologyId[] =
        p.actionOrder === 'ORDERED' && (items.length === 3 || p.sourceDesign === 'PACKAGE')
          ? ['steps-numbered-rail', 'steps-action-cards']
          : ['steps-numbered-rail', 'steps-action-cards', 'steps-flow'];
      if (itemsCarryTiming(items)) out.push('steps-timeline');
      return out;
    }
    const out: ArtifactTopologyId[] = ['rows-checklist'];
    if (items.length >= 6 && items.length <= 8 && compactLabels(items, 44))
      out.push('rows-checklist-poster');
    if (items.length >= 6 && items.length <= 8 && compactLabels(items, 30))
      out.push('rows-checklist-grid');
    return out;
  }

  if (
    artifact.payload.utilityRole === 'CATEGORY_SET' &&
    items.length >= 3 &&
    items.length <= 12 &&
    items.every((i) => i.label.length <= 74)
  )
    return p.sourceDesign === 'PACKAGE' ? ['category-grid', 'category-cards'] : ['category-grid'];
  if (artifact.kind === 'CHECKLIST' && items.length >= 2 && items.length <= 4) {
    const fits = items.every(
      (item) => item.label.length > 0 && item.label.length <= 20 && item.detail.length <= 120,
    );
    if (fits) return ['category-cards', 'category-grid'];
  }
  return ['ideas-list'];
}

/** The topology the pre-diversity renderer would have chosen (legacy default). */
export function defaultTopology(artifact: VisualArtifact): ArtifactTopologyId {
  return compatibleTopologies(artifact)[0]!;
}

/** Portfolio-only alternatives use complete fresh package objects. Existing
 * single-selection/replay compatibility stays byte-for-byte unchanged. */
export function portfolioTopologies(artifact: VisualArtifact): ArtifactTopologyId[] {
  const base = compatibleTopologies(artifact),
    p = artifact.payload;
  if (p.sourceDesign !== 'PACKAGE' || !base.length) return base;
  const extra: ArtifactTopologyId[] =
    p.reference || p.utilityRole === 'CATEGORY_SET'
      ? [
          ...(p.reference ? ['reference-stacked' as const] : ['category-numbered-rail' as const]),
          'ideas-list',
        ]
      : p.record
        ? ['tracker-checkoff']
        : p.branches
          ? ['decision-tree', 'decision-condition-cards', 'decision-branch-flow']
          : p.checkedCalculation
            ? ['calculation-result-first']
            : p.alternativeNames && p.rows
              ? [
                  'comparison-split',
                  'comparison-table',
                  'comparison-record-cards',
                  'comparison-dimension-ledger',
                ]
              : p.actionOrder === 'ORDERED'
                ? ['steps-flow']
                : p.actionOrder === 'UNORDERED'
                  ? ['rows-checklist-poster']
                  : [];
  return [
    ...new Set([...base, ...extra.filter((t) => !packageCapacityIssues(artifact, t).length)]),
  ];
}

/* ---------------------------------------------------------------------------
 * Structural signature: what a rendered creative LOOKS like, structurally.
 * ------------------------------------------------------------------------- */

export type Orientation = 'vertical' | 'grid' | 'split' | 'table' | 'calendar' | 'tree' | 'stack';

export interface PresentationSignature {
  family: string;
  topology: string;
  /** Major visual units the reader sees (cards, rows, columns, cells). */
  panels: number;
  orientation: Orientation;
  hero: 'headline' | 'number' | 'question' | 'equation' | 'photo';
  density: 'sparse' | 'medium' | 'dense';
}

const SIGNATURE_SHAPE: Record<
  string,
  { orientation: Orientation; hero: PresentationSignature['hero'] }
> = {
  'two-step-cards': { orientation: 'vertical', hero: 'headline' },
  'two-step-split': { orientation: 'split', hero: 'headline' },
  'steps-numbered-rail': { orientation: 'vertical', hero: 'headline' },
  'steps-action-cards': { orientation: 'vertical', hero: 'headline' },
  'steps-flow': { orientation: 'vertical', hero: 'headline' },
  'steps-timeline': { orientation: 'vertical', hero: 'headline' },
  'rows-checklist': { orientation: 'vertical', hero: 'headline' },
  'rows-checklist-poster': { orientation: 'grid', hero: 'headline' },
  'rows-checklist-grid': { orientation: 'grid', hero: 'headline' },
  'category-cards': { orientation: 'vertical', hero: 'headline' },
  'category-grid': { orientation: 'grid', hero: 'headline' },
  'category-numbered-rail': { orientation: 'vertical', hero: 'headline' },
  'ideas-list': { orientation: 'vertical', hero: 'headline' },
  'reference-stacked': { orientation: 'stack', hero: 'headline' },
  'worksheet-form': { orientation: 'vertical', hero: 'headline' },
  'worksheet-card-grid': { orientation: 'grid', hero: 'headline' },
  'worksheet-ledger-split': { orientation: 'table', hero: 'headline' },
  'worksheet-split': { orientation: 'split', hero: 'headline' },
  'worksheet-fill-in-card': { orientation: 'stack', hero: 'headline' },
  'decision-condition-panels': { orientation: 'vertical', hero: 'question' },
  'decision-split-register': { orientation: 'split', hero: 'question' },
  'decision-tree': { orientation: 'tree', hero: 'question' },
  'decision-condition-cards': { orientation: 'grid', hero: 'question' },
  'decision-branch-flow': { orientation: 'tree', hero: 'question' },
  'calculation-equation': { orientation: 'stack', hero: 'equation' },
  'calculation-ledger': { orientation: 'table', hero: 'number' },
  'calculation-result-first': { orientation: 'split', hero: 'number' },
  'challenge-equation-hero': { orientation: 'stack', hero: 'equation' },
  'comparison-split': { orientation: 'split', hero: 'question' },
  'comparison-plan-split': { orientation: 'split', hero: 'question' },
  'comparison-table': { orientation: 'table', hero: 'headline' },
  'comparison-record-cards': { orientation: 'stack', hero: 'headline' },
  'comparison-dimension-ledger': { orientation: 'table', hero: 'headline' },
  'tracker-rail': { orientation: 'vertical', hero: 'headline' },
  'tracker-calendar': { orientation: 'calendar', hero: 'headline' },
  'tracker-checkoff': { orientation: 'grid', hero: 'headline' },
  'schedule-payday-cards': { orientation: 'vertical', hero: 'headline' },
};

export function presentationSignature(topology: string, itemCount: number): PresentationSignature {
  const shape = SIGNATURE_SHAPE[topology] ?? {
    orientation: 'vertical' as Orientation,
    hero: 'headline' as const,
  };
  const gridish = shape.orientation === 'grid' || shape.orientation === 'calendar';
  const density: PresentationSignature['density'] =
    itemCount >= 7 ? 'dense' : itemCount >= 4 ? 'medium' : gridish ? 'medium' : 'sparse';
  const panels =
    shape.orientation === 'grid' || shape.orientation === 'calendar'
      ? Math.min(6, Math.max(2, Math.ceil(itemCount / 2)))
      : Math.max(1, Math.min(8, itemCount));
  return {
    family: TOPOLOGY_FAMILY(topology),
    topology,
    panels,
    orientation: shape.orientation,
    hero: shape.hero,
    density,
  };
}

/** 0 (structurally unrelated) … 1 (structurally the same composition). */
export function presentationSimilarity(a: PresentationSignature, b: PresentationSignature): number {
  if (a.topology === b.topology) return 1;
  const sameFamily = a.family === b.family;
  let score = sameFamily ? 0.45 : 0.05;
  if (a.orientation === b.orientation) score += 0.2;
  if (a.hero === b.hero) score += 0.1;
  if (a.density === b.density) score += 0.05;
  if (Math.abs(a.panels - b.panels) <= 1) score += 0.05;
  // Different material topology can never read as "the same composition".
  return Math.min(score, 0.6);
}

/* ---------------------------------------------------------------------------
 * Selection — deterministic, recency-weighted against live + rejected output.
 * ------------------------------------------------------------------------- */

export interface TopologyHistoryEntry {
  /** Catalog topology or raw legacy layout fragment. */
  topology: string;
  rejected: boolean;
}

const hashOf = (s: string): number =>
  [...s].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 7);

/** Penalty of choosing `topology` against recent profile output (most recent
 * first). The most recent creatives matter most; a REJECTED creative teaches
 * "do not immediately propose essentially the same composition again". */
export function diversityPenalty(
  topology: ArtifactTopologyId,
  itemCount: number,
  history: readonly TopologyHistoryEntry[],
): number {
  const candidate = presentationSignature(topology, itemCount);
  let penalty = 0;
  for (const [index, entry] of history.entries()) {
    const recencyWeight = Math.pow(0.6, index);
    const rejectionWeight = entry.rejected ? 0.8 : 1.0;
    const other = presentationSignature(entry.topology, itemCount);
    penalty += recencyWeight * rejectionWeight * presentationSimilarity(candidate, other);
  }
  return penalty;
}

export interface TopologyChoice {
  topology: ArtifactTopologyId;
  compatible: ArtifactTopologyId[];
  penalties: Record<string, number>;
}

/** Window in which an exact topology repeat reads as profile fatigue. */
export const REPETITION_WINDOW = 12;
/** Hard avoidance for a topology already used inside the window: sized to
 * dominate the rotation term (≤99) and realistic penalty spread, so a
 * recently used topology yields to any compatible alternative that was not
 * recently used. When EVERY alternative is also recently used the constant
 * cancels and the relative penalty/rotation order decides. */
export const REPETITION_AVOIDANCE = 400;

/** Deterministic history-aware topology for one artifact. Quality first: every
 * candidate is already semantically compatible; recency penalties then break
 * toward profile variety, with a stable hash rotating the default preference.
 * An exact topology used within the recent window is avoided outright when an
 * alternative exists — decayed penalties alone under-weight older repeats
 * (the real-profile escape: worksheet fatigue six entries back). */
export function selectPresentationTopology(
  artifact: VisualArtifact,
  history: readonly TopologyHistoryEntry[] = [],
): TopologyChoice {
  const compatible = compatibleTopologies(artifact);
  const items = itemsOf(artifact);
  const hash = hashOf(artifact.id);
  const penalties: Record<string, number> = {};
  const window = history.slice(0, REPETITION_WINDOW);
  let best = compatible[0]!;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const [ordinal, candidate] of compatible.entries()) {
    const penalty = diversityPenalty(candidate, items, history);
    penalties[candidate] = penalty;
    const recentlyUsed = window.some((entry) => entry.topology === candidate);
    const score =
      penalty * 100 +
      ((hash + ordinal * 97) % 100) +
      (recentlyUsed ? REPETITION_AVOIDANCE : 0) +
      (history[0]?.topology === candidate ? REPETITION_AVOIDANCE : 0);
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return { topology: best, compatible, penalties };
}

function itemsOf(artifact: VisualArtifact): number {
  const p = artifact.payload as VisualArtifact['payload'] & {
    tracker?: { entries: unknown[] };
    worksheet?: { fields: unknown[] };
    decision?: { conditions?: unknown[]; noConditions?: unknown[] };
  };
  if (p.tracker?.entries) return p.tracker.entries.length;
  if (p.worksheet?.fields) return p.worksheet.fields.length;
  if (p.decision?.conditions)
    return p.decision.conditions.length + (p.decision.noConditions?.length ?? 0);
  return (p.items ?? p.checklist?.items ?? []).length;
}

/* ---------------------------------------------------------------------------
 * Profile diversity report — machine-readable acceptance evidence.
 * ------------------------------------------------------------------------- */

export interface ProfileEntry {
  topology: string;
  itemCount: number;
  media?: 'CODE' | 'PHOTO';
  rejected?: boolean;
}

export interface ProfileDiversityReport {
  topologyDistribution: Record<string, number>;
  familyDistribution: Record<string, number>;
  mediaDistribution: { CODE: number; PHOTO: number };
  distinctTopologies: number;
  total: number;
  /** Longest run of consecutive creatives sharing one topology. */
  longestRepeatedTopologyStreak: number;
  /** Highest structural similarity between any adjacent pair (0–1). */
  nearestNeighborSimilarity: number;
  /** Entries violating the ≤2-consecutive-same-topology acceptance rule. */
  streakViolations: { at: number; topology: string; run: number }[];
  /** Mean structural similarity across adjacent pairs. */
  meanAdjacentSimilarity: number;
}

export function profileDiversityReport(entries: readonly ProfileEntry[]): ProfileDiversityReport {
  const topologyDistribution: Record<string, number> = {};
  const familyDistribution: Record<string, number> = {};
  const media = { CODE: 0, PHOTO: 0 };
  for (const entry of entries) {
    topologyDistribution[entry.topology] = (topologyDistribution[entry.topology] ?? 0) + 1;
    const family = TOPOLOGY_FAMILY(entry.topology);
    familyDistribution[family] = (familyDistribution[family] ?? 0) + 1;
    media[entry.media ?? 'CODE']++;
  }
  let longestRepeatedTopologyStreak = 0;
  const streakViolations: { at: number; topology: string; run: number }[] = [];
  let run = 1;
  for (let i = 1; i < entries.length; i++) {
    if (entries[i]!.topology === entries[i - 1]!.topology) {
      run++;
      if (run > longestRepeatedTopologyStreak) longestRepeatedTopologyStreak = run;
      // Hard acceptance: no more than 2 consecutive creatives share a
      // topology when an alternative exists (a 3+ run is a violation).
      if (run === 3) streakViolations.push({ at: i, topology: entries[i]!.topology, run });
    } else run = 1;
  }
  let nearest = 0;
  let sum = 0;
  for (let i = 1; i < entries.length; i++) {
    const a = presentationSignature(entries[i - 1]!.topology, entries[i - 1]!.itemCount);
    const b = presentationSignature(entries[i]!.topology, entries[i]!.itemCount);
    const similarity = presentationSimilarity(a, b);
    nearest = Math.max(nearest, similarity);
    sum += similarity;
  }
  return {
    topologyDistribution,
    familyDistribution,
    mediaDistribution: media,
    distinctTopologies: Object.keys(topologyDistribution).length,
    total: entries.length,
    longestRepeatedTopologyStreak: entries.length ? Math.max(longestRepeatedTopologyStreak, 1) : 0,
    nearestNeighborSimilarity: entries.length > 1 ? nearest : 0,
    streakViolations,
    meanAdjacentSimilarity: entries.length > 1 ? sum / (entries.length - 1) : 0,
  };
}

/* ---------------------------------------------------------------------------
 * Mixed-media suitability — deterministic, honest, budget-respecting.
 * ------------------------------------------------------------------------- */

export interface PhotoSuitabilityInput {
  artifact: VisualArtifact;
  /** Fraction (0–1) of recent profile creatives that were pure typography. */
  recentTypographicFraction: number;
  /** Number of recent creatives considered. */
  recentCount: number;
}

export interface PhotoSuitability {
  suitable: boolean;
  score: number;
  reasons: string[];
}

/**
 * PHOTO/Runway is CONSIDERED (never forced) when the artifact is
 * lifestyle/behavioral, its text is long but conceptually simple, and the
 * recent profile is heavily typographic. Photo information overlays remain
 * source-bound; the photo itself can never supply artifact facts. A photo is
 * never purchased merely for diversity — every reason must independently
 * hold, and the operator's policy/budget gates still decide.
 */
export function photoSuitability(input: PhotoSuitabilityInput): PhotoSuitability {
  const { artifact, recentTypographicFraction, recentCount } = input;
  const reasons: string[] = [];
  let score = 0;
  const kind = artifact.kind;
  if (['TRACKER', 'ACTION_CHECKLIST', 'CHECKLIST', 'DECISION'].includes(kind)) {
    score += 2;
    reasons.push('lifestyle/behavioral utility');
  }
  const p = artifact.payload as VisualArtifact['payload'] & {
    items?: { label: string; detail: string }[];
    tracker?: { entries: { label: string }[] };
  };
  const texts =
    p.tracker?.entries.map((e) => e.label) ?? p.items?.map((i) => `${i.label} ${i.detail}`) ?? [];
  const totalWords = texts.reduce((n, t) => n + t.split(/\s+/).length, 0);
  const simple = texts.every((t) => t.split(/\s+/).length <= 28);
  if (texts.length && totalWords >= 40 && simple) {
    score += 2;
    reasons.push('long but conceptually simple text object');
  }
  if (recentCount >= 3 && recentTypographicFraction >= 0.8) {
    score += 2;
    reasons.push('recent profile heavily typographic');
  }
  return { suitable: score >= 4, score, reasons };
}
