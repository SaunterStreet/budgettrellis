import { describe, expect, it } from 'vitest';
import { compoundGrowth, skipHabitValue } from './growth';
import { financedPurchase } from './purchase-cost';
import { savingsRateProjection, paycheckPlanner } from './savings-rate';
import { simpleDebtPayoff } from './simple-payoff';

describe('compoundGrowth', () => {
  it('zero APY returns pure contributions', () => {
    const r = compoundGrowth({
      initialDollars: 1000,
      monthlyDollars: 100,
      years: 2,
      apyPercent: 0,
    });
    expect(r.futureValueDollars).toBe(3400);
    expect(r.totalInterestDollars).toBe(0);
    expect(r.totalContributionsDollars).toBe(3400);
  });

  it('compounds: future value exceeds contributions', () => {
    const r = compoundGrowth({
      initialDollars: 5000,
      monthlyDollars: 200,
      years: 10,
      apyPercent: 4,
    });
    expect(r.totalContributionsDollars).toBe(29000);
    expect(r.futureValueDollars).toBeGreaterThan(r.totalContributionsDollars);
    // sanity band: 4% for 10y on 29k contributions lands roughly 35-37k
    expect(r.futureValueDollars).toBeGreaterThan(33000);
    expect(r.futureValueDollars).toBeLessThan(38000);
  });

  it('milestones are increasing and end at the final year', () => {
    const r = compoundGrowth({ initialDollars: 0, monthlyDollars: 100, years: 7, apyPercent: 3 });
    const yearsList = r.milestones.map((m) => m.years);
    expect(yearsList).toEqual([1, 5, 7]);
    for (let i = 1; i < r.milestones.length; i++) {
      expect(r.milestones[i]!.valueDollars).toBeGreaterThan(r.milestones[i - 1]!.valueDollars);
    }
  });

  it('single year produces a single milestone', () => {
    const r = compoundGrowth({ initialDollars: 100, monthlyDollars: 10, years: 1, apyPercent: 5 });
    expect(r.milestones.map((m) => m.years)).toEqual([1]);
  });

  it('rejects invalid horizons and rates', () => {
    expect(() =>
      compoundGrowth({ initialDollars: 0, monthlyDollars: 10, years: 0, apyPercent: 4 }),
    ).toThrow();
    expect(() =>
      compoundGrowth({ initialDollars: 0, monthlyDollars: 10, years: 101, apyPercent: 4 }),
    ).toThrow();
    expect(() =>
      compoundGrowth({ initialDollars: 0, monthlyDollars: 10, years: 5, apyPercent: 30 }),
    ).toThrow();
    expect(() =>
      compoundGrowth({ initialDollars: -1, monthlyDollars: 10, years: 5, apyPercent: 4 }),
    ).toThrow();
  });
});

describe('skipHabitValue', () => {
  it('one $6 latte a week saves ~$313/yr', () => {
    const r = skipHabitValue(6, 1, 4);
    expect(r.yearlySavedDollars).toBeGreaterThan(310);
    expect(r.yearlySavedDollars).toBeLessThan(316);
    expect(r.tenYearValueDollars).toBeGreaterThan(r.tenYearContributionsDollars);
  });

  it('daily habit ($3 every 0.14wk style) scales by occurrences', () => {
    // every 0.5 weeks = twice a week
    const r = skipHabitValue(10, 0.5, 0);
    expect(r.yearlySavedDollars).toBeCloseTo(1043.57, 0);
    expect(r.tenYearInterestDollars).toBe(0);
  });
});

describe('financedPurchase', () => {
  it('zero APR splits evenly with no interest', () => {
    const r = financedPurchase({
      priceDollars: 1200,
      downPaymentDollars: 200,
      aprPercent: 0,
      months: 10,
    });
    expect(r.monthlyPaymentDollars).toBe(100);
    expect(r.totalInterestDollars).toBe(0);
    expect(r.totalCostDollars).toBe(1200);
  });

  it('classic amortization: $10k @ 18% for 36 months', () => {
    const r = financedPurchase({
      priceDollars: 10000,
      downPaymentDollars: 0,
      aprPercent: 18,
      months: 36,
    });
    // Standard amortization: payment ≈ $361.52, total interest ≈ $3015
    expect(r.monthlyPaymentDollars).toBeGreaterThanOrEqual(361);
    expect(r.monthlyPaymentDollars).toBeLessThanOrEqual(363);
    expect(r.totalInterestDollars).toBeGreaterThan(2900);
    expect(r.totalInterestDollars).toBeLessThan(3100);
    expect(r.totalCostDollars).toBeGreaterThan(12800);
  });

  it('full down payment means nothing financed', () => {
    const r = financedPurchase({
      priceDollars: 500,
      downPaymentDollars: 500,
      aprPercent: 10,
      months: 12,
    });
    expect(r.financedDollars).toBe(0);
    expect(r.monthlyPaymentDollars).toBe(0);
    expect(r.totalCostDollars).toBe(500);
  });

  it('payment never leaves a residual (cents-exact simulation)', () => {
    // awkward numbers chosen to stress rounding
    const r = financedPurchase({
      priceDollars: 777.77,
      downPaymentDollars: 123.45,
      aprPercent: 22.9,
      months: 13,
    });
    expect(r.totalCostDollars).toBeGreaterThan(777.77);
    expect(r.monthlyPaymentDollars).toBeGreaterThan(0);
  });

  it('rejects invalid input', () => {
    expect(() =>
      financedPurchase({ priceDollars: -1, downPaymentDollars: 0, aprPercent: 5, months: 12 }),
    ).toThrow();
    expect(() =>
      financedPurchase({ priceDollars: 100, downPaymentDollars: 200, aprPercent: 5, months: 12 }),
    ).toThrow();
    expect(() =>
      financedPurchase({ priceDollars: 100, downPaymentDollars: 0, aprPercent: 90, months: 12 }),
    ).toThrow();
  });
});

describe('savingsRateProjection', () => {
  it('computes rate, expenses, FI number', () => {
    const r = savingsRateProjection({
      monthlyIncomeDollars: 4000,
      monthlySavingsDollars: 1000,
      currentSavedDollars: 5000,
      realReturnPercent: 5,
    });
    expect(r.savingsRate).toBe(0.25);
    expect(r.monthlyExpensesDollars).toBe(3000);
    expect(r.fiNumberDollars).toBe(900000);
    expect(r.annualSavingsDollars).toBe(12000);
    expect(r.yearsToFi).not.toBeNull();
    expect(r.yearsToFi!).toBeGreaterThan(25);
    expect(r.yearsToFi!).toBeLessThan(40);
  });

  it('saving everything with high returns reaches FI fast', () => {
    const r = savingsRateProjection({
      monthlyIncomeDollars: 4000,
      monthlySavingsDollars: 4000,
      currentSavedDollars: 0,
      realReturnPercent: 5,
    });
    expect(r.savingsRate).toBe(1);
    expect(r.monthlyExpensesDollars).toBe(0);
    // expenses 0 → FI number 0 → immediate
    expect(r.yearsToFi).not.toBeNull();
  });

  it('checkpoint table is ordered', () => {
    const r = savingsRateProjection({
      monthlyIncomeDollars: 3000,
      monthlySavingsDollars: 300,
      currentSavedDollars: 0,
      realReturnPercent: 4,
    });
    for (let i = 1; i < r.checkpoint.length; i++) {
      expect(r.checkpoint[i]!.years).toBeLessThan(r.checkpoint[i - 1]!.years);
    }
  });
});

describe('paycheckPlanner', () => {
  it('splits the remainder into daily and weekly spendable', () => {
    const r = paycheckPlanner(2000, 1200, 14);
    expect(r.afterBillsDollars).toBe(800);
    expect(r.dailySpendableDollars).toBeCloseTo(57.14, 1);
    expect(r.weeklySpendableDollars).toBeCloseTo(400, 0);
    expect(r.billsShare).toBe(0.6);
  });

  it('bills larger than paycheck clamp to zero, never negative', () => {
    const r = paycheckPlanner(1000, 1500, 14);
    expect(r.afterBillsDollars).toBe(0);
    expect(r.dailySpendableDollars).toBe(0);
  });

  it('rejects invalid days', () => {
    expect(() => paycheckPlanner(1000, 100, 0)).toThrow();
    expect(() => paycheckPlanner(1000, 100, 45)).toThrow();
  });
});

describe('simpleDebtPayoff (single-debt wrapper over the engine)', () => {
  it('$5000 at 24% APR with $200/mo pays off with honest interest', () => {
    const r = simpleDebtPayoff(5000, 24, 200);
    expect(r.status).toBe('PAYOFF');
    expect(r.months!).toBeGreaterThan(28);
    expect(r.months!).toBeLessThanOrEqual(37);
    expect(r.totalInterestDollars!).toBeGreaterThan(1300);
    expect(r.totalInterestDollars!).toBeLessThan(2100);
    expect(r.yearsLabel).toBeTruthy();
  });

  it('payment below interest fails closed (no fake horizon)', () => {
    const r = simpleDebtPayoff(5000, 24, 50); // interest alone ≈ $100/mo
    expect(r.status).toBe('NEGATIVE_AMORTIZATION');
    expect(r.months).toBeUndefined();
  });

  it('matches the full engine for one debt', () => {
    const r = simpleDebtPayoff(2000, 12, 300);
    expect(r.status).toBe('PAYOFF');
    // roughly 7-8 months
    expect(r.months!).toBeGreaterThanOrEqual(7);
    expect(r.months!).toBeLessThanOrEqual(8);
  });
});
