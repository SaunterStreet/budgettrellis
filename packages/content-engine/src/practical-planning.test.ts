import { expect, it } from 'vitest';
import type { TextGenerationProvider } from '@budgettrellis/ai';
import { project } from '@budgettrellis/config';
import { generateBrief, generateContentPlan, readContentPlan, assessPlanPromise } from './index';
import { buildBriefPrompt, type BriefVariables } from './prompts';
import { practicalSourcePlanningOutputSchema } from './source-planning';
import { designCases } from './fixtures/designed-package';
import {
  derivePackageReaderPromise,
  derivePracticalReaderPromise,
  readReaderPromise,
} from './reader-promise';

it('new whole-article plans retain canonical seals without semantic graphs or narrative slots', async () => {
  for (const make of Object.values(designCases)) {
    const f = make();
    if (f.promise.kind === 'DECISION_RULE') continue;
    const data = {
      centralUtilityName: f.context.brief.contentPackage!.centralUtilityName,
      ...(f.context.brief.contentPackage!.centralSource
        ? { centralSource: f.context.brief.contentPackage!.centralSource!.block }
        : {}),
      ...(f.context.brief.calculationRequests
        ? { calculationRequests: f.context.brief.calculationRequests }
        : {}),
      outline: [
        {
          heading: 'Choose your household task',
          points: ['Use the topic-specific reader context.'],
        },
        { heading: f.context.topicTitle, points: ['Explain using the complete object.'] },
        {
          heading: 'Apply the result to your situation',
          points: ['Discuss a distinct practical application.'],
        },
      ],
    };
    const calls: string[] = [];
    const provider = {
      generateStructured: async (request: { task: string }) => {
        calls.push(request.task);
        return {
          data,
          meta: { provider: 'fixture', model: 'fixture', promptVersion: 'brief', timestamp: 'now' },
        };
      },
    } as unknown as TextGenerationProvider;
    const { brief } = await generateBrief(provider, project, variables(f));
    expect(calls).toEqual(['brief.generate']);
    expect(brief.contentPackage!.articleWriting).toBe('WHOLE_ARTICLE');
    expect(brief.contentPackage!.narrativeOutput).toBeUndefined();
    expect(brief.contentPackage!.narrativeComposition).toBeUndefined();
    expect(brief.contentPackage!.semanticClaims).toBeUndefined();
    expect(brief.outline.map((s) => s.heading)).toEqual(data.outline.map((s) => s.heading));
    const { plan } = await generateContentPlan(provider, { ...f.context, brief });
    expect(assessPlanPromise(plan).state).toBe('FULFILLED');
    expect(readContentPlan(plan)).toEqual(plan);
    // Adding an optional fresh lifecycle must not change historical plans.
    expect(readContentPlan(f.plan)).toEqual(f.plan);
    expect(f.plan.briefSnapshot.contentPackage!.articleWriting).toBeUndefined();
  }
});

it('practical source response cannot forge identities or experimental evidence metadata', () => {
  for (const key of [
    'articleWriting',
    'authoringVersion',
    'promiseId',
    'topicInputHash',
    'semanticClaims',
    'evidencePacket',
    'factLedger',
    'memberContext',
  ])
    expect(
      practicalSourcePlanningOutputSchema.safeParse({
        centralUtilityName: 'Household costs',
        [key]: 'forged',
      }).success,
    ).toBe(false);
});

it('practical planning uses concise central-object instructions without sentence-proof machinery', () => {
  const f = designCases.categories();
  const prompt = buildBriefPrompt(project, variables(f));
  expect(prompt.promptVersion).toBe('brief-practical-source@1');
  expect(prompt.prompt).toContain('Preserve every required name');
  expect(prompt.prompt.length).toBeLessThan(14000);
  expect(prompt.prompt).not.toMatch(/claimId|evidenceId|slotId|memberContext|factLedger/);
});

function variables(f: ReturnType<typeof designCases.categories>): BriefVariables {
  return {
    practicalAuthoring: true,
    authoringVersion: 'article-skeleton@3',
    requireContentPackage: true,
    readerPromise: f.promise,
    topicTitle: f.context.topicTitle,
    categoryName: 'Household',
    primaryKeyword: 'household',
    secondaryKeywords: [],
    searchIntent: 'informational',
    pinterestIntent: f.promise.kind,
  };
}

it('ordinary verbs inside declared canonical members do not become new central operations', () => {
  const topics = [
    {
      title: '3 Costs for a Weekend Workshop',
      notes:
        'Central utility is the exact three-member cost list: Materials you choose; Travel; Room hire.',
      pinterestIntent: 'PINTEREST_ORIENTED',
    },
    {
      title: 'Household Project Reference: Planning Labels',
      notes:
        'Central utility is the exact term-and-meaning reference: Planned work | Work you choose to schedule. Completed work | A job you mark finished.',
      pinterestIntent: 'PINTEREST_ORIENTED',
    },
  ];
  for (const [index, topic] of topics.entries()) {
    const old = derivePackageReaderPromise(topic),
      practical = derivePracticalReaderPromise(topic);
    expect(practical.kind).toBe(index === 0 ? 'COUNTED_LIST' : 'REFERENCE');
    expect(readReaderPromise(practical)).toEqual(practical);
    expect(readReaderPromise(old)).toEqual(old);
    expect(practical.topicSnapshot).toEqual(old.topicSnapshot);
  }
  expect(
    derivePracticalReaderPromise({
      title: 'Pay Now or Wait? A Decision Rule',
      notes: 'Central utility is a decision map with confirmed inputs.',
      pinterestIntent: 'PINTEREST_ORIENTED',
    }).kind,
  ).toBe('DECISION_RULE');
});
