import { expect, it } from 'vitest';
import retained from './fixtures/practical-planning-incident20.json';
import { compileDecisionMap, type DecisionMap } from './decision-map';
import { practicalInstructionIssues } from './practical-source-quality';
import { derivePracticalReaderPromise } from './reader-promise';
import { assembleSourceBrief } from './source-planning';
import { generateBrief } from './index';
import { project } from '@budgettrellis/config';
import type { TextGenerationProvider } from '@budgettrellis/ai';
import { packageContractIssues } from './content-package';

it('retained compound criterion owns one whole Boolean answer; invalid duplicate states still fail', () => {
  const c = retained.cases[0]!;
  const map = (c.responses[0] as { decisionMap: DecisionMap }).decisionMap;
  const before = JSON.stringify(map);
  const block = compileDecisionMap(map);
  expect(block.rows.flat().join(' ')).toContain(map.inputs[0]);
  expect(block.rows.flat().join(' ')).toContain(map.inputs[1]);
  expect(JSON.stringify(map)).toBe(before);
  const invalid = (c.responses[1] as { decisionMap: DecisionMap }).decisionMap;
  expect(() => compileDecisionMap(invalid)).toThrow(/combination exactly once/);
  const conjunction = {
    ...map,
    inputs: ['The route fits your needs AND The walking time fits your needs', map.inputs[1]!],
  };
  expect(compileDecisionMap(conjunction).rows[0]![0]).toContain(`(${conjunction.inputs[0]}): Yes`);
  for (const input of [
    'The route fits AND',
    'The route fits AND Time',
    'The route fits OR The walk fits',
    'The route is not available',
  ])
    expect(() => compileDecisionMap({ ...map, inputs: [input, map.inputs[1]!] })).toThrow(
      /complete positive criteria/,
    );
});

it('retained complete comparisons pass planning without deleting dimensions or clipping long cells', async () => {
  const c = retained.cases[1]!;
  const promise = derivePracticalReaderPromise(c.topic);
  const vars = {
    ...c.topic,
    topicTitle: c.topic.title,
    categoryName: 'Household',
    primaryKeyword: c.topic.primaryKeyword,
    secondaryKeywords: c.topic.secondaryKeywords,
    readerPromise: promise,
    practicalAuthoring: true,
    authoringVersion: 'article-skeleton@3' as const,
    requireContentPackage: true,
  };
  for (const data of c.responses) {
    const original = JSON.stringify(data);
    const provider = {
      generateStructured: async (r: { promptVersion: string }) => ({
        data,
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: r.promptVersion,
          timestamp: '2026-10-09T00:00:00Z',
        },
      }),
    } as unknown as TextGenerationProvider;
    const assembled = assembleSourceBrief(data, vars) as {
      contentPackage: { centralSource: { block: unknown } };
    };
    expect(assembled.contentPackage.centralSource.block).toEqual(
      (data as { centralSource: unknown }).centralSource,
    );
    const { brief } = await generateBrief(provider, project, vars);
    expect(packageContractIssues(brief, promise)).toEqual([]);
    expect(JSON.stringify(data)).toBe(original);
  }
});

it('a central coordinated instruction must retain its full action and condition', () => {
  for (const item of ["Mark any charge you can't trace or expected", 'Check the account and'])
    expect(
      practicalInstructionIssues({ type: 'list', ordered: true, items: [item] }, 'STEP_PROCESS'),
    ).not.toEqual([]);
  for (const item of [
    "Mark any charge you can't trace or explain",
    "Mark any charge you can't trace or didn't expect",
    'Record amounts that may be paid or expected',
  ])
    expect(
      practicalInstructionIssues({ type: 'list', ordered: true, items: [item] }, 'STEP_PROCESS'),
    ).toEqual([]);
});
