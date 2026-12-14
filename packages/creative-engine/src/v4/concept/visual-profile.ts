/**
 * V4.4 VISUAL PROFILE — the Pinterest-native quality layer.
 *
 * The V4.3 renderer was correct, diverse and information-dense — and read
 * like an HTML document. This module defines the modern treatment vocabulary
 * the renderer materializes and the QA gates enforce:
 *
 *  - HIERARCHY CONTRACT: the primary hook is unmistakably dominant. Feed
 *    width is 236px, so a full-size font of F px displays at F x 0.236 px —
 *    the thresholds below are derived from that arithmetic (hook >= 64px
 *    full-size => ~15px on the feed; hero number >= 100px => ~24px).
 *  - CONTENT BUDGET: by communication mode; a click-oriented Pin carries
 *    1 hook + 1 support + <=2 proof units + CTA.
 *  - MATERIALITY: a concept named STICKY_NOTES renders tactile notes, a
 *    RECEIPT renders thermal paper with an oversized total, a DASHBOARD
 *    renders one giant KPI. The concept name must be visually TRUE.
 *  - MODERN TOKENS: shadows, radius families, scrims, rotation, number
 *    scale classes — palette-role derived, deterministic, no randomness.
 */
import {
  informationIntent,
  type CommunicationMode,
  type ConceptPlan,
  type PrimaryHookKind,
} from './schema';
import { evaluateCompositionQuality } from '../composition-quality';

// ---------------------------------------------------------------------------
// Modern treatment tokens (certified; work across all 21 palettes)
// ---------------------------------------------------------------------------

export const SHADOW = {
  soft: '0 6px 18px rgba(20,28,24,.10)',
  paper: '0 12px 28px rgba(20,28,24,.16)',
  float: '0 20px 44px rgba(20,28,24,.22)',
  inset: 'inset 0 1px 0 rgba(255,255,255,.35)',
} as const;

export const RADIUS = { sm: '10px', md: '18px', lg: '28px', xl: '36px', pill: '999px' } as const;

export const SCRIM = {
  bottom: 'linear-gradient(to top, rgba(12,18,15,.78), rgba(12,18,15,.42) 55%, transparent)',
  full: 'linear-gradient(to top, rgba(12,18,15,.66), rgba(12,18,15,.30))',
} as const;

// ---------------------------------------------------------------------------
// Hierarchy contract — feed-first sizes (1000px canvas; feed = 236px wide)
// ---------------------------------------------------------------------------

export interface HierarchyProfile {
  /** [fitMax, fitMin] in full-size px for each role. */
  hook: [number, number];
  /** The visual anchor number (NUMBER-led). */
  hero: [number, number];
  support: [number, number];
  proof: [number, number];
  proofLabel: [number, number];
  cta: [number, number];
  context: [number, number];
}

export function hierarchyFor(hookKind: PrimaryHookKind): HierarchyProfile {
  switch (hookKind) {
    case 'NUMBER':
      return {
        hook: [72, 46],
        hero: [152, 108],
        support: [36, 28],
        proof: [44, 30],
        proofLabel: [26, 26],
        cta: [34, 30],
        context: [28, 26],
      };
    case 'QUESTION':
      return {
        hook: [118, 66],
        hero: [128, 88],
        support: [36, 28],
        proof: [42, 30],
        proofLabel: [26, 26],
        cta: [34, 30],
        context: [28, 26],
      };
    case 'PHOTO':
      return {
        hook: [104, 60],
        hero: [128, 88],
        support: [36, 28],
        proof: [42, 30],
        proofLabel: [26, 26],
        cta: [34, 30],
        context: [28, 26],
      };
    default: // STATEMENT
      return {
        hook: [102, 58],
        hero: [136, 96],
        support: [36, 28],
        proof: [42, 30],
        proofLabel: [26, 26],
        cta: [34, 30],
        context: [28, 26],
      };
  }
}

/** Hard feed-size gates (full-size px; 236px display = px x 0.236). */
export const FEED_GATES = {
  hookMinPx: 58, // ~14px on the feed
  heroMinPx: 96, // ~23px on the feed — the anchor must dominate
  supportMinPx: 28,
  ctaMinPx: 30,
  minAnyTextPx: 26, // ~6px on the feed: nothing smaller survives
  hierarchyRatioMin: 2.0, // hook font / body font
} as const;

// ---------------------------------------------------------------------------
// Communication mode → copy shape + proof budget
// ---------------------------------------------------------------------------

export interface ModeShape {
  partial: boolean;
  proofUnits: number;
  /** Short punchy hook style the mode wants. */
  hookStyle: 'number-forward' | 'question' | 'statement' | 'promise';
}

export function modeShape(mode: CommunicationMode | undefined): ModeShape {
  switch (mode) {
    case 'FULL_INFORMATION':
      return { partial: false, proofUnits: 5, hookStyle: 'statement' };
    case 'REFERENCE_SAVE':
      return { partial: false, proofUnits: 4, hookStyle: 'statement' };
    case 'QUESTION':
      return { partial: true, proofUnits: 2, hookStyle: 'question' };
    case 'SURPRISING_NUMBER':
    case 'CURIOSITY_GAP':
    case 'PARTIAL_REVEAL':
    case 'QUICK_WIN':
      return { partial: true, proofUnits: 2, hookStyle: 'number-forward' };
    case 'PROMISE':
      return { partial: true, proofUnits: 2, hookStyle: 'promise' };
    case 'MISTAKE':
    case 'BEFORE_AFTER':
    case 'COMPARISON_TEASE':
      return { partial: true, proofUnits: 2, hookStyle: 'statement' };
    case 'CHECKLIST_PREVIEW':
    case 'PROCESS_PREVIEW':
    case 'RESULT_PREVIEW':
      return { partial: true, proofUnits: 3, hookStyle: 'statement' };
    default:
      return { partial: true, proofUnits: 2, hookStyle: 'statement' };
  }
}

// ---------------------------------------------------------------------------
// Materiality contracts — the concept name must be visually TRUE
// ---------------------------------------------------------------------------

export interface MaterialitySpec {
  /** CSS fragments the renderer MUST emit for the concept to be faithful. */
  requiredMarkers: string[];
  /** What the deterministic fidelity check looks for in the rendered HTML. */
  fidelityCheck: (html: string) => boolean;
}

export function materialityFor(concept: ConceptPlan): MaterialitySpec {
  const t = `${concept.texture}/${concept.topology}`;
  if (concept.texture === 'STICKY_NOTES')
    return {
      requiredMarkers: ['rotate(', 'box-shadow', 'note-fold'],
      fidelityCheck: (html) =>
        html.includes('rotate(') && html.includes('box-shadow') && html.includes('note-fold'),
    };
  if (concept.texture === 'RECEIPT_JAGGED')
    return {
      requiredMarkers: ['tear-bottom', 'receipt-total'],
      fidelityCheck: (html) => html.includes('tear-bottom') && html.includes('receipt-total'),
    };
  if (concept.texture === 'SPREADSHEET_GRID')
    return {
      requiredMarkers: ['sheet-grid'],
      fidelityCheck: (html) => html.includes('sheet-grid'),
    };
  if (concept.topology === 'STATS' && /DASHBOARD|DIGITAL/.test(concept.territory))
    return {
      requiredMarkers: ['giant-kpi'],
      fidelityCheck: (html) => html.includes('giant-kpi'),
    };
  if (concept.topology === 'TIMELINE')
    return {
      requiredMarkers: ['timeline-spine'],
      fidelityCheck: (html) => html.includes('timeline-spine'),
    };
  if (concept.topology === 'PROCESS')
    return {
      requiredMarkers: ['step-badge'],
      fidelityCheck: (html) => html.includes('step-badge'),
    };
  if (concept.topology === 'COMPARISON' || concept.topology === 'DECISION')
    return {
      requiredMarkers: ['branch-panel'],
      fidelityCheck: (html) => (html.match(/branch-panel/g) ?? []).length >= 2,
    };
  void t;
  return { requiredMarkers: [], fidelityCheck: () => true };
}

// ---------------------------------------------------------------------------
// Deterministic visual-quality dimensions (the click-intent critic)
// ---------------------------------------------------------------------------

export interface VisualQualityInput {
  /** Measured font px from the render QA probe. */
  headlineFontPx: number | null;
  bodyFontPx: number | null;
  minFontPx: number;
  ctaFontPx: number | null;
  heroFontPx: number | null;
  contentCoveragePct: number;
  /** Renderer-emitted style counters. */
  borderCount: number;
  labelCount: number;
  tableRowCount: number;
  /** Materiality markers found. */
  materialityFidelity: boolean;
  /** V4.5 advisory compositional diagnostics from actual Chromium output. */
  focalAreaShare?: number;
  boxiness?: number;
  whitespaceBalance?: number;
  ctaIntegration?: number | null;
  silhouetteBands?: readonly number[];
  /** V5: distinct fact-bearing units actually rendered at readable size. */
  usefulUnits?: number;
  /** V5.2: units rendered at the >=34px proof tier (genuinely readable at 236px). */
  feedProofUnits?: number;
  concept: ConceptPlan;
}

export interface VisualQualityReport {
  dimensions: {
    scrollStop: number;
    hookClarity: number;
    feedReadability: number;
    modernity: number;
    visualHierarchy: number;
    conceptFidelity: number;
    clickIntent: number;
    informationGap: number;
    brandQuality: number;
    deadSpaceQuality: number;
    focalAreaShare: number;
    boxiness: number;
    whitespaceBalance: number;
    ctaIntegration: number;
    silhouetteBalance: number;
    accidentalDeadSpace: number;
    compositionalQuality: number;
    informationValue: number;
    feedProofUnits: number;
  };
  hard: { gate: string; passed: boolean; detail: string }[];
  hardPassed: boolean;
  /** V5 information-value verdict for operators and the critic. */
  informationClass: 'STRONG' | 'BALANCED' | 'UNDER_INFORMATIVE' | 'OVER_COMPLETE';
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, Math.round(v * 100) / 100));

export function evaluateVisualQuality(input: VisualQualityInput): VisualQualityReport {
  const { concept } = input;
  const hookKind = concept.primaryHookKind ?? 'STATEMENT';
  const mode = concept.communicationMode ?? 'PARTIAL_REVEAL';
  const shape = modeShape(mode);
  const hook = input.headlineFontPx ?? 0;
  const hero = input.heroFontPx ?? 0;
  // The visual anchor is whichever element dominates the first impression:
  // the hook or the giant number/total beside it, at full value.
  const anchor = Math.max(hook, hero);
  const body = input.bodyFontPx ?? 30;
  const feed = (px: number) => px * 0.236;

  const hard: VisualQualityReport['hard'] = [];
  hard.push({
    gate: 'feed-hook-readable',
    passed: hook >= FEED_GATES.hookMinPx,
    detail: `hook ${hook}px => ${feed(hook).toFixed(1)}px on a 236px feed (min ${feed(FEED_GATES.hookMinPx).toFixed(1)}px)`,
  });
  if (hookKind === 'NUMBER')
    hard.push({
      gate: 'feed-hero-readable',
      passed: hero >= FEED_GATES.heroMinPx,
      detail: `hero number ${hero}px => ${feed(hero).toFixed(1)}px on the feed (min ${feed(FEED_GATES.heroMinPx).toFixed(1)}px)`,
    });
  hard.push({
    gate: 'cta-readable',
    passed: (input.ctaFontPx ?? 0) >= FEED_GATES.ctaMinPx,
    detail: `CTA ${input.ctaFontPx ?? 0}px (min ${FEED_GATES.ctaMinPx}px)`,
  });
  hard.push({
    gate: 'min-text-feed-safe',
    passed: input.minFontPx >= FEED_GATES.minAnyTextPx,
    detail: `smallest text ${input.minFontPx}px (min ${FEED_GATES.minAnyTextPx}px)`,
  });
  hard.push({
    gate: 'visual-hierarchy',
    passed: anchor / Math.max(1, body) >= FEED_GATES.hierarchyRatioMin,
    detail: `anchor ${anchor}px / body ${body}px = ${(anchor / Math.max(1, body)).toFixed(2)} (min ${FEED_GATES.hierarchyRatioMin})`,
  });
  hard.push({
    gate: 'concept-fidelity',
    passed: input.materialityFidelity,
    detail: input.materialityFidelity
      ? 'materiality markers present'
      : `material markers missing for ${concept.texture}/${concept.topology}`,
  });
  // Dead-space quality: quiet canvas is fine ONLY with a dominant anchor.
  const quiet = input.contentCoveragePct < 22;
  // A statement/ question hook dominates at ~88px+; a NUMBER-led anchor must be bigger still.
  const anchorDominant = anchor >= (hookKind === 'NUMBER' ? 110 : 88);
  hard.push({
    gate: 'dead-space-has-anchor',
    passed: !quiet || anchorDominant,
    detail: quiet
      ? anchorDominant
        ? `quiet canvas justified by ${anchor}px anchor`
        : `coverage ${input.contentCoveragePct}% without a dominant anchor`
      : `coverage ${input.contentCoveragePct}%`,
  });
  // V5 information-value gates: a pin must teach enough to deserve the save,
  // but a click-intent pin must not reveal everything the article offers.
  let informationClass: VisualQualityReport['informationClass'] = 'BALANCED';
  if (input.usefulUnits !== undefined) {
    const intent = informationIntent(mode);
    const floor =
      concept.topology === 'QUOTE'
        ? 2
        : ['LEDGER', 'CALENDAR', 'CHECKLIST'].includes(concept.topology)
          ? 3
          : intent === 'SAVE'
            ? 4
            : 3;
    const clickCeiling = 10;
    const floorPassed = input.usefulUnits >= floor;
    const ceilingPassed = intent === 'SAVE' || input.usefulUnits <= clickCeiling;
    hard.push({
      gate: 'information-value-floor',
      passed: floorPassed,
      detail: `${input.usefulUnits} useful units rendered (min ${floor} for ${intent} intent)`,
    });
    hard.push({
      gate: 'leaves-reason-to-click',
      passed: ceilingPassed,
      detail:
        intent === 'SAVE'
          ? `save-intent reference — full disclosure allowed (${input.usefulUnits} units)`
          : `${input.usefulUnits} units revealed on a click-intent pin (max ${clickCeiling} — the article keeps the rest)`,
    });
    if (input.feedProofUnits !== undefined) {
      // V5.2: at least TWO facts must survive the 236px feed unreadable-free —
      // calibrated against the full library (every certified render >= 3).
      hard.push({
        gate: 'feed-proof-readable',
        passed: input.feedProofUnits >= 2,
        detail: `${input.feedProofUnits} unit(s) at the >=34px proof tier (min 2 readable at 236px)`,
      });
    }
    if (!floorPassed) informationClass = 'UNDER_INFORMATIVE';
    else if (!ceilingPassed) informationClass = 'OVER_COMPLETE';
    else if (input.usefulUnits >= floor + 2) informationClass = 'STRONG';
  }

  const composition = evaluateCompositionQuality(input);
  const dimensions = {
    scrollStop: clamp01(
      0.25 +
        (anchor >= 120 ? 0.45 : anchor >= 96 ? 0.3 : 0.1) +
        (input.contentCoveragePct >= 30 ? 0.2 : 0) +
        (concept.texture !== 'FLAT' ? 0.15 : 0),
    ),
    hookClarity: clamp01((hook / 110) * 0.6 + (concept.headlineTemplate.length <= 46 ? 0.4 : 0.15)),
    feedReadability: clamp01(
      (hook >= FEED_GATES.hookMinPx ? 0.4 : (hook / FEED_GATES.hookMinPx) * 0.4) +
        (input.minFontPx >= FEED_GATES.minAnyTextPx ? 0.3 : 0.1) +
        ((input.ctaFontPx ?? 0) >= FEED_GATES.ctaMinPx ? 0.3 : 0.1),
    ),
    modernity: clamp01(
      1 -
        Math.max(0, input.borderCount - 3) * 0.12 -
        Math.max(0, input.tableRowCount - 5) * 0.08 -
        Math.max(0, input.labelCount - 6) * 0.08,
    ),
    visualHierarchy: clamp01(anchor / Math.max(1, body) / 3.2),
    conceptFidelity: input.materialityFidelity ? 1 : 0,
    clickIntent: clamp01(
      (concept.ctaType ? 0.55 : 0.2) +
        (shape.partial ? 0.3 : 0.05) +
        (concept.ctaTemplate.length <= 26 ? 0.15 : 0.05),
    ),
    informationGap: clamp01(
      shape.partial ? 0.85 - Math.max(0, input.tableRowCount - 4) * 0.1 : 0.35,
    ),
    brandQuality: clamp01(0.9),
    deadSpaceQuality: clamp01(
      input.contentCoveragePct < 22
        ? anchorDominant
          ? 0.75
          : 0.2
        : Math.min(1, 0.55 + input.contentCoveragePct / 140),
    ),
    informationValue:
      input.usefulUnits === undefined
        ? 0.6
        : clamp01(input.usefulUnits / (informationIntent(mode) === 'SAVE' ? 6 : 4)),
    feedProofUnits: input.feedProofUnits ?? 0,
    focalAreaShare: composition.focalAreaShare,
    boxiness: composition.boxiness,
    whitespaceBalance: composition.whitespaceBalance,
    ctaIntegration: composition.ctaIntegration,
    silhouetteBalance: composition.silhouetteBalance,
    accidentalDeadSpace: composition.accidentalDeadSpace,
    compositionalQuality: composition.overall,
  };
  return { dimensions, hard, hardPassed: hard.every((h) => h.passed), informationClass };
}
