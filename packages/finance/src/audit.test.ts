import { describe, expect, it } from 'vitest';
import { toCents } from './cents';
import { fiftyThirtyTwenty, allocateByPercent } from './budget';
import { emergencyFundPlan } from './emergency-fund';
import {
  savingsGoalBreakdown,
  projectSavings,
  monthsToGoal,
  compoundSavings,
} from './savings-goal';
import { fixedDailyChallenge, incrementalChallenge, fixedAmountForTarget } from './challenges';

describe('audit: exact cents and invalid inputs', () => {
  it.each([
    [1.005, 101],
    [10.075, 1008],
    [0.1, 10],
    [1e-7, 0],
    [-1.005, -101],
  ])('rounds %s to %s cents', (input, output) => expect(toCents(input)).toBe(output));
  it('allocations conserve every cent', () => {
    for (let cents = 0; cents < 1000; cents++) {
      const b = fiftyThirtyTwenty(cents / 100);
      expect(toCents(b.needsDollars) + toCents(b.wantsDollars) + toCents(b.savingsDollars)).toBe(
        cents,
      );
    }
  });
  it.each([NaN, Infinity, -1, Number.MAX_VALUE])('rejects unsafe monetary input %s', (value) => {
    expect(() => emergencyFundPlan(value, 3, 10)).toThrow();
    expect(() => projectSavings(value, 52)).toThrow();
    expect(() => fixedDailyChallenge(30, value)).toThrow();
    expect(() => incrementalChallenge(52, value)).toThrow();
  });
  it.each([0, -1, NaN, Infinity, 1.5])('rejects invalid goal periods %s', (value) =>
    expect(() => savingsGoalBreakdown(100, value)).toThrow(),
  );
  it('normalizes weekly deposits before accumulating', () =>
    expect(projectSavings(1.005, 52)).toBe(52.52));
  it('uses cents for period ceilings', () => expect(monthsToGoal(0.07, 0.01)).toBe(7));
  it('zero target requires zero months even with no contributions', () =>
    expect(emergencyFundPlan(0, 3, 0).monthsToTarget).toBe(0));
  it('rejects NaN and negative allocation percentages', () => {
    expect(() => allocateByPercent(100, [{ label: 'a', percent: NaN }])).toThrow();
    expect(() =>
      allocateByPercent(100, [
        { label: 'a', percent: -1 },
        { label: 'b', percent: 101 },
      ]),
    ).toThrow();
  });
  it('rounds a target deposit upward to avoid falling short', () =>
    expect(fixedAmountForTarget(100, 3)).toBe(33.34));
  it('rejects non-finite rates', () => expect(() => compoundSavings(100, 12, NaN)).toThrow());
});
