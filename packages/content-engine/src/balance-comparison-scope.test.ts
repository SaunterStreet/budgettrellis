import { expect, it } from 'vitest';
import incident from './fixtures/development-plain32-balance-check.json';
import { readContentPlan } from './content-plan';
import { freshSourceOperationIssues } from './source-operation-adequacy';
import { balanceComparisonScopeIssues } from './balance-comparison-scope';
import { buildPlanningCatalog } from './plan-catalog';

it('the exact machine-passed balance-check incident blocks a fresh source before sealing without editing the retained plan', () => {
  const old = readContentPlan(incident.plan),
    before = JSON.stringify(old);
  expect(freshSourceOperationIssues(old.briefSnapshot, 'COMPARISON')).toEqual([]);
  const brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@33';
  expect(freshSourceOperationIssues(brief, 'COMPARISON').join(' ')).toContain('inflows alone');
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
  ).toThrow('inflows alone');
  expect(JSON.stringify(old)).toBe(before);
});

it('matched net/opening scope stays possible while current balances cannot silently drop outflows', () => {
  const block = structuredClone(readContentPlan(incident.plan).objects[0]!.block);
  if (block.type !== 'table') throw Error('fixture');
  for (const check of [
    'Compare wallet total to contribution sum less recorded expenses',
    'Compare opening wallet total to initial contribution sum',
    'Compare cash balance with net deposit total after withdrawals',
  ]) {
    block.rows[2]![1] = check;
    expect(balanceComparisonScopeIssues(block)).toEqual([]);
  }
  block.rows[2]![1] = 'Compare cash balance with deposit total';
  expect(balanceComparisonScopeIssues(block)).not.toEqual([]);
  block.rows[2]![1] = 'Compare each record with its corresponding closing balance statement';
  expect(balanceComparisonScopeIssues(block)).toEqual([]);
});
