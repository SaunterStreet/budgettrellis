import { expect, it } from 'vitest';
import type { TextGenerationProvider } from '@budgettrellis/ai';
import { project } from '@budgettrellis/config';
import { derivePackageReaderPromise } from './reader-promise';
import { generateBrief, generateContentPlan, readContentPlan } from './index';
import { compileArticleSkeleton } from './article-skeleton';
import { plainSlotNarrativePrompt } from './narrative-prompt';

it('fresh editorial controls use distinct heading tasks and never gain a ghost object or paid utility review', async () => {
  const promise = derivePackageReaderPromise({
    title: 'Choosing Which Household Records to Discuss',
    pinterestIntent: 'ARTIFACT_OPTIONAL',
  });
  const output = {
    angle: 'Consider your own choice of records for a household conversation.',
    keywords: ['household records'],
    wordTarget: 800,
    claims: [],
    outline: [
      {
        heading: 'Choose the question you want to raise',
        points: [],
        blockTypes: ['heading', 'paragraph'],
      },
      {
        heading: 'Describe what your own record shows',
        points: [],
        blockTypes: ['heading', 'paragraph'],
      },
      {
        heading: 'Revisit the discussion when information changes',
        points: [],
        blockTypes: ['heading', 'paragraph'],
      },
    ],
    utilityPlan: { promiseId: promise.id, sourceSections: [] },
    contentPackage: {
      version: 'content-package@2',
      promiseId: promise.id,
      topicInputHash: promise.inputHash,
      readerIntent: 'Choose records for your household conversation.',
      centralUtilityName: 'Choosing Records for a Household Conversation',
      creativeRepresentations: [],
      narrativeOutput: 'plain-slot@1',
      articleSections: [0, 1, 2].map((sectionIndex) => ({
        sectionIndex,
        role: 'EXPLANATION',
        explanationGoal: outputGoal(sectionIndex),
      })),
    },
  };
  const calls: string[] = [];
  const provider = {
    generateStructured: async (r: { task: string; promptVersion: string }) => {
      calls.push(r.task);
      return {
        data: output,
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: r.promptVersion,
          timestamp: 'now',
        },
      };
    },
  } as unknown as TextGenerationProvider;
  const { brief } = await generateBrief(provider, project, {
    readerPromise: promise,
    requireContentPackage: true,
    authoringVersion: 'article-skeleton@3',
    topicTitle: promise.topicSnapshot.title,
    primaryKeyword: 'household records',
    secondaryKeywords: [],
    categoryName: 'Household',
    searchIntent: 'informational',
    pinterestIntent: 'ARTIFACT_OPTIONAL',
    internalLinks: [],
  });
  expect(calls).toEqual(['brief.generate']);
  expect(brief.contentPackage!.narrativeOutput).toBe('plain-slot@35');
  const { plan } = await generateContentPlan(provider, {
    articleId: 'editorial',
    projectId: 'fixture',
    topicId: 'editorial',
    briefId: 'editorial',
    topicTitle: promise.topicSnapshot.title,
    brief,
    readerPromise: promise,
    internalLinks: [],
  });
  expect(plan.objects).toEqual([]);
  expect(readContentPlan(plan)).toEqual(plan);
  const skeleton = compileArticleSkeleton(plan);
  expect(skeleton.slots.slice(1).every((s) => s.purpose.includes('editorial heading'))).toBe(true);
  expect(plainSlotNarrativePrompt(plan, 1)).toContain('Develop only this heading');
  expect(plainSlotNarrativePrompt(plan, 1)).not.toContain('The reader has used the object');
});
function outputGoal(i: number) {
  return [
    'Select one reader-owned question without a universal rule.',
    'Describe the entry you actually hold without inferring a cause.',
    'Update the discussion when your own information changes.',
  ][i]!;
}
