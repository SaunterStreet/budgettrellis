import { expect, it } from 'vitest';
import incident from './fixtures/development-plain32-priority-permission.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { readerCopyQualityIssues } from './reader-copy-quality';
it('the exact editorial spending-permission incident cannot turn a priority into spending feasibility', () => {
  const old = readContentPlan(incident.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@34';
  const ctx = {
      ...old.owner,
      topicTitle: old.topicTitle,
      internalLinks: old.internalLinks,
      readerPromise: old.readerPromise,
      brief,
    },
    c = buildPlanningCatalog(ctx, 7),
    plan = compilePlanSelection({ objectIds: c.entries.map((o) => o.id) }, ctx, {
      catalogSemantics: 7,
    });
  const text = incident.article.blocks.find(
    (b) =>
      b.type === 'paragraph' &&
      b.text?.includes('A purchase that supports the priority can proceed'),
  )!.text!;
  expect(readerCopyQualityIssues(text, plan).join(' ')).toContain(
    'does not establish spending feasibility',
  );
  expect(readerCopyQualityIssues(text, old).join(' ')).not.toContain(
    'does not establish spending feasibility',
  );
  for (const text of [
    'A purchase matching your priority may proceed.',
    'A purchase that serves your priorities can proceed.',
  ])
    expect(readerCopyQualityIssues(text, plan).join(' ')).toContain('spending feasibility');
  for (const text of [
    'Do not assume a purchase that supports your priority can proceed.',
    'Does this purchase fit your available money and your priorities?',
    'If a purchase fits your budget and supports your priority, you can decide whether to proceed.',
  ])
    expect(readerCopyQualityIssues(text, plan).join(' ')).not.toContain(
      'does not establish spending feasibility',
    );
  expect(readContentPlan(old)).toEqual(old);
});
