import { describe, expect, it } from 'vitest';
import { buildFactSheet } from '@budgettrellis/creative-engine';
import { validateCtaDestination } from './concept-planning';

const facts = buildFactSheet({ title: 'Save $1,200 in a year', blocks: [] });

describe('V4.4 click-intent destination honesty', () => {
  it('blocks a calculator CTA when the article has no calculator block', () => {
    const issues = validateCtaDestination('USE_CALCULATOR', facts, [{ type: 'paragraph' }]);
    expect(issues.join(' ')).toMatch(/no calculator/);
  });

  it('allows a calculator CTA when the destination really has one', () => {
    expect(validateCtaDestination('USE_CALCULATOR', facts, [{ type: 'calculator' }])).toEqual([]);
    expect(validateCtaDestination('USE_CALCULATOR', facts, [{ type: 'example' }])).toEqual([]);
  });

  it('blocks year-map style CTAs when there is no month-by-month breakdown', () => {
    for (const ctaType of ['YEAR_MAP', 'MONTHLY_PLAN', 'FULL_BREAKDOWN'] as const) {
      const issues = validateCtaDestination(ctaType, null, [{ type: 'paragraph' }]);
      expect(issues.join(' ')).toMatch(/no month-by-month breakdown/);
    }
  });

  it('allows year-map style CTAs when the article carries the breakdown', () => {
    expect(validateCtaDestination('YEAR_MAP', facts, [])).toEqual([]);
    expect(validateCtaDestination('FULL_BREAKDOWN', facts, [{ type: 'paragraph' }])).toEqual([]);
  });

  it('never invents constraints for other CTA types', () => {
    expect(validateCtaDestination('SEE_THE_STEPS', facts, [{ type: 'paragraph' }])).toEqual([]);
    expect(validateCtaDestination(undefined, null, [])).toEqual([]);
  });
});
