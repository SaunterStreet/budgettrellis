import { expect, it } from 'vitest';
import { runQa, type QaInput } from './qa';
import { type Block } from './blocks';
const context = {
  existingSlugs: new Set<string>(),
  existingTitles: new Set<string>(),
  otherExcerpts: [],
};
function article(extra: Block[]): QaInput {
  return {
    title: 'A practical savings guide',
    slug: 'practical-savings',
    excerpt: 'A practical plan for building savings over time with small regular deposits.',
    seoDescription: 'A practical plan for building savings over time with small regular deposits.',
    claims: [],
    blocks: [
      { type: 'heading', level: 2, text: 'Build a plan' },
      { type: 'paragraph', text: 'Small regular deposits build a useful habit. '.repeat(50) },
      ...extra,
    ],
  };
}
it('rejects malformed persisted blocks rather than trusting a TypeScript cast', () =>
  expect(runQa(article([{} as Block]), context).passed).toBe(false));
it('rejects empty calculation expectations', () =>
  expect(
    runQa(
      article([
        {
          type: 'example',
          title: 'Example',
          body: 'Example',
          check: { kind: 'percent', inputs: { value: 2, total: 10 }, expect: {} },
        },
      ]),
      context,
    ).passed,
  ).toBe(false));
it('rejects missing calculation inputs (NaN comparison bypass)', () =>
  expect(
    runQa(
      article([
        {
          type: 'example',
          title: 'Example',
          body: 'Example',
          check: { kind: 'percent', inputs: {}, expect: { percent: 50 } },
        },
      ]),
      context,
    ).passed,
  ).toBe(false));
it('rejects one-cent calculation errors', () =>
  expect(
    runQa(
      article([
        {
          type: 'example',
          title: 'Example',
          body: 'Example',
          check: {
            kind: 'savings-goal',
            inputs: { goalDollars: 120, months: 12 },
            expect: { monthlyDollars: 10.01 },
          },
        },
      ]),
      context,
    ).passed,
  ).toBe(false));
it('accepts exact calculations and real calculator links', () =>
  expect(
    runQa(
      article([
        { type: 'paragraph', text: 'Use [this calculator](/calculators/savings-goal-calculator).' },
        {
          type: 'example',
          title: 'Example',
          body: 'Example',
          check: {
            kind: 'savings-goal',
            inputs: { goalDollars: 120, months: 12 },
            expect: { monthlyDollars: 10 },
          },
        },
      ]),
      context,
    ).passed,
  ).toBe(true));
it('rejects duplicate headings', () =>
  expect(
    runQa(article([{ type: 'heading', level: 2, text: 'Build a plan' }]), context).passed,
  ).toBe(false));
it('blocks unsourced facts', () => {
  const a = article([{ type: 'paragraph', text: 'A final step' }]);
  a.claims = [{ claimType: 'SOURCE_REQUIRED_FACT', claim: 'An external statistic' }];
  expect(runQa(a, context).passed).toBe(false);
});
