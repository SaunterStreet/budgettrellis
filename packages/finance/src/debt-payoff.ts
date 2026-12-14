/**
 * Deterministic debt-payoff authority (V4 domain expansion #1).
 *
 * ALL debt arithmetic for the Creative Engine lives here. Director/Critic/
 * renderer never compute interest, payoff time, or payment totals.
 *
 * Assumptions (documented simplifications, not lender precision):
 *  - monthly period, payment at END of month (interest accrues first);
 *  - monthly rate = APR / 12 (no daily compounding);
 *  - integer cents; per-debt monthly interest rounded half-up to the cent;
 *  - when a debt closes, its minimum redirects to the next priority (cascade);
 *  - final month's payment may be smaller than the regular payment (surfaced);
 *  - horizon bound 1200 months → beyond that the horizon is UNCERTAIN;
 *  - if any month's scheduled payment cannot cover accrued interest
 *    (aggregate), the plan is NEGATIVE_AMORTIZATION and NO payoff horizon
 *    is returned (fail closed).
 */

export interface DebtInput {
  label: string;
  balanceCents: number;
  /** Annual percentage rate in basis points, e.g. 2499 = 24.99% APR. */
  aprBps: number;
  minPaymentCents: number;
}

export type PayoffStrategy = 'AVALANCHE' | 'SNOWBALL';

export interface PayoffMonthDetail {
  month: number;
  interestCents: number;
  principalCents: number;
  remainingTotalCents: number;
}

export interface DebtPayoffResult {
  status: 'PAYOFF' | 'NEGATIVE_AMORTIZATION' | 'UNCERTAIN_HORIZON';
  /** 1-based month index when the aggregate balance reaches zero. */
  payoffMonths?: number;
  totalInterestCents?: number;
  /** Actual last payment (may be smaller than the regular payment). */
  finalPaymentCents?: number;
  /** Per-debt payoff month by input index. */
  debtPayoffMonths?: number[];
  /** Deterministic priority order (input indices, first = highest priority). */
  order: number[];
  monthlyInterestFirstMonthCents: number;
  schedule?: PayoffMonthDetail[];
}

export const MAX_HORIZON_MONTHS = 1200;

/** Internal cents rounding (savings-goal already exports the public roundCents). */
function roundCents(value: number): number {
  return Math.round(value + Number.EPSILON);
}

/** Deterministic ordering. AVALANCHE: APR desc → balance asc → label asc.
 *  SNOWBALL: balance asc → APR desc → label asc. Ties are stable by label. */
export function payoffOrder(debts: DebtInput[], strategy: PayoffStrategy): number[] {
  const indices = debts.map((_, i) => i);
  const cmp = (a: number, b: number) => {
    const da = debts[a]!;
    const db = debts[b]!;
    if (strategy === 'AVALANCHE') {
      if (da.aprBps !== db.aprBps) return db.aprBps - da.aprBps;
      if (da.balanceCents !== db.balanceCents) return da.balanceCents - db.balanceCents;
    } else {
      if (da.balanceCents !== db.balanceCents) return da.balanceCents - db.balanceCents;
      if (da.aprBps !== db.aprBps) return db.aprBps - da.aprBps;
    }
    return da.label < db.label ? -1 : da.label > db.label ? 1 : a - b;
  };
  return indices.sort(cmp);
}

export interface PlanInput {
  debts: DebtInput[];
  extraPaymentCents: number;
  strategy: PayoffStrategy;
  /** Collect an amortization schedule (offline proof / QA only). */
  withSchedule?: boolean;
}

export function validatePlanInput(input: PlanInput): string[] {
  const errors: string[] = [];
  if (!Array.isArray(input.debts) || input.debts.length === 0) errors.push('no debts');
  if (input.debts.length > 6) errors.push('more than six debts');
  const labels = new Set<string>();
  for (const [i, d] of (input.debts ?? []).entries()) {
    if (!d.label || d.label.length > 42 || !/^[A-Za-z0-9 .,&'/-]+$/.test(d.label))
      errors.push(`debt ${i}: invalid label`);
    labels.add(d.label);
    if (!Number.isInteger(d.balanceCents) || d.balanceCents <= 0)
      errors.push(`debt ${i}: balance must be positive integer cents`);
    if (!Number.isInteger(d.aprBps) || d.aprBps < 0 || d.aprBps > 399900)
      errors.push(`debt ${i}: APR out of range`);
    if (!Number.isInteger(d.minPaymentCents) || d.minPaymentCents < 0)
      errors.push(`debt ${i}: minimum must be non-negative integer cents`);
  }
  if (labels.size !== (input.debts?.length ?? 0)) errors.push('duplicate debt labels');
  if (!Number.isInteger(input.extraPaymentCents) || input.extraPaymentCents < 0)
    errors.push('extra payment must be non-negative integer cents');
  return errors;
}

/** Simulate the payoff plan. Deterministic; cents-exact. */
export function simulatePayoffPlan(input: PlanInput): DebtPayoffResult {
  const errors = validatePlanInput(input);
  if (errors.length) throw new Error('INVALID_DEBT_PLAN: ' + errors.join('; '));
  const order = payoffOrder(input.debts, input.strategy);
  const balances = input.debts.map((d) => d.balanceCents);
  const totalMinimum = input.debts.reduce((s, d) => s + d.minPaymentCents, 0);
  const monthlyBudget = totalMinimum + input.extraPaymentCents;
  const debtPayoffMonths: number[] = input.debts.map(() => -1);
  const schedule: PayoffMonthDetail[] = [];

  let month = 0;
  let totalInterest = 0;
  let firstMonthInterest = -1;
  let finalPayment = 0;

  while (balances.some((b) => b > 0)) {
    if (month >= MAX_HORIZON_MONTHS)
      return {
        status: 'UNCERTAIN_HORIZON',
        order,
        monthlyInterestFirstMonthCents: firstMonthInterest,
      };
    month += 1;
    // Interest accrues first (end-of-month payment model).
    let monthInterest = 0;
    for (const i of order) {
      if (balances[i]! <= 0) continue;
      const interest = roundCents((balances[i]! * input.debts[i]!.aprBps) / 10000 / 12);
      balances[i]! += interest;
      monthInterest += interest;
    }
    if (firstMonthInterest < 0) firstMonthInterest = monthInterest;
    if (monthlyBudget <= monthInterest) {
      // Scheduled payment cannot cover this month's interest → the balance
      // would grow. Fail closed: no payoff horizon exists.
      return {
        status: 'NEGATIVE_AMORTIZATION',
        order,
        monthlyInterestFirstMonthCents: monthInterest,
      };
    }
    let budget = monthlyBudget;
    // Minimums first (all live debts), then extra cascades by priority.
    for (let i = 0; i < balances.length; i++) {
      if (balances[i]! <= 0) continue;
      const pay = Math.min(input.debts[i]!.minPaymentCents, balances[i]!, budget);
      balances[i]! -= pay;
      budget -= pay;
    }
    let extra = Math.min(input.extraPaymentCents, budget);
    for (const i of order) {
      if (extra <= 0) break;
      if (balances[i]! <= 0) continue;
      const pay = Math.min(balances[i]!, extra);
      balances[i]! -= pay;
      extra -= pay;
    }
    // Any residual budget (all debts closed) is ignored; the final payment is
    // the amount actually needed this month.
    finalPayment = monthlyBudget - Math.max(0, extra);
    totalInterest += monthInterest;
    for (let i = 0; i < balances.length; i++) {
      if (balances[i]! <= 0 && debtPayoffMonths[i] === -1) debtPayoffMonths[i] = month;
    }
    if (input.withSchedule && schedule.length < 12) {
      schedule.push({
        month,
        interestCents: monthInterest,
        principalCents: monthlyBudget - monthInterest,
        remainingTotalCents: balances.reduce((s, b) => s + Math.max(0, b), 0),
      });
    }
  }

  return {
    status: 'PAYOFF',
    payoffMonths: month,
    totalInterestCents: totalInterest,
    finalPaymentCents: finalPayment,
    debtPayoffMonths,
    order,
    monthlyInterestFirstMonthCents: firstMonthInterest,
    ...(input.withSchedule ? { schedule } : {}),
  };
}

/**
 * Exact remaining aggregate balance after `month` months of the plan (same
 * simulation, stopped early). Deterministic; for honest milestone rendering
 * — never a linear approximation dressed up as amortization.
 */
export function remainingBalanceAt(input: PlanInput, month: number): number | null {
  const errors = validatePlanInput(input);
  if (errors.length || !Number.isInteger(month) || month < 0) return null;
  const order = payoffOrder(input.debts, input.strategy);
  const balances = input.debts.map((d) => d.balanceCents);
  const totalMinimum = input.debts.reduce((s, d) => s + d.minPaymentCents, 0);
  const monthlyBudget = totalMinimum + input.extraPaymentCents;
  for (let m = 0; m < month; m++) {
    let monthInterest = 0;
    for (const i of order) {
      if (balances[i]! <= 0) continue;
      const interest = roundCents((balances[i]! * input.debts[i]!.aprBps) / 10000 / 12);
      balances[i]! += interest;
      monthInterest += interest;
    }
    if (monthlyBudget <= monthInterest) return null; // negative amortization
    let budget = monthlyBudget;
    for (let i = 0; i < balances.length; i++) {
      if (balances[i]! <= 0) continue;
      const pay = Math.min(input.debts[i]!.minPaymentCents, balances[i]!, budget);
      balances[i]! -= pay;
      budget -= pay;
    }
    let extra = Math.min(input.extraPaymentCents, budget);
    for (const i of order) {
      if (extra <= 0) break;
      if (balances[i]! <= 0) continue;
      const pay = Math.min(balances[i]!, extra);
      balances[i]! -= pay;
      extra -= pay;
    }
  }
  return balances.reduce((s, b) => s + Math.max(0, b), 0);
}

export const formatApr = (aprBps: number): string => `${(aprBps / 100).toFixed(2)}% APR`;
export const formatUsdCents = (cents: number): string =>
  `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const formatUsdCentsShort = (cents: number): string =>
  `$${Math.round(cents / 100).toLocaleString('en-US')}`;
