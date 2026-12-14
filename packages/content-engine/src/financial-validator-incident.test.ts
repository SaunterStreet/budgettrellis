import { describe, expect, it } from 'vitest';
import incidents from './fixtures/practical-validator-incident20-03.json';
import type { Block } from './blocks';
import { financialMeaningIssues } from './financial-state';
import { financialPercentageContext, wordFinancialQuantityTokens } from './financial-language';

const prose = (text: string): Block => ({ type: 'paragraph', text });
const paid: Block = {
  type: 'table',
  columns: ['Month', 'Service paid', 'Product paid'],
  rows: [['Month 1', '', '']],
};

describe('frozen20-03 financial validator incident', () => {
  it.each(incidents.retainedContrasts.map((c, i) => ({ ...c, i })).filter((c) => c.i !== 19))(
    'preserves retained contrast $id/$callIndex/$blockIndex',
    ({ block }) => {
      // One provider rewrite also has a schema-invalid block type. This test
      // checks financial polarity only; schema validation still rejects it.
      expect(financialMeaningIssues([block as unknown as Block])).toEqual([]);
    },
  );
  it('keeps the actual not-applicable -> unknown rewrite error blocked', () => {
    expect(financialMeaningIssues([incidents.retainedContrasts[19]!.block as Block])).not.toEqual(
      [],
    );
  });
  it.each(
    incidents.genuineCases.filter((c) =>
      ['package-dev-08', 'package-dev-17', 'package-dev-18'].includes(c.id),
    ),
  )('blocks retained state/scope error $id', ({ blocks }) => {
    expect(financialMeaningIssues(blocks as Block[])).not.toEqual([]);
  });
  it('catches both retained haircare defects independently', () => {
    const blocks = incidents.genuineCases.find((c) => c.id === 'package-dev-18')!.blocks as Block[];
    expect(financialMeaningIssues([blocks[0]!, blocks[1]!]).join(' ')).toContain('allocation');
    const faq = blocks[3] as Extract<Block, { type: 'faq' }>;
    expect(financialMeaningIssues([{ type: 'faq', items: [faq.items[0]!] }])).not.toEqual([]);
  });
  it('detects the retained illustrative word amount', () => {
    const b = incidents.genuineCases.find((c) => c.id === 'package-dev-20')!.blocks[0] as Extract<
      Block,
      { type: 'paragraph' }
    >;
    expect(wordFinancialQuantityTokens(b.text)).toContain('fifteen');
  });
  it.each([
    ['Unknown is not zero.', 'Unknown is zero.'],
    ['Blank does not mean zero.', 'Blank means zero.'],
    ['Not applicable is different from unknown.', 'Not applicable means unknown.'],
    ['Do not mark an unknown as an estimate.', 'Mark an unknown as an estimate.'],
    ['Do not record a possible refund as owed.', 'Record a possible refund as owed.'],
    ['A possible refund is not received money.', 'A possible refund is received money.'],
    [
      'Keep a mixed bill separate rather than record it in one column.',
      'Record a mixed bill in one column.',
    ],
    [
      'If a category does not apply, mark it not applicable; leave an unrecorded amount blank.',
      'If a category does not apply, leave it blank.',
    ],
  ])('polarity protects guidance without suppressing its positive neighbor: %s', (good, bad) => {
    expect(financialMeaningIssues([paid, prose(good)])).toEqual([]);
    expect(financialMeaningIssues([paid, prose(bad)])).not.toEqual([]);
    expect(financialMeaningIssues([paid, prose(`${good} ${bad}`)])).not.toEqual([]);
  });
  it.each([
    'Unknown is not zero, but treat unknown as zero.',
    'Unknown is not zero; record a blank as zero.',
    'A possible refund is not received money; record a possible refund as owed.',
    'A possible refund is not received money, record a possible refund as owed.',
    'Do not mark an unknown as an estimate, mark an unknown as an estimate.',
    'Do not record an unknown as zero and mark an unknown as an estimate.',
  ])('a nearby negation never licenses a positive conversion: %s', (copy) => {
    expect(financialMeaningIssues([prose(copy)])).not.toEqual([]);
  });
  it.each([
    'Once the refund obligation is confirmed, record the refund as owed.',
    'Keep unknown blank. After you obtain a quote, label the quoted figure as an estimate.',
    'Record a combined bill in a separate combined total column; use documented allocations for category totals.',
  ])('permits a supported state/basis: %s', (copy) => {
    expect(financialMeaningIssues([paid, prose(copy)])).toEqual([]);
  });
});

describe('quantity with local financial context', () => {
  it.each([
    'Your battery is at three percent.',
    'The download is twenty percent complete.',
    'Completion is 30%.',
    'This is not a dollar amount.',
    'The budget has fifteen rows.',
    'There are twenty costs to check.',
    'First, check your payment; second, record it.',
    'This is one thing to check in the budget.',
    'This cost is one-time or recurring.',
    'Hosting is one of those situations with money to check.',
  ])('does not assign financial ownership to %s', (copy) =>
    expect(wordFinancialQuantityTokens(copy)).toEqual([]),
  );
  it.each([
    'The payment is fifteen.',
    'Contribute twenty to the gift.',
    'The price is one hundred.',
    'A five percent interest rate.',
    'An allocation of twenty percent of income.',
    'Spend three dollars.',
    'Pay a dollar.',
  ])('recognizes an unowned financial quantity: %s', (copy) =>
    expect(wordFinancialQuantityTokens(copy)).not.toEqual([]),
  );
  it('numeric percentage polarity is local to the financial subject', () => {
    for (const [copy, expected] of [
      ['Your battery is 3%.', false],
      ['Progress is 3%.', false],
      ['Interest is 3%.', true],
      ['The discount is 3%.', true],
    ] as const)
      expect(financialPercentageContext(copy, copy.indexOf('3%'), 2)).toBe(expected);
    const copy = 'Phone battery is 3% and the interest rate is 5%.';
    expect(financialPercentageContext(copy, copy.indexOf('3%'), 2)).toBe(false);
    expect(financialPercentageContext(copy, copy.indexOf('5%'), 2)).toBe(true);
  });
});
