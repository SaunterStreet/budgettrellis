/**
 * DEBT_PAYOFF domain facts for the Creative Engine (V4 domain expansion #1).
 *
 * Canonical facts come ONLY from structured machine-checked article blocks
 * (`debt-payoff` example checks) or explicit offline fixtures. Derived facts
 * come ONLY from the deterministic finance layer (@budgettrellis/finance).
 * No prose parsing, no AI arithmetic, no orphan numerals.
 */
import {
  simulatePayoffPlan,
  payoffOrder,
  type DebtInput,
  type DebtPayoffResult,
  type PayoffStrategy,
} from '@budgettrellis/finance';

export type CreativeDomain = 'SAVINGS_GOAL' | 'DEBT_PAYOFF';

export interface DebtArticleCheck {
  kind: 'debt-payoff';
  inputs: {
    debts: DebtInput[];
    extraPaymentCents: number;
    strategy: PayoffStrategy;
  };
}

export interface DebtFactSheet {
  domain: 'DEBT_PAYOFF';
  version: 'debt-facts@1';
  debts: DebtInput[];
  extraPaymentCents: number;
  strategy: PayoffStrategy;
  /** Derived — deterministic simulation result (never AI). */
  plan: DebtPayoffResult;
}

export function buildDebtFactSheet(input: {
  debts: DebtInput[];
  extraPaymentCents: number;
  strategy: PayoffStrategy;
}): DebtFactSheet | { error: string } {
  const plan = (() => {
    try {
      return simulatePayoffPlan({
        debts: input.debts,
        extraPaymentCents: input.extraPaymentCents,
        strategy: input.strategy,
      });
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'invalid plan' } as const;
    }
  })();
  if ('error' in plan) return { error: plan.error };
  return {
    domain: 'DEBT_PAYOFF',
    version: 'debt-facts@1',
    debts: input.debts.map((d) => ({ ...d })),
    extraPaymentCents: input.extraPaymentCents,
    strategy: input.strategy,
    plan,
  };
}

/** Extract from structured article blocks ONLY (no title parsing, no prose). */
export function debtFactSheetFromBlocks(
  blocks: readonly { type: string; check?: { kind?: string } }[],
): DebtFactSheet | null {
  for (const b of blocks) {
    if (b.type !== 'example' || !b.check || b.check.kind !== 'debt-payoff') continue;
    const inputs = (b.check as unknown as DebtArticleCheck).inputs;
    const sheet = buildDebtFactSheet(inputs);
    return 'error' in sheet ? null : sheet;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Fact ids + dictionary (provenance-tagged)
// ---------------------------------------------------------------------------

export interface DebtFactEntry {
  display: string;
  meaning: string;
  provenance: 'CANONICAL' | 'DERIVED';
}

export type DebtFactValues = Record<string, number>;
export type DebtFactDictionary = Record<string, DebtFactEntry>;

export function debtFactValues(sheet: DebtFactSheet): DebtFactValues {
  const values: DebtFactValues = {};
  for (const [i, d] of sheet.debts.entries()) {
    if (sheet.debts.length === 1) {
      values['debt_balance'] = d.balanceCents;
      values['debt_apr_bps'] = d.aprBps;
      values['debt_minimum'] = d.minPaymentCents;
    } else {
      values[`debt_balance_${i + 1}`] = d.balanceCents;
      values[`debt_apr_bps_${i + 1}`] = d.aprBps;
      values[`debt_minimum_${i + 1}`] = d.minPaymentCents;
    }
  }
  values['debt_extra_payment'] = sheet.extraPaymentCents;
  const totalBalance = sheet.debts.reduce((s, d) => s + d.balanceCents, 0);
  const totalMin = sheet.debts.reduce((s, d) => s + d.minPaymentCents, 0);
  values['debt_total_balance'] = totalBalance; // DERIVED (sum)
  values['debt_total_minimum'] = totalMin; // DERIVED (sum)
  values['debt_total_payment'] = totalMin + sheet.extraPaymentCents; // DERIVED
  if (sheet.plan.status === 'PAYOFF') {
    values['debt_payoff_months'] = sheet.plan.payoffMonths!;
    values['debt_total_interest'] = sheet.plan.totalInterestCents!;
    values['debt_final_payment'] = sheet.plan.finalPaymentCents!;
  }
  return values;
}

export function debtFactDictionary(sheet: DebtFactSheet): DebtFactDictionary {
  const money = (cents: number) =>
    `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const apr = (bps: number) => `${(bps / 100).toFixed(2)}% APR`;
  const dict: DebtFactDictionary = {};
  const values = debtFactValues(sheet);
  const single = sheet.debts.length === 1;
  for (const [i, d] of sheet.debts.entries()) {
    const suffix = single ? '' : `_${i + 1}`;
    dict[`debt_balance${suffix}`] = {
      display: money(d.balanceCents),
      meaning: `${d.label} balance`,
      provenance: 'CANONICAL',
    };
    dict[`debt_apr_bps${suffix}`] = {
      display: apr(d.aprBps),
      meaning: `${d.label} annual percentage rate`,
      provenance: 'CANONICAL',
    };
    dict[`debt_minimum${suffix}`] = {
      display: money(d.minPaymentCents),
      meaning: `${d.label} minimum monthly payment`,
      provenance: 'CANONICAL',
    };
  }
  dict['debt_extra_payment'] = {
    display: money(sheet.extraPaymentCents),
    meaning: 'planned extra payment each month, above all minimums',
    provenance: 'CANONICAL',
  };
  dict['debt_total_balance'] = {
    display: money(values['debt_total_balance']!),
    meaning: 'sum of all balances',
    provenance: 'DERIVED',
  };
  dict['debt_total_minimum'] = {
    display: money(values['debt_total_minimum']!),
    meaning: 'sum of minimum payments',
    provenance: 'DERIVED',
  };
  dict['debt_total_payment'] = {
    display: money(values['debt_total_payment']!),
    meaning: 'minimums plus the planned extra payment',
    provenance: 'DERIVED',
  };
  if (sheet.plan.status === 'PAYOFF') {
    dict['debt_payoff_months'] = {
      display: `${sheet.plan.payoffMonths} months`,
      meaning: 'deterministic payoff horizon under the documented assumptions',
      provenance: 'DERIVED',
    };
    dict['debt_total_interest'] = {
      display: money(sheet.plan.totalInterestCents!),
      meaning: 'deterministic total interest until payoff',
      provenance: 'DERIVED',
    };
    dict['debt_final_payment'] = {
      display: money(sheet.plan.finalPaymentCents!),
      meaning: 'actual final payment (may be smaller)',
      provenance: 'DERIVED',
    };
  }
  return dict;
}

/** Priority labels for rendering: input index order → display rows. */
export function debtPriorityRows(
  sheet: DebtFactSheet,
): { label: string; aprBps: number; balanceCents: number; rank: number }[] {
  return sheet.plan.order.map((inputIndex, rank) => {
    const d = sheet.debts[inputIndex]!;
    return { label: d.label, aprBps: d.aprBps, balanceCents: d.balanceCents, rank: rank + 1 };
  });
}

// ---------------------------------------------------------------------------
// Offline fixtures (synthetic — Phase 5)
// ---------------------------------------------------------------------------

export interface DebtFixture {
  id: 'single-card' | 'two-card-avalanche' | 'zero-apr' | 'insufficient-payment';
  sheet: DebtFactSheet;
}

function fixture(
  id: DebtFixture['id'],
  input: { debts: DebtInput[]; extraPaymentCents: number; strategy: PayoffStrategy },
): DebtFixture {
  const sheet = buildDebtFactSheet(input);
  if ('error' in sheet) throw new Error(`fixture ${id} invalid: ${sheet.error}`);
  return { id, sheet };
}

export const DEBT_FIXTURES: DebtFixture[] = [
  fixture('single-card', {
    debts: [
      { label: 'Visa credit card', balanceCents: 480_000, aprBps: 2499, minPaymentCents: 12_000 },
    ],
    extraPaymentCents: 12_000,
    strategy: 'AVALANCHE',
  }),
  fixture('two-card-avalanche', {
    debts: [
      { label: 'Store credit account', balanceCents: 90_000, aprBps: 2999, minPaymentCents: 3_000 },
      {
        label: 'Personal consolidation loan',
        balanceCents: 300_000,
        aprBps: 999,
        minPaymentCents: 10_000,
      },
    ],
    extraPaymentCents: 15_000,
    strategy: 'AVALANCHE',
  }),
  fixture('zero-apr', {
    debts: [
      { label: 'Medical payment plan', balanceCents: 180_000, aprBps: 0, minPaymentCents: 0 },
    ],
    extraPaymentCents: 45_000,
    strategy: 'AVALANCHE',
  }),
  fixture('insufficient-payment', {
    debts: [
      { label: 'Store credit account', balanceCents: 980_000, aprBps: 2999, minPaymentCents: 0 },
    ],
    extraPaymentCents: 20_000,
    strategy: 'AVALANCHE',
  }),
];

export const debtFixture = (id: DebtFixture['id']): DebtFixture =>
  DEBT_FIXTURES.find((f) => f.id === id)!;
export { payoffOrder };
