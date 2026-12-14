import { describe, it, expect } from 'vitest';
import {
  calculationRequestSchema,
  FORMULA_INPUTS,
  FORMULA_CATALOG,
  materializeCalculation,
} from './plan-catalog';

/**
 * Formula Registry Contract Tests — mechanically derived from FORMULA_INPUTS.
 * Every registered formula is automatically tested for: exact keys, missing
 * keys, extra keys, wrong types, valid computation. New formulas get tests
 * automatically.
 */

const validInputs: Record<string, Record<string, number>> = {
  'savings-goal': { goalDollars: 1200, months: 12 },
  'fifty-thirty-twenty': { income: 4000 },
  'emergency-fund': { monthlyEssentials: 2000, months: 6, monthlyContribution: 500 },
  'challenge-total': { days: 30, dailyDollars: 5 },
  percent: { value: 1, total: 4 },
};

describe('V6.2 Formula Registry Contract (derived from FORMULA_INPUTS)', () => {
  for (const [kind, inputs] of Object.entries(FORMULA_INPUTS)) {
    const requiredKeys = Object.keys(inputs);

    describe(`${kind}`, () => {
      it('valid inputs pass schema', () => {
        const request = {
          kind,
          purpose: 'ILLUSTRATIVE_ASSUMPTION',
          sourceSection: 0,
          inputs: validInputs[kind],
        };
        expect(calculationRequestSchema.safeParse(request).success).toBe(true);
      });

      it('valid inputs materialize into a block', () => {
        const request = {
          kind,
          purpose: 'ILLUSTRATIVE_ASSUMPTION',
          sourceSection: 0,
          inputs: validInputs[kind],
        };
        const block = materializeCalculation(request);
        expect(block.type).toBe('example');
        if (block.type === 'example') expect(block.check?.kind).toBe(kind);
      });

      it('missing each required key fails', () => {
        for (const key of requiredKeys) {
          const bad = { ...validInputs[kind] };
          delete bad[key];
          const request = {
            kind,
            purpose: 'ILLUSTRATIVE_ASSUMPTION',
            sourceSection: 0,
            inputs: bad,
          };
          expect(calculationRequestSchema.safeParse(request).success).toBe(false);
        }
      });

      it('extra unknown keys fail', () => {
        const bad = { ...validInputs[kind], extraKey: 100 };
        const request = { kind, purpose: 'ILLUSTRATIVE_ASSUMPTION', sourceSection: 0, inputs: bad };
        const result = calculationRequestSchema.safeParse(request);
        expect(result.success).toBe(false);
      });

      it('wrong types fail', () => {
        for (const key of requiredKeys) {
          const bad = { ...validInputs[kind], [key]: 'not-a-number' };
          const request = {
            kind,
            purpose: 'ILLUSTRATIVE_ASSUMPTION',
            sourceSection: 0,
            inputs: bad,
          };
          expect(calculationRequestSchema.safeParse(request).success).toBe(false);
        }
      });

      it('negative amounts fail where positivity is required', () => {
        for (const [key, schema] of Object.entries(inputs)) {
          const desc = String(schema._def.description ?? '');
          void desc;
          const bad = { ...validInputs[kind], [key]: -1 };
          const request = {
            kind,
            purpose: 'ILLUSTRATIVE_ASSUMPTION',
            sourceSection: 0,
            inputs: bad,
          };
          const result = calculationRequestSchema.safeParse(request);
          // Some keys allow zero (nonnegative) — negative should always fail for positive-only
          if (!kind.includes('percent') || key !== 'value') {
            expect(result.success).toBe(false);
          }
        }
      });
    });
  }

  it('invented proxy key names fail at schema level (the production failure)', () => {
    // Exact production incident: model used "annualExpense" instead of "goalDollars"
    const request = {
      kind: 'savings-goal',
      purpose: 'ILLUSTRATIVE_ASSUMPTION',
      sourceSection: 1,
      inputs: { months: 12, annualExpense: 600 },
    };
    expect(calculationRequestSchema.safeParse(request).success).toBe(false);
    // Multiple proxy keys also fail
    const request2 = {
      kind: 'savings-goal',
      purpose: 'ILLUSTRATIVE_ASSUMPTION',
      sourceSection: 4,
      inputs: { months: 12, annualExpense1: 600, annualExpense2: 300, annualExpense3: 1200 },
    };
    expect(calculationRequestSchema.safeParse(request2).success).toBe(false);
  });

  it('unsupported formula kind fails', () => {
    const request = {
      kind: 'compound-interest',
      purpose: 'ILLUSTRATIVE_ASSUMPTION',
      sourceSection: 0,
      inputs: { principal: 1000, rate: 5 },
    };
    expect(calculationRequestSchema.safeParse(request).success).toBe(false);
  });

  it('cadence rejected for non-savings-goal', () => {
    const request = {
      kind: 'percent',
      purpose: 'ILLUSTRATIVE_ASSUMPTION',
      sourceSection: 0,
      inputs: validInputs['percent'],
      cadence: 'MONTHLY',
    };
    expect(calculationRequestSchema.safeParse(request).success).toBe(false);
  });

  it('FORMULA_CATALOG exposes all kinds with required inputs', () => {
    expect(FORMULA_CATALOG.length).toBe(Object.keys(FORMULA_INPUTS).length);
    for (const entry of FORMULA_CATALOG) {
      expect(Object.keys(FORMULA_INPUTS).includes(entry.kind)).toBe(true);
      expect(entry.requiredInputs.length).toBeGreaterThan(0);
    }
  });
});
