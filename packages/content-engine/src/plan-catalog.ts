import { calculationLabelsSchema } from './calculation-labels';
import { assertContentPackage } from './content-package';
import { readReaderPromise, assessPromiseObject } from './reader-promise';
/** A brief proposes guidance and illustrative inputs, never verified external facts. */
import { z } from 'zod';
import {
  fiftyThirtyTwenty,
  emergencyFundPlan,
  fixedDailyChallenge,
  savingsGoalBreakdown,
  roundCents,
} from '@budgettrellis/finance';
import { blockSchema, type Block } from './blocks';
import { ContentPlanError, planHash } from './plan-contract';
import type { PlanContext } from './content-plan';
import { scanPropositions } from './proposition-scanner';

/**
 * Formula input contract — derived from the executable calculator registry.
 * Each formula kind requires exactly these input keys; the schema rejects
 * impossible requests BEFORE plan materialization or writer spend.
 */
export const FORMULA_INPUTS = {
  'savings-goal': {
    goalDollars: z.number().finite().positive(),
    months: z.number().int().positive(),
  },
  'fifty-thirty-twenty': { income: z.number().finite().positive() },
  'emergency-fund': {
    monthlyEssentials: z.number().finite().positive(),
    months: z.number().int().positive(),
    monthlyContribution: z.number().finite().nonnegative(),
  },
  'challenge-total': {
    days: z.number().int().positive(),
    dailyDollars: z.number().finite().positive(),
  },
  percent: { value: z.number().finite().nonnegative(), total: z.number().finite().positive() },
} as const;

/** Human-readable formula catalog for brief prompts (model selects from this). */
export const FORMULA_CATALOG = Object.entries(FORMULA_INPUTS).map(([kind, inputs]) => ({
  kind,
  requiredInputs: Object.keys(inputs),
}));

const formulaRequest = (kind: keyof typeof FORMULA_INPUTS) =>
  z
    .object({
      kind: z.literal(kind),
      purpose: z.literal('ILLUSTRATIVE_ASSUMPTION'),
      sourceSection: z.number().int().nonnegative(),
      inputs: z.object(FORMULA_INPUTS[kind]).strict(),
      labels: calculationLabelsSchema.optional(),
      cadence:
        kind === 'savings-goal'
          ? z.enum(['MONTHLY', 'BIWEEKLY', 'WEEKLY']).optional()
          : z.undefined(),
    })
    .strict();

export const calculationRequestSchema = z.discriminatedUnion('kind', [
  formulaRequest('savings-goal'),
  formulaRequest('fifty-thirty-twenty'),
  formulaRequest('emergency-fund'),
  formulaRequest('challenge-total'),
  formulaRequest('percent'),
]);
export type CalculationRequest = z.infer<typeof calculationRequestSchema>;
export const planningSelectionSchema = z
  .object({
    objectIds: z.array(z.string().length(64)).max(24),
    catalogVersion: z
      .union([z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7)])
      .optional(),
  })
  .strict();
type Entry = {
  id: string;
  name: string;
  sourceSections: number[];
  sourcePath: string;
  block: Block;
};
const requiredKeys = {
  'savings-goal': ['goalDollars', 'months'],
  'fifty-thirty-twenty': ['income'],
  'emergency-fund': ['monthlyEssentials', 'months', 'monthlyContribution'],
  'challenge-total': ['days', 'dailyDollars'],
  percent: ['value', 'total'],
};
export function materializeCalculation(raw: unknown): Block {
  const r = calculationRequestSchema.parse(raw),
    i = r.inputs as Record<string, number>;
  // Schema already enforces per-kind input keys; this is a defensive assertion.
  if (Object.keys(i).sort().join('|') !== requiredKeys[r.kind].slice().sort().join('|'))
    throw new ContentPlanError('Calculation input keys do not match the supported formula');
  if (r.cadence && r.kind !== 'savings-goal')
    throw new ContentPlanError('Cadence is unsupported for this calculation');
  let expect: Record<string, number>,
    operation:
      | {
          name: string;
          cadence: 'MONTHLY' | 'BIWEEKLY' | 'WEEKLY';
          periods: number;
          amountDollars: number;
        }
      | undefined;
  switch (r.kind) {
    case 'savings-goal': {
      const g = savingsGoalBreakdown(i.goalDollars!, i.months!);
      expect = { monthlyDollars: g.monthlyDollars };
      const cadence = r.cadence ?? 'MONTHLY';
      // DETERMINISTIC DEGRADATION: fall back to MONTHLY if cadence needs annual plan
      const effectiveCadence =
        cadence !== 'MONTHLY' && i.months !== 12 ? ('MONTHLY' as const) : cadence;
      const periods =
        effectiveCadence === 'MONTHLY' ? i.months! : effectiveCadence === 'BIWEEKLY' ? 26 : 52;
      operation = {
        name: 'Illustrative savings goal',
        cadence: effectiveCadence,
        periods,
        amountDollars: roundCents(i.goalDollars! / periods),
      };
      break;
    }
    case 'fifty-thirty-twenty': {
      const b = fiftyThirtyTwenty(i.income!);
      expect = {
        needsDollars: b.needsDollars,
        wantsDollars: b.wantsDollars,
        savingsDollars: b.savingsDollars,
      };
      break;
    }
    case 'emergency-fund': {
      const b = emergencyFundPlan(i.monthlyEssentials!, i.months!, i.monthlyContribution!);
      expect = { targetDollars: b.targetDollars, starterDollars: b.starterDollars };
      break;
    }
    case 'challenge-total': {
      const b = fixedDailyChallenge(i.days!, i.dailyDollars!);
      expect = { totalDollars: b.totalDollars };
      break;
    }
    case 'percent': {
      if (i.total! <= 0) throw new ContentPlanError('Percentage total must be positive');
      expect = { percent: roundCents((i.value! / i.total!) * 100) };
      break;
    }
  }
  const label: Record<string, string> = {
    goalDollars: 'goal',
    months: 'months',
    income: 'income',
    monthlyEssentials: 'monthly essentials',
    monthlyContribution: 'monthly contribution',
    days: 'days',
    dailyDollars: 'daily contribution',
    value: 'value',
    total: 'total',
    monthlyDollars: 'monthly contribution',
    needsDollars: 'needs',
    wantsDollars: 'wants',
    savingsDollars: 'savings',
    targetDollars: 'target',
    starterDollars: 'starter target',
    totalDollars: 'contribution total',
    percent: 'percentage',
  };
  if (r.kind === 'percent' && r.labels) Object.assign(label, r.labels);
  const inputText = Object.entries(i)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${label[k]} = ${v}`)
    .join('; ');
  const result = operation
    ? `$${i.goalDollars} ÷ ${operation.periods} = $${operation.amountDollars.toFixed(2)} ${operation.cadence === 'MONTHLY' ? 'per month' : operation.cadence === 'WEEKLY' ? 'per week' : 'per biweekly paycheck'} (rounded to cents).`
    : Object.entries(expect)
        .map(([k, v]) => `${label[k]}: ${r.kind === 'percent' ? `${v}%` : `$${v.toFixed(2)}`}`)
        .join('; ');
  return blockSchema.parse({
    type: 'example',
    title: 'Illustrative calculation',
    body: `Illustrative assumptions, not typical or recommended figures: ${inputText}.`,
    result,
    check: { kind: r.kind, inputs: i, expect, ...(operation ? { operation } : {}) },
  });
}
/** Review-only preview through the same checked compiler used by the catalog.
 * No guessed operation, model result or new numerical assumption. */
export function previewCheckedCalculations(requests: readonly unknown[]): Block[] {
  return requests.flatMap((request) => {
    const normalized = normalizeCalculationKeys(
      request as { kind: string; inputs: Record<string, unknown> },
    );
    const parsed = calculationRequestSchema.safeParse(normalized);
    return parsed.success ? [materializeCalculation(parsed.data)] : [];
  });
}

/** Deliberately bounded instruction grammar. A label alone never certifies a factual assertion. */
export function isSourceInstruction(
  text: string,
  semantics: 1 | 2 | 3 | 4 | 5 | 6 | 7 = 1,
): boolean {
  const t = text.trim().replace(/^On (?:deposit day|payday):\s*/i, '');
  const verbLed =
    /^(?:open|list|mark|group|create|use|split|set|assign|pay|schedule|move|transfer|log|review|write|subtract|repeat|track|choose|check|keep|compare|add|remove|avoid|consider|start|adjust|record|confirm|calculate|prioritize|build|decide|put|save|cover)\b/i.test(
      t,
    ) ||
    (semantics >= 2 && /^(?:swap|replace)\b/i.test(t));
  return (
    verbLed &&
    !/[\d$%€£=]|https?:|\[[^\]]+\]\(/i.test(t) &&
    !/\b(?:because|guarantee\w*|proven|studies|research|statistics|average|typical|always|never|most people|highest|best|returns?|yields?|interest|rates?|tax|laws?|insured|profits?|tends? to|will|reduces?|increases?|ensures?|causes?)\b/i.test(
      t,
    ) &&
    !/[.!?]\s+\S/.test(t) &&
    !/[;—]|--|\bso\b/i.test(t)
  );
}
/**
 * Certified semantic aliases for calculation input keys.
 *
 * Each alias is justified by the formula's semantics — a value under an
 * aliased key means exactly the same thing as the canonical key for that
 * formula. Anything NOT in this map is rejected: the system prefers
 * omitting a calculation over silently binding the wrong semantic input.
 *
 * Unit safety: aliases are per-formula. "annualIncome" is NOT an alias for
 * fifty-thirty-twenty's "income" (which means monthly). "years" is NOT an
 * alias for "months". Each alias documents why it is semantically safe.
 */
export const CERTIFIED_INPUT_ALIASES: Record<string, Record<string, string>> = {
  'savings-goal': {
    goalDollars: 'goalDollars',
    goal: 'goalDollars', // the dollar amount of the savings goal
    target: 'goalDollars', // the target amount to reach
    savingsGoal: 'goalDollars', // self-describing
    goalAmount: 'goalDollars', // self-describing
    annualExpense: 'goalDollars', // in a savings-goal formula, the annual expense IS the goal
    totalCost: 'goalDollars', // the total cost being saved for
    expenseTotal: 'goalDollars', // total of the expense being planned
    months: 'months',
    timeframe: 'months', // the timeframe in months
    duration: 'months', // duration in months
    periods: 'months', // number of contribution periods (months)
  },
  'fifty-thirty-twenty': {
    income: 'income', // monthly income (the formula's unit)
    monthlyIncome: 'income', // explicitly monthly
    salary: 'income', // salary in budgeting context = monthly income
    takeHome: 'income', // take-home pay = income after deductions
    takeHomePay: 'income', // self-describing
    // NOTE: "annualIncome" is NOT here — it's a different unit (annual vs monthly)
  },
  'emergency-fund': {
    monthlyEssentials: 'monthlyEssentials',
    essentialExpenses: 'monthlyEssentials', // essential expenses per month
    monthlyExpenses: 'monthlyEssentials', // monthly expenses = essentials in this formula
    months: 'months',
    monthlyContribution: 'monthlyContribution',
    contribution: 'monthlyContribution', // the monthly contribution amount
    monthlySaving: 'monthlyContribution', // monthly saving toward the fund
  },
  'challenge-total': {
    days: 'days',
    dailyDollars: 'dailyDollars',
    dailyAmount: 'dailyDollars', // daily dollar amount
    dailySavings: 'dailyDollars', // daily savings amount
  },
  percent: {
    value: 'value', // the numerator
    part: 'value', // the part of the whole
    numerator: 'value', // explicit numerator
    total: 'total', // the denominator
    whole: 'total', // the whole amount
    denominator: 'total', // explicit denominator
  },
};

/**
 * Resolve model-authored calculation inputs to canonical formula keys using
 * ONLY certified semantic aliases. Unknown keys cause the calculation to be
 * SKIPPED — never a silent positional binding of a semantically different
 * value.
 */
export function normalizeCalculationKeys(raw: { kind: string; inputs: Record<string, unknown> }): {
  kind: string;
  inputs: Record<string, number>;
  cadence?: string;
  sourceSection?: number;
  purpose?: string;
} | null {
  const aliases = CERTIFIED_INPUT_ALIASES[raw.kind];
  if (!aliases) return null;
  const canonical = requiredKeys[raw.kind as keyof typeof requiredKeys];
  if (!canonical) return null;

  const resolved: Record<string, number> = {};
  const unknownKeys: string[] = [];
  for (const [modelKey, value] of Object.entries(raw.inputs)) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue;
    const canonicalKey = aliases[modelKey];
    if (!canonicalKey) {
      unknownKeys.push(modelKey);
      continue;
    }
    if (canonicalKey in resolved) return null; // Two values for same canonical key
    resolved[canonicalKey] = value;
  }

  // If there are unknown keys, they're semantically unresolvable — skip
  if (unknownKeys.length > 0) return null;

  // All required keys must be present, no extras
  const resolvedKeys = Object.keys(resolved).sort();
  const expectedKeys = [...canonical].sort();
  if (
    resolvedKeys.length !== expectedKeys.length ||
    resolvedKeys.some((k, i) => k !== expectedKeys[i])
  )
    return null;

  return { ...raw, kind: raw.kind, inputs: resolved } as {
    kind: string;
    inputs: Record<string, number>;
    cadence?: string;
    sourceSection?: number;
    purpose?: string;
  };
}

/**
 * Split a multi-value calculation request into individual calculations.
 * E.g., {annualExpense1: 600, annualExpense2: 300, months: 12} becomes
 * two savings-goal requests. Returns [] if not splittable.
 */
export function splitMultiCalculation(raw: { kind: string; inputs: Record<string, unknown> }): {
  kind: string;
  inputs: Record<string, number>;
  cadence?: string;
  sourceSection?: number;
  purpose?: string;
}[] {
  const canonical = requiredKeys[raw.kind as keyof typeof requiredKeys];
  if (!canonical) return [];
  const entries = Object.entries(raw.inputs).filter(([, v]) => typeof v === 'number' && v > 0) as [
    string,
    number,
  ][];
  if (entries.length <= canonical.length) return []; // Not a multi-value case

  // Try to extract numbered keys: key1, key2, key3... or keyA, keyB...
  const numberedMatch = entries.every(([k]) => /\d+$/.test(k));
  if (!numberedMatch) return [];

  // Find which canonical key the numbered keys map to
  const baseKey = entries[0]![0]!.replace(/\d+$/, '');
  const canonicalTarget = canonical.find((k) => {
    const aliasValues = Object.entries(CERTIFIED_INPUT_ALIASES[raw.kind] ?? {})
      .filter(([, v]) => v === k)
      .map(([alias]) => alias);
    return aliasValues.some((a) => a === baseKey) || k === baseKey;
  });
  if (!canonicalTarget) return [];

  // Extract non-numbered keys as shared context (e.g., months)
  const shared: Record<string, number> = {};
  for (const [k, v] of entries) {
    if (/\d+$/.test(k)) continue;
    const canonicalKey = CERTIFIED_INPUT_ALIASES[raw.kind]?.[k];
    if (canonicalKey) shared[canonicalKey] = v;
  }

  // Check shared keys cover all non-target canonical keys
  const otherKeys = canonical.filter((k) => k !== canonicalTarget);
  if (!otherKeys.every((k) => k in shared)) return [];

  // Create individual calculations
  return entries
    .filter(([k]) => /\d+$/.test(k))
    .map(([_, value]) => ({
      ...raw,
      kind: raw.kind,
      inputs: { ...shared, [canonicalTarget]: value } as Record<string, number>,
    }));
}

/**
 * Period-structured instruction points ("Day 1: ...", "Week 2: ...") carry a
 * canonical tracker/challenge structure: a repeating period with one action.
 * A section whose points are dominated by this shape becomes ONE ordered
 * tracker list object — periods kept verbatim as the item text.
 */
export function periodLedPoints(points: readonly string[]): string[] | null {
  const matched = points.filter((p) => /^(?:day|week)\s+\d+\s*[:.]/i.test(p.trim()));
  if (matched.length < 3 || matched.length < Math.ceil(points.length * 0.6)) return null;
  const periods = matched.map((p) => Number(p.trim().match(/\d+/)![0]));
  if (new Set(periods).size !== matched.length) return null;
  return matched.sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
}

/**
 * DECISION evidence: brief points stating explicit condition→choice rules.
 * Requires at least two mutually exclusive source-stated branches; the
 * canonical table preserves each condition and its chosen outcome verbatim.
 * Rhetorical questions, single-branch advice and inferred branches never match.
 */
export function decisionRows(
  points: readonly string[],
): { question: string; rows: [string, string][] } | null {
  const branch = /^If\s+(.{6,110}?)\s*,?\s*(?:then\s+)?choose\s+(.{2,40}?)\.?$/i;
  const when = /^When\s+(.{6,110}?)\s*,?\s+(?:choose|do|go with|pick)\s+(.{2,40}?)\.?$/i;
  // Prose form: "When <condition>, <outcome>." — the outcome is the verbatim
  // tail after the comma (no invention; both fragments come from source).
  const whenProse = /^(?:When|If)\s+(.{6,110}?),\s+([a-z][^,]{2,44})\.?$/i;
  const rows: [string, string][] = [];
  for (const point of points) {
    const m = branch.exec(point.trim()) ?? when.exec(point.trim()) ?? whenProse.exec(point.trim());
    if (m) rows.push([m[1]!.trim(), m[2]!.trim()]);
  }
  if (rows.length < 2) return null;
  const outcomes = new Set(rows.map((r) => r[1]!.toLowerCase()));
  if (outcomes.size !== 2) return null;
  return { question: '', rows };
}

/**
 * COMPARISON evidence: brief points naming two alternatives and contrasting
 * them on a shared source-stated dimension ("X vs Y:" / "Compared to Y, X ...").
 * Two co-occurring nouns never match; the dimension must be explicit.
 */
export function comparisonAlternatives(
  points: readonly string[],
  caseInsensitive = false,
): { left: string; right: string; rows: [string, string, string][] } | null {
  const pattern = /^([A-Z][\w\s'-]{2,24}?)\s+vs\.?\s+([A-Z][\w\s'-]{2,24}?):\s*(.{8,140})$/;
  const vs = new RegExp(pattern.source, caseInsensitive ? 'i' : '').exec(points[0]?.trim() ?? '');
  if (!vs) return null;
  const left = vs[1]!.trim(),
    right = vs[2]!.trim(),
    head = vs[3]!.trim();
  if (left.toLowerCase() === right.toLowerCase()) return null;
  // The stated difference must carry substance: a contrast marker or enough
  // words to describe one. "Both matter" / co-occurring nouns never match.
  const words = head.split(/\s+/).filter(Boolean);
  const contrasts =
    /\b(?:more|less|faster|slower|higher|lower|easier|harder|better|worse|while|whereas|but|only|instead|unlike|than)\b/i;
  if (!(contrasts.test(head) || words.length >= 6)) return null;
  // The difference must bind to BOTH sides: split the statement into a
  // left-side value and a right-side value at an explicit separator.
  const parts = head.split(/;\s*|,\s+while\s+|\s+whereas\s+/i).map((x) => x.trim());
  if (parts.length !== 2 || parts.some((x) => x.length < 6)) return null;
  return { left, right, rows: [['The difference', parts[0]!, parts[1]!]] };
}

/**
 * A table-template instruction ("Provide a table template with columns for
 * day, urge, trigger, amount") specifies a copyable reader worksheet. The
 * columns are the canonical fields; the object renders as a bound table.
 */
export function tableTemplateColumns(point: string, requireComplete = false): string[] | null {
  const match =
    /^(?:provide|include|add|create)\s+(?:a\s+)?(?:simple\s+|copyable\s+|tracking\s+|printable\s+)*(?:table|worksheet)(?:\s+template)?\s+with\s+columns\s+for:?\s+(.+?)[.;]?$/i.exec(
      point.trim(),
    );
  if (!match) return null;
  const supplied = match[1]!.split(/,\s*(?:and\s+)?|\s+and\s+/i);
  if (requireComplete && supplied.some((c) => c.length < 2 || c.length > 28)) return null;
  const columns = supplied.filter((c) => c.length >= 2 && c.length <= 28);
  if (columns.length < 2 || columns.length > 5) return null;
  return columns;
}

/** Catalog semantics version: 2 adds period-led tracker sections and
 * table-template worksheets. Plans sealed before v2 verify under v1 so their
 * certified source content never changes retroactively. Version 4 corrects
 * the worksheet header/row shape for new plans; versions 1–3 stay immutable. */
export type CatalogSemantics = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** v5: materialize the explicitly planned reader object from complete source
 * sections. No truncation, new members, inferred conditions or free-form math.
 * Old versions rebuild with their original rules. */
export function readerUtilityBlock(context: PlanContext, sections: number[]): Block | null {
  const promise = context.readerPromise;
  if (!promise || ['AMBIGUOUS', 'ARTIFACT_OPTIONAL', 'CALCULATION'].includes(promise.kind))
    return null;
  const source = sections.map((i) => context.brief.outline[i]);
  if (!source.length || source.some((s) => !s)) return null;
  const points = source.flatMap((s) => s!.points),
    heading = source[0]!.heading;
  if (
    !points.length ||
    points.length > 128 ||
    points.some(
      (p) =>
        p.length > 600 ||
        /\b(?:article promise|writer|outline|introductory framing)\b/i.test(p) ||
        scanPropositions(p).some((x) => x.confidence === 'hard') ||
        /\b(?:studies|research|statistics|most people|guaranteed?|proven returns?)\b/i.test(p),
    )
  )
    return null;
  if (promise.kind === 'WORKSHEET') {
    if (points.length !== 1) return null;
    const columns = tableTemplateColumns(points[0]!, true);
    return columns
      ? {
          type: 'table',
          columns: ['Field', 'Your entry'],
          rows: columns.map((c) => [c.replace(/^\w/, (m) => m.toUpperCase()), '']),
        }
      : null;
  }
  if (promise.kind === 'DECISION_RULE') {
    const rows = points.map((p) =>
      /^If\s+(.+?),\s+(?:then\s+)?(?:choose\s+)(.+?)\.?$/i.exec(p.trim()),
    );
    if (rows.every(Boolean))
      return {
        type: 'table',
        columns: ['If', 'Choose'],
        rows: rows.map((m) => [m![1]!, m![2]!]),
        caption: heading,
      };
    if (points.every((p) => /^.{6,}\?\s+If yes,\s+\S/.test(p)))
      return { type: 'list', ordered: false, items: points };
    return null;
  }
  if (promise.kind === 'COMPARISON') {
    const comparison = comparisonAlternatives(points, true);
    if (!comparison) return null;
    const dimensions = points
      .slice(1)
      .map((point) => /^([^:;]{2,50}):\s*([^;]{6,140});\s*([^;]{6,140})$/.exec(point.trim()));
    if (dimensions.some((m) => !m) || dimensions.length > 12) return null;
    return {
      type: 'table',
      columns: ['Dimension', comparison.left, comparison.right],
      rows: [
        ...comparison.rows,
        ...dimensions.map((m) => [m![1]!.trim(), m![2]!.trim(), m![3]!.trim()]),
      ],
      caption: `${comparison.left} vs ${comparison.right}`,
    };
  }
  if (
    points.some((p) =>
      /^(?:suggest|explain|discuss|describe|provide|include a|create a list)\b/i.test(p.trim()),
    )
  )
    return null;
  return {
    type: 'list',
    ordered: ['CHECKLIST', 'STEP_PROCESS', 'TRACKER', 'SCHEDULE', 'CHALLENGE'].includes(
      promise.kind,
    ),
    items: points,
  };
}

export function buildPlanningCatalog(context: PlanContext, semantics: CatalogSemantics = 2) {
  assertContentPackage(context.brief, context.readerPromise);
  let capacityBrief: unknown = context.brief;
  if (context.brief.contentPackage?.narrativeComposition === 'evidence-first@1') {
    const { evidencePacket, factLedger, semanticClaims, ...canonicalPackage } =
      context.brief.contentPackage;
    // The verified research body and its reviewed bindings have their own
    // finite storage budget. They are retained in the exact brief seal, but
    // are not canonical utility copy or paid-selector planning context.
    if (JSON.stringify({ evidencePacket, factLedger, semanticClaims }).length > 512000)
      throw new ContentPlanError('Evidence metadata exceeds bounded storage capacity');
    capacityBrief = {
      ...context.brief,
      contentPackage: {
        ...canonicalPackage,
        evidenceIdentities: {
          packetId: evidencePacket!.id,
          ledgerId: factLedger!.id,
          graphId: semanticClaims!.id,
        },
      },
    };
  }
  if (JSON.stringify(capacityBrief).length > 24000 || context.brief.outline.length > 20)
    throw new ContentPlanError('Brief exceeds bounded plan context');
  const entries: Entry[] = [],
    excluded: { path: string; reason: string }[] = [];
  const add = (entry: Omit<Entry, 'id'>) =>
    entries.push({ ...entry, id: planHash({ brief: planHash(context.brief), ...entry }) });
  const centralSections = new Set<number>();
  if ((semantics === 5 || semantics === 6 || semantics === 7) && context.readerPromise) {
    const promise = readReaderPromise(context.readerPromise),
      planned = context.brief.utilityPlan;
    if (
      planned &&
      (planned.promiseId !== promise.id ||
        new Set(planned.sourceSections).size !== planned.sourceSections.length ||
        planned.sourceSections.some((i) => !context.brief.outline[i]))
    )
      throw new ContentPlanError('Changed reader utility source plan');
    const groups = planned ? [planned.sourceSections] : context.brief.outline.map((_, i) => [i]);
    for (const sections of groups) {
      const explicit = semantics >= 6 ? context.brief.contentPackage?.centralSource : undefined;
      const block = explicit
        ? blockSchema.parse(explicit.block)
        : readerUtilityBlock(context, sections);
      if (explicit) {
        const texts =
          explicit.block.type === 'list'
            ? explicit.block.items
            : [...explicit.block.columns, ...explicit.block.rows.flat()];
        if (
          texts.some(
            (t) =>
              scanPropositions(t).some((p) => p.confidence === 'hard') ||
              /\b(?:studies|research|statistics|most people|guaranteed?|proven returns?)\b/i.test(
                t,
              ),
          )
        )
          throw new ContentPlanError(
            'Explicit central source contains an unsupported quantitative or empirical assertion.',
          );
      }
      if (!block) continue;
      const assessment = assessPromiseObject(
        promise,
        { id: 'catalog', block },
        sections.map((i) => context.brief.outline[i]!.heading),
        context.brief.contentPackage?.narrativeOutput,
        context.brief.contentPackage?.decisionMap,
      );
      if (assessment.state !== 'FULFILLED') {
        excluded.push({
          path: 'readerUtility.' + sections.join('.'),
          reason: assessment.reasons.join('; '),
        });
        continue;
      }
      add({
        name: `Canonical ${promise.kind}: ${context.brief.outline[sections[0]!]!.heading}`,
        sourceSections: sections,
        sourcePath: explicit
          ? 'contentPackage.centralSource.block'
          : 'readerUtility.' + sections.join('.'),
        block,
      });
      sections.forEach((i) => centralSections.add(i));
    }
  }
  if (semantics === 7) {
    for (const [index, source] of (
      context.brief.contentPackage?.secondarySources ?? []
    ).entries()) {
      const block = blockSchema.parse(source.block);
      const texts =
        block.type === 'list'
          ? block.items
          : block.type === 'table'
            ? [...block.columns, ...block.rows.flat()]
            : [];
      if (
        texts.some(
          (t) =>
            scanPropositions(t).some((p) => p.confidence === 'hard') ||
            /\b(?:writer|outline|introductory framing|studies|research|statistics|most people|guaranteed?|proven returns?)\b/i.test(
              t,
            ),
        )
      )
        throw new ContentPlanError(
          'Secondary source contains unsupported assertion or writer instructions.',
        );
      add({
        name: `Secondary reader utility: ${context.brief.outline[source.sectionIndex]!.heading}`,
        sourceSections: [source.sectionIndex],
        sourcePath: `contentPackage.secondarySources.${index}.block`,
        block,
      });
    }
  }
  context.brief.outline.forEach((s, section) => {
    // Package outline points are explanation instructions, never canonical
    // members. Explicit sources and checked calculationRequests own utilities.
    if (semantics === 7 && context.brief.contentPackage) return;

    if (centralSections.has(section)) return;
    if (semantics === 3 && context.brief.retainedSources?.some((r) => r.sectionIndex === section))
      return;
    // Period-structured sections (day-by-day / week-by-week plans) are a
    // canonical tracker object even though "Day 1:" is not verb-led.
    const tracker = semantics >= 2 ? periodLedPoints(s.points) : null;
    if (tracker) {
      add({
        name: `Day-by-day plan ${section + 1}`,
        sourceSections: [section],
        sourcePath: `outline.${section}.points`,
        block: { type: 'list', ordered: true, items: tracker },
      });
      return;
    }
    // Decision-shaped sections (semantics 2): explicit if/when → choose rules
    // become a canonical condition→choice table the planner can seal.
    if (semantics >= 2) {
      const decision = decisionRows(s.points);
      if (decision) {
        const question =
          s.heading
            .replace(/^[\s\d.]+/, '')
            .replace(/[?:.]$/, '')
            .trim() || 'Which option applies?';
        add({
          name: `Decision rules ${section + 1}`,
          sourceSections: [section],
          sourcePath: `outline.${section}.points`,
          block: {
            type: 'table',
            columns: ['If', 'Choose'],
            rows: decision.rows.map((r) => [r[0], r[1]]),
            caption: question,
          },
        });
        return;
      }
      const comparison = comparisonAlternatives(s.points);
      if (comparison) {
        add({
          name: `Comparison ${section + 1}`,
          sourceSections: [section],
          sourcePath: `outline.${section}.points`,
          block: {
            type: 'table',
            columns: ['Dimension', comparison.left, comparison.right],
            rows: comparison.rows,
            caption: `${comparison.left} vs ${comparison.right}`,
          },
        });
        return;
      }
    }
    // A copyable table template is a worksheet-shaped object: columns are
    // canonical fields the reader fills in.
    for (const point of semantics >= 2 ? s.points : []) {
      const columns = tableTemplateColumns(point);
      if (columns) {
        add({
          name: `Tracking table ${section + 1}`,
          sourceSections: [section],
          sourcePath: `outline.${section}.points`,
          block: {
            type: 'table',
            columns:
              semantics >= 4
                ? ['Field', 'Your entry']
                : ['Field', ...columns.map((c) => c.replace(/^\w/, (m) => m.toUpperCase()))],
            rows: columns.map((c) => [c.replace(/^\w/, (m) => m.toUpperCase()), '']),
          },
        });
        break;
      }
    }
    const items = s.points.filter((point, index) => {
      if (isSourceInstruction(point, semantics)) return true;
      excluded.push({
        path: `outline.${section}.points.${index}`,
        reason: 'Not a certified instruction or structured calculation request',
      });
      return false;
    });
    if (items.length)
      add({
        name: `Suggested steps ${section + 1}`,
        sourceSections: [section],
        sourcePath: `outline.${section}.points`,
        block: { type: 'list', ordered: true, items },
      });
  });
  if (semantics === 3) {
    const sources = context.brief.retainedSources ?? [];
    if (!sources.length || sources.length > 8)
      throw new ContentPlanError('Missing or excessive retained sources');
    const seen = new Set<number>();
    for (const r of sources) {
      const block = blockSchema.parse(r.block);
      if (
        r.articleId !== context.articleId ||
        !Number.isInteger(r.blockIndex) ||
        r.blockIndex < 0 ||
        seen.has(r.blockIndex) ||
        block.type !== 'list' ||
        block.sourceObjectId ||
        block.items.length < 2 ||
        block.items.length > 12 ||
        /[\d$%€£]|https?:/.test(block.items.join(' ')) ||
        block.items.some((s) => scanPropositions(s).some((p) => p.confidence === 'hard')) ||
        planHash(block) !== r.blockHash ||
        JSON.stringify(context.brief.outline[r.sectionIndex]?.points) !==
          JSON.stringify(block.items)
      )
        throw new ContentPlanError('Invalid retained source provenance');
      seen.add(r.blockIndex);
      add({
        name: `Retained source block ${r.blockIndex}`,
        sourceSections: [r.sectionIndex],
        sourcePath: `retainedSources.${r.blockIndex}`,
        block,
      });
    }
  }
  const requests = context.brief.calculationRequests ?? [];
  if (requests.length > 8) throw new ContentPlanError('Too many calculation requests');
  requests.forEach((raw, index) => {
    // Normalize model-authored keys to canonical formula keys BEFORE strict
    // validation. Unresolvable requests are skipped, not errors. Multi-value
    // requests (annualExpense1, annualExpense2...) are split into individual
    // calculations. The model signals intent; code owns the exact schema.
    const normalized = normalizeCalculationKeys(
      raw as { kind: string; inputs: Record<string, unknown> },
    );
    if (normalized) {
      const parsed = calculationRequestSchema.safeParse(normalized);
      if (parsed.success && context.brief.outline[parsed.data.sourceSection]) {
        add({
          name: `Illustrative calculation ${index + 1}`,
          sourceSections: [parsed.data.sourceSection],
          sourcePath: `calculationRequests.${index}`,
          block: materializeCalculation(parsed.data),
        });
        return;
      }
    }
    // Try multi-value splitting: {annualExpense1: 600, annualExpense2: 300, months: 12}
    const split = splitMultiCalculation(raw as { kind: string; inputs: Record<string, unknown> });
    if (split.length > 0) {
      let added = 0;
      for (const calc of split) {
        const parsed = calculationRequestSchema.safeParse(calc);
        if (parsed.success && context.brief.outline[parsed.data.sourceSection]) {
          add({
            name: `Illustrative calculation ${index + 1}.${added + 1}`,
            sourceSections: [parsed.data.sourceSection],
            sourcePath: `calculationRequests.${index}`,
            block: materializeCalculation(parsed.data),
          });
          added++;
        }
      }
      if (added > 0) return;
    }
    // Both single and multi resolution failed — skip, don't error
    excluded.push({
      path: `calculationRequests.${index}`,
      reason: 'Calculation inputs could not be resolved to canonical formula keys',
    });
  });
  (context.brief.claims ?? []).forEach((_, i) =>
    excluded.push({
      path: `claims.${i}`,
      reason: 'Brief claim labels are not evidence; not admitted to the plan',
    }),
  );
  return { entries, excluded };
}
