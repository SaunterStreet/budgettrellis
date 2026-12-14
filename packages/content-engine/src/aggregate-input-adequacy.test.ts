import { expect, it } from 'vitest';
import incident from './fixtures/development-plain25-missing-aggregate.json';
import { readContentPlan } from './content-plan';
import { missingAggregateInputIssues } from './aggregate-input-adequacy';
it('the exact retained unacquired-total incident fails without changing source or seal', () => {
  const p = readContentPlan(incident.plan);
  const b = p.briefSnapshot.contentPackage!.centralSource!.block;
  if (b.type !== 'list') throw Error('fixture');
  const before = JSON.stringify(p);
  expect(missingAggregateInputIssues(b.items).join(' ')).toContain('has not obtained');
  expect(JSON.stringify(p)).toBe(before);
  expect(readContentPlan(p)).toEqual(p);
});
it('explicit sum/acquisition, per-item comparisons and a baseline total remain distinct', () => {
  const vector = 'List each item and record its price.';
  for (const acquisition of [
    'Sum the item prices.',
    'Add up their prices.',
    'Record the quoted total cost for those items.',
  ])
    expect(
      missingAggregateInputIssues([
        vector,
        acquisition,
        'Compare the total with your spending limit.',
      ]),
    ).toEqual([]);
  expect(
    missingAggregateInputIssues([vector, 'Compare each price with its chosen per-item limit.']),
  ).toEqual([]);
  expect(
    missingAggregateInputIssues([vector, 'Compare your total spending limit with each price.']),
  ).toEqual([]);
  expect(
    missingAggregateInputIssues([
      vector,
      'Do not sum the prices.',
      'Compare the total with your limit.',
    ]),
  ).toHaveLength(1);
  expect(
    missingAggregateInputIssues([
      'Set a total spending limit.',
      vector,
      'Reconcile prices, then compare the total with your limit.',
    ]),
  ).toHaveLength(1);
});

it('the complete source validator opts in only the fresh contract and requests source replacement', async () => {
  const { sourceInputRoleIssues } = await import('./source-input-roles');
  const { buildPlanningCatalog } = await import('./plan-catalog');
  const old = readContentPlan(incident.plan),
    brief = structuredClone(old.briefSnapshot);
  expect(sourceInputRoleIssues(brief, 'STEP_PROCESS')).toEqual([]);
  brief.contentPackage!.narrativeOutput = 'plain-slot@30';
  expect(sourceInputRoleIssues(brief, 'STEP_PROCESS').join(' ')).toContain('has not obtained');
  expect(() =>
    buildPlanningCatalog(
      {
        ...old.owner,
        topicTitle: old.topicTitle,
        internalLinks: old.internalLinks,
        readerPromise: old.readerPromise,
        brief,
      },
      7,
    ),
  ).toThrow();
  expect(readContentPlan(old)).toEqual(old);
});
