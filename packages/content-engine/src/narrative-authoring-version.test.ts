import { expect, it } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import { project } from '@budgettrellis/config';
import { generateBrief } from './index';
import { designCases } from './fixtures/designed-package';
import { buildPlanningCatalog } from './plan-catalog';
import { compilePlanSelection, readContentPlan } from './content-plan';
import { packageContractIssues } from './content-package';
import { compileDecisionMap } from './decision-map';

it('the caller owns authoring-version selection before sealing; the provider cannot opt in', async () => {
  const f = designCases.checklist();
  const output = structuredClone(f.context.brief);
  output.contentPackage!.authoringVersion = 'article-skeleton@1';
  const provider = {
    name: 'fixture',
    configured: true,
    generateStructured: async () => ({
      data: output,
      meta: { provider: 'fixture', model: 'fixture', promptVersion: 'brief', timestamp: 'now' },
    }),
  } as unknown as TextGenerationProvider;
  const vars = {
    readerPromise: f.promise,
    requireContentPackage: true,
    topicTitle: f.context.topicTitle,
    categoryName: 'Household',
    primaryKeyword: 'household',
    secondaryKeywords: [],
    searchIntent: 'informational',
    pinterestIntent: 'CHECKLIST',
    internalLinks: [],
  };
  const old = await generateBrief(provider, project, vars);
  expect(old.brief.contentPackage).not.toHaveProperty('authoringVersion');
  const next = await generateBrief(provider, project, {
    ...vars,
    authoringVersion: 'article-skeleton@1',
  });
  expect(next.brief.contentPackage!.authoringVersion).toBe('article-skeleton@1');
  expect(next.brief.contentPackage!.centralSource).toEqual(old.brief.contentPackage!.centralSource);
  const context = { ...f.context, brief: next.brief };
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  expect(readContentPlan(plan)).toEqual(plan);
  expect(plan.briefSnapshot.contentPackage!.authoringVersion).toBe('article-skeleton@1');
  expect(readContentPlan(f.plan)).toEqual(f.plan);
});

it('new narrative authoring cannot opt an old package into weaker source semantics', () => {
  const f = designCases.reference();
  const brief = structuredClone(f.context.brief);
  brief.contentPackage!.version = 'content-package@1';
  brief.contentPackage!.authoringVersion = 'article-skeleton@1';
  expect(packageContractIssues(brief, f.promise)).toContain(
    'Skeleton authoring requires the source-designed package contract.',
  );
});

it('fresh v3 planning compiles a confirmed-state source through normal preview and sealing', async () => {
  const f = designCases.decision();
  const original = structuredClone(f.context.brief);
  const map = {
    version: 'decision-map@1' as const,
    inputs: ['You have a planned use', 'You prefer giving it away'],
    cases: [
      { answers: [false, false], choice: 'Sell' },
      { answers: [true, false], choice: 'Keep' },
      { answers: [false, true], choice: 'Donate' },
      { answers: [true, true], choice: 'Keep' },
    ],
  };
  const supplied = structuredClone(original);
  supplied.contentPackage!.decisionMap = map;
  delete supplied.contentPackage!.centralSource;
  const provider = {
    generateStructured: async (r: TextGenerationRequest) => ({
      data:
        r.task === 'brief.source-review'
          ? { issue: null }
          : { centralUtilityName: supplied.contentPackage!.centralUtilityName, decisionMap: map },
      meta: { provider: 'fixture', model: 'fixture', promptVersion: 'brief', timestamp: 'now' },
    }),
  } as unknown as TextGenerationProvider;
  const result = await generateBrief(provider, project, {
    readerPromise: f.promise,
    requireContentPackage: true,
    authoringVersion: 'article-skeleton@3',
    topicTitle: f.context.topicTitle,
    categoryName: 'Household',
    primaryKeyword: 'household',
    secondaryKeywords: [],
    searchIntent: 'informational',
    pinterestIntent: 'DECISION_RULE',
    internalLinks: [],
  });
  expect(result.brief.outline).toHaveLength(3);
  expect(result.brief.contentPackage!.centralSource!.sectionIndex).toBe(1);
  expect(result.brief.contentPackage!.centralSource!.block).toEqual(compileDecisionMap(map));
  expect(f.context.brief).toEqual(original);
  expect(readContentPlan(f.plan)).toEqual(f.plan);
  const context = { ...f.context, brief: result.brief };
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  expect(readContentPlan(plan)).toEqual(plan);
  expect(packageContractIssues(plan.briefSnapshot, f.promise)).toEqual([]);
});
