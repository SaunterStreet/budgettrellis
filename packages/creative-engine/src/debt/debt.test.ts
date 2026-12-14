import { describe, expect, it } from 'vitest';
import {
  buildDebtFactSheet,
  debtFactSheetFromBlocks,
  debtFactValues,
  debtFactDictionary,
  debtFixture,
  DEBT_FIXTURES,
} from './debt-facts';
import { validateDebtMath, scanDebtCopySafety } from './debt-math';
import {
  DEBT_RECIPE_IDS,
  renderDebtRecipe,
  debtCapabilitiesFor,
  DEBT_RECIPE_STATUS,
} from './debt-recipes';

const single = debtFixture('single-card');
const two = debtFixture('two-card-avalanche');
const zero = debtFixture('zero-apr');
const insufficient = debtFixture('insufficient-payment');

describe('DebtFactSheet', () => {
  it('fixtures build deterministically with correct plan states', () => {
    expect(single.sheet.plan.status).toBe('PAYOFF');
    expect(two.sheet.plan.status).toBe('PAYOFF');
    expect(zero.sheet.plan.status).toBe('PAYOFF');
    expect(zero.sheet.plan.totalInterestCents).toBe(0);
    expect(insufficient.sheet.plan.status).toBe('NEGATIVE_AMORTIZATION');
  });

  it('derived facts only appear when the plan supports them (fail closed)', () => {
    const ok = debtFactValues(single.sheet);
    expect(ok['debt_payoff_months']).toBeGreaterThan(0);
    const bad = debtFactValues(insufficient.sheet);
    expect(bad['debt_payoff_months']).toBeUndefined();
    expect(bad['debt_total_interest']).toBeUndefined();
  });

  it('dictionary carries provenance and APR units', () => {
    const dict = debtFactDictionary(single.sheet);
    expect(dict['debt_apr_bps']!.display).toBe('24.99% APR');
    expect(dict['debt_apr_bps']!.provenance).toBe('CANONICAL');
    expect(dict['debt_payoff_months']!.provenance).toBe('DERIVED');
    const bad = debtFactDictionary(insufficient.sheet);
    expect(bad['debt_payoff_months']).toBeUndefined();
  });

  it('multi-debt fact ids are index-suffixed', () => {
    const values = debtFactValues(two.sheet);
    expect(values['debt_balance_1']).toBe(90_000);
    expect(values['debt_balance_2']).toBe(300_000);
  });

  it('extracts from structured article blocks only (no title parsing)', () => {
    const sheet = debtFactSheetFromBlocks([
      {
        type: 'example',
        check: {
          kind: 'debt-payoff',
          inputs: { debts: single.sheet.debts, extraPaymentCents: 12_000, strategy: 'AVALANCHE' },
        },
      },
    ] as never);
    expect(sheet?.domain).toBe('DEBT_PAYOFF');
    expect(
      debtFactSheetFromBlocks([
        {
          type: 'example',
          check: { kind: 'savings-goal', inputs: { goalDollars: 5000, months: 12 } },
        },
      ] as never),
    ).toBeNull();
    expect(debtFactSheetFromBlocks([])).toBeNull();
  });

  it('invalid plans fail construction with an explicit error', () => {
    expect(
      'error' in buildDebtFactSheet({ debts: [], extraPaymentCents: 0, strategy: 'AVALANCHE' }),
    ).toBe(true);
  });
});

describe('Debt Math Guard', () => {
  const values = debtFactDictionary(single.sheet);

  it('PASS when every figure traces to a fact (provenance)', () => {
    const result = validateDebtMath(
      [
        values['debt_balance']!.display,
        values['debt_extra_payment']!.display,
        'Pay it down month by month',
      ],
      single.sheet,
    );
    expect(result.status).toBe('PASS');
  });

  it('BLOCKS orphan amounts (no invented numbers)', () => {
    const result = validateDebtMath(['Pay off $3,000 faster'], single.sheet); // $3,000 is not a fact
    expect(result.status).toBe('BLOCKED');
    expect(result.orphanAmounts.join(' ').trim()).toContain('$3,000');
  });

  it('APR must be a canonical APR AND carry the unit', () => {
    expect(validateDebtMath(['24.99% APR on this card'], single.sheet).status).toBe('PASS');
    expect(validateDebtMath(['18.00% APR'], single.sheet).status).toBe('BLOCKED'); // not a canonical APR
    expect(validateDebtMath(['at 24.99%'], single.sheet).status).toBe('BLOCKED'); // bare rate without APR unit
  });

  it('payoff-month claims require the exact deterministic value', () => {
    const months = single.sheet.plan.payoffMonths!;
    expect(validateDebtMath([`Debt-free in ${months} months`], single.sheet).status).toBe('PASS');
    expect(validateDebtMath([`Debt-free in ${months + 5} months`], single.sheet).status).toBe(
      'BLOCKED',
    );
    // Rounding to a prettier number is also blocked (no fake precision).
    expect(validateDebtMath(['Debt-free in about 24 months'], single.sheet).status).toBe('BLOCKED');
  });

  it('NO payoff-month claims on a negative-amortization plan (fail closed)', () => {
    expect(validateDebtMath(['Debt-free in 42 months'], insufficient.sheet).status).toBe('BLOCKED');
    // But balance/APR/minimum facts remain valid on such a sheet.
    expect(
      validateDebtMath(
        [debtFactDictionary(insufficient.sheet)['debt_balance']!.display],
        insufficient.sheet,
      ).status,
    ).toBe('PASS');
  });

  it('copy safety: unsupported debt promises are flagged', () => {
    expect(scanDebtCopySafety(['Guaranteed debt free'])).toContain('guaranteed outcome');
    expect(scanDebtCopySafety(['The best strategy for you'])).toContain(
      'best-strategy claim without an objective criterion',
    );
    expect(scanDebtCopySafety(['You are 50% debt free'])).toBeTruthy();
    expect(scanDebtCopySafety(['One deterministic payoff order'])).toEqual([]);
  });
});

describe('Debt recipes (geometry contracts)', () => {
  it('all six recipes render on the single-card fixture with manifests', () => {
    for (const id of DEBT_RECIPE_IDS) {
      const render = renderDebtRecipe(id, single.sheet);
      expect(render.html.length, id).toBeGreaterThan(2000);
      expect(render.manifest.length, id).toBeGreaterThan(3);
      expect(render.texts.length, id).toBeGreaterThan(4);
      // Every render passes the debt Math Guard (no orphan numerals).
      expect(
        validateDebtMath(render.texts, single.sheet, {
          recipeDerivedCents: render.derivedAmountCents,
        }).status,
        id,
      ).toBe('PASS');
      expect(scanDebtCopySafety(render.texts), id).toEqual([]);
    }
  });

  it('payoff roadmap fails closed without a PAYOFF plan', () => {
    expect(() => renderDebtRecipe('debt.payoff-roadmap', insufficient.sheet)).toThrow(
      /requires a deterministic PAYOFF plan/,
    );
  });

  it('capacity: apr-reference caps at 3 debts; priority-stack at 4', () => {
    const six = buildDebtFactSheet({
      debts: [1, 2, 3, 4, 5, 6].map((i) => ({
        label: `Debt number ${i}`,
        balanceCents: 100_000 * i,
        aprBps: 1000 + i * 100,
        minPaymentCents: 5_000,
      })),
      extraPaymentCents: 30_000,
      strategy: 'AVALANCHE',
    });
    if ('error' in six) throw new Error(six.error);
    expect(() => renderDebtRecipe('debt.apr-reference', six)).toThrow(/DEBT_CAPACITY_FAIL/);
    expect(() => renderDebtRecipe('debt.priority-stack', six)).toThrow(/DEBT_CAPACITY_FAIL/);
    expect(() => renderDebtRecipe('debt.payment-split', six)).not.toThrow();
  });

  it('typed capability filtering: insufficient plan yields five recipes, not six', () => {
    const caps = debtCapabilitiesFor(insufficient.sheet);
    expect(caps).not.toContain('debt.payoff-roadmap');
    expect(caps.length).toBe(5);
    expect(debtCapabilitiesFor(single.sheet).length).toBe(6);
  });

  it('long real-world labels render without empty output (stress guard)', () => {
    const longSheet = buildDebtFactSheet({
      debts: [
        {
          label: 'Personal consolidation loan',
          balanceCents: 300_000,
          aprBps: 999,
          minPaymentCents: 10_000,
        },
        { label: 'Medical payment plan', balanceCents: 180_000, aprBps: 0, minPaymentCents: 5_000 },
      ],
      extraPaymentCents: 15_000,
      strategy: 'SNOWBALL',
    });
    if ('error' in longSheet) throw new Error(longSheet.error);
    for (const id of ['debt.priority-stack', 'debt.apr-reference'] as const) {
      const render = renderDebtRecipe(id, longSheet);
      expect(render.texts.join(' ')).toContain('Personal consolidation loan');
    }
  });

  it('recipes are MACHINE_VALID/AGENT_RECOMMENDED — never auto-certified', () => {
    for (const id of DEBT_RECIPE_IDS) {
      expect(['MACHINE_VALID', 'AGENT_RECOMMENDED'], id).toContain(DEBT_RECIPE_STATUS[id]);
    }
  });

  it('multi-fixture robustness: every fixture powers its capabilities (Phase 21)', () => {
    for (const fixture of DEBT_FIXTURES) {
      const caps = debtCapabilitiesFor(fixture.sheet);
      expect(caps.length, fixture.id).toBeGreaterThanOrEqual(5);
    }
  });
});

describe('Savings/debt isolation (Phase 22/50)', () => {
  it('debt facts never leak into the savings Math Guard vocabulary', async () => {
    // The savings guard validates against savings targets; a debt balance is
    // an orphan there — proving the authorities are separate by construction.
    const { buildFactSheet, validateCreativeMath } = await import('../facts');
    const savingsFacts = buildFactSheet({ title: 'How to Save $5,000 in a Year', blocks: [] })!;
    const debtBalance = debtFactValues(single.sheet)['debt_balance']!;
    const text = [`Owe $${(debtBalance / 100).toFixed(2)} today`];
    expect(validateCreativeMath(text, savingsFacts).status).toBe('BLOCKED');
  });
});
