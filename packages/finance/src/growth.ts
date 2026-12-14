import { toCents, fromCents } from './cents';

/**
 * Compound growth math (V4 domain expansion — public calculators).
 *
 * Documented simplification: monthly compounding at rate = APY / 12, deposits
 * at month start, interest credited at month end. Deterministic and
 * cents-safe: the balance is tracked in integer cents every month, interest
 * rounded half-up to the cent. This is "honest savings-account math", not a
 * lender APR schedule.
 */

export interface GrowthInput {
  initialDollars: number;
  monthlyDollars: number;
  years: number;
  /** Annual percentage yield, e.g. 4.25 = 4.25% APY. */
  apyPercent: number;
}

export interface GrowthResult {
  futureValueDollars: number;
  totalContributionsDollars: number;
  totalInterestDollars: number;
  /** Balance at the end of years 1, 5, 10 (when in range) and the final year. */
  milestones: { years: number; valueDollars: number }[];
  averageMonthlyInterestDollars: number;
}

function roundCents(value: number): number {
  return fromCents(toCents(value));
}

/** Simulate monthly compounding with deposits. Horizon 1..100 years. */
export function compoundGrowth(input: GrowthInput): GrowthResult {
  const { initialDollars, monthlyDollars, years, apyPercent } = input;
  if (!Number.isFinite(initialDollars) || initialDollars < 0)
    throw new RangeError('initialDollars must be non-negative');
  if (!Number.isFinite(monthlyDollars) || monthlyDollars < 0)
    throw new RangeError('monthlyDollars must be non-negative');
  if (!Number.isSafeInteger(years) || years < 1 || years > 100)
    throw new RangeError('years must be 1..100');
  if (!Number.isFinite(apyPercent) || apyPercent < 0 || apyPercent > 25)
    throw new RangeError('apyPercent must be 0..25');

  const monthlyRate = apyPercent / 100 / 12;
  let balanceCents = toCents(initialDollars);
  const depositCents = toCents(monthlyDollars);
  let totalInterestCents = 0;
  const milestones: { years: number; valueDollars: number }[] = [];
  const milestoneYears = [...new Set([1, 5, 10, years])]
    .filter((y) => y <= years)
    .sort((a, b) => a - b);
  const balanceAtEndOfYear = new Map<number, number>();

  for (let month = 1; month <= years * 12; month++) {
    balanceCents += depositCents;
    // balance is in cents; interest computed in cents, rounded half-up
    const interestCents = Math.round(balanceCents * monthlyRate + Number.EPSILON);
    balanceCents += interestCents;
    totalInterestCents += interestCents;
    if (month % 12 === 0) balanceAtEndOfYear.set(month / 12, balanceCents);
  }

  for (const y of milestoneYears) {
    const b = balanceAtEndOfYear.get(y);
    if (b !== undefined) milestones.push({ years: y, valueDollars: roundCents(fromCents(b)) });
  }

  const contributionsCents = toCents(initialDollars) + depositCents * years * 12;
  return {
    futureValueDollars: roundCents(fromCents(balanceCents)),
    totalContributionsDollars: roundCents(fromCents(contributionsCents)),
    totalInterestDollars: roundCents(fromCents(totalInterestCents)),
    milestones,
    averageMonthlyInterestDollars: roundCents(
      fromCents(Math.round(totalInterestCents / (years * 12))),
    ),
  };
}

/**
 * "Skip one habit" math: what a recurring skip (e.g. one $6 latte a week)
 * saves per year, and what that saving becomes in 10 years at an APY.
 */
export interface SkipHabitResult {
  yearlySavedDollars: number;
  tenYearContributionsDollars: number;
  tenYearValueDollars: number;
  tenYearInterestDollars: number;
}

export function skipHabitValue(
  costPerOccurrenceDollars: number,
  everyWeeks: number,
  apyPercent: number,
): SkipHabitResult {
  if (!Number.isFinite(costPerOccurrenceDollars) || costPerOccurrenceDollars < 0)
    throw new RangeError('cost must be non-negative');
  if (!Number.isFinite(everyWeeks) || everyWeeks <= 0 || everyWeeks > 7)
    throw new RangeError('everyWeeks must be in (0, 7]');
  const yearly = costPerOccurrenceDollars * (52.1786 / everyWeeks);
  const monthly = roundCents(yearly / 12);
  const growth = compoundGrowth({
    initialDollars: 0,
    monthlyDollars: monthly,
    years: 10,
    apyPercent,
  });
  return {
    yearlySavedDollars: roundCents(yearly),
    tenYearContributionsDollars: growth.totalContributionsDollars,
    tenYearValueDollars: growth.futureValueDollars,
    tenYearInterestDollars: growth.totalInterestDollars,
  };
}
