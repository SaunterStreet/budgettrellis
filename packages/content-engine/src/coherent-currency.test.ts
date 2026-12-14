import { expect, it } from 'vitest';
import incident from './fixtures/development-coherent-unowned-money.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { packageProseIssues } from './content-package';
it('the exact machine-clean Z.AI incident cannot introduce spelled-out money into coherent prose', () => {
  const p = readContentPlan(incident.plan);
  expect(
    packageProseIssues([{ type: 'paragraph', text: incident.paragraph }], p).join(' '),
  ).toContain('spelled-out currency');
  for (const amount of [
    'thirteen dollars',
    'fourteen-dollar',
    'fifteen-dollar',
    'sixteen cents',
    'seventeen-euro',
    'eighteen pounds',
    'nineteen dollars',
    'twenty-three-dollar',
    'one hundred and twenty five dollars',
    'two billion dollars',
    'half-dollar',
    'one and a half dollars',
    'a dozen dollars',
  ])
    expect(
      packageProseIssues(
        [{ type: 'paragraph', text: `An ${amount} entry remains unlabeled.` }],
        p,
      ).join(' '),
      amount,
    ).toContain('spelled-out currency');
  expect(
    packageProseIssues(
      [
        {
          type: 'paragraph',
          text: 'An entry with no category can be checked against the reference definition.',
        },
      ],
      p,
    ).join(' '),
  ).not.toContain('spelled-out currency');
  const brief = structuredClone(p.briefSnapshot);
  delete brief.contentPackage!.narrativeComposition;
  const ctx = {
      ...p.owner,
      topicTitle: p.topicTitle,
      internalLinks: p.internalLinks,
      readerPromise: p.readerPromise,
      brief,
    },
    catalog = buildPlanningCatalog(ctx, 7);
  const old = compilePlanSelection({ objectIds: catalog.entries.map((o) => o.id) }, ctx, {
    catalogSemantics: 7,
  });
  expect(
    packageProseIssues([{ type: 'paragraph', text: incident.paragraph }], old).join(' '),
  ).not.toContain('spelled-out currency');
  expect(readContentPlan(p)).toEqual(p);
});
