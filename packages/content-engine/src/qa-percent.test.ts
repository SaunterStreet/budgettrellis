import { describe, expect, it } from 'vitest';
import { runQa, displayPercent, type QaInput } from './qa';

/**
 * Regression: article QA blocked by percent.percent expected 8.33 vs
 * computed 8.333333333333332. The article declares percentages at the
 * product's 2-decimal display precision; the validator must honor that
 * contract while still failing genuinely incorrect percentages. Money
 * calculations keep cent-level tolerance.
 */

function qaWith(check: {
  kind: string;
  inputs: Record<string, number>;
  expect: Record<string, number>;
}) {
  const input: QaInput = {
    title: 'Test article title',
    slug: 'test-article-title',
    excerpt: 'A perfectly fine excerpt for the regression test.',
    seoDescription: 'A perfectly fine description.',
    blocks: [{ type: 'example', title: 'x', body: 'b', result: 'r', check: check as never }],
    claims: [],
  };
  return runQa(input, { existingSlugs: new Set(), existingTitles: new Set(), otherExcerpts: [] });
}

describe('displayPercent contract', () => {
  it('EXACT production case: 8.33 vs 8.333333333333332 passes', () => {
    expect(displayPercent(8.333333333333332)).toBe(8.33);
    const report = qaWith({
      kind: 'percent',
      inputs: { value: 50, total: 600 },
      expect: { percent: 8.33 },
    });
    expect(report.checks.find((c) => c.id === 'calculations')?.passed === true).toBe(true);
    expect(report.checks.find((c) => c.id === 'calculations')?.message ?? '').not.toContain(
      'percent.percent',
    );
  });

  it('exact percentages pass (integer and exact-decimal)', () => {
    expect(displayPercent(50)).toBe(50);
    expect(displayPercent(12.5)).toBe(12.5);
    const r1 = qaWith({
      kind: 'percent',
      inputs: { value: 25, total: 200 },
      expect: { percent: 12.5 },
    });
    expect(r1.checks.find((c) => c.id === 'calculations')?.message ?? '').not.toContain(
      'percent.percent',
    );
  });

  it('repeating decimals: 2/3, 1/6, 1/7 display-round consistently', () => {
    expect(displayPercent((2 / 3) * 100)).toBe(66.67);
    expect(displayPercent((1 / 6) * 100)).toBe(16.67);
    expect(displayPercent(100 / 7)).toBe(14.29);
    const r = qaWith({
      kind: 'percent',
      inputs: { value: 2, total: 3 },
      expect: { percent: 66.67 },
    });
    expect(r.checks.find((c) => c.id === 'calculations')?.message ?? '').not.toContain(
      'percent.percent',
    );
  });

  it('boundary rounding: 8.335 rounds up to 8.34; 8.334 rounds down to 8.33', () => {
    expect(displayPercent(8.335)).toBe(8.34);
    expect(displayPercent(8.334)).toBe(8.33);
    // 8.325 in binary is 8.32499999... — the EPSILON bump makes the contract deterministic half-up.
  });

  it('a genuinely incorrect percentage still FAILS', () => {
    const report = qaWith({
      kind: 'percent',
      inputs: { value: 50, total: 600 },
      expect: { percent: 8.5 },
    });
    expect(
      (report.checks.find((c) => c.id === 'calculations')?.message ?? '').includes(
        'percent.percent',
      ),
    ).toBe(true);
    const wrong = qaWith({
      kind: 'percent',
      inputs: { value: 25, total: 200 },
      expect: { percent: 13 },
    });
    expect(
      (wrong.checks.find((c) => c.id === 'calculations')?.message ?? '').includes(
        'percent.percent',
      ),
    ).toBe(true);
  });

  it('a percent off by exactly one display step (8.34 vs 8.33) still fails — no tolerance widening', () => {
    const report = qaWith({
      kind: 'percent',
      inputs: { value: 50, total: 600 },
      expect: { percent: 8.34 },
    });
    expect(
      (report.checks.find((c) => c.id === 'calculations')?.message ?? '').includes(
        'percent.percent',
      ),
    ).toBe(true);
  });

  it('money calculations remain unchanged (cent-level tolerance, no display rounding)', () => {
    // 400/6 = 66.666... — savings-goal rounds to cents 66.67 and passes exactly.
    const r = qaWith({
      kind: 'savings-goal',
      inputs: { goalDollars: 400, months: 6 },
      expect: { monthlyDollars: 66.67 },
    });
    expect(r.checks.find((c) => c.id === 'calculations')?.message ?? '').not.toContain(
      'savings-goal',
    );
    // A cent-level miss still fails.
    const bad = qaWith({
      kind: 'savings-goal',
      inputs: { goalDollars: 400, months: 6 },
      expect: { monthlyDollars: 66.68 },
    });
    expect(
      (bad.checks.find((c) => c.id === 'calculations')?.message ?? '').includes(
        'savings-goal.monthlyDollars',
      ),
    ).toBe(true);
  });

  it('total=0 percent computes 0 and matches 0', () => {
    const r = qaWith({ kind: 'percent', inputs: { value: 5, total: 0 }, expect: { percent: 0 } });
    expect(r.checks.find((c) => c.id === 'calculations')?.message ?? '').not.toContain(
      'percent.percent',
    );
  });
});
