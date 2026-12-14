import { toCents, nonnegativeMoney, periods, fromCents } from './cents';
/**
 * Savings goal math. All functions are deterministic and integer-cents-safe:
 * inputs are dollars as numbers, outputs are rounded HALF_UP to cents.
 */

export interface SavingsGoalBreakdown {
  goalDollars: number;
  months: number;
  monthlyDollars: number;
  weeklyDollars: number;
  dailyDollars: number;
  biweeklyDollars: number;
  paycheckDollars: number;
}

/** Round to cents, half-up. */
export function roundCents(value: number): number {
  return fromCents(toCents(value));
}

/** Round to whole dollars, half-up (used for friendly display figures). */
export function roundDollars(value: number): number {
  return Math.round(value + Number.EPSILON);
}

/**
 * How much to save per period to reach a goal in N months.
 * Assumes 30.4375 days/month (365.25/12) and 4.348 weeks/month for stable math.
 */
export function savingsGoalBreakdown(goalDollars: number, months: number): SavingsGoalBreakdown {
  if (!Number.isFinite(goalDollars) || goalDollars < 0) {
    throw new RangeError('goalDollars must be a non-negative finite number');
  }
  if (!Number.isFinite(months) || months <= 0) {
    throw new RangeError('months must be a positive finite number');
  }
  periods(months);
  goalDollars = fromCents(nonnegativeMoney(goalDollars));
  const monthly = roundCents(goalDollars / months);
  return {
    goalDollars: roundCents(goalDollars),
    months: Math.round(months),
    monthlyDollars: monthly,
    weeklyDollars: roundCents(goalDollars / (months * (365.25 / 12 / 7))),
    dailyDollars: roundCents(goalDollars / (months * (365.25 / 12))),
    biweeklyDollars: roundCents(goalDollars / (months * (365.25 / 12 / 14))),
    paycheckDollars: roundCents(goalDollars / (months * 2)), // 2 paychecks/month
  };
}

/** Project what a fixed monthly amount grows to over N months (no interest). */
export function projectSavings(monthlyDollars: number, months: number): number {
  periods(months, true);
  return fromCents(nonnegativeMoney(monthlyDollars) * months);
}

/** Months needed to reach a goal at a given monthly amount (ceiling). */
export function monthsToGoal(goalDollars: number, monthlyDollars: number): number {
  const goal = nonnegativeMoney(goalDollars);
  const monthly = nonnegativeMoney(monthlyDollars);
  if (goal === 0) return 0;
  if (monthly === 0) return Number.POSITIVE_INFINITY;
  return Math.ceil(goal / monthly);
}

/** Progress toward a savings goal as a safe percentage 0..100. */
export function goalProgress(currentDollars: number, goalDollars: number): number {
  toCents(currentDollars);
  nonnegativeMoney(goalDollars);
  if (goalDollars <= 0) return 0;
  return Math.max(0, Math.min(100, (currentDollars / goalDollars) * 100));
}

/** Simple annualized interest projection (monthly compounding). */
export function compoundSavings(
  monthlyDollars: number,
  months: number,
  annualRatePercent: number,
): number {
  periods(months, true);
  monthlyDollars = fromCents(nonnegativeMoney(monthlyDollars));
  if (!Number.isFinite(annualRatePercent) || annualRatePercent < 0)
    throw new RangeError('Rate must be finite and non-negative');
  const monthlyRate = annualRatePercent / 100 / 12;
  if (monthlyRate === 0) return projectSavings(monthlyDollars, months);
  const n = Math.round(months);
  // Future value of an ordinary annuity
  const fv = monthlyDollars * ((Math.pow(1 + monthlyRate, n) - 1) / monthlyRate);
  return roundCents(fv);
}
