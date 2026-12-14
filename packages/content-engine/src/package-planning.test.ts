import { expect, it, vi } from 'vitest';
import { project } from '@budgettrellis/config';
import type { TextGenerationProvider } from '@budgettrellis/ai';
import { generateBrief, GenerationContractError } from './index';
import { designCases } from './fixtures/designed-package';
import { generateContentPlan, readContentPlan } from './content-plan';
import { deriveReaderPromise } from './reader-promise';
import { packageContractIssues, packageNarrativeIssues } from './content-package';
const meta = {
  provider: 'fixture',
  model: 'fixture',
  promptVersion: 'fixture',
  timestamp: '2026-10-02',
  inputTokens: 25,
  outputTokens: 10,
};
function vars() {
  const f = designCases.reference();
  return {
    f,
    input: {
      topicTitle: f.context.topicTitle,
      categoryName: 'Household',
      primaryKeyword: 'household terms',
      secondaryKeywords: [],
      searchIntent: 'Informational',
      pinterestIntent: 'REFERENCE',
      notes: '',
      readerPromise: f.promise,
      requireContentPackage: true,
      internalLinks: [],
    },
  };
}
it('replaces a malformed new package once and exposes both attempt metadata without merging source', async () => {
  const { f, input } = vars(),
    record = vi.fn(async () => {});
  const generateStructured = vi
    .fn()
    .mockResolvedValueOnce({ data: { bad: 'brief' }, meta })
    .mockResolvedValueOnce({ data: f.context.brief, meta: { ...meta, inputTokens: 30 } });
  const r = await generateBrief(
    { generateStructured } as unknown as TextGenerationProvider,
    project,
    input,
    record,
  );
  expect(generateStructured).toHaveBeenCalledTimes(2);
  expect(record).toHaveBeenCalledExactlyOnceWith(meta);
  expect(r.brief).toEqual(f.context.brief);
  expect(r.meta.packagePlanningRetry?.firstMeta.inputTokens).toBe(25);
});
it('two malformed attempts fail terminally and never invoke a third planning request', async () => {
  const { input } = vars(),
    record = vi.fn(async () => {}),
    generateStructured = vi.fn(async () => ({ data: { bad: 'brief' }, meta }));
  await expect(
    generateBrief(
      { generateStructured } as unknown as TextGenerationProvider,
      project,
      input,
      record,
    ),
  ).rejects.toBeInstanceOf(GenerationContractError);
  expect(generateStructured).toHaveBeenCalledTimes(2);
  expect(record).toHaveBeenCalledTimes(1);
});
it('provider faults propagate without a contract retry or accounting duplicate', async () => {
  const { input } = vars(),
    record = vi.fn(async () => {}),
    fault = new Error('Provider unavailable'),
    generateStructured = vi.fn(async () => {
      throw fault;
    });
  await expect(
    generateBrief(
      { generateStructured } as unknown as TextGenerationProvider,
      project,
      input,
      record,
    ),
  ).rejects.toBe(fault);
  expect(generateStructured).toHaveBeenCalledTimes(1);
  expect(record).not.toHaveBeenCalled();
});
it('historical promise planning keeps its single terminal contract response', async () => {
  const { input } = vars();
  input.readerPromise = deriveReaderPromise(
    input.readerPromise.topicSnapshot,
    'TOPIC',
    'reader-promise@2',
  );
  const generateStructured = vi.fn(async () => ({ data: { bad: 'brief' }, meta }));
  await expect(
    generateBrief({ generateStructured } as unknown as TextGenerationProvider, project, input),
  ).rejects.toBeInstanceOf(GenerationContractError);
  expect(generateStructured).toHaveBeenCalledTimes(1);
});
it('certified new source compiles deterministically without a model choosing which central members to discard', async () => {
  const f = designCases.reference(),
    provider = {
      generateStructured: vi.fn(async () => {
        throw Error('Unnecessary selection call');
      }),
    } as unknown as TextGenerationProvider;
  const r = await generateContentPlan(provider, f.context);
  expect(r.plan.wordTarget).toBe(f.context.brief.wordTarget);
  expect(r.plan).toEqual(f.plan);
  expect(readContentPlan(r.plan)).toEqual(f.plan);
  expect(provider.generateStructured).not.toHaveBeenCalled();
  expect(r.meta.estimatedCostUsd).toBe(0);
});
it('a new tracker cannot certify repeated instructions as a recording object', () => {
  const f = designCases.tracker(),
    brief = structuredClone(f.context.brief);
  brief.contentPackage!.centralSource!.block = {
    type: 'list',
    ordered: true,
    items: Array.from(
      { length: 4 },
      (_, i) => `Week ${i + 1}: Record household spending and review your notes`,
    ),
  };
  expect(packageContractIssues(brief, f.promise)).toContain(
    'A tracker must contain period rows and explicit blank recording columns. Repeated recording instructions or Done checkboxes are not a record.',
  );
});
it('new narrative guards reject unsupported prevalence and a separate decision rule', () => {
  const f = designCases.decision();
  expect(
    packageNarrativeIssues(
      [{ type: 'paragraph', text: 'Most people keep items for years.' }],
      f.plan,
    ).length,
  ).toBeGreaterThan(0);
  expect(
    packageNarrativeIssues(
      [{ type: 'paragraph', text: 'Choose keep when the item is expensive.' }],
      f.plan,
    ).some((s) => s.includes('separate condition')),
  ).toBe(true);
});
it('new article assembly introduces the source after its section explanation and keeps exact source bytes', async () => {
  const { assemblePlanArticle } = await import('./article-assembly');
  const f = designCases.reference();
  const narrative = [
    {
      type: 'paragraph' as const,
      text: 'A practical household reference helps you review your records.',
    },
    { type: 'heading' as const, level: 2 as const, text: f.context.brief.outline[0]!.heading },
    {
      type: 'paragraph' as const,
      text: 'Check each term against your own record before deciding what to do.',
    },
  ];
  const blocks = assemblePlanArticle(narrative, f.plan);
  expect(blocks[2]).toEqual(narrative[2]);
  expect(blocks[3]).toEqual({ ...f.plan.objects[0]!.block, sourceObjectId: f.plan.objects[0]!.id });
});
it('a three-way article title cannot silently drop one source-bound outcome', async () => {
  const { packageTitleIssues } = await import('./content-package');
  const f = designCases.decision();
  expect(packageTitleIssues('Keep or Sell: A Household Decision Guide', f.plan)).not.toEqual([]);
  expect(packageTitleIssues(f.context.topicTitle, f.plan)).toEqual([]);
});

it('title validation uses the same normalized alternative subjects as the sealed promise', async () => {
  const { packageTitleIssues } = await import('./content-package');
  const { designedPackage } = await import('./fixtures/designed-package');
  const f = designedPackage(
    {
      title: 'Paper Records vs Digital Notes: A Household Comparison',
      pinterestIntent: 'COMPARISON',
    },
    {
      type: 'table',
      columns: ['Dimension', 'Paper Records', 'Digital Notes'],
      caption: 'Paper Records vs Digital Notes',
      rows: [
        ['Entry', 'Write in a notebook', 'Type in your note'],
        ['Editing', 'Write a replacement entry', 'Edit the saved entry'],
        ['Review', 'Read your written page', 'Open the saved note'],
      ],
    },
    undefined,
    'Paper Records vs Digital Notes',
  );
  expect(packageTitleIssues(f.context.topicTitle, f.plan)).toEqual([]);
  expect(
    packageTitleIssues('Paper Records vs Digital Files: A Household Comparison', f.plan),
  ).not.toEqual([]);
});
