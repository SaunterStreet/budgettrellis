import { nonnegativeMoney, fromCents, periods as assertPeriods } from './cents';
/** Savings challenge schedule math (52-week, 30-day, custom increments). */

import { roundCents } from './savings-goal';

export interface ChallengeDay {
  period: number;
  depositDollars: number;
  cumulativeDollars: number;
}

export interface ChallengePlan {
  kind: 'incremental-weeks' | 'incremental-days' | 'fixed-daily' | 'reverse-weeks';
  periods: number;
  depositStepDollars: number;
  totalDollars: number;
  averagePerPeriodDollars: number;
  schedule: ChallengeDay[];
}

/**
 * Incremental challenge: deposit $1 in period 1, $2 in period 2, ...
 * e.g. 52 weeks x $1 step = $1,378 total. `reverse` runs big amounts first.
 */
export function incrementalChallenge(
  periods: number,
  stepDollars: number,
  reverse = false,
): ChallengePlan {
  if (!Number.isInteger(periods) || periods <= 0 || periods > 366) {
    throw new RangeError('periods must be an integer in 1..366');
  }
  stepDollars = fromCents(nonnegativeMoney(stepDollars));
  if (stepDollars <= 0) throw new RangeError('stepDollars must be positive');

  const schedule: ChallengeDay[] = [];
  let cumulative = 0;
  for (let p = 1; p <= periods; p++) {
    const deposit = roundCents(stepDollars * p);
    cumulative = roundCents(cumulative + deposit);
    schedule.push({ period: p, depositDollars: deposit, cumulativeDollars: cumulative });
  }
  if (reverse) {
    schedule.reverse();
    // Recompute cumulative in display order.
    let cum = 0;
    for (const [index, row] of schedule.entries()) {
      row.period = index + 1;
      cum = roundCents(cum + row.depositDollars);
      row.cumulativeDollars = cum;
    }
  }
  return {
    kind: reverse ? 'reverse-weeks' : periods > 100 ? 'incremental-days' : 'incremental-weeks',
    periods,
    depositStepDollars: stepDollars,
    totalDollars: cumulative,
    averagePerPeriodDollars: roundCents(cumulative / periods),
    schedule,
  };
}

/**
 * Fixed-daily challenge: save the same amount every day for N days.
 * e.g. $5/day for 30 days = $150.
 */
export function fixedDailyChallenge(days: number, dailyDollars: number): ChallengePlan {
  if (!Number.isInteger(days) || days <= 0 || days > 366) {
    throw new RangeError('days must be an integer in 1..366');
  }
  dailyDollars = fromCents(nonnegativeMoney(dailyDollars));
  if (dailyDollars <= 0) throw new RangeError('dailyDollars must be positive');
  const schedule: ChallengeDay[] = [];
  let cumulative = 0;
  for (let d = 1; d <= days; d++) {
    cumulative = roundCents(cumulative + dailyDollars);
    schedule.push({
      period: d,
      depositDollars: roundCents(dailyDollars),
      cumulativeDollars: cumulative,
    });
  }
  return {
    kind: 'fixed-daily',
    periods: days,
    depositStepDollars: roundCents(dailyDollars),
    totalDollars: cumulative,
    averagePerPeriodDollars: roundCents(dailyDollars),
    schedule,
  };
}

/**
 * Solve for the fixed daily/weekly amount that reaches a target in N periods.
 * Example: $3,000 in 30 days -> $100/day.
 */
export function fixedAmountForTarget(targetDollars: number, periods: number): number {
  if (targetDollars < 0 || periods <= 0) throw new RangeError('invalid target inputs');
  assertPeriods(periods);
  return fromCents(Math.ceil(nonnegativeMoney(targetDollars) / periods));
}
