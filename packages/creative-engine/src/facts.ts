import { ARTIFACT_TEMPLATE, renderArtifactSpec } from './artifact/spec';
import { roundCents } from '@budgettrellis/finance';
import { formatUsd } from '@budgettrellis/shared';
import type { CreativeSpec } from './types';

/** Structural shape of a content block with a machine-checkable calculation. */
export interface ExampleCheckBlock {
  type: string;
  check?: { kind?: string; inputs?: Record<string, number> } | null;
}

/**
 * Creative Fact Sheet + Creative Math Guard.
 *
 * The LLM (and legacy template defaults) are never the source of truth for
 * financial values. The FactSheet is derived deterministically from the
 * article's machine-checked calculator/example blocks; the Math Guard
 * validates every money figure that will appear on a Pin against it.
 *
 * amount × periods ≈ goal is verified in code with cent-level tolerance —
 * ambiguous pairings (e.g. $208.33 next to "12 months") are BLOCKED, not
 * guessed.
 */

export type Cadence = 'MONTHLY' | 'TWICE_MONTHLY' | 'BIWEEKLY' | 'WEEKLY' | 'DAILY';

/** Annual period counts for each cadence (the explicit-semantics registry). */
export const CADENCE_PERIODS: Record<Cadence, number> = {
  MONTHLY: 12,
  TWICE_MONTHLY: 24,
  BIWEEKLY: 26,
  WEEKLY: 52,
  DAILY: 365,
};

export const CADENCE_LABEL: Record<Cadence, string> = {
  MONTHLY: 'per month',
  TWICE_MONTHLY: 'twice a month',
  BIWEEKLY: 'per paycheck',
  WEEKLY: 'per week',
  DAILY: 'per day',
};

export interface FactTarget {
  cadence: Cadence;
  periods: number;
  amount: number;
  /** example-check = verified in the article; derived = computed from goal. */
  source: 'example-check' | 'derived';
}

export interface CreativeFactSheet {
  goalDollars: number;
  months: number;
  /** Rounded-cent canonical target for every cadence. */
  targets: FactTarget[];
  total: number;
  currency: 'USD';
}

export interface FactSheetInput {
  title: string;
  blocks: readonly ExampleCheckBlock[];
}

/**
 * Build the fact sheet from the article's structured savings-goal example
 * checks (the same math QA verifies). Falls back to title parsing only when
 * no structured check exists.
 */
export function buildFactSheet(input: FactSheetInput): CreativeFactSheet | null {
  const goals = new Map<number, number>(); // periods -> goalDollars
  let sawCheck = false;
  for (const b of input.blocks) {
    if (b.type !== 'example' || !b.check || b.check.kind !== 'savings-goal') continue;
    const goal = b.check.inputs?.['goalDollars'];
    const periods = b.check.inputs?.['months'];
    if (
      !Number.isFinite(goal) ||
      !Number.isFinite(periods) ||
      (goal ?? 0) <= 0 ||
      (periods ?? 0) <= 0
    )
      continue;
    sawCheck = true;
    goals.set(Math.round(periods as number), goal as number);
  }

  let goalDollars: number;
  if (sawCheck) {
    // The monthly example (12 periods) anchors the goal; any period works.
    goalDollars = goals.get(12) ?? [...goals.values()][0] ?? Number.NaN;
  } else {
    const parsed = parseGoalFromTitle(input.title);
    if (!parsed) return null;
    goalDollars = parsed.goalDollars;
    goals.set(12, goalDollars);
  }
  if (!Number.isFinite(goalDollars)) return null;
  const goal: number = goalDollars;

  const targets: FactTarget[] = (Object.keys(CADENCE_PERIODS) as Cadence[]).map((cadence) => {
    const periods = CADENCE_PERIODS[cadence]!;
    const fromCheck = goals.get(periods);
    return {
      cadence,
      periods,
      amount: fromCheck != null ? roundCents(fromCheck / periods) : roundCents(goal / periods),
      source:
        fromCheck != null || (goals.has(12) && periods === 12)
          ? ('example-check' as const)
          : ('derived' as const),
    };
  });
  // When examples exist for 26/52 periods, those anchors are verified too.
  for (const t of targets) {
    if (goals.has(t.periods)) t.source = 'example-check';
  }

  return {
    goalDollars: goal,
    months: goals.has(12) ? 12 : 12,
    targets,
    total: goal,
    currency: 'USD',
  };
}

function parseGoalFromTitle(title: string): { goalDollars: number } | null {
  const money = /\$([\d,]+(?:\.\d{2})?)/.exec(title);
  if (!money) return null;
  const goal = Number(money[1]?.replace(/,/g, ''));
  return Number.isFinite(goal) && goal > 0 ? { goalDollars: goal } : null;
}

// ---------------------------------------------------------------------------
// Creative Math Guard
// ---------------------------------------------------------------------------

export type MathGuardStatus = 'PASS' | 'REPAIRABLE' | 'BLOCKED';

export interface MathIssue {
  text: string;
  amount: number;
  reason: string;
  /** For REPAIRABLE rounding fixes: the canonical replacement amount. */
  repairTo?: number;
}

export interface MathGuardResult {
  status: MathGuardStatus;
  issues: MathIssue[];
  /** Canonical assertions found (for metadata / analytics). */
  assertions: { amount: number; cadence?: Cadence }[];
}

const MONEY_RE = /\$\s?(\d[\d,]*(?:\.\d{1,2})?)\s?([KkMm])?\b/g;
const NEAR_TOLERANCE = 0.05;
const TOTAL_TOLERANCE = 0.5; // rounding headroom for amount×periods vs total

function cadenceWordPresent(text: string, cadence: Cadence): boolean {
  const t = text.toLowerCase();
  switch (cadence) {
    case 'MONTHLY':
      return /\bmonth(ly)?\b/.test(t) && !/twice|biweekly|semi-?monthly|every other/.test(t);
    case 'TWICE_MONTHLY':
      return /twice[ -](?:a[ -])?month(?:ly)?|semi-?monthly|24 (?:transfers|deposits|periods)/.test(
        t,
      );
    case 'BIWEEKLY':
      return /biweekly|bi-weekly|paycheck|every other (week|friday)|26/.test(t);
    case 'WEEKLY':
      return /\bweek(ly)?\b/.test(t) && !/biweekly|bi-weekly|paycheck/.test(t);
    case 'DAILY':
      return /\bday|daily\b/.test(t);
  }
}

/**
 * Validate every money figure in the given creative texts against the fact
 * sheet. Deterministic — the AI never judges math. REPAIRABLE covers only
 * unambiguous same-cadence rounding fixes (13.69 -> 13.70); anything whose
 * cadence semantics are unclear is BLOCKED.
 */
export function validateCreativeMath(texts: string[], facts: CreativeFactSheet): MathGuardResult {
  const issues: MathIssue[] = [];
  const assertions: MathGuardResult['assertions'] = [];
  // Cadence framing can live in a different field than the amount (e.g.
  // "$208.33 auto-transfers" + "12 MO: $5,000") — evaluate ambiguity across
  // the WHOLE creative, not per string.
  const joined = texts.filter(Boolean).join(' | ');

  for (const raw of texts) {
    if (!raw) continue;
    const text = String(raw);
    MONEY_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = MONEY_RE.exec(text))) {
      const base = Number((m[1] ?? '').replace(/,/g, ''));
      if (!Number.isFinite(base)) continue;
      const suffix = (m[2] ?? '').toLowerCase();
      const amount = suffix === 'k' ? base * 1000 : suffix === 'm' ? base * 1_000_000 : base;
      if (amount === 0) continue; // narrative zero ("balance: $0") is not a claim
      if (Math.abs(amount - facts.total) <= NEAR_TOLERANCE) {
        assertions.push({ amount, cadence: undefined });
        continue; // the goal total itself
      }

      // Exact canonical match for some cadence?
      const exact = facts.targets.find((t) => Math.abs(t.amount - amount) <= 0.005);
      if (exact) {
        assertions.push({ amount, cadence: exact.cadence });
        // Paired multiplication must be consistent: "$192.31 × 26" fine,
        // "$208.33 × 12" is not (twice-monthly means 24 transfers a year).
        const multInline = /×\s*(\d{1,3})/.exec(text) ?? /(\d{1,3})\s*×/.exec(text);
        if (multInline) {
          const n = Number(multInline[1]);
          const product = amount * n;
          if (Math.abs(product - facts.total) > TOTAL_TOLERANCE && n !== exact.periods) {
            issues.push({
              text: text.slice(0, 90),
              amount,
              reason: `$${amount.toFixed(2)} × ${n} = $${product.toFixed(2)}, which does not reach the $${facts.total.toLocaleString()} goal (${exact.cadence.toLowerCase()} means ${exact.periods}× a year)`,
            });
            continue;
          }
        }
        // Ambiguity rule: a TWICE_MONTHLY amount presented next to
        // month/year framing WITHOUT explicit twice-monthly semantics.
        if (exact.cadence === 'TWICE_MONTHLY') {
          const explicit =
            cadenceWordPresent(joined, 'TWICE_MONTHLY') || Number(multInline?.[1]) === 24;
          if (!explicit) {
            issues.push({
              text: text.slice(0, 90),
              amount,
              reason: `$${amount.toFixed(2)} is the twice-monthly amount (${exact.periods} transfers); the text frames it as monthly/annual without saying "twice a month" — add the frequency or use $${facts.targets.find((t) => t.cadence === 'MONTHLY')!.amount.toFixed(2)}/month`,
            });
          }
          // Cross-cadence mislabel (same string): "$208.33 Per Paycheck" is
          // biweekly framing — the biweekly paycheck amount is different.
          // Saying "twice a month" elsewhere does not fix this label.
          const biweekly = facts.targets.find((t) => t.cadence === 'BIWEEKLY');
          if (/(paycheck|biweekly|bi-weekly|every other)/i.test(text) && biweekly) {
            issues.push({
              text: text.slice(0, 90),
              amount,
              reason: `$${amount.toFixed(2)} is the twice-monthly amount, but the text labels it per paycheck — per-paycheck saving is $${biweekly.amount.toFixed(2)} (26 paychecks)`,
            });
          }
        }
        continue;
      }

      // Near-canonical rounding drift (e.g. 13.69 vs 13.70)?
      const near = facts.targets.find(
        (t) => Math.abs(t.amount - amount) <= NEAR_TOLERANCE && Math.abs(t.amount - amount) > 0.005,
      );
      if (near) {
        issues.push({
          text: text.slice(0, 90),
          amount,
          reason: `$${amount.toFixed(2)} is not the canonical rounded ${near.cadence.toLowerCase()} value`,
          repairTo: near.amount,
        });
        continue;
      }

      // Multiplication/consistency pattern: "$X × N" or "N × $X".
      const mult = /×\s*(\d{1,3})/.exec(text) ?? /(\d{1,3})\s*×/.exec(text);
      if (mult) {
        const n = Number(mult[1]);
        const product = amount * n;
        if (Math.abs(product - facts.total) <= TOTAL_TOLERANCE) {
          assertions.push({ amount });
          continue; // amount × n ≈ goal: consistent
        }
        const target = facts.targets.find((t) => t.periods === n);
        if (target && Math.abs(amount - target.amount) <= 0.005) {
          assertions.push({ amount, cadence: target.cadence });
          continue;
        }
        issues.push({
          text: text.slice(0, 90),
          amount,
          reason: `$${amount.toFixed(2)} × ${n} = $${product.toFixed(2)}, which does not reach the $${facts.total.toLocaleString()} goal`,
        });
        continue;
      }

      issues.push({
        text: text.slice(0, 90),
        amount,
        reason: `$${amount.toFixed(2)} is not a canonical amount for this article ($${facts.targets.map((t) => t.amount.toFixed(2)).join(', ')}, or the $${facts.total.toLocaleString()} goal)`,
      });
    }
  }

  const blocked = issues.some((i) => i.repairTo === undefined);
  return {
    status: blocked ? 'BLOCKED' : issues.length > 0 ? 'REPAIRABLE' : 'PASS',
    issues,
    assertions,
  };
}

/** Apply deterministic rounding repairs (same cadence, canonical cents). */
export function applyMathRepairs(text: string, result: MathGuardResult): string {
  let out = text;
  for (const issue of result.issues) {
    if (issue.repairTo === undefined) continue;
    const bad = issue.amount.toFixed(2).replace(/0$/, '');
    const good = issue.repairTo.toFixed(2).replace(/0$/, '');
    out = out.replaceAll(`$${issue.amount.toFixed(2)}`, `$${issue.repairTo.toFixed(2)}`);
    out = out.replaceAll(`$${bad}`, `$${good}`);
  }
  return out;
}

/** Bind renderer-derived money to the article as well as validating literal copy. */
export function validateCreativeSpecMath(
  spec: CreativeSpec,
  facts: CreativeFactSheet | null,
): MathGuardResult {
  if (spec.templateKey === ARTIFACT_TEMPLATE) {
    try {
      const rendered = renderArtifactSpec(spec);
      // A source article may contain several independently checked examples.
      // The artifact's selected example, not the first article example, owns its arithmetic.
      const sourceFacts =
        rendered.artifact.payload.facts ??
        (rendered.artifact.version === 'article-artifact@2' ? facts : null);
      if (
        !sourceFacts &&
        rendered.artifact.version === 'article-artifact@2' &&
        rendered.texts.some((text) => /\$\s*\d/.test(text))
      )
        throw Error('UNBOUND_ARTIFACT_MONEY');
      return sourceFacts
        ? validateCreativeMath(rendered.texts, sourceFacts)
        : { status: 'PASS', issues: [], assertions: [] };
    } catch {
      return {
        status: 'BLOCKED',
        issues: [
          {
            text: 'Artifact financial source',
            amount: 0,
            reason: 'Artifact facts, copy and destination must match the checked source snapshot.',
          },
        ],
        assertions: [],
      };
    }
  }
  const result: MathGuardResult = facts
    ? validateCreativeMath(specTexts(spec), facts)
    : { status: 'PASS', issues: [], assertions: [] };
  const golden = spec.data.golden;
  if (spec.templateKey.startsWith('v4.golden.') || golden) {
    // Golden compositions derive cadence amounts from this goal. A value can
    // be canonical as a monthly payment without being the article's goal.
    if (
      !facts ||
      !golden ||
      !Number.isFinite(golden.goalDollars) ||
      golden.goalDollars <= 0 ||
      golden.goalDollars !== facts.goalDollars ||
      facts.months !== 12 ||
      facts.currency !== 'USD' ||
      Object.entries(CADENCE_PERIODS).some(
        ([cadence, periods]) =>
          !facts.targets.some(
            (t) =>
              t.cadence === cadence &&
              t.periods === periods &&
              t.amount === roundCents(golden.goalDollars / periods),
          ),
      )
    ) {
      return {
        ...result,
        status: 'BLOCKED',
        issues: [
          ...result.issues,
          {
            text: 'Golden financial source',
            amount: Number.isFinite(golden?.goalDollars) ? golden!.goalDollars : 0,
            reason: 'Rendered goal must match the current article annual USD FactSheet.',
          },
        ],
      };
    }
  }
  return result;
}

/** Collect literal user-visible text fields; derived financial inputs are checked above. */
export function specTexts(spec: CreativeSpec): string[] {
  const d = spec.data;
  return [
    spec.headline,
    spec.subtitle,
    spec.cta,
    d.badge ?? '',
    d.caption ?? '',
    d.bigValue ?? '',
    ...(d.items ?? []),
    ...(d.numbers ?? []).flatMap((n) => [n.value, n.label]),
    ...(d.rows ?? []).flat(),
    ...(d.progress ?? []).map((p) => p.label),
    ...(d.vs ? [d.vs.left, d.vs.right, d.vs.leftLabel, d.vs.rightLabel, d.vs.verdict] : []),
  ].filter((t): t is string => typeof t === 'string' && t.length > 0);
}

export function formatTarget(amount: number): string {
  return formatUsd(amount);
}
