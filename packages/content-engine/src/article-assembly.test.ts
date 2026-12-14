import { describe, expect, it } from 'vitest';
import { assemblePlanArticle } from './article-assembly';
import { planFixture } from './fixtures/content-plan-test-helpers';
import type { Block } from './blocks';
const first: Block = {
  type: 'list',
  ordered: true,
  items: ['List the bills due.', 'Mark each as covered.'],
};
const second: Block = {
  type: 'table',
  columns: ['Expense', 'Amount'],
  rows: [
    ['Insurance', ''],
    ['Repairs', ''],
  ],
};
describe('canonical article assembly', () => {
  const { plan } = planFixture({
    id: 'article',
    title: 'Plan bills',
    content: { blocks: [first, { type: 'paragraph', text: 'Explain the bills.' }, second] },
  });
  it('places each unchanged canonical object in its source section exactly once', () => {
    const result = assemblePlanArticle(
      [
        { type: 'heading', level: 2, text: 'Source section 0' },
        first,
        { type: 'paragraph', text: 'Explain the bills.' },
        { type: 'heading', level: 2, text: 'Source section 1' },
        second,
      ],
      plan,
    );
    const bound = result.filter((b) => b.sourceObjectId);
    expect(bound.map((b) => b.sourceObjectId)).toEqual(plan.objects.map((o) => o.id));
    const firstIndex = result.findIndex((b) => b.sourceObjectId === plan.objects[0]!.id);
    const secondIndex = result.findIndex(
      (b) => b.sourceObjectId === plan.objects.find((o) => o.block.type === 'table')!.id,
    );
    expect(firstIndex).toBe(1);
    expect(secondIndex).toBeGreaterThan(
      result.findIndex((b) => b.type === 'heading' && b.text === 'Source section 1'),
    );
    expect(result.filter((b) => b.type === 'list')).toHaveLength(1);
    expect(result.filter((b) => b.type === 'table')).toHaveLength(1);
  });
  it('retains every source object if generated headings differ and leaves non-identical prose untouched', () => {
    const explanatory: Block = {
      type: 'list',
      ordered: false,
      items: ['List the bills due soon.', 'Mark covered bills.'],
    };
    const result = assemblePlanArticle(
      [{ type: 'heading', level: 2, text: 'An unmatched heading' }, explanatory],
      plan,
    );
    expect(result[1]).toEqual(explanatory);
    expect(result.filter((b) => b.sourceObjectId)).toHaveLength(plan.objects.length);
    expect(result.slice(-plan.objects.length)).toEqual(
      plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })),
    );
  });
});
