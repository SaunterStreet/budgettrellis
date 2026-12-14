import { ARTIFACT_TEMPLATE, renderArtifactSpec } from '../artifact/spec';
import { recipeById, renderRecipe } from '../v4/grammar';
import { CERTIFIED_RECIPE_IDS } from '../v4/certified';
import { renderConceptSpec } from '../v4/concept/renderer';
import type { CreativeFamilyId, CreativeSpec } from '../types';
import { renderCreativeHtml, type LayoutRenderer } from './shared';
import * as a from './families-a';
import * as b from './families-b';
import * as c from './families-c';
import * as d from './families-d';
import * as e from './families-e';

/**
 * Template registry: every family exposes at least two structurally
 * distinct layouts. Template keys are stable strings (`family.layout`)
 * persisted on Creative rows.
 */

interface FamilyEntry {
  layouts: Record<string, LayoutRenderer>;
  defaultLayout: string;
}

export const TEMPLATES: Record<CreativeFamilyId, FamilyEntry> = {
  NUMBER_HOOK: {
    defaultLayout: 'giant-number',
    layouts: {
      'giant-number': a.numberHookGiant,
      'split-stat': a.numberHookSplitStat,
      'hero-timeline': e.numberHookHeroTimeline,
      'paycheck-hero': e.numberHookPaycheckHero,
    },
  },
  CALCULATOR: {
    defaultLayout: 'stat-grid',
    layouts: { 'stat-grid': a.calculatorStatGrid, equation: a.calculatorEquation },
  },
  CURIOSITY: {
    defaultLayout: 'question-card',
    layouts: { 'question-card': a.curiosityQuestionCard, 'open-loop': a.curiosityOpenLoop },
  },
  MINIMAL_TYPOGRAPHY: {
    defaultLayout: 'centered',
    layouts: { centered: a.minimalCentered, 'split-left': a.minimalSplitLeft },
  },
  EDITORIAL: {
    defaultLayout: 'magazine',
    layouts: {
      magazine: a.editorialMagazine,
      split: a.editorialSplit,
      'photo-cover': d.editorialPhotoCover,
      'photo-split': d.editorialPhotoSplit,
    },
  },
  LISTICLE: {
    defaultLayout: 'counted-rows',
    layouts: { 'counted-rows': b.listicleCountedRows, 'card-stack': b.listicleCardStack },
  },
  CHECKLIST: {
    defaultLayout: 'checkbox-card',
    layouts: {
      'checkbox-card': b.checklistCard,
      'full-bleed': b.checklistFullBleed,
      'utility-card': e.checklistUtilityCard,
    },
  },
  STEP_BY_STEP: {
    defaultLayout: 'numbered-path',
    layouts: { 'numbered-path': b.stepNumberedPath, zigzag: b.stepZigzag, ladder: c.stepLadder },
  },
  MISTAKES: {
    defaultLayout: 'crossed-rows',
    layouts: { 'crossed-rows': b.mistakesCrossedRows, 'strike-list': b.mistakesStrikeList },
  },
  PROBLEM_SOLUTION: {
    defaultLayout: 'split',
    layouts: { split: b.problemSolutionSplit, stacked: b.problemSolutionStacked },
  },
  COMPARISON: {
    defaultLayout: 'versus',
    layouts: {
      versus: c.comparisonVersus,
      balance: c.comparisonBalance,
      'cadence-table': e.comparisonCadenceTable,
    },
  },
  TABLE: {
    defaultLayout: 'milestones',
    layouts: { milestones: c.tableMilestones, minimal: c.tableMinimal },
  },
  INFOGRAPHIC: {
    defaultLayout: 'milestone-bars',
    layouts: {
      'milestone-bars': c.infographicMilestoneBars,
      'icon-grid': c.infographicIconGrid,
      'progress-meter': c.infographicProgressMeter,
    },
  },
  SAVINGS_CHALLENGE: {
    defaultLayout: 'tracker',
    layouts: {
      tracker: c.challengeTracker,
      calendar: c.challengeCalendar,
      'challenge-card': e.challengeCard,
    },
  },
  ILLUSTRATION: {
    defaultLayout: 'growing-jar',
    layouts: {
      'growing-jar': c.illustrationGrowingJar,
      'sprout-field': c.illustrationSproutField,
      'photo-scene': d.illustrationPhotoScene,
    },
  },
};

export function templateKeys(): string[] {
  const keys: string[] = [];
  for (const [family, entry] of Object.entries(TEMPLATES)) {
    for (const layout of Object.keys(entry.layouts)) {
      keys.push(`${family.toLowerCase().replace(/_/g, '-')}.${layout}`);
    }
  }
  return keys;
}

/** Render a full standalone HTML page (1000×1500) for a creative spec. */
export function renderCreative(spec: CreativeSpec): string {
  if (spec.templateKey === ARTIFACT_TEMPLATE) return renderArtifactSpec(spec).html;
  if (spec.templateKey.startsWith('v4.3.')) {
    // V4.3 concept creatives render through the deterministic design-plan
    // renderer; the plan itself is validated inside renderConceptSpec.
    return renderConceptSpec(spec).html;
  }
  if (spec.templateKey.startsWith('v4.')) {
    if (!CERTIFIED_RECIPE_IDS.includes(spec.templateKey))
      throw new Error('NO_COMPATIBLE_RECIPE: V4 recipe not certified');
    return renderRecipe(recipeById(spec.templateKey), spec);
  }
  const family = TEMPLATES[spec.family];
  if (!family || !family.layouts[spec.layout]) throw new Error('Unknown creative layout');
  const required: Partial<Record<CreativeFamilyId, keyof CreativeSpec['data']>> = {
    LISTICLE: 'items',
    CHECKLIST: 'items',
    STEP_BY_STEP: 'items',
    MISTAKES: 'items',
    TABLE: 'rows',
    COMPARISON: 'vs',
    PROBLEM_SOLUTION: 'vs',
  };
  const requiredByTemplate: Partial<Record<string, keyof CreativeSpec['data']>> = {
    'number-hook.split-stat': 'numbers',
    'calculator.stat-grid': 'numbers',
    'number-hook.hero-timeline': 'bigValue',
    'number-hook.paycheck-hero': 'bigValue',
    'comparison.cadence-table': 'numbers',
    'savings-challenge.challenge-card': 'numbers',
  };
  let field =
    requiredByTemplate[`${spec.family.toLowerCase()}.${spec.layout}`] ?? required[spec.family];
  if (spec.family === 'INFOGRAPHIC') field = spec.layout === 'icon-grid' ? 'items' : 'progress';
  if (spec.family === 'SAVINGS_CHALLENGE' && spec.layout !== 'challenge-card') field = 'progress';
  if (field) {
    const value = spec.data[field];
    if (!value || (Array.isArray(value) && !value.length))
      throw new Error(`Missing creative data: ${field}`);
  }
  const layoutKey = spec.layout && family.layouts[spec.layout] ? spec.layout : family.defaultLayout;
  const layout = family.layouts[layoutKey]!;
  return renderCreativeHtml({ ...spec, layout: layoutKey }, layout);
}
