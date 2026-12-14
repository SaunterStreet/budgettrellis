/** Verified operations are projections of example checks, never claim-ledger status or prose numbers. */
import { createHash } from 'node:crypto';
import { savingsGoalBreakdown, roundCents } from '@budgettrellis/finance';

export const canonicalOperationJson = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : item,
  );
const hash = (value: unknown) =>
  createHash('sha256').update(canonicalOperationJson(value)).digest('hex');
export interface OperationArticle {
  id: string;
  title: string;
  content: { blocks: readonly Record<string, unknown>[] };
}
export interface SourceOperation {
  version: 'source-operation@1';
  id: string;
  name: string;
  formula: 'goal / periods';
  operands: { goalDollars: number; periods: number };
  result: number;
  units: 'USD';
  cadence: 'MONTHLY' | 'BIWEEKLY' | 'WEEKLY';
  articleId: string;
  revisionIdentity: string;
  source: {
    blockIndex: number;
    blockIdentity: string;
    certification: 'structured-check' | 'legacy-explicit-equation';
  };
}
const record = (v: unknown): Record<string, unknown> | undefined =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
const countFor = { MONTHLY: 12, BIWEEKLY: 26, WEEKLY: 52 } as const;

/** Only this bounded legacy equation grammar is certified. No general prose extraction. */
function legacyEquation(result: unknown) {
  if (typeof result !== 'string') return undefined;
  const m =
    /^(12|26|52) deposits [×*] \$([\d,]+\.\d{2}) [≈=] \$([\d,]+(?:\.\d{2})?) in one year\.$/.exec(
      result.trim(),
    );
  return m
    ? {
        periods: Number(m[1]),
        amountDollars: Number(m[2]!.replace(/,/g, '')),
        goalDollars: Number(m[3]!.replace(/,/g, '')),
      }
    : undefined;
}

/** A checked monthly catch-up division; unrelated numbers cannot seed this adapter. */
function legacyMonthlyDivision(body: unknown) {
  if (typeof body !== 'string') return undefined;
  const matches = [
    ...body.matchAll(/\$([\d,]+(?:\.\d{2})?) ÷ (\d+) = \$([\d,]+(?:\.\d{2})?) extra per month\b/g),
  ];
  if (matches.length !== 1) return undefined;
  const m = matches[0]!;
  return {
    goalDollars: Number(m[1]!.replace(/,/g, '')),
    periods: Number(m[2]),
    amountDollars: Number(m[3]!.replace(/,/g, '')),
    cadence: 'MONTHLY' as const,
  };
}

/** Returns a failure only for an explicit supported contract, not arbitrary prose. */
export function sourceOperationCheck(block: Record<string, unknown>): {
  operation?: Omit<SourceOperation, 'version' | 'id' | 'articleId' | 'revisionIdentity' | 'source'>;
  error?: string;
  certification?: SourceOperation['source']['certification'];
} {
  const check = record(block.check);
  if (block.type !== 'example') return {};
  if (check?.kind !== 'savings-goal')
    return check?.operation !== undefined ? { error: 'UNSUPPORTED_SOURCE_OPERATION' } : {};
  const declared = record(check.operation);
  if (check.operation !== undefined && !declared) return { error: 'UNNAMED_SOURCE_OPERATION' };
  const monthlyDivision = legacyMonthlyDivision(block.body);
  const equation = legacyEquation(block.result) ?? monthlyDivision;
  if (!declared && !equation) return {};
  const inputs = record(check.inputs),
    expected = record(check.expect);
  if (!inputs || !expected || !Object.keys(expected).length)
    return { error: 'INVALID_SOURCE_OPERATION_MATH' };
  const goal = inputs.goalDollars,
    months = inputs.months;
  if (
    typeof goal !== 'number' ||
    goal <= 0 ||
    typeof months !== 'number' ||
    !Number.isInteger(months) ||
    months <= 0
  )
    return { error: 'INVALID_SOURCE_OPERATION_MATH' };
  let computed;
  try {
    computed = savingsGoalBreakdown(goal, months);
  } catch {
    return { error: 'INVALID_SOURCE_OPERATION_MATH' };
  }
  if (Object.keys(inputs).some((key) => !['goalDollars', 'months'].includes(key)))
    return { error: 'INVALID_SOURCE_OPERATION_MATH' };
  if (
    Object.entries(expected).some(
      ([key, value]) =>
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        ![
          'monthlyDollars',
          'weeklyDollars',
          'dailyDollars',
          'biweeklyDollars',
          'paycheckDollars',
        ].includes(key) ||
        !Number.isFinite(computed[key as keyof typeof computed]) ||
        Math.abs(value - computed[key as keyof typeof computed]) > 0.000001,
    )
  )
    return { error: 'INVALID_SOURCE_OPERATION_MATH' };
  if (expected.monthlyDollars !== computed.monthlyDollars)
    return { error: 'INVALID_SOURCE_OPERATION_MATH' };
  const periods = declared ? declared.periods : equation?.periods;
  const cadence = declared
    ? declared.cadence
    : monthlyDivision
      ? 'MONTHLY'
      : periods === 12
        ? 'MONTHLY'
        : periods === 26
          ? 'BIWEEKLY'
          : 'WEEKLY';
  const name = declared ? declared.name : block.title;
  const result = declared ? declared.amountDollars : equation?.amountDollars;
  if (typeof name !== 'string' || !name.trim() || name.length > 120)
    return { error: 'UNNAMED_SOURCE_OPERATION' };
  if (
    !['MONTHLY', 'BIWEEKLY', 'WEEKLY'].includes(String(cadence)) ||
    (cadence === 'MONTHLY'
      ? periods !== months || months > 24
      : months !== 12 || periods !== countFor[cadence as keyof typeof countFor]) ||
    typeof result !== 'number' ||
    !Number.isFinite(result) ||
    result !== roundCents(goal / Number(periods)) ||
    (equation &&
      (equation.goalDollars !== goal ||
        equation.periods !== periods ||
        equation.amountDollars !== result))
  )
    return { error: 'INVALID_SOURCE_OPERATION_MATH' };
  return {
    operation: {
      name: name.trim(),
      formula: 'goal / periods',
      operands: { goalDollars: goal, periods: Number(periods) },
      result,
      units: 'USD',
      cadence: cadence as SourceOperation['cadence'],
    },
    certification: declared ? 'structured-check' : 'legacy-explicit-equation',
  };
}

/** Rebuilt from the CURRENT revision after generation/repair; old references are never rebound. */
export function canonicalSourceOperations(article: OperationArticle): SourceOperation[] {
  const revisionIdentity = hash(article);
  return article.content.blocks.flatMap((block, blockIndex) => {
    const certified = sourceOperationCheck(block);
    if (!certified.operation) return [];
    const { name: _name, ...meaning } = certified.operation;
    return [
      {
        ...certified.operation,
        version: 'source-operation@1' as const,
        id: hash({ version: 'source-operation@1', articleId: article.id, ...meaning }),
        articleId: article.id,
        revisionIdentity,
        source: { blockIndex, blockIdentity: hash(block), certification: certified.certification! },
      },
    ];
  });
}
export function validateSourceOperation(
  operation: SourceOperation,
  article: OperationArticle,
): string[] {
  if (!operation?.name?.trim()) return ['UNNAMED_SOURCE_OPERATION'];
  if (operation.articleId !== article.id || operation.revisionIdentity !== hash(article))
    return ['STALE_SOURCE_OPERATION'];
  return canonicalSourceOperations(article).some(
    (candidate) => canonicalOperationJson(candidate) === canonicalOperationJson(operation),
  )
    ? []
    : ['UNNAMED_SOURCE_OPERATION'];
}
