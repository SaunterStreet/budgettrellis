import { nonnegativeMoney, fromCents, periods } from './cents';
import { monthsToGoal } from './savings-goal';
/** Emergency fund and sinking fund math. */

import { roundCents } from './savings-goal';

export interface EmergencyFundPlan {
  monthlyEssentialExpensesDollars: number;
  targetMonths: number;
  targetDollars: number;
  starterDollars: number;
  monthsToStarter: number;
  monthsToTarget: number;
}

/**
 * Emergency fund target = N months of essential expenses.
 * Starter milestone (a common beginner goal) = 1 month.
 */
export function emergencyFundPlan(
  monthlyEssentialExpensesDollars: number,
  targetMonths: number,
  monthlyContributionDollars: number,
): EmergencyFundPlan {
  if (monthlyEssentialExpensesDollars < 0 || targetMonths <= 0 || monthlyContributionDollars < 0) {
    throw new RangeError('invalid emergency fund inputs');
  }
  periods(targetMonths);
  monthlyEssentialExpensesDollars = fromCents(nonnegativeMoney(monthlyEssentialExpensesDollars));
  monthlyContributionDollars = fromCents(nonnegativeMoney(monthlyContributionDollars));
  const target = roundCents(monthlyEssentialExpensesDollars * targetMonths);
  const starter = roundCents(monthlyEssentialExpensesDollars);
  const contrib = monthlyContributionDollars;
  return {
    monthlyEssentialExpensesDollars: roundCents(monthlyEssentialExpensesDollars),
    targetMonths,
    targetDollars: target,
    starterDollars: starter,
    monthsToStarter: monthsToGoal(starter, contrib),
    monthsToTarget: monthsToGoal(target, contrib),
  };
}

/** How many months of expenses a current balance covers. */
export function coverageMonths(balanceDollars: number, monthlyExpensesDollars: number): number {
  nonnegativeMoney(balanceDollars);
  nonnegativeMoney(monthlyExpensesDollars);
  if (monthlyExpensesDollars <= 0) return 0;
  return roundCents(balanceDollars / monthlyExpensesDollars);
}

export interface SinkingFundPlan {
  expectedCostDollars: number;
  monthsUntil: number;
  monthlyDollars: number;
  perPaycheckDollars: number;
  weeklyDollars: number;
}

/** Save ahead for a known upcoming expense. */
export function sinkingFundPlan(expectedCostDollars: number, monthsUntil: number): SinkingFundPlan {
  if (expectedCostDollars < 0 || monthsUntil <= 0) {
    throw new RangeError('invalid sinking fund inputs');
  }
  periods(monthsUntil);
  expectedCostDollars = fromCents(nonnegativeMoney(expectedCostDollars));
  const monthly = roundCents(expectedCostDollars / monthsUntil);
  return {
    expectedCostDollars: roundCents(expectedCostDollars),
    monthsUntil: Math.round(monthsUntil),
    monthlyDollars: monthly,
    perPaycheckDollars: roundCents(expectedCostDollars / (monthsUntil * 2)),
    weeklyDollars: roundCents(expectedCostDollars / (monthsUntil * (365.25 / 12 / 7))),
  };
}
