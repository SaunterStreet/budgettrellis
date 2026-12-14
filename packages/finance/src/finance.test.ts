import { describe, expect, it } from 'vitest';
import { fiftyThirtyTwenty, allocateByPercent, paycheckBreakdown } from './budget';
import { emergencyFundPlan, coverageMonths, sinkingFundPlan } from './emergency-fund';
import {
  savingsGoalBreakdown,
  projectSavings,
  monthsToGoal,
  goalProgress,
  compoundSavings,
} from './savings-goal';
import { incrementalChallenge, fixedDailyChallenge, fixedAmountForTarget } from './challenges';
import { CALCULATORS, isCalculatorId } from './registry';

describe('savings goal', () => {
  it('breaks $5,000 over 12 months correctly', () => {
    const b = savingsGoalBreakdown(5000, 12);
    expect(b.monthlyDollars).toBeCloseTo(416.67, 2);
    expect(b.weeklyDollars).toBeGreaterThan(95);
    expect(b.weeklyDollars).toBeLessThan(100);
    expect(b.dailyDollars).toBeCloseTo(13.7, 1);
    expect(b.paycheckDollars).toBeCloseTo(208.33, 2);
  });

  it('rejects invalid inputs', () => {
    expect(() => savingsGoalBreakdown(-1, 12)).toThrow(RangeError);
    expect(() => savingsGoalBreakdown(1000, 0)).toThrow(RangeError);
    expect(() => savingsGoalBreakdown(Number.NaN, 12)).toThrow(RangeError);
  });

  it('projects simple savings without interest', () => {
    expect(projectSavings(417, 12)).toBe(5004);
  });

  it('computes months to goal with ceiling', () => {
    expect(monthsToGoal(5000, 416.66)).toBe(13); // a hair short of 12
    expect(monthsToGoal(5000, 416.67)).toBe(12);
    expect(monthsToGoal(5000, 500)).toBe(10);
    expect(monthsToGoal(1000, 0)).toBe(Number.POSITIVE_INFINITY);
  });

  it('clamps goal progress to 0..100', () => {
    expect(goalProgress(-50, 1000)).toBe(0);
    expect(goalProgress(500, 1000)).toBe(50);
    expect(goalProgress(2000, 1000)).toBe(100);
    expect(goalProgress(100, 0)).toBe(0);
  });

  it('compounds monthly deposits correctly', () => {
    // 0% rate == flat sum
    expect(compoundSavings(100, 12, 0)).toBe(1200);
    // positive rate beats flat sum
    expect(compoundSavings(100, 12, 4)).toBeGreaterThan(1200);
    expect(compoundSavings(100, 12, 4)).toBeLessThan(1250);
  });
});

describe('budget allocation', () => {
  it('splits 50/30/20 for $3,000 take-home', () => {
    const b = fiftyThirtyTwenty(3000);
    expect(b.needsDollars).toBe(1500);
    expect(b.wantsDollars).toBe(900);
    expect(b.savingsDollars).toBe(600);
  });

  it('handles rounding to cents without drift', () => {
    const b = fiftyThirtyTwenty(3333.33);
    expect(b.needsDollars + b.wantsDollars + b.savingsDollars).toBeCloseTo(3333.33, 1);
  });

  it('rejects negative income', () => {
    expect(() => fiftyThirtyTwenty(-100)).toThrow(RangeError);
  });

  it('allocates by custom percents and validates the sum', () => {
    const rows = allocateByPercent(2000, [
      { label: 'needs', percent: 60 },
      { label: 'wants', percent: 20 },
      { label: 'savings', percent: 20 },
    ]);
    expect(rows[0]?.dollars).toBe(1200);
    expect(() =>
      allocateByPercent(2000, [
        { label: 'a', percent: 50 },
        { label: 'b', percent: 40 },
      ]),
    ).toThrow(RangeError);
  });

  it('computes 26-paycheck breakdown', () => {
    const p = paycheckBreakdown(52000);
    expect(p.paychecksPerYear).toBe(26);
    expect(p.perPaycheckDollars).toBe(2000);
    expect(p.perMonthAverageDollars).toBeCloseTo(4333.33, 1);
  });
});

describe('emergency fund', () => {
  it('targets 3 months of essentials', () => {
    const plan = emergencyFundPlan(2000, 3, 500);
    expect(plan.targetDollars).toBe(6000);
    expect(plan.starterDollars).toBe(2000);
    expect(plan.monthsToTarget).toBe(12);
    expect(plan.monthsToStarter).toBe(4);
  });

  it('returns infinity months with zero contribution', () => {
    const plan = emergencyFundPlan(2000, 6, 0);
    expect(plan.monthsToTarget).toBe(Number.POSITIVE_INFINITY);
  });

  it('computes coverage months safely', () => {
    expect(coverageMonths(4000, 2000)).toBe(2);
    expect(coverageMonths(1000, 0)).toBe(0);
  });
});

describe('sinking funds', () => {
  it('spreads a known expense across months', () => {
    const plan = sinkingFundPlan(1200, 6);
    expect(plan.monthlyDollars).toBe(200);
    expect(plan.perPaycheckDollars).toBe(100);
    expect(plan.monthsUntil).toBe(6);
  });

  it('rejects zero horizon', () => {
    expect(() => sinkingFundPlan(500, 0)).toThrow(RangeError);
  });
});

describe('savings challenges', () => {
  it('52-week $1 challenge totals $1,378', () => {
    const plan = incrementalChallenge(52, 1);
    expect(plan.totalDollars).toBe(1378);
    expect(plan.schedule).toHaveLength(52);
    expect(plan.schedule[51]?.cumulativeDollars).toBe(1378);
    expect(plan.schedule[0]?.depositDollars).toBe(1);
  });

  it('30-day $5 challenge totals $150', () => {
    const plan = fixedDailyChallenge(30, 5);
    expect(plan.totalDollars).toBe(150);
    expect(plan.schedule).toHaveLength(30);
  });

  it('reverse challenge keeps the same total but front-loads deposits', () => {
    const plan = incrementalChallenge(52, 1, true);
    expect(plan.totalDollars).toBe(1378);
    expect(plan.schedule[0]?.depositDollars).toBe(52);
    expect(plan.schedule[0]?.cumulativeDollars).toBe(52);
  });

  it('solves fixed amount for a $3,000/30-day target', () => {
    expect(fixedAmountForTarget(3000, 30)).toBe(100);
  });

  it('rejects out-of-range periods', () => {
    expect(() => incrementalChallenge(0, 1)).toThrow(RangeError);
    expect(() => incrementalChallenge(500, 1)).toThrow(RangeError);
    expect(() => fixedDailyChallenge(-1, 5)).toThrow(RangeError);
  });
});

describe('calculator registry', () => {
  it('exposes every registered calculator with routes and unique ids', () => {
    expect(CALCULATORS.length).toBeGreaterThanOrEqual(10);
    const ids = new Set(CALCULATORS.map((c) => c.id));
    const slugs = new Set(CALCULATORS.map((c) => c.slug));
    expect(ids.size).toBe(CALCULATORS.length);
    expect(slugs.size).toBe(CALCULATORS.length);
    for (const c of CALCULATORS) {
      expect(c.slug).toMatch(/^[a-z0-9-]+$/);
      expect(c.path).toBe(`/calculators/${c.slug}`);
      expect(c.name.length).toBeGreaterThan(3);
      expect(c.description.length).toBeGreaterThan(10);
    }
  });

  it('validates calculator ids', () => {
    expect(isCalculatorId('savings-goal')).toBe(true);
    expect(isCalculatorId('nope')).toBe(false);
  });
});
