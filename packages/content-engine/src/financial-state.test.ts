import { describe, expect, it } from 'vitest';
import incidents from './fixtures/practical-financial-incident20.json';
import type { Block } from './blocks';
import {
  financialMeaningIssues,
  financialOperationIssues,
  FINANCIAL_STATES,
  type FinancialAmount,
  type FinancialState,
} from './financial-state';

const quantity = (extra: Partial<FinancialAmount> = {}): FinancialAmount => ({
  state: 'PAID',
  scope: 'PER_PERIOD',
  basis: 'same task:month',
  covers: ['quote'],
  value: 20,
  ...extra,
});
const text = (s: string): Block => ({ type: 'paragraph', text: s });
const paidRecord: Block = {
  type: 'table',
  columns: ['Month', 'What I paid'],
  rows: [['Month 1', '']],
};
const branches: Block = {
  type: 'table',
  columns: ['If', 'Choose'],
  rows: [
    ['Coverage: Yes AND Quoted cost is lower: Yes', 'Pass'],
    ['Coverage: No OR Quoted cost is lower: No', 'Per visit'],
  ],
};

describe('minimal financial state/scope operations', () => {
  it.each(FINANCIAL_STATES)('never silently converts %s to another financial state', (from) => {
    for (const to of FINANCIAL_STATES)
      expect(financialOperationIssues({ kind: 'RECORD', from, to })).toHaveLength(
        from === to ? 0 : 1,
      );
  });
  it.each(['UNKNOWN', 'EXPECTED', 'PLANNED', 'ESTIMATED', 'OWED'] as FinancialState[])(
    'requires confirmation before %s establishes paid',
    (from) => {
      expect(financialOperationIssues({ kind: 'RECORD', from, to: 'PAID' })).not.toEqual([]);
      expect(
        financialOperationIssues({ kind: 'RECORD', from, to: 'PAID', evidenceConfirmed: true }),
      ).toEqual([]);
    },
  );
  it('keeps zero explicit and unknown out of arithmetic', () => {
    for (const amount of [
      quantity({ state: 'UNKNOWN', value: 0 }),
      quantity({ state: 'ZERO', value: undefined }),
    ])
      expect(financialOperationIssues({ kind: 'SUM', amounts: [amount] })).not.toEqual([]);
    expect(
      financialOperationIssues({ kind: 'SUM', amounts: [quantity({ state: 'ZERO', value: 0 })] }),
    ).toEqual([]);
  });
  it('does not sum overlapping component/included/subtotal/total scopes', () => {
    const total = quantity({ scope: 'TOTAL', covers: ['materials', 'tools'] });
    for (const scope of ['COMPONENT', 'INCLUDED', 'SUBTOTAL'] as const)
      expect(
        financialOperationIssues({
          kind: 'SUM',
          amounts: [total, quantity({ scope, covers: ['tools'] })],
        }),
      ).not.toEqual([]);
    expect(
      financialOperationIssues({
        kind: 'SUM',
        amounts: [total, quantity({ scope: 'ADDITIONAL', covers: ['transport'] })],
      }),
    ).toEqual([]);
  });
  it('requires a common basis or a verified conversion for comparison/subtraction', () => {
    const amounts = [quantity(), quantity({ basis: 'same task:week' })];
    expect(financialOperationIssues({ kind: 'COMPARE', amounts })).not.toEqual([]);
    expect(
      financialOperationIssues({ kind: 'COMPARE', amounts, conversionVerified: true }),
    ).toEqual([]);
  });
  it('savings need a baseline and a lower actual amount; ties/estimates do not free money', () => {
    const baseline = quantity({ state: 'PLANNED', value: 30 });
    for (const actual of [
      quantity({ state: 'ESTIMATED' }),
      quantity({ value: 30 }),
      quantity({ value: 40 }),
    ])
      expect(financialOperationIssues({ kind: 'SAVING', amounts: [baseline, actual] })).not.toEqual(
        [],
      );
    expect(financialOperationIssues({ kind: 'SAVING', amounts: [baseline, quantity()] })).toEqual(
      [],
    );
  });
});

describe('retained ordinary financial failures, without topic exceptions', () => {
  it.each(incidents.articles)(
    '$id preserves nearby valid prose and catches the actual financial defect',
    (article) => {
      const issues = financialMeaningIssues(article.blocks as Block[]);
      expect(issues.length > 0, issues.join('; ')).toBe(article.expectedFinancialFailure);
    },
  );
  it.each([
    [
      'A blank means zero spending.',
      'A blank does not establish zero spending. Record confirmed zero explicitly.',
    ],
    [
      'If nothing was spent, leave the amount blank.',
      'If nothing was spent, record zero; leave an unrecorded amount unknown.',
    ],
    [
      'An expected payment counts as paid.',
      'An expected payment is not paid until its payment is confirmed.',
    ],
    [
      'Missing equipment becomes an additional cost.',
      'Missing equipment may be included; confirm any separate charge before adding it.',
    ],
    [
      'Cup schemes charge a refundable deposit.',
      'Confirm whether a cup scheme has refundable terms; a refund is money only after receipt.',
    ],
    [
      'Add the inclusive total and its included materials costs.',
      'Count the total once; do not add included materials again.',
    ],
    [
      'Compare monthly income with weekly costs.',
      'Convert weekly costs to the same monthly period before comparing with monthly income.',
    ],
  ])('rejects the direct error and accepts its valid neighbor: %s', (bad, good) => {
    expect(financialMeaningIssues([text(bad)])).not.toEqual([]);
    expect(financialMeaningIssues([text(good)])).toEqual([]);
  });
  it('a rough memory is not actual paid unless clearly marked as an estimate', () => {
    expect(
      financialMeaningIssues([
        paidRecord,
        text('If you remember roughly what it cost, write that.'),
      ]),
    ).not.toEqual([]);
    expect(
      financialMeaningIssues([
        paidRecord,
        text(
          'If you remember roughly what it cost, mark it as an estimate outside your actual paid totals.',
        ),
      ]),
    ).toEqual([]);
  });
  it('mixed receipts establish their total, not an undocumented allocation', () => {
    expect(
      financialMeaningIssues([
        paidRecord,
        text('Record the full mixed receipt amount as the category total.'),
      ]),
    ).not.toEqual([]);
    expect(
      financialMeaningIssues([
        paidRecord,
        text(
          'Keep the full mixed receipt amount separate; use only documented amounts for a category total.',
        ),
      ]),
    ).toEqual([]);
  });
  it('a fallback on coverage cannot imply positive savings', () => {
    expect(
      financialMeaningIssues([
        branches,
        text('If not, pay per visit and spend the difference elsewhere.'),
      ]),
    ).not.toEqual([]);
    expect(
      financialMeaningIssues([
        branches,
        text(
          'If not, pay per visit. Spend a difference only if a comparable lower actual cost confirms positive savings.',
        ),
      ]),
    ).toEqual([]);
  });
});
