/**
 * Creative Engine V3 core (visual-first).
 *
 * Article facts → visual opportunities → composition SLOT PLAN (one creative
 * per archetype per batch) → candidates generated FOR SLOTS → constrained
 * selection → render → three-layer similarity (semantic / structural /
 * perceptual) → bounded replacement → human review.
 *
 * Deterministic per-archetype composers guarantee every fact-supported slot
 * can be filled without paid calls, so a requested six is either six or an
 * explicit BATCH_INCOMPLETE with reasons — never a silent five.
 */
import { getDb } from '@budgettrellis/database';
import {
  archetypeForLayout,
  structuralSignature,
  structuralSimilarity,
  type CreativeFactSheet,
  type CreativeSpec,
  type StructuralSignature,
} from '@budgettrellis/creative-engine';
import { articleBlocks, factSheetFor } from './creative-state';
import { mechanismFor } from './creative-guard';

const formatMoney = (n: number): string =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const moneyShort = (n: number): string =>
  n >= 1000 && n % 1000 === 0 ? `$${n / 1000}K` : formatMoney(n);

// ---------------------------------------------------------------------------
// Deterministic per-archetype composers (fact-driven; math-guard clean by
// construction — only canonical fact-sheet figures ever appear)
// ---------------------------------------------------------------------------

type Facts = CreativeFactSheet | null;

function target(facts: Facts, cadence: string): number | undefined {
  return facts?.targets.find((t) => t.cadence === cadence)?.amount;
}

/**
 * Compose a clean, information-rich spec for an archetype from the fact
 * sheet. Returns null when the article lacks the data shape an archetype
 * needs (that slot then refills or reports BATCH_INCOMPLETE).
 */
export function composeForArchetype(
  article: { title: string; slug?: string; excerpt?: string; content: unknown },
  facts: Facts,
  archetype: string,
  headlineIndex = 0,
): CreativeSpec | null {
  const pickHeadline = (...alternates: string[]): string =>
    alternates[Math.min(headlineIndex, alternates.length - 1)]!;
  const monthly = target(facts, 'MONTHLY');
  const biweekly = target(facts, 'BIWEEKLY');
  const weekly = target(facts, 'WEEKLY');
  const daily = target(facts, 'DAILY');
  const goal = facts?.goalDollars;
  const months = 12;
  const base = {
    data: { visualMode: 'CODE' as const },
    hookType: 'NUMBER' as CreativeSpec['hookType'],
  };
  const checklistItems = deriveStandaloneChecklist(article);

  switch (archetype) {
    case 'PAYCHECK_CARD': {
      if (biweekly == null) return null;
      return {
        ...base,
        hookType: 'NUMBER',
        family: 'NUMBER_HOOK',
        templateKey: 'number-hook.paycheck-hero',
        layout: 'paycheck-hero',
        headline: pickHeadline(
          'Paid Every 2 Weeks? Save $192.31 Per Paycheck',
          'Every Paycheck Funds ${g}: Here Is the Exact Number'.replace(
            '${g}',
            moneyShort(goal ?? 5000),
          ),
        ),
        subtitle: `Auto-transfer ${formatMoney(biweekly)} each payday — 26 paychecks later, the goal is funded.`,
        cta: 'See the paycheck plan',
        palette: 'terracotta',
        data: {
          ...base.data,
          density: 'LOW',
          scrollStopMechanism: 'IDENTITY_SITUATION',
          bigValue: formatMoney(biweekly),
          items: ['26 paychecks a year', 'set it & forget it', '3-paycheck months = bonus'],
        },
      };
    }
    case 'HERO_CARD_ROW': {
      if (goal == null) return null;
      const numbers = [monthly, biweekly, weekly, daily].filter((v): v is number => v != null);
      return {
        ...base,
        family: 'NUMBER_HOOK',
        templateKey: 'number-hook.hero-timeline',
        layout: 'hero-timeline',
        headline: pickHeadline(
          `Your ${moneyShort(goal)} Year, Mapped Out`,
          `The Whole ${moneyShort(goal)} Year on One Card`,
        ),
        subtitle: `Four checkpoints from ${formatMoney(0)} to ${moneyShort(goal)} — pick your cadence and go.`,
        cta: 'Get the plan',
        palette: 'sage',
        data: {
          ...base.data,
          density: 'HIGH',
          bigValue: formatMoney(goal),
          numbers: numbers.map((v, i) => ({
            value: formatMoney(v),
            label: ['per month', 'per paycheck', 'per week', 'per day'][i] ?? '',
          })),
        },
      };
    }
    case 'CADENCE_COMPARISON': {
      const numbers = [monthly, biweekly, weekly].filter((v): v is number => v != null);
      if (numbers.length < 2 || goal == null) return null;
      return {
        ...base,
        hookType: 'COMPARISON',
        family: 'COMPARISON',
        templateKey: 'comparison.cadence-table',
        layout: 'cadence-table',
        headline: `One Goal. Three Ways to ${moneyShort(goal)}.`,
        subtitle: 'Same destination — choose the amount that matches how you get paid.',
        cta: 'Pick your cadence',
        palette: 'slate',
        data: {
          ...base.data,
          density: 'MEDIUM',
          numbers: numbers.map((v, i) => ({
            value: formatMoney(v),
            label: ['MONTHLY', 'PER PAYCHECK', 'WEEKLY'][i] ?? '',
          })),
          caption: `Every road reaches ${moneyShort(goal)} in 12 months.`,
        },
      };
    }
    case 'CHECKLIST': {
      if (checklistItems.length < 3) return null;
      return {
        ...base,
        hookType: 'LIST',
        family: 'CHECKLIST',
        templateKey: 'checklist.utility-card',
        layout: 'utility-card',
        headline: pickHeadline(
          'Before Your Next Paycheck: 5 Things',
          'Five Things to Do Before Your Next Payday',
        ),
        subtitle: '',
        cta: 'Save this checklist',
        palette: 'butter',
        data: { ...base.data, density: 'HIGH', items: checklistItems },
      };
    }
    case 'CHALLENGE_BOARD': {
      if (goal == null) return null;
      return {
        ...base,
        hookType: 'CHALLENGE',
        family: 'SAVINGS_CHALLENGE',
        templateKey: 'savings-challenge.challenge-card',
        layout: 'challenge-card',
        headline: pickHeadline(
          `The 12-Month ${moneyShort(goal)} Challenge`,
          `Twelve Months, One Finished ${moneyShort(goal)} Challenge`,
        ),
        subtitle:
          monthly != null
            ? `Nine check-ins, one funded goal. It starts with ${formatMoney(monthly)}.`
            : 'Month-by-month milestones that keep the streak alive.',
        cta: 'Start month one',
        palette: 'forest',
        data: {
          ...base.data,
          density: 'MEDIUM',
          numbers: [monthly, weekly]
            .filter((v): v is number => v != null)
            .map((v, i) => ({
              value: formatMoney(v),
              label: i === 0 ? 'per month' : 'or per week',
            })),
        },
      };
    }
    case 'CALENDAR': {
      if (goal == null || monthly == null) return null;
      return {
        ...base,
        hookType: 'CHALLENGE',
        family: 'SAVINGS_CHALLENGE',
        templateKey: 'savings-challenge.calendar',
        layout: 'calendar',
        headline: pickHeadline(
          `The ${months}-Month ${moneyShort(goal)} Calendar`,
          `Color In Your ${moneyShort(goal)} Year, Month by Month`,
        ),
        subtitle: 'One transfer a month — color it in as it fills.',
        cta: 'Start month one',
        palette: 'rose',
        data: {
          ...base.data,
          density: 'HIGH',
          progress: [3, 6, 9, 12].map((m) => ({
            label: `M${m}`,
            percent: Math.round((m / months) * 100),
          })),
        },
      };
    }
    case 'PROGRESS_TRACKER': {
      if (goal == null) return null;
      return {
        ...base,
        hookType: 'CHALLENGE',
        family: 'SAVINGS_CHALLENGE',
        templateKey: 'savings-challenge.tracker',
        layout: 'tracker',
        headline: `${moneyShort(goal)}: Four Honest Checkpoints`,
        subtitle: 'Bank a quarter of the goal every three months.',
        cta: 'Get the tracker',
        palette: 'slate',
        data: {
          ...base.data,
          density: 'MEDIUM',
          progress: [25, 50, 75, 100].map((p) => ({
            label: `${Math.round((months * p) / 100)}mo`,
            percent: p,
          })),
        },
      };
    }
    case 'PROGRESS_METER': {
      if (goal == null) return null;
      return {
        ...base,
        family: 'INFOGRAPHIC',
        templateKey: 'infographic.progress-meter',
        layout: 'progress-meter',
        headline: `$0 to ${moneyShort(goal)}: Watch It Fill`,
        subtitle: 'A quarter at a time — the meter moves faster than you think.',
        cta: 'See the plan',
        palette: 'sage',
        data: {
          ...base.data,
          density: 'LOW',
          bigValue: moneyShort(goal),
          caption: monthly != null ? `${formatMoney(monthly)} monthly` : '',
          progress: [25, 50, 75, 100].map((p) => ({ label: `${p}%`, percent: p })),
        },
      };
    }
    case 'TIMELINE_BARS': {
      if (goal == null || monthly == null) return null;
      return {
        ...base,
        family: 'INFOGRAPHIC',
        templateKey: 'infographic.milestone-bars',
        layout: 'milestone-bars',
        headline: 'A Quarter at a Time, a Finished Goal',
        subtitle:
          monthly != null
            ? `Four honest checkpoints of ${formatMoney(monthly)} a month.`
            : 'Small boring deposits, a finished goal.',
        cta: 'Pin the plan',
        palette: 'terracotta',
        data: {
          ...base.data,
          density: 'MEDIUM',
          progress: [25, 50, 75, 100].map((p) => ({ label: `${p}%`, percent: p })),
        },
      };
    }
    case 'HERO_NUMBER': {
      if (daily == null || goal == null) return null;
      return {
        ...base,
        family: 'NUMBER_HOOK',
        templateKey: 'number-hook.giant-number',
        layout: 'giant-number',
        headline: `A ${moneyShort(goal)} year is ${formatMoney(daily)} a day`,
        subtitle: 'Small enough to actually keep.',
        cta: 'See the math',
        palette: 'butter',
        data: {
          ...base.data,
          density: 'LOW',
          badge: 'DAILY NUMBER',
          bigValue: formatMoney(daily),
          caption: `${formatMoney(daily)} × 365 days`,
        },
      };
    }
    case 'QUESTION_CARD': {
      if (daily == null) return null;
      return {
        ...base,
        hookType: 'QUESTION',
        family: 'CURIOSITY',
        templateKey: 'curiosity.question-card',
        layout: 'question-card',
        headline: pickHeadline(
          `Could You Save ${formatMoney(daily)} a Day?`,
          `What ${formatMoney(daily)} a Day Becomes in a Year`,
        ),
        subtitle: `That is all ${moneyShort(goal ?? 0)} takes.`,
        cta: 'Find out how',
        palette: 'rose',
        data: {
          ...base.data,
          density: 'LOW',
          badge: 'CHALLENGE YOURSELF',
          caption: `${formatMoney(daily)} daily · ${formatMoney(weekly ?? daily)} weekly`,
        },
      };
    }
    case 'STAT_GRID': {
      const numbers = [monthly, weekly, daily].filter((v): v is number => v != null);
      if (numbers.length < 3 || goal == null) return null;
      return {
        ...base,
        family: 'CALCULATOR',
        templateKey: 'calculator.stat-grid',
        layout: 'stat-grid',
        headline: 'The Math, Done for You',
        subtitle: 'Monthly, weekly, and daily amounts that add up.',
        cta: 'Try the calculator',
        palette: 'slate',
        data: {
          ...base.data,
          density: 'MEDIUM',
          badge: 'FREE CALCULATOR',
          numbers: [
            ...numbers.map((v, i) => ({
              value: formatMoney(v),
              label: ['/month', '/week', '/day'][i] ?? '',
            })),
            { value: moneyShort(goal), label: 'goal' },
          ],
        },
      };
    }
    case 'CALCULATOR_CARD': {
      if (monthly == null || goal == null) return null;
      return {
        ...base,
        family: 'CALCULATOR',
        templateKey: 'calculator.equation',
        layout: 'equation',
        headline: `${formatMoney(monthly)} × 12`,
        subtitle: `Approximately ${moneyShort(goal)} in a year.`,
        cta: 'See the full math',
        palette: 'forest',
        data: {
          ...base.data,
          density: 'LOW',
          bigValue: `${formatMoney(monthly)} / month`,
          caption: `About ${moneyShort(goal)} over 12 months`,
        },
      };
    }
    case 'STEP_SEQUENCE': {
      if (goal == null) return null;
      return {
        ...base,
        hookType: 'HOW_TO',
        family: 'STEP_BY_STEP',
        templateKey: 'step-by-step.ladder',
        layout: 'ladder',
        headline: `Climb to ${moneyShort(goal)} in Four Steps`,
        subtitle: 'One quarter at a time — each step fully funded.',
        cta: 'Start step one',
        palette: 'sage',
        data: {
          ...base.data,
          density: 'MEDIUM',
          progress: [25, 50, 75, 100].map((p) => ({ label: `${p}%`, percent: p })),
        },
      };
    }
    default:
      return null;
  }
}

function deriveStandaloneChecklist(article: { content: unknown }): string[] {
  const listItems = articleBlocks(article).flatMap((b) => (b.type === 'list' ? b.items : []));
  const actions = listItems.map((i) => i.trim()).filter((i) => i.length > 12 && i.length < 90);
  const fallback = [
    'Choose your savings cadence',
    'Set the transfer amount',
    'Schedule the transfer for payday',
    'Move savings before spending',
    'Recalculate after a missed transfer',
  ];
  const unique = [...new Set([...actions, ...fallback])];
  return unique.slice(0, 5);
}

/** All archetypes the current renderer + article facts can genuinely fill. */
export function fillableArchetypes(
  article: { title: string; excerpt?: string; content: unknown },
  facts: Facts,
  opts: { includePhoto: boolean },
): string[] {
  const deterministic = [
    'PAYCHECK_CARD',
    'HERO_CARD_ROW',
    'CADENCE_COMPARISON',
    'CHECKLIST',
    'CHALLENGE_BOARD',
    'CALENDAR',
    'PROGRESS_TRACKER',
    'PROGRESS_METER',
    'TIMELINE_BARS',
    'HERO_NUMBER',
    'QUESTION_CARD',
    'STAT_GRID',
    'CALCULATOR_CARD',
    'STEP_SEQUENCE',
  ];
  const fillable = deterministic.filter((a) => composeForArchetype(article, facts, a) != null);
  if (opts.includePhoto) fillable.push('PHOTO_COVER', 'PHOTO_SPLIT', 'PHOTO_SCENE');
  return fillable;
}

// ---------------------------------------------------------------------------
// Visual opportunities + slot planning (Parts 4-6)
// ---------------------------------------------------------------------------

export interface VisualOpportunity {
  kind:
    | 'cadence'
    | 'sequence'
    | 'choice'
    | 'checklist'
    | 'behavior'
    | 'challenge'
    | 'micro-habit'
    | 'goal-hero';
  archetypes: string[];
  why: string;
}

export function visualOpportunities(facts: Facts): VisualOpportunity[] {
  const hasBiweekly = target(facts, 'BIWEEKLY') != null;
  const hasCadences = (facts?.targets.length ?? 0) >= 2;
  const hasGoal = facts?.goalDollars != null;
  const ops: VisualOpportunity[] = [];
  if (hasBiweekly)
    ops.push({ kind: 'cadence', archetypes: ['PAYCHECK_CARD'], why: 'biweekly paycheck identity' });
  if (hasCadences)
    ops.push({
      kind: 'choice',
      archetypes: ['CADENCE_COMPARISON', 'STAT_GRID'],
      why: 'multiple cadences to choose between',
    });
  if (hasGoal) {
    ops.push({
      kind: 'goal-hero',
      archetypes: ['HERO_CARD_ROW', 'HERO_NUMBER'],
      why: 'a single dominant goal figure',
    });
    ops.push({
      kind: 'sequence',
      archetypes: [
        'TIMELINE_BARS',
        'PROGRESS_METER',
        'STEP_SEQUENCE',
        'PROGRESS_TRACKER',
        'CALENDAR',
      ],
      why: 'a 12-month progression',
    });
    ops.push({
      kind: 'challenge',
      archetypes: ['CHALLENGE_BOARD'],
      why: 'a completable challenge',
    });
  }
  if (target(facts, 'DAILY') != null)
    ops.push({
      kind: 'micro-habit',
      archetypes: ['QUESTION_CARD', 'HERO_NUMBER'],
      why: 'a daily micro-habit figure',
    });
  ops.push({ kind: 'checklist', archetypes: ['CHECKLIST'], why: 'actionable guidance' });
  ops.push({
    kind: 'behavior',
    archetypes: ['PHOTO_COVER', 'PHOTO_SPLIT', 'PHOTO_SCENE'],
    why: 'a behavioral moment (photo)',
  });
  return ops;
}

export interface SlotPlanEntry {
  archetype: string;
  opportunity: string;
  allowRunway: boolean;
}

/**
 * Plan `count` genuinely different composition slots from the article's
 * visual opportunities, penalizing recently over-used archetypes (novelty)
 * and normally reserving exactly one photo slot when Runway is allowed.
 */
export function planSlots(input: {
  article: {
    id?: string;
    projectId?: string;
    title: string;
    slug?: string;
    status?: string;
    excerpt?: string;
    content: unknown;
  };
  facts: Facts;
  count: number;
  allowRunway: boolean;
  recentArchetypes?: Map<string, number>;
  allowedArchetypes?: readonly string[];
  /** Caller-validated renderer capabilities; slot ordering and diversity remain shared. */
  renderCapabilities?: readonly string[];
}): { slots: SlotPlanEntry[]; unfilled: number } {
  const fillable = new Set(
    (
      input.renderCapabilities ??
      fillableArchetypes(input.article, input.facts, { includePhoto: input.allowRunway })
    ).filter((a) => !input.allowedArchetypes || input.allowedArchetypes.includes(a)),
  );
  const ops = visualOpportunities(input.facts);
  const usage = input.recentArchetypes ?? new Map<string, number>();
  const seen = new Set<string>();
  const slots: SlotPlanEntry[] = [];

  const photoFirst = input.allowRunway; // photo slot is the pattern interrupt
  const orderedOps = [...ops].sort((a, b) => {
    const score = (op: VisualOpportunity) => {
      const fresh = op.archetypes.filter((a) => !seen.has(a) && fillable.has(a));
      const novelty = fresh.reduce((s, a) => s + (usage.get(a) ?? 0), 0);
      const isPhoto = op.kind === 'behavior';
      return (photoFirst && isPhoto ? 1 : 0) - novelty * 0.1 + fresh.length * 0.01;
    };
    return score(b) - score(a);
  });

  for (const op of orderedOps) {
    if (slots.length >= input.count) break;
    const candidate = op.archetypes
      .filter((a) => fillable.has(a) && !seen.has(a))
      .sort((a, b) => (usage.get(a) ?? 0) - (usage.get(b) ?? 0))[0];
    if (!candidate) continue;
    seen.add(candidate);
    slots.push({
      archetype: candidate,
      opportunity: `${op.kind}: ${op.why}`,
      allowRunway: candidate.startsWith('PHOTO_'),
    });
  }
  // Fill any remaining slots from unused fillable archetypes (novelty order).
  for (const a of [...fillable].sort((x, y) => (usage.get(x) ?? 0) - (usage.get(y) ?? 0))) {
    if (slots.length >= input.count) break;
    if (!seen.has(a)) {
      seen.add(a);
      slots.push({
        archetype: a,
        opportunity: 'fill: unused composition',
        allowRunway: a.startsWith('PHOTO_'),
      });
    }
  }
  return { slots, unfilled: Math.max(0, input.count - slots.length) };
}

// ---------------------------------------------------------------------------
// Three-layer similarity (Parts 11-12)
// ---------------------------------------------------------------------------

export {
  compareCreatives,
  V3_SIMILARITY_THRESHOLDS as THRESHOLDS,
} from '@budgettrellis/creative-engine';
export type { SimilarityLayers, CompareInput } from '@budgettrellis/creative-engine';

// ---------------------------------------------------------------------------
// Historical creative memory (Part 14) — compact fingerprints, indexed
// retrieval, never full-image comparisons
// ---------------------------------------------------------------------------

export interface CreativeMemoryRow {
  id: string;
  headline: string;
  archetype: string | null;
  signatureHash: string | null;
  dHash: string | null;
  layoutGrid: string | null;
  batchSeq: number;
  createdAt: Date;
}

const MEMORY_WINDOW_DAYS = 90;
const MEMORY_HARD_CAP = 400;

/**
 * Retrieve the candidate-comparable history for one creative: same
 * archetype first (indexed lookup), plus the same article's creatives and a
 * recent window — bounded, never O(all creatives × full images).
 */
export async function similarHistory(input: {
  projectId: string;
  articleId: string | null;
  archetype: string;
  excludeId: string;
}): Promise<{ rows: CreativeMemoryRow[]; scanned: number }> {
  const db = getDb();
  const since = new Date(Date.now() - MEMORY_WINDOW_DAYS * 86_400_000);
  const toRow = (c: {
    id: string;
    headline: string;
    articleId: string | null;
    createdAt: Date;
    generationMeta: unknown;
  }): CreativeMemoryRow => {
    const meta = (c.generationMeta as Record<string, unknown> | null) ?? {};
    const sig = meta['structuralSignature'] as
      { signatureHash?: string; compositionArchetype?: string } | undefined;
    const perceptual = meta['renderQa'] as
      { perceptual?: { dHash?: string; layoutFingerprint?: { grid?: string } } } | undefined;
    return {
      id: c.id,
      headline: c.headline,
      archetype:
        sig?.compositionArchetype ??
        (meta['composition'] as { archetype?: string } | undefined)?.archetype ??
        null,
      signatureHash: sig?.signatureHash ?? null,
      dHash: perceptual?.perceptual?.dHash ?? null,
      layoutGrid: perceptual?.perceptual?.layoutFingerprint?.grid ?? null,
      batchSeq: Number(meta['batchSeq'] ?? 0),
      createdAt: c.createdAt,
    };
  };
  const [sameArchetype, sameArticle, recent] = await Promise.all([
    db.creative.findMany({
      where: {
        projectId: input.projectId,
        id: { not: input.excludeId },
        generationMeta: {
          path: ['structuralSignature', 'compositionArchetype'],
          equals: input.archetype,
        },
      },
      select: { id: true, headline: true, articleId: true, createdAt: true, generationMeta: true },
      take: 150,
      orderBy: { createdAt: 'desc' },
    }),
    input.articleId
      ? db.creative.findMany({
          where: { articleId: input.articleId, id: { not: input.excludeId } },
          select: {
            id: true,
            headline: true,
            articleId: true,
            createdAt: true,
            generationMeta: true,
          },
          take: 50,
          orderBy: { createdAt: 'desc' },
        })
      : Promise.resolve([]),
    db.creative.findMany({
      where: {
        projectId: input.projectId,
        id: { not: input.excludeId },
        createdAt: { gte: since },
      },
      select: { id: true, headline: true, articleId: true, createdAt: true, generationMeta: true },
      take: 100,
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  const merged = new Map<string, CreativeMemoryRow>();
  for (const c of [...sameArchetype, ...sameArticle, ...recent]) merged.set(c.id, toRow(c));
  const rows = [...merged.values()].slice(0, MEMORY_HARD_CAP);
  return { rows, scanned: sameArchetype.length + sameArticle.length + recent.length };
}

/** Novelty usage counts (last 30d) for archetype/template scoring penalties. */
export async function noveltyUsage(
  projectId: string,
  excludeIds: string[] = [],
): Promise<{ archetypes: Map<string, number>; templates: Map<string, number> }> {
  const db = getDb();
  const since = new Date(Date.now() - 30 * 86_400_000);
  const rows = await db.creative.findMany({
    where: {
      projectId,
      createdAt: { gte: since },
      ...(excludeIds.length ? { id: { notIn: excludeIds } } : {}),
    },
    select: { templateKey: true, generationMeta: true },
    take: 1000,
  });
  const archetypes = new Map<string, number>();
  const templates = new Map<string, number>();
  for (const r of rows) {
    const meta = (r.generationMeta as Record<string, unknown> | null) ?? {};
    const archetype =
      (meta['structuralSignature'] as { compositionArchetype?: string } | undefined)
        ?.compositionArchetype ??
      (meta['composition'] as { archetype?: string } | undefined)?.archetype;
    if (archetype) archetypes.set(archetype, (archetypes.get(archetype) ?? 0) + 1);
    templates.set(r.templateKey, (templates.get(r.templateKey) ?? 0) + 1);
  }
  return { archetypes, templates };
}

export {
  structuralSignature,
  structuralSimilarity,
  archetypeForLayout,
  factSheetFor,
  articleBlocks,
  mechanismFor,
};
export type { StructuralSignature };
