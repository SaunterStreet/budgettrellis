import { nonnegativeMoney, fromCents } from './cents';
/** 50/30/20 and percentage-based budget allocation math. */

import { roundCents } from './savings-goal';

export interface BudgetAllocation {
  incomeDollars: number;
  needsDollars: number;
  wantsDollars: number;
  savingsDollars: number;
  needsPercent: number;
  wantsPercent: number;
  savingsPercent: number;
}

/**
 * Classic 50/30/20 split of after-tax income:
 * 50% needs, 30% wants, 20% savings/debt-paydown.
 */
export function fiftyThirtyTwenty(afterTaxIncomeDollars: number): BudgetAllocation {
  assertIncome(afterTaxIncomeDollars);
  const [needs, wants, savings] = allocateByPercent(afterTaxIncomeDollars, [
    { label: 'needs', percent: 50 },
    { label: 'wants', percent: 30 },
    { label: 'savings', percent: 20 },
  ]);
  return {
    incomeDollars: roundCents(afterTaxIncomeDollars),
    needsDollars: needs!.dollars,
    wantsDollars: wants!.dollars,
    savingsDollars: savings!.dollars,
    needsPercent: 50,
    wantsPercent: 30,
    savingsPercent: 20,
  };
}

/** Generic percentage allocation of income (percents must sum to ~100). */
export function allocateByPercent(
  incomeDollars: number,
  percents: { label: string; percent: number }[],
): { label: string; percent: number; dollars: number }[] {
  assertIncome(incomeDollars);
  const cents = nonnegativeMoney(incomeDollars);
  if (
    !percents.length ||
    percents.some((p) => !Number.isFinite(p.percent) || p.percent < 0 || p.percent > 100)
  )
    throw new RangeError('Invalid percent');
  const total = percents.reduce((sum, p) => sum + p.percent, 0);
  if (Math.abs(total - 100) > 0.000001) throw new RangeError('percents must sum to 100');
  const shares = percents.map((p, i) => ({
    ...p,
    i,
    cents: Math.floor((cents * p.percent) / total),
    fraction: ((cents * p.percent) / total) % 1,
  }));
  let remainder = cents - shares.reduce((sum, p) => sum + p.cents, 0);
  for (const share of [...shares].sort((a, b) => b.fraction - a.fraction || a.i - b.i)) {
    if (remainder-- > 0) share.cents++;
  }
  return shares.map((p) => ({ label: p.label, percent: p.percent, dollars: fromCents(p.cents) }));
}

/** Biweekly-paycheck planning: convert annual salary to per-paycheck amounts. */
export function paycheckBreakdown(annualAfterTaxDollars: number): {
  annualDollars: number;
  perPaycheckDollars: number;
  perMonthAverageDollars: number;
  paychecksPerYear: number;
} {
  assertIncome(annualAfterTaxDollars);
  return {
    annualDollars: roundCents(annualAfterTaxDollars),
    perPaycheckDollars: roundCents(annualAfterTaxDollars / 26),
    perMonthAverageDollars: roundCents(annualAfterTaxDollars / 12),
    paychecksPerYear: 26,
  };
}

/**
 * Build a two-paycheck month plan: in months with 3 paychecks, route the
 * "extra" paycheck to goals rather than lifestyle inflation.
 */
export function extraPaycheckMonths(annualAfterTaxDollars: number): number {
  assertIncome(annualAfterTaxDollars);
  // 26 paychecks vs 24 (2/month * 12) leaves 2 extra-paycheck months per year.
  return 2;
}

function assertIncome(income: number): void {
  if (!Number.isFinite(income) || income < 0) {
    throw new RangeError('income must be a non-negative finite number');
  }
}
