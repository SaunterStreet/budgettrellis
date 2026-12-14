import { expect, it } from 'vitest';
import { designedPackage, designCases } from './fixtures/designed-package';
import { narrativeTruthIssues } from './narrative-truth';
it('population habits and common-problem assertions require evidence, not confident prose', () => {
  const plan = designCases.categories().plan;
  for (const text of [
    'Planners tend to remember food and venue while overlooking permits until late in the process.',
    'Reunion budgets commonly stretch in categories that depend on timing.',
    'That first pass prevents the common mistake of budgeting only for visible costs.',
  ])
    expect(narrativeTruthIssues([text], plan)).not.toEqual([]);
  expect(
    narrativeTruthIssues(
      ['Read through the categories and mark the ones that apply to your own plan.'],
      plan,
    ),
  ).toEqual([]);
});
it('a decision cannot turn missing evidence into a false condition or infer an account feature', () => {
  const plan = designCases.decision().plan;
  for (const text of [
    'If you are unsure, mark it as not currently used and not fitting your spending choices.',
    'When a record is missing, assume the answer is no to keep the decision moving.',
    'Pause means you stop paying now but keep the option open.',
  ])
    expect(narrativeTruthIssues([text], plan)).not.toEqual([]);
});
it('negated coercion and explicit unresolved records preserve their meaning', () => {
  const plan = designCases.decision().plan;
  for (const text of [
    'When evidence is missing, do not assume that the answer is no.',
    'If you are unsure, never treat an unanswered question as a negative condition.',
    'If evidence is missing, do not automatically mark the answer as no.',
    'Record missing information as unresolved until you can verify it.',
    'If information is missing, record the answer as not yet known.',
  ])
    expect(narrativeTruthIssues([text], plan)).toEqual([]);
});

it('unordered checks retain independent ordering and construction words stay internal', () => {
  const plan = designCases.checklist().plan;
  expect(narrativeTruthIssues(['Work through the items in the order given.'], plan)).not.toEqual(
    [],
  );
  expect(
    narrativeTruthIssues(['The inserted checklist shows the checks to perform.'], plan),
  ).not.toEqual([]);
  expect(
    narrativeTruthIssues(
      ['Insert your own record into the folder and review the checklist.'],
      plan,
    ),
  ).toEqual([]);
});
it('name-only references cannot establish product capabilities or physical safety', () => {
  const plan = designCases.categories().plan;
  for (const text of [
    'This material can protect your belongings.',
    'Moisture weakens this material.',
    'These options are unsuitable for food.',
  ])
    expect(narrativeTruthIssues([text], plan)).not.toEqual([]);
  expect(
    narrativeTruthIssues(['Verify the actual requirements before choosing an option.'], plan),
  ).toEqual([]);
});
it('period prose cannot negate its own affirmative source action', () => {
  const plan = designedPackage(
    { title: 'A 3-Day Records Challenge', pinterestIntent: 'CHALLENGE' },
    {
      type: 'list',
      ordered: true,
      items: ['Day 1: Gather records.', 'Day 2: Sort records.', 'Day 3: Review gaps.'],
    },
  ).plan;
  const slot = {
    id: 'section-1',
    sectionIndex: 1,
    purpose: 'Apply this stage',
    neighboringObjectIds: [],
    minParagraphs: 1,
    maxParagraphs: 3,
    maxCharacters: 1800,
    periodSource: { objectId: plan.objects[0]!.id, entry: 'Day 2: Sort records.' },
  };
  expect(
    narrativeTruthIssues(['Gather these without sorting until tomorrow.'], plan, slot),
  ).not.toEqual([]);
  expect(
    narrativeTruthIssues(['Sort the gathered records using their account labels.'], plan, slot),
  ).toEqual([]);
});

it('category names and checked results do not establish priorities or diagnostic frequency', () => {
  expect(
    narrativeTruthIssues(
      ['A surprising result usually means you entered a figure differently.'],
      designCases.calculation().plan,
    ),
  ).not.toEqual([]);
  expect(
    narrativeTruthIssues(
      ['Fixed expenses are the ones to protect first.'],
      designCases.categories().plan,
    ),
  ).not.toEqual([]);
  expect(
    narrativeTruthIssues(
      ['Record which category each cost belongs to before reviewing your own commitments.'],
      designCases.categories().plan,
    ),
  ).toEqual([]);
});
