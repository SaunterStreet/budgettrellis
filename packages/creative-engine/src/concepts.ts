import { savingsGoalBreakdown } from '@budgettrellis/finance';
import { formatUsd, seededRandom } from '@budgettrellis/shared';
import type { ConceptInput, CreativeSpec, HookType } from './types';
import type { CreativeFamilyId } from './types';

/**
 * Creative concept generation.
 *
 * One article yields many GENUINELY distinct pins: different families,
 * hooks, framings, layouts, and palettes — not one template with swapped
 * text. All money figures are computed by @budgettrellis/finance.
 */

/** Light re-implementation of the topic-goal parser (kept dep-free here). */
function parseGoal(title: string): { goalDollars: number; months: number } | null {
  const money = /\$([\d,]+(?:\.\d{2})?)/.exec(title);
  if (!money) return null;
  const goal = Number(money[1]?.replace(/,/g, ''));
  if (!Number.isFinite(goal) || goal <= 0) return null;
  const t = title.toLowerCase();
  if (!/year|month/.test(t)) return null;
  let months = 12;
  const monthMatch = /(\d+)\s*month/.exec(t);
  if (monthMatch) months = Number(monthMatch[1]) || 12;
  else if (/a month|per month/.test(t)) months = 1;
  return { goalDollars: goal, months };
}

function countFromTitle(title: string): number | null {
  const m = /^(\d+)\s/.exec(title);
  return m ? Number(m[1]) : null;
}

interface ConceptDraft extends CreativeSpec {
  weight: number;
}

/**
 * Generate a diverse set of creative concepts for an article.
 * Deterministic for a given (slug, salt).
 */
export function deriveConcepts(
  input: ConceptInput,
  opts: { count?: number; salt?: string } = {},
): CreativeSpec[] {
  const rng = seededRandom(`${input.slug}:${opts.salt ?? 'v1'}`);
  const goal = input.goal !== undefined ? input.goal : parseGoal(input.title);
  const b = goal ? savingsGoalBreakdown(goal.goalDollars, goal.months) : null;
  const countN = countFromTitle(input.title);
  const items = (input.articleItems ?? []).filter((i) => i.length > 8 && i.length < 70).slice(0, 7);
  const drafts: ConceptDraft[] = [];

  const spec = (
    family: CreativeFamilyId,
    layout: string,
    hookType: HookType,
    headline: string,
    subtitle: string,
    cta: string,
    data: CreativeSpec['data'],
    weight = 1,
  ): void => {
    drafts.push({
      family,
      templateKey: `${family.toLowerCase().replace(/_/g, '-')}.${layout}`,
      layout,
      hookType,
      headline,
      subtitle,
      cta,
      data,
      palette: pickPalette(rng, drafts.length),
      weight,
    });
  };

  if (b && goal) {
    spec(
      'NUMBER_HOOK',
      'giant-number',
      'NUMBER',
      formatUsd(goal.goalDollars),
      `A ${goal.months}-month plan with rounded amounts`,
      'Get the plan',
      {
        badge: 'SAVINGS GOAL',
        bigValue: formatUsd(goal.goalDollars),
        caption: `About ${formatUsd(b.dailyDollars)} a day`,
      },
      3,
    );
    spec(
      'NUMBER_HOOK',
      'split-stat',
      'NUMBER',
      `${formatUsd(b.monthlyDollars)}/month`,
      `becomes ${formatUsd(goal.goalDollars)} in ${goal.months} months`,
      'Start saving',
      {
        numbers: [
          { value: formatUsd(b.monthlyDollars), label: 'per month' },
          { value: formatUsd(b.weeklyDollars), label: 'per week' },
          { value: formatUsd(b.dailyDollars), label: 'per day' },
        ],
      },
      2,
    );
    spec(
      'CALCULATOR',
      'stat-grid',
      'BENEFIT',
      `The ${formatUsd(goal.goalDollars)} math, done for you`,
      'Monthly, weekly, and daily amounts that add up',
      'Try the calculator',
      {
        badge: 'FREE CALCULATOR',
        numbers: [
          { value: formatUsd(b.monthlyDollars), label: '/month' },
          { value: formatUsd(b.weeklyDollars), label: '/week' },
          { value: formatUsd(b.dailyDollars), label: '/day' },
          { value: formatUsd(goal.goalDollars), label: 'goal' },
        ],
      },
      2,
    );
    spec(
      'CALCULATOR',
      'equation',
      'NUMBER',
      `${formatUsd(b.monthlyDollars)} × ${goal.months}`,
      `Approximately ${formatUsd(goal.goalDollars)} in ${goal.months} months.`,
      'See the full math',
      {
        bigValue: `${formatUsd(b.monthlyDollars)} / month`,
        caption: `About ${formatUsd(goal.goalDollars)} over ${goal.months} months`,
      },
      2,
    );
    spec(
      'CURIOSITY',
      'question-card',
      'QUESTION',
      `Can you save ${formatUsd(b.dailyDollars)} a day?`,
      `That's all ${formatUsd(goal.goalDollars)} takes`,
      'Find out how',
      {
        badge: 'CHALLENGE YOURSELF',
        caption: `${formatUsd(b.dailyDollars)} daily · ${formatUsd(b.monthlyDollars)} monthly`,
      },
      2,
    );
    spec(
      'CURIOSITY',
      'open-loop',
      'CURIOSITY',
      `The quiet math of your first ${moneyShort(goal.goalDollars)}`,
      'Why small amounts beat big promises',
      'Read the breakdown',
      { caption: 'Saved slowly, it barely hurts' },
      1,
    );
    spec(
      'SAVINGS_CHALLENGE',
      'tracker',
      'CHALLENGE',
      `${goal.months}-Month ${moneyShort(goal.goalDollars)} Tracker`,
      'Four checkpoints. One finished goal.',
      'Get the tracker',
      {
        progress: [25, 50, 75, 100].map((p) => ({
          label: `${Math.round(goal.months * (p / 100))} mo`,
          percent: p,
        })),
      },
      2,
    );
    spec(
      'PROBLEM_SOLUTION',
      'split',
      'PROBLEM',
      'Why your savings never grow',
      'You skip the math. ${X} fixes that in one afternoon.'.replace('${X}', 'This plan'),
      'Fix it now',
      {
        vs: {
          left: 'Waiting for "extra" money',
          right: `${formatUsd(b.paycheckDollars)} auto-transfers`,
          leftLabel: 'BALANCE: $0',
          rightLabel: `${goal.months} MO: ${formatUsd(goal.goalDollars)}`,
          verdict: 'Automation beats motivation',
        },
      },
      2,
    );
    spec(
      'COMPARISON',
      'versus',
      'COMPARISON',
      `${formatUsd(b.dailyDollars)} a day or nothing`,
      `Small deposits over ${goal.months} months.`,
      'See both futures',
      {
        vs: {
          left: `${formatUsd(0)}`,
          right: `${formatUsd(goal.goalDollars)}`,
          leftLabel: `${goal.months} MONTHS WAITING`,
          rightLabel: `${goal.months} MONTHS SAVING`,
          verdict: `About ${formatUsd(b.monthlyDollars)} × ${goal.months} months`,
        },
      },
      1,
    );
    spec(
      'TABLE',
      'milestones',
      'BENEFIT',
      `Your ${moneyShort(goal.goalDollars)} month by month`,
      'The whole plan in one honest table',
      'Save this pin',
      {
        rows: [...new Set([1, 2, 3, 4].map((q) => Math.ceil((goal.months * q) / 4)))].map((m) => [
          monthLabel(m),
          formatUsd(round(b.monthlyDollars * m)),
        ]),
      },
      1,
    );
    spec(
      'INFOGRAPHIC',
      'milestone-bars',
      'NUMBER',
      `${moneyShort(goal.goalDollars)} in progress`,
      'Every quarter gets easier to believe',
      'Pin the plan',
      { progress: [25, 50, 75, 100].map((p) => ({ label: `${p}%`, percent: p })) },
      1,
    );
    spec(
      'ILLUSTRATION',
      'growing-jar',
      'BENEFIT',
      `Plant your first ${moneyShort(goal.goalDollars)}`,
      'Small, boring, automatic — and it works',
      'Watch it grow',
      { badge: 'SAVE THIS' },
      1,
    );
  } else {
    const n = countN ?? items.length;
    if (n > 0)
      spec(
        'NUMBER_HOOK',
        'giant-number',
        'NUMBER',
        String(n),
        shortTitle(input.title),
        'Read the list',
        { badge: input.categoryName.toUpperCase(), bigValue: String(n), caption: 'simple changes' },
        3,
      );
    spec(
      'CURIOSITY',
      'question-card',
      'QUESTION',
      questionFromTitle(input.title),
      'The honest answer, minus the guilt',
      'Read this first',
      { badge: 'SAVE FOR LATER' },
      2,
    );
    spec(
      'EDITORIAL',
      'magazine',
      'CURIOSITY',
      input.title,
      `${input.categoryName} · made simple`,
      'Read the guide',
      { badge: input.categoryName.toUpperCase() },
      2,
    );
    spec(
      'MINIMAL_TYPOGRAPHY',
      'centered',
      'BENEFIT',
      minimalPhrase(input.title),
      'Small systems. Real growth.',
      'BudgetTrellis',
      {},
      1,
    );
    spec(
      'ILLUSTRATION',
      'growing-jar',
      'BENEFIT',
      titleCase(shortTitle(input.title)),
      'A calm system you can start this week',
      'See how',
      { badge: 'SAVE THIS' },
      1,
    );
  }

  if (items.length >= 3) {
    spec(
      'LISTICLE',
      'counted-rows',
      'LIST',
      `${Math.min(items.length, 6)} ${listWord(input.categoryName)}`,
      shortTitle(input.title),
      'Read the full list',
      { items: items.slice(0, 6) },
      2,
    );
    spec(
      'CHECKLIST',
      'checkbox-card',
      'LIST',
      'Your checklist',
      shortTitle(input.title),
      'Check them off',
      { badge: 'CHECKLIST', items: items.slice(0, 6) },
      2,
    );
    spec(
      'STEP_BY_STEP',
      'numbered-path',
      'HOW_TO',
      `Step by step`,
      shortTitle(input.title),
      'Start step one',
      { items: items.slice(0, 5) },
      1,
    );
    if (/mistakes|avoid/i.test(input.title))
      spec(
        'MISTAKES',
        'crossed-rows',
        'WARNING',
        `${Math.min(items.length, 5)} mistakes to avoid`,
        `${input.categoryName} gone wrong (and the fix)`,
        'Avoid these',
        { items: items.slice(0, 5) },
        1,
      );
    spec(
      'INFOGRAPHIC',
      'icon-grid',
      'LIST',
      shortTitle(input.title),
      'The whole system at a glance',
      'Pin this',
      { items: items.slice(0, 6) },
      1,
    );
    spec(
      'PROBLEM_SOLUTION',
      'split',
      'PROBLEM',
      'The problem: money stress',
      'The system: small, visible wins',
      'Get the system',
      {
        vs: {
          left: 'Guessing',
          right: 'A plan',
          leftLabel: 'STRESS',
          rightLabel: 'CALM',
          verdict: 'Plans beat vibes',
        },
      },
      1,
    );
  } else {
    spec(
      'MINIMAL_TYPOGRAPHY',
      'centered',
      'BENEFIT',
      minimalPhrase(input.title),
      'Simple systems to make your money grow',
      'BudgetTrellis',
      {},
      2,
    );
    spec(
      'EDITORIAL',
      'magazine',
      'CURIOSITY',
      titleCase(input.title),
      `${input.categoryName} · made simple`,
      'Read the guide',
      { badge: input.categoryName.toUpperCase() },
      2,
    );
    spec(
      'TABLE',
      'milestones',
      'BENEFIT',
      'The plan at a glance',
      shortTitle(input.title),
      'Save this pin',
      {
        rows: [
          ['Step 1', 'Pick the system'],
          ['Step 2', 'Automate it'],
          ['Step 3', 'Track progress'],
        ],
      },
      1,
    );
  }

  // Deduplicate by family+layout, keep highest weight, then interleave.
  const byKey = new Map<string, ConceptDraft>();
  for (const d of drafts) {
    const key = `${d.family}:${d.layout}`;
    const existing = byKey.get(key);
    if (!existing || d.weight > existing.weight) byKey.set(key, d);
  }
  const unique = [...byKey.values()];
  unique.sort((a, b2) => b2.weight - a.weight || rng() - 0.5);

  const requested = opts.count ?? 6;
  const chosen: CreativeSpec[] = [];
  const usedFamilies = new Set<string>();
  // First pass: distinct families.
  for (const d of unique) {
    if (chosen.length >= requested) break;
    if (usedFamilies.has(d.family)) continue;
    usedFamilies.add(d.family);
    const { weight: _w, ...specOut } = d;
    chosen.push(specOut);
  }
  // Second pass: fill remaining slots with alternate layouts.
  for (const d of unique) {
    if (chosen.length >= requested) break;
    if (chosen.some((c) => c.templateKey === d.templateKey)) continue;
    const { weight: _w, ...specOut } = d;
    chosen.push(specOut);
  }
  return chosen;
}

function pickPalette(rng: () => number, index: number): string {
  const ids = ['sage', 'forest', 'terracotta', 'butter', 'slate', 'rose'];
  return ids[(index + Math.floor(rng() * ids.length)) % ids.length] ?? 'sage';
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

function moneyShort(dollars: number): string {
  if (dollars >= 1000) return `$${(dollars / 1000).toFixed(dollars % 1000 === 0 ? 0 : 1)}K`;
  return formatUsd(dollars);
}

function monthLabel(m: number): string {
  return `Month ${m}`;
}

function shortTitle(title: string): string {
  const cleaned = title.replace(/^how to /i, '').replace(/\.$/, '');
  const words = cleaned.split(/\s+/);
  return words.length > 8 ? words.slice(0, 8).join(' ') : cleaned;
}

function titleCase(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

function minimalPhrase(title: string): string {
  const cleaned = shortTitle(title).replace(/[.!?]+$/, '');
  return cleaned.length > 34 ? `${cleaned.slice(0, 31).trim()}…` : cleaned;
}

function questionFromTitle(title: string): string {
  const cleaned = shortTitle(title);
  return `${cleaned}?`.replace(/\?{2,}/, '?');
}

function listWord(categoryName: string): string {
  const c = categoryName.toLowerCase();
  if (c.includes('challenge')) return 'challenge ideas';
  if (c.includes('frugal') || c.includes('cheap')) return 'cheap wins';
  if (c.includes('emergency')) return 'fund starters';
  if (c.includes('saving')) return 'ways to save';
  return 'smart moves';
}
