import repairCertification from '../design-lab/repair-certification.json';
import { PALETTES, PALETTE_IDS } from '../tokens';
import { isRepairDesign } from '../design-lab/repair-contracts';
/** Production adapter for the operator-reviewed Golden compositions.
 * Rendering is shared with Design Lab. Financial values never come from AI copy.
 */
import { createHash } from 'node:crypto';
import { GOLDEN_OPERATOR_REVIEW } from '../design-lab/operator-review';
import { GOLDEN_CONTRACTS, type GoldenFamily } from '../design-lab/contracts';
import {
  renderGolden,
  renderGoldenContent,
  representativeFixture,
  type GoldenFixture,
} from '../design-lab/golden';
import { buildFactSheet, validateCreativeMath, type CreativeFactSheet } from '../facts';
import type { CreativeSpec, VisualTreatment } from '../types';
import type { LayoutRecipe } from './legacy-grammar';
export const GOLDEN_TREATMENT: VisualTreatment = {
  id: 'budgettrellis@1',
  palette: 'sage',
  typography: 'budgettrellis-approved',
  surface: 'flat-paper',
  line: 'semantic',
  illustration: 'vector',
};
const definitions: Record<
  GoldenFamily,
  Pick<LayoutRecipe, 'archetype' | 'dominant' | 'family' | 'hook' | 'density'>
> = {
  GOAL_ANNOTATION: {
    archetype: 'ANNOTATED_GOAL',
    dominant: 'NUMBER',
    family: 'EDITORIAL',
    hook: 'BENEFIT',
    density: 'MEDIUM',
  },
  GOAL_ACTION_MAP: {
    archetype: 'GOAL_ACTION_MAP',
    dominant: 'QUESTION',
    family: 'EDITORIAL',
    hook: 'BENEFIT',
    density: 'MEDIUM',
  },
  MILESTONE_LADDER: {
    archetype: 'MILESTONE_LADDER',
    dominant: 'PROGRESS',
    family: 'SAVINGS_CHALLENGE',
    hook: 'CHALLENGE',
    density: 'HIGH',
  },
  CHECKPOINT_RAIL: {
    archetype: 'CHECKPOINT_RAIL',
    dominant: 'TIMELINE',
    family: 'SAVINGS_CHALLENGE',
    hook: 'CHALLENGE',
    density: 'HIGH',
  },
  PROCESS_STAGES: {
    archetype: 'PROCESS_STAGES',
    dominant: 'STEPS',
    family: 'STEP_BY_STEP',
    hook: 'HOW_TO',
    density: 'HIGH',
  },
  DECISION_MATRIX: {
    archetype: 'DECISION_MATRIX',
    dominant: 'DECISION',
    family: 'PROBLEM_SOLUTION',
    hook: 'PROBLEM',
    density: 'MEDIUM',
  },
  REFERENCE_STRIP: {
    archetype: 'REFERENCE_STRIP',
    dominant: 'STATS',
    family: 'CALCULATOR',
    hook: 'NUMBER',
    density: 'HIGH',
  },
  REFERENCE_DIAL: {
    archetype: 'REFERENCE_DIAL',
    dominant: 'NUMBER',
    family: 'CALCULATOR',
    hook: 'NUMBER',
    density: 'MEDIUM',
  },
  CHECKLIST_PATH: {
    archetype: 'CHECKLIST_PATH',
    dominant: 'CHECKLIST',
    family: 'CHECKLIST',
    hook: 'LIST',
    density: 'HIGH',
  },
  EDITORIAL_MAGAZINE: {
    archetype: 'EDITORIAL_MAGAZINE',
    dominant: 'QUESTION',
    family: 'EDITORIAL',
    hook: 'BENEFIT',
    density: 'LOW',
  },
  CHECKLIST_UTILITY: {
    archetype: 'CHECKLIST',
    dominant: 'CHECKLIST',
    family: 'CHECKLIST',
    hook: 'LIST',
    density: 'HIGH',
  },
  STEP_SEQUENCE: {
    archetype: 'STEP_SEQUENCE',
    dominant: 'STEPS',
    family: 'STEP_BY_STEP',
    hook: 'HOW_TO',
    density: 'MEDIUM',
  },
  DECISION_TREE: {
    archetype: 'DECISION_TREE',
    dominant: 'DECISION',
    family: 'PROBLEM_SOLUTION',
    hook: 'PROBLEM',
    density: 'MEDIUM',
  },
  PAYCHECK_PLAN: {
    archetype: 'PAYCHECK_CARD',
    dominant: 'STEPS',
    family: 'NUMBER_HOOK',
    hook: 'HOW_TO',
    density: 'MEDIUM',
  },
  PROGRESS_JOURNEY: {
    archetype: 'PROGRESS_TRACKER',
    dominant: 'PROGRESS',
    family: 'SAVINGS_CHALLENGE',
    hook: 'CHALLENGE',
    density: 'MEDIUM',
  },
  COMPARISON: {
    archetype: 'CADENCE_COMPARISON',
    dominant: 'COMPARISON',
    family: 'COMPARISON',
    hook: 'COMPARISON',
    density: 'MEDIUM',
  },
  RECEIPT_BREAKDOWN: {
    archetype: 'RECEIPT_BREAKDOWN',
    dominant: 'STATS',
    family: 'TABLE',
    hook: 'LIST',
    density: 'HIGH',
  },
  EQUATION_EXPLAINER: {
    archetype: 'CALCULATOR_CARD',
    dominant: 'EQUATION',
    family: 'CALCULATOR',
    hook: 'NUMBER',
    density: 'LOW',
  },
  CALENDAR_PLAN: {
    archetype: 'CALENDAR',
    dominant: 'TIMELINE',
    family: 'SAVINGS_CHALLENGE',
    hook: 'CHALLENGE',
    density: 'HIGH',
  },
  STAT_DASHBOARD: {
    archetype: 'STAT_GRID',
    dominant: 'STATS',
    family: 'CALCULATOR',
    hook: 'NUMBER',
    density: 'HIGH',
  },
  ENVELOPE_BUDGET: {
    archetype: 'ENVELOPE_BUDGET',
    dominant: 'NUMBER',
    family: 'ILLUSTRATION',
    hook: 'BENEFIT',
    density: 'MEDIUM',
  },
};
export const goldenRecipeId = (family: GoldenFamily) => `v4.golden.v1.${family.toLowerCase()}`;
export const GOLDEN_RECIPES: LayoutRecipe[] = GOLDEN_CONTRACTS.map((c) => ({
  grammarVersion: 'layout-grammar@v4',
  id: goldenRecipeId(c.id),
  ...definitions[c.id],
  topology: `golden/${c.id}`,
  typography: 'EDITORIAL_HERO',
  regions: renderGolden(c.id, representativeFixture(c.id)).regions,
  capacity: {
    headlineChars: [8, c.id === 'EDITORIAL_MAGAZINE' ? 55 : 70],
    subtitleChars: [0, 140],
    items: [0, 0],
    requiresPhoto: false,
    supportsPhoto: false,
  },
}));
export function goldenFamily(id: string): GoldenFamily | undefined {
  return GOLDEN_CONTRACTS.find((c) => goldenRecipeId(c.id) === id)?.id;
}
/** A fixed calibration render binds design implementation; arbitrary article copy
 * is not the certification identity. PNG equality is separately verified in Chromium. */
export function goldenDesignApproved(family: GoldenFamily): boolean {
  if (isRepairDesign(family)) {
    const evidence = repairCertification.accepted.find((d) => d.family === family);
    return (
      !!evidence &&
      createHash('sha256')
        .update(renderGolden(family, representativeFixture(family)).html)
        .digest('hex') === evidence.htmlSha256
    );
  }
  const decision = GOLDEN_OPERATOR_REVIEW.find((d) => d.family === family);
  return (
    decision?.decision === 'CERTIFY' &&
    createHash('sha256')
      .update(renderGolden(family, representativeFixture(family)).html)
      .digest('hex') === decision.referenceHtmlSha256
  );
}
function fixtureFromSpec(spec: CreativeSpec): GoldenFixture {
  const data = spec.data.golden;
  if (
    !data ||
    data.designVersion !== 'golden@1' ||
    data.treatmentId !== GOLDEN_TREATMENT.id ||
    !PALETTE_IDS.includes(spec.palette)
  )
    throw new Error('GOLDEN_CAPACITY_FAIL: unknown design or treatment');
  if (
    !['savings', 'emergency', 'bills'].includes(data.context) ||
    !Number.isFinite(data.goalDollars) ||
    data.goalDollars <= 0
  )
    throw new Error('GOLDEN_CAPACITY_FAIL: invalid facts');
  const facts = buildFactSheet({
    title: '',
    blocks: [
      {
        type: 'example',
        check: { kind: 'savings-goal', inputs: { goalDollars: data.goalDollars, months: 12 } },
      },
    ],
  });
  if (!facts) throw new Error('GOLDEN_CAPACITY_FAIL: no canonical facts');
  return {
    id: data.context,
    goal: facts.total,
    facts,
    purpose:
      data.context === 'emergency'
        ? 'starter emergency buffer'
        : data.context === 'bills'
          ? 'annual bill fund'
          : 'annual savings',
  };
}
function copyFor(spec: CreativeSpec): Record<string, string> {
  const copy: Record<string, string> = { HEADLINE: spec.headline };
  if (spec.cta) copy.NEXT_STEP = spec.cta;
  if (spec.data.golden?.context !== 'emergency') {
    copy.ISSUE = 'THE SAVINGS ROUTINE';
    if (goldenFamily(spec.templateKey) === 'EDITORIAL_MAGAZINE')
      copy.GOAL_LABEL = 'Annual\nsavings goal';
    copy.GOAL_CONTEXT = 'ANNUAL SAVINGS';
  }
  return copy;
}
export function renderGoldenSpec(spec: CreativeSpec) {
  const family = goldenFamily(spec.templateKey);
  if (!family) throw new Error('NO_COMPATIBLE_RECIPE: unknown Golden recipe');
  const r = renderGoldenContent(
    family,
    fixtureFromSpec(spec),
    false,
    copyFor(spec),
    PALETTES[spec.palette] ?? PALETTES.sage!,
  );
  if (r.math.status !== 'PASS') throw new Error('MATH_BLOCKED: rendered Golden copy');
  return r;
}

/**
 * V4.5 versioned art-direction pass for NEW creatives/audit successors.
 * The certified Golden renderer remains byte-stable; this opt-in path adds
 * relational surface treatment and family-specific visual tension without
 * changing facts, regions, or semantic copy.
 */
export function renderGoldenArtDirected(spec: CreativeSpec) {
  const base = renderGoldenSpec(spec);
  const family = goldenFamily(spec.templateKey);
  if (!family) throw new Error('NO_COMPATIBLE_RECIPE: unknown Golden recipe');
  const cls = `v45-${family.toLowerCase().replace(/_/g, '-')}`;
  const css = `<style>
  body[data-v45-art-direction="golden-art@1"]{overflow:hidden;background-image:radial-gradient(circle at 88% 12%,rgba(255,255,255,.18) 0 1px,transparent 1.5px);background-size:18px 18px}
  body[data-v45-art-direction="golden-art@1"] section[data-region="BRAND"]{letter-spacing:.08em}
  body.${cls} section[data-region="NEXT_STEP"]{border-left:8px solid currentColor;padding-left:22px;transform:translateY(-8px)}
  body.v45-progress-journey svg path{filter:drop-shadow(0 8px 12px rgba(10,30,20,.18))}
  body.v45-progress-journey section[data-region="DESTINATION"]{background:rgba(255,255,255,.08);border-radius:28px;padding:12px 18px;transform:rotate(-2deg)}
  body.v45-editorial-magazine section[data-region="GOAL"]{text-shadow:0 10px 0 rgba(255,255,255,.08);transform:rotate(-2deg)}
  body.v45-editorial-magazine section[data-region="NEXT_STEP"]{background:rgba(255,255,255,.12);border-radius:18px;padding:18px 24px}
  body.v45-equation-explainer section[data-region="RESULT"]{background:rgba(255,255,255,.34);border-radius:28px;padding:14px 24px;transform:rotate(-1.5deg);box-shadow:0 16px 28px rgba(20,28,24,.12)}
  body.v45-equation-explainer section[data-region="AMOUNT"]{letter-spacing:-.04em}
  body.v45-decision-tree section[data-region="QUESTION"]{box-shadow:0 18px 32px rgba(20,28,24,.18);transform:rotate(-1deg)}
  body.v45-decision-tree section[data-region="MONTHLY"],body.v45-decision-tree section[data-region="BIWEEKLY"]{padding:12px 18px;border-bottom:5px solid currentColor}
  body.v45-paycheck-plan section[data-region="PAYCHECK"]{box-shadow:0 20px 28px rgba(20,28,24,.18)}
  body.v45-paycheck-plan section[data-region="DESTINATION"]{border-radius:22px;box-shadow:0 18px 30px rgba(20,28,24,.2)}
  body.v45-step-sequence section[data-region^="ACTION_"]{border-left:8px solid currentColor;padding-left:12px;box-sizing:border-box}
  body.v45-step-sequence section[data-region^="ACTION_"]>div{line-height:1.02 !important}
  body.v45-paycheck-plan section[data-region="ROUNDING"]{opacity:.82}
  </style>`;
  const html = base.html
    .replace(
      /<section data-region=/g,
      '<section data-v45-node="TEXT" data-v45-role="dominant" data-region=',
    )
    .replace('<body ', `<body class="${cls}" data-v45-art-direction="golden-art@1" `)
    .replace('</head>', `${css}</head>`);
  return { ...base, html, artDirectionVersion: 'golden-art@1' as const };
}
/** Strategy describes the actual dominant grammar, not an escape from caps. */
function goldenVisualStrategy(recipe: LayoutRecipe): string {
  if (recipe.dominant === 'STEPS') return 'CODE_STEP_PLAN';
  if (recipe.dominant === 'CHECKLIST') return 'CODE_CHECKLIST';
  if (recipe.dominant === 'DECISION' || recipe.dominant === 'COMPARISON') return 'CODE_COMPARISON';
  if (['PROGRESS', 'TIMELINE', 'STATS'].includes(recipe.dominant)) return 'CODE_CHART';
  if (recipe.dominant === 'EQUATION' || recipe.dominant === 'NUMBER') return 'CODE_BIG_NUMBER';
  return 'CODE_HEADLINE';
}
export function goldenCapacity(spec: CreativeSpec): string[] {
  const recipe = GOLDEN_RECIPES.find((r) => r.id === spec.templateKey);
  if (!recipe) return ['unknown Golden recipe'];
  const reasons: string[] = [];
  if (
    spec.headline.length < recipe.capacity.headlineChars[0] ||
    spec.headline.length > recipe.capacity.headlineChars[1]
  )
    reasons.push('headline capacity');
  if (spec.cta.length > 100 || spec.subtitle.length > 140) reasons.push('support capacity');
  if (spec.family !== recipe.family || spec.hookType !== recipe.hook || spec.layout !== recipe.id)
    reasons.push('recipe metadata mismatch');
  if (spec.data.visualStrategy !== goldenVisualStrategy(recipe))
    reasons.push('strategy does not match recipe grammar');
  if (spec.data.backgroundImage || spec.data.visualMode === 'RUNWAY')
    reasons.push('CODE-only Golden recipe');
  try {
    renderGoldenSpec(spec);
  } catch (e) {
    reasons.push(e instanceof Error ? e.message : 'invalid Golden content');
  }
  return reasons;
}
export function composeGoldenSpec(input: {
  family: GoldenFamily;
  facts: CreativeFactSheet;
  headline?: string;
  cta?: string;
  context?: GoldenFixture['id'];
}): CreativeSpec | null {
  if (input.facts.months !== 12 || input.facts.currency !== 'USD') return null;
  const recipe = GOLDEN_RECIPES.find((r) => r.id === goldenRecipeId(input.family))!;
  const context = input.context ?? 'savings';
  const reference = renderGoldenContent(input.family, {
    id: context,
    goal: input.facts.total,
    facts: input.facts,
    purpose: 'annual savings',
  });
  const defaultHeadline =
    input.family === 'PROGRESS_JOURNEY' && context !== 'emergency'
      ? 'Your savings.\nOne milestone\nat a time.'
      : input.family === 'RECEIPT_BREAKDOWN' && context !== 'bills'
        ? 'A year of saving,\nplanned.'
        : reference.copyByRegion.HEADLINE!;
  const spec: CreativeSpec = {
    family: recipe.family,
    hookType: recipe.hook,
    templateKey: recipe.id,
    layout: recipe.id,
    headline: input.headline ?? defaultHeadline,
    subtitle: '',
    cta: input.cta ?? reference.copyByRegion.NEXT_STEP ?? '',
    palette: 'sage',
    data: {
      recipeId: recipe.id,
      grammarVersion: recipe.grammarVersion,
      visualMode: 'CODE',
      visualStrategy: goldenVisualStrategy(recipe),
      density: recipe.density,
      golden: {
        goalDollars: input.facts.goalDollars,
        context,
        designVersion: 'golden@1',
        treatmentId: GOLDEN_TREATMENT.id,
      },
    },
  };
  return goldenCapacity(spec).length ||
    validateCreativeMath(renderGoldenSpec(spec).texts, input.facts).status !== 'PASS'
    ? null
    : spec;
}
