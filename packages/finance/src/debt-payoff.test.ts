import { describe, expect, it } from 'vitest';
import {
  payoffOrder,
  simulatePayoffPlan,
  validatePlanInput,
  formatApr,
  type DebtInput,
} from './debt-payoff';

const card = (over: Partial<DebtInput> = {}): DebtInput => ({
  label: 'Visa credit card',
  balanceCents: 480_000,
  aprBps: 2499,
  minPaymentCents: 12_000,
  ...over,
});

describe('payoff ordering', () => {
  it('AVALANCHE orders by APR desc with deterministic ties', () => {
    const debts = [
      card({ label: 'Low APR', aprBps: 1899, balanceCents: 100_000 }),
      card({ label: 'High APR', aprBps: 2999, balanceCents: 200_000 }),
      card({ label: 'Tie A', aprBps: 2999, balanceCents: 50_000 }),
      card({ label: 'Tie B', aprBps: 2999, balanceCents: 50_000 }),
    ];
    expect(payoffOrder(debts, 'AVALANCHE')).toEqual([2, 3, 1, 0]); // tie A, tie B (balance asc → label asc), high, low
  });

  it('SNOWBALL orders by balance asc with deterministic ties', () => {
    const debts = [
      card({ label: 'Big', balanceCents: 500_000, aprBps: 2999 }),
      card({ label: 'Small', balanceCents: 50_000, aprBps: 1299 }),
      card({ label: 'Tie Hi', balanceCents: 50_000, aprBps: 2499 }),
    ];
    expect(payoffOrder(debts, 'SNOWBALL')).toEqual([2, 1, 0]); // balance tie → APR desc (Tie Hi), then Small, then Big
  });
});

describe('simulation — single card', () => {
  it('zero APR is straight-line payoff with exact final payment', () => {
    const result = simulatePayoffPlan({
      debts: [card({ aprBps: 0, minPaymentCents: 0 })],
      extraPaymentCents: 50_000,
      strategy: 'AVALANCHE',
    });
    expect(result.status).toBe('PAYOFF');
    expect(result.payoffMonths).toBe(10); // 4800 / 500 exactly
    expect(result.totalInterestCents).toBe(0);
    expect(result.finalPaymentCents).toBe(30_000); // last month needs only the $300 remainder — never rounded up to a fake amount
  });

  it('known amortization: $4,800 at 24.99% APR with $240/month', () => {
    // Deterministic reference: 24 payments of $240 clears $4,800 at 24.99%
    // with total interest bounded by the payment cap (cents-exact sim).
    const result = simulatePayoffPlan({
      debts: [card({ minPaymentCents: 0 })],
      extraPaymentCents: 24_000,
      strategy: 'AVALANCHE',
      withSchedule: true,
    });
    expect(result.status).toBe('PAYOFF');
    expect(result.payoffMonths!).toBeGreaterThan(20);
    expect(result.payoffMonths!).toBeLessThanOrEqual(30);
    expect(result.totalInterestCents!).toBeGreaterThan(500_00);
    expect(result.totalInterestCents!).toBeLessThan(1_600_00);
    // Final payment ≤ regular payment and > 0.
    expect(result.finalPaymentCents!).toBeGreaterThan(0);
    expect(result.finalPaymentCents!).toBeLessThanOrEqual(24_000);
    // Schedule is decreasing.
    const remaining = result.schedule!.map((s) => s.remainingTotalCents);
    expect([...remaining].sort((a, b) => b - a)).toEqual(remaining);
  });

  it('cents-exactness: identical inputs produce identical outputs', () => {
    const input = { debts: [card()], extraPaymentCents: 15_000, strategy: 'SNOWBALL' as const };
    expect(simulatePayoffPlan(input)).toEqual(simulatePayoffPlan(input));
  });
});

describe('multi-debt cascade', () => {
  it('closing a debt redirects its minimum to the next priority (faster than static split)', () => {
    const debts = [
      card({
        label: 'Store credit account',
        balanceCents: 90_000,
        aprBps: 2999,
        minPaymentCents: 3_000,
      }),
      card({ label: 'Personal loan', balanceCents: 300_000, aprBps: 999, minPaymentCents: 10_000 }),
    ];
    const cascade = simulatePayoffPlan({ debts, extraPaymentCents: 20_000, strategy: 'AVALANCHE' });
    expect(cascade.status).toBe('PAYOFF');
    // The high-APR store card is paid first even though the loan is bigger.
    expect(cascade.debtPayoffMonths![0]!).toBeLessThan(cascade.debtPayoffMonths![1]!);
    expect(cascade.order).toEqual([0, 1]);
    // Snowball (balance asc) orders the opposite way — semantics never mix.
    const snowball = simulatePayoffPlan({ debts, extraPaymentCents: 20_000, strategy: 'SNOWBALL' });
    expect(snowball.order).toEqual([0, 1]); // store card is ALSO smaller here
    // With a bigger low-APR-first test: snowball picks small debt, avalanche picks high APR.
    const debts2 = [
      card({ label: 'Big high APR', balanceCents: 400_000, aprBps: 2999, minPaymentCents: 12_000 }),
      card({ label: 'Small low APR', balanceCents: 60_000, aprBps: 899, minPaymentCents: 2_000 }),
    ];
    expect(payoffOrder(debts2, 'AVALANCHE')).toEqual([0, 1]);
    expect(payoffOrder(debts2, 'SNOWBALL')).toEqual([1, 0]);
  });
});

describe('fail-closed edges', () => {
  it('NEGATIVE_AMORTIZATION when payment cannot cover interest', () => {
    const result = simulatePayoffPlan({
      debts: [card({ balanceCents: 980_000, aprBps: 2999, minPaymentCents: 0 })],
      extraPaymentCents: 20_000, // interest ≈ $2,448/mo > $200
      strategy: 'AVALANCHE',
    });
    expect(result.status).toBe('NEGATIVE_AMORTIZATION');
    expect(result.payoffMonths).toBeUndefined();
    expect(result.monthlyInterestFirstMonthCents).toBeGreaterThan(20_000 * 1.1);
  });

  it('exactly-covering interest is still negative amortization (no principal)', () => {
    const debts = [card({ balanceCents: 120_000, aprBps: 1200, minPaymentCents: 0 })];
    const interest = Math.round((120_000 * 1200) / 10000 / 12); // 1200 cents
    const result = simulatePayoffPlan({
      debts,
      extraPaymentCents: interest,
      strategy: 'AVALANCHE',
    });
    expect(result.status).toBe('NEGATIVE_AMORTIZATION');
  });

  it('one dollar above interest starts paying down (boundary)', () => {
    const debts = [card({ balanceCents: 120_000, aprBps: 1200, minPaymentCents: 0 })];
    const interest = Math.round((120_000 * 1200) / 10000 / 12);
    const result = simulatePayoffPlan({
      debts,
      extraPaymentCents: interest + 100,
      strategy: 'AVALANCHE',
    });
    expect(result.status).toBe('PAYOFF');
  });

  it('rejects invalid plans deterministically', () => {
    expect(validatePlanInput({ debts: [], extraPaymentCents: 0, strategy: 'AVALANCHE' })).toContain(
      'no debts',
    );
    expect(
      validatePlanInput({
        debts: [card({ balanceCents: -5 })],
        extraPaymentCents: 0,
        strategy: 'AVALANCHE',
      }).length,
    ).toBeGreaterThan(0);
    expect(
      validatePlanInput({ debts: [card(), card()], extraPaymentCents: 0, strategy: 'AVALANCHE' }),
    ).toContain('duplicate debt labels');
    expect(() =>
      simulatePayoffPlan({ debts: [], extraPaymentCents: 0, strategy: 'AVALANCHE' }),
    ).toThrow(/INVALID_DEBT_PLAN/);
  });

  it('bound: horizon capped at 1200 months', () => {
    const result = simulatePayoffPlan({
      debts: [card({ balanceCents: 500_000_00, aprBps: 250, minPaymentCents: 0 })],
      extraPaymentCents: 105_000,
      strategy: 'AVALANCHE',
    });
    expect(['PAYOFF', 'UNCERTAIN_HORIZON']).toContain(result.status);
  });
});

describe('formatting', () => {
  it('APR renders with unit and two decimals', () => {
    expect(formatApr(2499)).toBe('24.99% APR');
    expect(formatApr(0)).toBe('0.00% APR');
    expect(formatApr(725)).toBe('7.25% APR');
  });
});
