import { describe, expect, it } from 'vitest';
import { assessSimilarity, checkBatchDiversity } from './variation';

/** Similarity Guard v2 + batch diversity rules (deterministic, no AI). */

const existing = [
  {
    id: 'a',
    headline: 'Save $5,000 This Year',
    family: 'NUMBER_HOOK',
    hookType: 'NUMBER',
    templateKey: 'number-hook.giant-number',
    visualStrategy: 'CODE_BIG_NUMBER',
  },
];

describe('similarity guard', () => {
  it('marks unrelated creatives UNIQUE', () => {
    const result = assessSimilarity(
      {
        id: 'b',
        headline: 'Paid Every 2 Weeks? Use This Plan',
        family: 'NUMBER_HOOK',
        hookType: 'QUESTION',
        templateKey: 'number-hook.paycheck-hero',
        visualStrategy: 'CODE_HEADLINE',
      },
      existing,
    );
    expect(result.state).toBe('UNIQUE');
  });

  it('warns on same-template + similar-field compositions', () => {
    const result = assessSimilarity(
      {
        id: 'b',
        headline: 'Save Five Thousand Dollars This Year',
        family: 'NUMBER_HOOK',
        hookType: 'NUMBER',
        templateKey: 'number-hook.giant-number',
        visualStrategy: 'CODE_BIG_NUMBER',
      },
      existing,
    );
    expect(result.state).toBe('SIMILAR_WARNING');
    expect(result.score).toBeGreaterThan(0.6);
  });

  it('blocks near-identical headlines on the same template', () => {
    const result = assessSimilarity(
      {
        id: 'b',
        headline: 'Save $5,000 This Year Fast',
        family: 'NUMBER_HOOK',
        hookType: 'NUMBER',
        templateKey: 'number-hook.giant-number',
        visualStrategy: 'CODE_BIG_NUMBER',
      },
      existing,
    );
    expect(result.state).toBe('DUPLICATE_BLOCKED');
  });

  it('never blocks on id itself', () => {
    expect(assessSimilarity({ ...existing[0]!, id: 'a' }, existing).state).toBe('UNIQUE');
  });
});

describe('batch diversity', () => {
  const base = (
    over: Partial<Parameters<typeof checkBatchDiversity>[0][number]> & { id: string },
  ) => ({
    headline: `Headline ${over.id}`,
    family: 'NUMBER_HOOK',
    hookType: 'NUMBER',
    templateKey: 'number-hook.giant-number',
    cta: 'Get the plan',
    visualStrategy: 'CODE_BIG_NUMBER',
    ...over,
  });

  it('passes a varied six', () => {
    const report = checkBatchDiversity([
      base({ id: '1', headline: 'Your $5K Year, Mapped Out' }),
      base({
        id: '2',
        headline: 'One Goal, Three Ways To Save It',
        family: 'COMPARISON',
        templateKey: 'comparison.cadence-table',
        hookType: 'COMPARISON',
        cta: 'Pick your cadence',
        visualStrategy: 'CODE_COMPARISON',
      }),
      base({
        id: '3',
        headline: 'The 12-Month $5K Challenge',
        family: 'SAVINGS_CHALLENGE',
        templateKey: 'savings-challenge.tracker',
        hookType: 'CHALLENGE',
        cta: 'Start month one',
        visualStrategy: 'CODE_CHART',
      }),
      base({
        id: '4',
        headline: 'Before Your Next Paycheck: Five Things',
        family: 'CHECKLIST',
        templateKey: 'checklist.utility-card',
        hookType: 'LIST',
        cta: 'Save this checklist',
        visualStrategy: 'CODE_CHECKLIST',
      }),
      base({
        id: '5',
        headline: 'Still Waiting For Extra Money?',
        family: 'EDITORIAL',
        templateKey: 'editorial.photo-cover',
        hookType: 'PROBLEM',
        cta: 'Read the plan',
        visualStrategy: 'RUNWAY_LIFESTYLE',
      }),
      base({
        id: '6',
        headline: 'Paid Every Two Weeks? Start Here',
        family: 'NUMBER_HOOK',
        templateKey: 'number-hook.paycheck-hero',
        hookType: 'NUMBER',
        cta: 'See the plan',
        visualStrategy: 'CODE_BIG_NUMBER',
      }),
    ]);
    expect(report.passed).toBe(true);
  });

  it('flags six of the same family/template', () => {
    const report = checkBatchDiversity([
      base({ id: '1' }),
      base({ id: '2' }),
      base({ id: '3' }),
      base({ id: '4' }),
      base({ id: '5' }),
      base({ id: '6' }),
    ]);
    expect(report.passed).toBe(false);
    expect(report.violations.join(' ')).toMatch(/family/);
    expect(report.violations.join(' ')).toMatch(/template/);
  });

  it('flags near-identical headlines inside one batch', () => {
    const report = checkBatchDiversity([
      base({ id: '1', headline: 'Save five thousand this year fast' }),
      base({
        id: '2',
        family: 'CHECKLIST',
        templateKey: 'checklist.utility-card',
        hookType: 'LIST',
        cta: 'Save this',
        headline: 'Save five thousand this year now',
      }),
    ]);
    expect(report.passed).toBe(false);
    expect(report.violations.join(' ')).toMatch(/too similar/);
  });

  it('flags a single shared CTA across a full batch', () => {
    const report = checkBatchDiversity([
      base({ id: '1', family: 'A' }),
      base({ id: '2', family: 'B' }),
      base({ id: '3', family: 'C' }),
      base({ id: '4', family: 'D' }),
    ]);
    expect(report.violations.join(' ')).toMatch(/one CTA/);
  });
});
