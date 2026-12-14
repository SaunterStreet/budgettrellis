import { expect, it } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import { project } from '@budgettrellis/config';
import { generateBrief, generateContentPlan, readContentPlan, assessPlanPromise } from './index';
import { designedPackage } from './fixtures/designed-package';
import { briefOutputSchema } from './contracts';

it('semantic percentage labels survive the real Brief intake, new task planning and normal sealed rebuild', async () => {
  const labels = { value: 'Amount saved', total: 'Goal amount', percent: 'Saved share' };
  const f = designedPackage(
    { title: 'Calculate the Saved Share of a Household Goal', pinterestIntent: 'CALCULATION' },
    undefined,
    [
      {
        kind: 'percent',
        purpose: 'ILLUSTRATIVE_ASSUMPTION',
        sourceSection: 0,
        inputs: { value: 160, total: 800 },
        labels,
      },
    ],
  );
  const provider = {
    generateStructured: async (r: TextGenerationRequest) => ({
      data:
        r.task === 'brief.source-review'
          ? { issue: null }
          : {
              centralUtilityName: f.context.brief.contentPackage!.centralUtilityName,
              calculationRequests: structuredClone(f.context.brief.calculationRequests),
            },
      meta: { provider: 'fixture', model: 'fixture', promptVersion: 'brief', timestamp: 'now' },
    }),
  } as unknown as TextGenerationProvider;
  const result = await generateBrief(provider, project, {
    topicTitle: f.context.topicTitle,
    categoryName: 'Household',
    primaryKeyword: 'saved share',
    secondaryKeywords: [],
    searchIntent: 'informational',
    pinterestIntent: 'CALCULATION',
    internalLinks: [],
    readerPromise: f.promise,
    requireContentPackage: true,
    authoringVersion: 'article-skeleton@3',
  });
  expect(result.brief.calculationRequests![0]!.labels).toEqual(labels);
  const { plan } = await generateContentPlan(provider, { ...f.context, brief: result.brief });
  expect(readContentPlan(plan)).toEqual(plan);
  expect(assessPlanPromise(plan).state).toBe('FULFILLED');
  const source = plan.objects.find((o) => o.block.type === 'example')!.block;
  expect(source.type).toBe('example');
  if (source.type !== 'example') throw Error('Expected calculation');
  expect(source.body).toContain('Amount saved');
  expect(source.body).toContain('Goal amount');
  expect(source.result).toContain('Saved share');
  expect(source.check!.inputs).toEqual({ value: 160, total: 800 });
});
it('Brief intake keeps label shape and unsupported keys strict', () => {
  const f = designedPackage(
    { title: 'Calculate a Saved Share', pinterestIntent: 'CALCULATION' },
    undefined,
    [
      {
        kind: 'percent',
        purpose: 'ILLUSTRATIVE_ASSUMPTION',
        sourceSection: 0,
        inputs: { value: 1, total: 4 },
        labels: { value: 'Amount saved', total: 'Goal amount', percent: 'Saved share' },
      },
    ],
  );
  expect(briefOutputSchema.safeParse(f.context.brief).success).toBe(true);
  const changed = structuredClone(f.context.brief) as unknown as {
    calculationRequests: { labels: Record<string, unknown> }[];
  };
  changed.calculationRequests[0]!.labels.claim = 'Unsupported fact';
  expect(briefOutputSchema.safeParse(changed).success).toBe(false);
  delete changed.calculationRequests[0]!.labels.claim;
  changed.calculationRequests[0]!.labels.value = 'Saved amount $100';
  expect(briefOutputSchema.safeParse(changed).success).toBe(false);
});

it('long percentage labels get a bounded new-Brief replacement while historical seals remain readable', async () => {
  const f = designedPackage(
    { title: 'Calculate the Saved Share of a Household Goal', pinterestIntent: 'CALCULATION' },
    undefined,
    [
      {
        kind: 'percent',
        purpose: 'ILLUSTRATIVE_ASSUMPTION',
        sourceSection: 0,
        inputs: { value: 160, total: 800 },
        labels: {
          value: 'Amount saved so far toward the household goal',
          total: 'Total household goal amount',
          percent: 'Saved share of the household goal',
        },
      },
    ],
  );
  expect(readContentPlan(f.plan)).toEqual(f.plan);
  let calls = 0;
  const provider = {
    generateStructured: async (r: TextGenerationRequest) => {
      if (r.task === 'brief.source-review')
        return {
          data: { issue: null },
          meta: {
            provider: 'fixture',
            model: 'fixture',
            promptVersion: r.promptVersion,
            timestamp: 'now',
          },
        };
      calls++;
      const data = structuredClone(f.context.brief);
      if (calls === 2)
        data.calculationRequests![0]!.labels = {
          value: 'Amount saved',
          total: 'Household goal',
          percent: 'Saved share',
        };
      return {
        data: {
          centralUtilityName: data.contentPackage!.centralUtilityName,
          calculationRequests: data.calculationRequests,
        },
        meta: { provider: 'fixture', model: 'fixture', promptVersion: 'brief', timestamp: 'now' },
      };
    },
  } as unknown as TextGenerationProvider;
  const result = await generateBrief(provider, project, {
    topicTitle: f.context.topicTitle,
    categoryName: 'Household',
    primaryKeyword: 'saved share',
    secondaryKeywords: [],
    searchIntent: 'informational',
    pinterestIntent: 'CALCULATION',
    internalLinks: [],
    readerPromise: f.promise,
    requireContentPackage: true,
    authoringVersion: 'article-skeleton@3',
  });
  expect(calls).toBe(2);
  expect(result.meta.packagePlanningRetry?.used).toBe(true);
  expect(result.brief.calculationRequests![0]!.inputs).toEqual({ value: 160, total: 800 });
  expect(readContentPlan(f.plan)).toEqual(f.plan);
});
