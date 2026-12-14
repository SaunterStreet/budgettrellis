import { classifyQuantitativeLanguage } from './proposition-scanner';
/** Bounded quantitative language: code owns relations, units, rounding and provenance. */
import type { ContentPlan } from './content-plan';
import type { Block } from './blocks';
import { planHash } from './plan-contract';
import { verifyArticleCalculation } from './qa';
import { sourceOperationCheck } from './source-operations';

export type QuantitativeFact = { id: string; sourceObjectId: string; text: string };
const money = (n: number) => '$' + n.toFixed(2);
const roundedPercent = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
/** No arbitrary pairing of numbers. Only the relation already specified by a checked formula. */
export function allowedQuantitativeFacts(plan: ContentPlan): QuantitativeFact[] {
  const facts: QuantitativeFact[] = [];
  const add = (sourceObjectId: string, text: string) =>
    facts.push({
      id: planHash({ contract: 'quantitative-fact@1', planId: plan.id, sourceObjectId, text }),
      sourceObjectId,
      text,
    });
  for (const o of plan.objects) {
    const b = o.block;
    if (b.type !== 'example' || !b.check) continue;
    if (!verifyArticleCalculation(b.check as never, [])) continue;
    const { inputs: i, expect: e, kind } = b.check;
    const operation = sourceOperationCheck(b);
    if (operation.error) continue;
    if (operation.operation) {
      const op = operation.operation;
      const cadence = { MONTHLY: 'month', BIWEEKLY: 'biweekly paycheck', WEEKLY: 'week' }[
        op.cadence
      ];
      add(
        o.id,
        `In this illustrative plan, ${money(op.operands.goalDollars)} divided across ${op.operands.periods} contributions is ${money(op.result)} per ${cadence}, rounded to cents.`,
      );
      add(
        o.id,
        `For this illustrative goal of ${money(op.operands.goalDollars)}, each of the ${op.operands.periods} contributions is ${money(op.result)} per ${cadence}, rounded to cents.`,
      );
      add(
        o.id,
        `In this illustrative plan, the contribution is approximately $${Math.round(op.result)} per ${cadence}, rounded to the nearest dollar; the cents-level amount is ${money(op.result)}.`,
      );
      // Ratio uses the exact goal/periods relation, not the rounded currency result.
      if (op.operands.periods > 0)
        add(
          o.id,
          `In this illustrative plan, each contribution represents approximately ${roundedPercent(100 / op.operands.periods)}% of the goal before currency rounding.`,
        );
      // Compound presentation: the rounded-dollar sentence and the ratio
      // sentence restated in ONE paragraph (the writer's natural form).
      // Deterministic: both clauses are code-owned templates of the same
      // verified calculation.
      if (op.operands.periods > 0)
        add(
          o.id,
          `In this illustrative plan, the contribution is approximately $${Math.round(op.result)} per ${cadence}, rounded to the nearest dollar; the cents-level amount is ${money(op.result)}. In this illustrative plan, each contribution represents approximately ${roundedPercent(100 / op.operands.periods)}% of the goal before currency rounding.`,
        );
    } else if (kind === 'percent' && i.total! > 0) {
      const p = roundedPercent((i.value! / i.total!) * 100);
      add(
        o.id,
        `In this illustrative calculation, ${i.value} divided by ${i.total} is approximately ${p}%, rounded to two decimal places.`,
      );
      add(
        o.id,
        `In this illustrative calculation, the ratio ${i.value}:${i.total} represents approximately ${p}%, rounded to two decimal places.`,
      );
      const ratio = i.value! / i.total!;
      const alias =
        ratio === 0.5
          ? 'half of'
          : ratio === 2
            ? 'double'
            : ratio === 1 / 3
              ? 'one-third of'
              : undefined;
      if (alias) add(o.id, `In this illustrative calculation, ${i.value} is ${alias} ${i.total}.`);
    } else if (kind === 'fifty-thirty-twenty') {
      for (const [label, key, percent] of [
        ['needs', 'needsDollars', 50],
        ['wants', 'wantsDollars', 30],
        ['savings', 'savingsDollars', 20],
      ] as const)
        add(
          o.id,
          `In this illustrative allocation, ${percent}% of ${money(i.income!)} is ${money(e[key]!)} for ${label}, rounded to cents.`,
        );
    } else if (kind === 'emergency-fund') {
      add(
        o.id,
        `In this illustrative calculation, ${money(i.monthlyEssentials!)} in monthly essentials multiplied by ${i.months} months gives a target of ${money(e.targetDollars!)}.`,
      );
    } else if (kind === 'challenge-total') {
      add(
        o.id,
        `In this illustrative calculation, ${money(i.dailyDollars!)} per day for ${i.days} days totals ${money(e.totalDollars!)}.`,
      );
    }
  }
  return facts;
}

/** Conservative recognizer, not a general semantic truth classifier. Unsupported forms fail closed.
 * Source blocks bypass this only after their complete immutable binding has been verified.
 * Free narration avoids quantities; even a true relation must use a code-owned fact reference.
 */
export function unboundQuantity(
  text: string,
  referenceTitles: readonly string[] = [],
): string | undefined {
  const classification = classifyQuantitativeLanguage(text, referenceTitles);
  return classification.kind === 'quantitative' ? classification.token : undefined;
}
export function quantitativeBindingIssue(plan: ContentPlan, block: Block): string | undefined {
  if (block.type !== 'paragraph' || !block.quantitativeFactId) return;
  const fact = allowedQuantitativeFacts(plan).find((f) => f.id === block.quantitativeFactId);
  if (!fact || block.sourceObjectId || block.text !== fact.text)
    return 'Changed or unknown quantitative fact binding';
}

/* ---------------------------------------------------------------------------
 * Quantitative ownership: ONE authoritative whole-block classifier.
 *
 * The scanner is the FALLBACK for unowned prose, never the primary validator
 * for canonical structured content. A paragraph that states goal, periods,
 * result, ratio and derived percentage of ONE verified calculation is a
 * compound representation of that object and must be proved as a whole —
 * not rediscovered as four independent unbound tokens.
 * ------------------------------------------------------------------------ */

export type QuantitativeOwnership =
  | { kind: 'NOT_QUANTITATIVE' }
  | { kind: 'NAVIGATIONAL_ONLY' }
  | { kind: 'CANONICAL_COMPOUND'; sourceObjectIds: string[] }
  | { kind: 'UNBOUND_QUANTITATIVE_PROPOSITION'; token: string }
  | { kind: 'CANONICAL_CALCULATION_CONFLICT'; token: string; expected: string };

interface CanonicalView {
  objectId: string;
  kind: string;
  values: number[];
  /** Dollar-denominated values — the only values a `$`-prefixed token may bind. */
  moneyValues: number[];
  results: number[];
  /** Explicit percent expects (e.g. percent-kind objects). */
  percents: number[];
  months?: number;
  derivedPercent?: number;
  /** Canonical cadence unit ('month' | 'week' | 'day' | 'year' | 'paycheck'). */
  cadence?: string;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Dimensionless (non-dollar) input/expect keys: counts, ratios, percents. */
const DIMENSIONLESS_KEY = /months?|days?|periods?|count|value|total|percent|share/i;
const CADENCE_UNIT: Record<string, string> = {
  MONTHLY: 'month',
  WEEKLY: 'week',
  DAILY: 'day',
  YEARLY: 'year',
  ANNUALLY: 'year',
  BIWEEKLY: 'paycheck',
  QUARTERLY: 'quarter',
};

function canonicalViews(plan: ContentPlan): CanonicalView[] {
  const views: CanonicalView[] = [];
  for (const o of plan.objects) {
    const b = o.block as {
      type?: string;
      check?: {
        kind?: string;
        inputs?: Record<string, number>;
        expect?: Record<string, number>;
        operation?: { cadence?: string };
      };
    };
    if (b.type !== 'example' || !b.check) continue;
    if (!verifyArticleCalculation(b.check as never, [])) continue;
    const inputs = Object.values((b.check.inputs ?? {}) as Record<string, number>).filter((n) =>
      Number.isFinite(n),
    );
    const expects = Object.values((b.check.expect ?? {}) as Record<string, number>).filter((n) =>
      Number.isFinite(n),
    );
    const entries = [
      ...Object.entries((b.check.inputs ?? {}) as Record<string, number>),
      ...Object.entries((b.check.expect ?? {}) as Record<string, number>),
    ];
    const moneyValues = entries
      .filter(
        ([key, n]) => Number.isFinite(n) && (/Dollars$/i.test(key) || !DIMENSIONLESS_KEY.test(key)),
      )
      .map(([, n]) => n);
    const percents = entries
      .filter(([key, n]) => Number.isFinite(n) && /percent/i.test(key))
      .map(([, n]) => n);
    const months =
      (b.check.inputs ?? ({} as Record<string, number>))['months'] ??
      (b.check.inputs ?? ({} as Record<string, number>))['days'];
    const expect = (b.check.expect ?? {}) as Record<string, number>;
    const result = expect['monthlyDollars'] ?? expect['totalDollars'] ?? expect['targetDollars'];
    views.push({
      objectId: o.id,
      kind: b.check.kind ?? '',
      values: [...inputs, ...expects],
      moneyValues,
      results: Number.isFinite(result) ? [result as number] : [],
      percents,
      months: Number.isFinite(months) ? (months as number) : undefined,
      derivedPercent:
        Number.isFinite(months) && (months as number) > 0
          ? round2(100 / (months as number))
          : undefined,
      cadence: b.check.operation?.cadence ? CADENCE_UNIT[b.check.operation.cadence] : undefined,
    });
  }
  return views;
}

/** Navigational metadata — another article's title referenced in prose — is
 * not a quantitative claim of THIS article. Two deterministic rules: strip
 * exact/near title renditions (case-insensitive, punctuation-collapsed), and
 * blank numeric tokens in sentences that introduce another article
 * ("our guide on ...", "check out our article on ..."). Current-article
 * advice ("Build a $1,000 emergency fund" with no introducer) remains prose. */
const NAV_INTRODUCER =
  /\b(?:our|the)\s+(?:article|guide|list|post|piece)\b|\bcheck\s+out\s+(?:our|the)\b|\bread\s+(?:our|the)\b/i;
const decolumnate = (t: string) => t.replace(/(\d),(?=\d{3}\b)/g, '$1');
function stripNavigationalTitles(text: string, titles: readonly string[]): string {
  let out = decolumnate(text);
  for (const title of titles) {
    const normalized = decolumnate(title)
      .toLowerCase()
      .replace(/[^a-z0-9$%.]+/g, ' ')
      .trim();
    if (normalized.length < 12) continue;
    const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
    const pattern = normalized
      .split(' ')
      .map((w) => escape(w.replace(/[^a-z0-9$%]/g, '')))
      .filter(Boolean)
      .join(String.raw`\s+`);
    if (!pattern) continue;
    out = out.replace(new RegExp(pattern, 'gi'), ' ');
  }
  return out;
}

const NUMERIC_TOKEN = /\$?\d[\d,]*(?:\.\d+)?/g;

/** Classify one block's text against the plan's verified calculations. */
export function classifyQuantitativeOwnership(
  plan: ContentPlan,
  text: string,
  options: { navigationalTitles?: readonly string[] } = {},
): QuantitativeOwnership {
  let scoped = options.navigationalTitles?.length
    ? stripNavigationalTitles(text, options.navigationalTitles)
    : text;
  scoped = scoped
    .split(/(?<=[.!?])\s+/)
    .map((sentence) =>
      NAV_INTRODUCER.test(sentence) ? sentence.replace(NUMERIC_TOKEN, ' ') : sentence,
    )
    .join(' ');
  const tokens = scoped.match(NUMERIC_TOKEN) ?? [];
  if (tokens.length === 0)
    return (text.match(NUMERIC_TOKEN) ?? []).length > 0
      ? { kind: 'NAVIGATIONAL_ONLY' }
      : { kind: 'NOT_QUANTITATIVE' };
  const views = canonicalViews(plan);
  if (views.length === 0) return { kind: 'UNBOUND_QUANTITATIVE_PROPOSITION', token: tokens[0]! };
  const approxNear = (token: string) =>
    /about|approximately|roughly|~|around/i.test(
      scoped.slice(Math.max(0, scoped.indexOf(token) - 24), scoped.indexOf(token)),
    );
  /** Prose cadence unit stated near a token, if any ('month' | 'week' | ...). */
  const CADENCE_WORD: Record<string, string> = {
    monthly: 'month',
    weekly: 'week',
    daily: 'day',
    yearly: 'year',
    annually: 'year',
    biweekly: 'paycheck',
    quarterly: 'quarter',
  };
  const proseCadenceNear = (token: string): string | undefined => {
    const at = scoped.indexOf(token);
    const window = `${scoped.slice(Math.max(0, at - 30), at)} ${scoped.slice(at + token.length, at + token.length + 24)}`;
    const m = window.match(
      /\b(?:per|each|every)\s+(month|week|day|year|paycheck|quarter)s?\b|\b(monthly|weekly|daily|yearly|annually|biweekly|quarterly)\b/i,
    );
    if (!m) return undefined;
    const word = (m[1] ?? m[2])!.toLowerCase();
    return CADENCE_WORD[word] ?? word;
  };
  const inResultPosition = (token: string) => {
    const at = scoped.indexOf(token);
    const before = scoped.slice(Math.max(0, at - 40), at);
    return /\b(?:is|are|equals?|totals?|works? out to|comes? to)\s*=?\s*$|=\s*$/i.test(before);
  };
  const involved = new Set<string>();
  for (const raw of tokens) {
    const value = Number(raw.replace(/[$,]/g, '').replace(/\.$/, ''));
    if (!Number.isFinite(value)) return { kind: 'UNBOUND_QUANTITATIVE_PROPOSITION', token: raw };
    const isMoney = raw.startsWith('$');
    const isPercent =
      new RegExp(String.raw`${raw.replace(/\$/g, String.raw`\$`)}\s*%`).test(scoped) ||
      /%\s*$/.test(raw);
    const ownsValue = (v: CanonicalView) =>
      isMoney
        ? v.moneyValues.includes(value) || v.results.some((r) => Math.abs(r - value) < 0.005)
        : v.values.includes(value);

    // Resolve the owning view, and whether the token is stated AS a result.
    let view: CanonicalView | undefined;
    let resultLike: boolean;
    if (isPercent) {
      view = views.find(
        (v) =>
          (Number.isFinite(v.derivedPercent) && Math.abs(v.derivedPercent! - value) < 0.005) ||
          v.percents.some((p) => Math.abs(p - value) < 0.005),
      );
      resultLike = true;
    } else {
      view = views.find((v) => ownsValue(v) || v.results.some((r) => Math.abs(r - value) < 0.005));
      resultLike = view != null && view.results.some((r) => Math.abs(r - value) < 0.005);
      if (!view) {
        // Certified whole-dollar rounding of a result: owned when the prose
        // says "about"/"approximately", a conflict when asserted as exact.
        view = views.find((v) =>
          v.results.some((r) => Math.round(r) === value && Math.abs(r - value) > 0.005),
        );
        resultLike = true;
        if (view && !approxNear(raw))
          return {
            kind: 'CANONICAL_CALCULATION_CONFLICT',
            token: raw,
            expected: String(view.results.find((r) => Math.round(r) === value)),
          };
      }
    }

    if (view) {
      const statedCadence = proseCadenceNear(raw);
      // Same figure, wrong cadence: "$416.67 per week" against a monthly
      // calculation is a conflict, never ownership.
      if (resultLike && statedCadence && view.cadence && statedCadence !== view.cadence)
        return {
          kind: 'CANONICAL_CALCULATION_CONFLICT',
          token: raw,
          expected: `${view.results[0]} per ${view.cadence}`,
        };
      // An OPERAND stated in result position with the calculation's cadence
      // is the classic "$5,000 per month" laundering of a 12-month goal — a
      // conflict against the real result, never ownership. Without a stated
      // cadence it is a legitimate operand reference ("total ... come to
      // $2,220").
      if (
        !resultLike &&
        isMoney &&
        inResultPosition(raw) &&
        view.results.length > 0 &&
        statedCadence != null &&
        view.cadence != null &&
        statedCadence === view.cadence
      )
        return {
          kind: 'CANONICAL_CALCULATION_CONFLICT',
          token: raw,
          expected: view.cadence
            ? `${view.results[0]} per ${view.cadence}`
            : String(view.results[0]),
        };
      involved.add(view.objectId);
      continue;
    }

    // Result-position conflict: an unowned amount asserted as the RESULT of a
    // sentence whose other quantities are owned by one verified calculation
    // is a tampered canonical result — not a free-standing invention.
    if (inResultPosition(raw)) {
      const clash = views.find(
        (v) =>
          v.results.length > 0 &&
          tokens.some((other) => {
            if (other === raw) return false;
            const ov = Number(other.replace(/[$,]/g, '').replace(/\.$/, ''));
            return v.values.includes(ov) || v.results.some((r) => Math.abs(r - ov) < 0.005);
          }),
      );
      if (clash)
        return {
          kind: 'CANONICAL_CALCULATION_CONFLICT',
          token: raw,
          expected: String(clash.results[0]),
        };
    }
    return { kind: 'UNBOUND_QUANTITATIVE_PROPOSITION', token: raw };
  }
  return { kind: 'CANONICAL_COMPOUND', sourceObjectIds: [...involved] };
}

/* ---------------------------------------------------------------------------
 * Qualitative repair for ILLUSTRATIVE unbound amounts. A writer-invented
 * figure that lives inside a quotation or an explicit hypothetical frame is
 * not meaning-bearing: the same sentence works qualitatively. Replace the
 * amount with a qualitative determiner phrase — the Content Plan, canonical
 * facts and all owned quantities are untouched. Anything outside an
 * illustrative frame is NOT repaired: it keeps its blocker.
 * ------------------------------------------------------------------------- */

const ILLUSTRATIVE_FRAME =
  /\b(?:say|suppose|imagine|for example|for instance|if you|might|could|let'?s say)\b/i;

/** True when THIS occurrence of the token sits inside quotation marks, or its
 * sentence carries an explicit hypothetical frame. */
function illustrativeOccurrence(text: string, token: string, at: number): boolean {
  // Apostrophes are not quotation delimiters ("I'm" must not flip parity).
  const quotesBefore = (text.slice(0, at).match(/["“”]/g) ?? []).length;
  if (quotesBefore % 2 === 1) return true; // inside an open quotation
  const sentenceStart = Math.max(
    text.lastIndexOf('.', at),
    text.lastIndexOf('!'),
    text.lastIndexOf('?'),
  );
  return ILLUSTRATIVE_FRAME.test(text.slice(sentenceStart + 1, sentenceStart + at + 160));
}

/**
 * Deterministically replace one illustrative unbound amount with its
 * qualitative equivalent. Returns the rewritten text, or null when the
 * occurrence is not illustrative (keep the blocker) or the rewrite would
 * change nothing.
 */
export function qualitativeIllustrativeRepair(text: string, token: string): string | null {
  if (!token.startsWith('$')) return null;
  const at = text.indexOf(token);
  if (at < 0 || !illustrativeOccurrence(text, token, at)) return null;
  const after = text.slice(at + token.length);
  // "$50 of this extra money" → "a set amount of this extra money"
  if (/^\s+of\s+/.test(after)) {
    return text.slice(0, at) + 'a set amount' + after;
  }
  // "$50 for a night out" → "a set amount for a night out"
  return text.slice(0, at) + 'a set amount' + after;
}
