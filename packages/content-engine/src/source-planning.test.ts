import { expect, it } from 'vitest';
import type { TextGenerationProvider } from '@budgettrellis/ai';
import { project } from '@budgettrellis/config';
import { generateBrief, generateContentPlan, readContentPlan, assessPlanPromise } from './index';
import { retryBriefForUtility } from './brief-retry';
import { designCases } from './fixtures/designed-package';
import { sourcePlanningOutputSchema, usesSourcePlanning } from './source-planning';
import { type DecisionMap } from './decision-map';
import { creativeReadiness } from './utility-readiness';
import { packageContractIssues } from './content-package';
const decision: DecisionMap = {
  version: 'decision-map@1',
  inputs: ['You have a planned use', 'You prefer giving it away'],
  cases: [
    { answers: [false, false], choice: 'Sell' },
    { answers: [true, false], choice: 'Keep' },
    { answers: [false, true], choice: 'Donate' },
    { answers: [true, true], choice: 'Keep' },
  ],
};
it('all utility source families pass ordinary preview, sealing and exact rebuild with code-owned metadata', async () => {
  for (const make of Object.values(designCases)) {
    const f = make(),
      pkg = f.context.brief.contentPackage!;
    const data = {
      centralUtilityName: pkg.centralUtilityName,
      ...(f.promise.kind === 'DECISION_RULE'
        ? { decisionMap: decision }
        : pkg.centralSource
          ? { centralSource: pkg.centralSource.block }
          : {}),
      ...(f.context.brief.calculationRequests
        ? { calculationRequests: f.context.brief.calculationRequests }
        : {}),
    };
    const provider = {
      generateStructured: async (r: { task: string }) => ({
        data: r.task === 'brief.source-review' ? { issue: null } : structuredClone(data),
        meta: { provider: 'fixture', model: 'fixture', promptVersion: 'brief', timestamp: 'now' },
      }),
    } as unknown as TextGenerationProvider;
    const vars = {
      readerPromise: f.promise,
      requireContentPackage: true,
      authoringVersion: 'article-skeleton@3' as const,
      topicTitle: f.context.topicTitle,
      categoryName: 'Household',
      primaryKeyword: 'household',
      secondaryKeywords: [],
      searchIntent: 'informational',
      pinterestIntent: f.promise.kind,
      internalLinks: [],
    };
    expect(usesSourcePlanning(vars)).toBe(true);
    const { brief } = await generateBrief(provider, project, vars);
    expect(brief.outline).toHaveLength(3);
    expect(brief.utilityPlan!.sourceSections).toEqual([1]);
    expect(brief.contentPackage!.authoringVersion).toBe('article-skeleton@3');
    expect(brief.contentPackage!.narrativeOutput).toBe('plain-slot@35');
    const { plan } = await generateContentPlan(provider, { ...f.context, brief });
    expect(plan.objects).toHaveLength(1);
    expect(assessPlanPromise(plan).state).toBe('FULFILLED');
    expect(readContentPlan(plan)).toEqual(plan);
    expect(readContentPlan(f.plan)).toEqual(f.plan);
    if (pkg.centralSource && f.promise.kind !== 'DECISION_RULE')
      expect(brief.contentPackage!.centralSource!.block).toEqual(pkg.centralSource.block);
  }
});
it('fresh utility retry cannot bypass map compilation, caller authoring ownership or exact promised outcomes', async () => {
  const f = designCases.decision();
  const vars = {
    readerPromise: f.promise,
    requireContentPackage: true,
    authoringVersion: 'article-skeleton@3' as const,
    topicTitle: f.context.topicTitle,
    categoryName: 'Household',
    primaryKeyword: 'household',
    secondaryKeywords: [],
    searchIntent: 'informational',
    pinterestIntent: 'DECISION_RULE',
    internalLinks: [],
  };
  const data = {
    centralUtilityName: f.context.brief.contentPackage!.centralUtilityName,
    decisionMap: structuredClone(decision),
  };
  const provider = {
    generateStructured: async (r: { task: string }) => ({
      data: r.task === 'brief.source-review' ? { issue: null } : structuredClone(data),
      meta: { provider: 'fixture', model: 'fixture', promptVersion: 'brief', timestamp: 'now' },
    }),
  } as unknown as TextGenerationProvider;
  const input = {
    provider,
    project,
    vars,
    originalBrief: f.context.brief,
    readiness: creativeReadiness({ objects: [] }, 'PINTEREST_ORIENTED'),
  };
  const result = await retryBriefForUtility(input);
  expect(result.retried).toBe(true);
  expect(result.brief!.contentPackage!.authoringVersion).toBe('article-skeleton@3');
  expect(result.brief!.contentPackage!.centralSource!.sectionIndex).toBe(1);
  expect(result.brief!.outline).toHaveLength(3);
  data.decisionMap.cases.pop();
  const failure = await retryBriefForUtility(input);
  expect(failure.retried).toBe(false);
  expect(failure.reason).toContain('combination exactly once');
});
it('source-only responses cannot forge identity, source placement, claims or a provider-selected lifecycle', () => {
  for (const key of [
    'promiseId',
    'topicInputHash',
    'sectionIndex',
    'claims',
    'authoringVersion',
    'narrativeOutput',
    'outline',
  ])
    expect(
      sourcePlanningOutputSchema.safeParse({
        centralUtilityName: 'Household checks',
        [key]: 'forged',
      }).success,
    ).toBe(false);
});
it('expense-category planning does not substitute status buckets for actual costs', () => {
  const f = designCases.categories();
  const brief = structuredClone(f.context.brief);
  const source = brief.contentPackage!.centralSource!.block;
  if (source.type !== 'list') throw Error('list');
  source.items[0] = 'Condition and repair unknowns';
  expect(packageContractIssues(brief, f.promise).join(' ')).toContain('expense groups');
});
it('fresh action shape recognizes agreement checks while preserving older promise rules', async () => {
  const { assessPromiseObject, deriveReaderPromise } = await import('./reader-promise');
  const topic = { title: '3 Household Purchase Checks', pinterestIntent: 'CHECKLIST' };
  const object = {
    id: 'agreement-checks',
    block: {
      type: 'list' as const,
      ordered: false,
      items: [
        'Confirm the purchase description',
        'Agree how the cost will be split',
        'Keep the agreed payment record',
      ],
    },
  };
  expect(
    assessPromiseObject(deriveReaderPromise(topic, 'TOPIC', 'reader-promise@7'), object).state,
  ).toBe('FULFILLED');
  expect(
    assessPromiseObject(deriveReaderPromise(topic, 'TOPIC', 'reader-promise@6'), object).state,
  ).toBe('MISSING');
});
