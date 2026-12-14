import { expect, it } from 'vitest';
import incident from './fixtures/implicit-decision-default.json';
import { readContentPlan, compilePlanSelection, type PlanContext } from './content-plan';
import { derivePackageReaderPromise } from './reader-promise';
import { packageContractIssues } from './content-package';
import { readerTaskOutline } from './reader-task-outline';
import { buildPlanningCatalog } from './plan-catalog';

it('retains the old seal but cannot newly seal the unavailable-card implicit default', () => {
  const old = readContentPlan(incident.plan);
  expect(old.readerPromise!.version).toBe('reader-promise@5');
  expect(old.objects[0]!.block.type).toBe('table');
  const promise = derivePackageReaderPromise(incident.topic);
  const brief = structuredClone(old.briefSnapshot);
  brief.utilityPlan!.promiseId = promise.id;
  brief.contentPackage!.promiseId = promise.id;
  brief.contentPackage!.topicInputHash = promise.inputHash;
  expect(packageContractIssues(brief, promise).join(' ')).toContain('implicit Otherwise');
  expect(() => readerTaskOutline({ ...brief, claims: brief.claims ?? [] }, promise)).toThrow(
    'Otherwise',
  );
  const b = brief.contentPackage!.centralSource!.block;
  if (b.type !== 'table') throw Error('decision source');
  b.rows[1]![0] = 'You have a working card and have confirmed money for the purchase';
  const context: PlanContext = {
    articleId: old.owner.articleId,
    projectId: old.owner.projectId,
    topicId: old.owner.topicId,
    briefId: old.owner.briefId,
    topicTitle: old.topicTitle,
    readerPromise: promise,
    internalLinks: old.internalLinks,
    brief: readerTaskOutline({ ...brief, claims: brief.claims ?? [] }, promise),
  };
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  expect(readContentPlan(plan)).toEqual(plan);
  expect(plan.objects[0]!.block).toEqual(b);
  expect(readContentPlan(incident.plan)).toEqual(old);
});
it('a static worked example cannot newly promise an interactive calculator', () => {
  // The guard concerns the supplied interface, independently of any topic.
  const promise = derivePackageReaderPromise({
    title: 'Calculate a Household Reserve Goal',
    pinterestIntent: 'CALCULATION',
  });
  const existing = readContentPlan(incident.plan).briefSnapshot;
  const brief = {
    ...existing,
    utilityPlan: { promiseId: promise.id, sourceSections: [1] },
    calculationRequests: [
      {
        kind: 'savings-goal' as const,
        purpose: 'ILLUSTRATIVE_ASSUMPTION' as const,
        sourceSection: 1,
        inputs: { goalDollars: 240, months: 8 },
      },
    ],
    contentPackage: {
      ...existing.contentPackage!,
      promiseId: promise.id,
      topicInputHash: promise.inputHash,
      centralUtilityName: 'Household Reserve Goal Calculator',
      centralSource: undefined,
      creativeRepresentations: ['CHECKED_CALCULATION' as const],
    },
  };
  expect(packageContractIssues(brief, promise).join(' ')).toContain(
    'must not be titled a calculator',
  );
});
