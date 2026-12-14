import { expect, it } from 'vitest';
import { usesBoundedComparison } from './comparison-bounds';
import { assembleSourceBrief } from './source-planning';
import { packageContractIssues } from './content-package';
import { comparisonRecapIssues } from './comparison-recap';
import { designCases } from './fixtures/designed-package';
import { derivePackageReaderPromise } from './reader-promise';
import type { BriefVariables } from './prompts';
import { trackerContextOperation } from './narrative-use-context';

it('bounds a newly authored open comparison before sealing, without trimming an existing or explicitly required set', () => {
  const f = designCases.comparison();
  const block = structuredClone(f.context.brief.contentPackage!.centralSource!.block);
  if (block.type !== 'table') throw Error('table');
  block.rows.push(['Context', 'Read your context note', 'Read your context note']);
  block.rows.push(['Storage', 'Your chosen place', 'Your chosen place']);
  const before = JSON.stringify(block);
  expect(usesBoundedComparison(f.promise)).toBe(true);
  expect(() =>
    assembleSourceBrief(
      { centralUtilityName: 'Household Record Comparison', centralSource: block },
      {
        readerPromise: f.promise,
        primaryKeyword: 'household',
        secondaryKeywords: [],
        topicTitle: f.promise.topicSnapshot.title,
        categoryName: 'Household',
        searchIntent: 'informational',
        pinterestIntent: 'COMPARISON',
      } as BriefVariables,
    ),
  ).toThrow('three complete');
  const brief = structuredClone(f.context.brief);
  brief.contentPackage!.centralSource!.block = block;
  brief.contentPackage!.narrativeOutput = 'plain-slot@6';
  expect(packageContractIssues(brief, f.promise).join(' ')).toContain('2–4');
  brief.contentPackage!.narrativeOutput = 'plain-slot@5';
  expect(packageContractIssues(brief, f.promise).join(' ')).not.toContain('2–4');
  for (const notes of [
    'Include Entry, Correction, Review, Context and Storage.',
    'Dimensions: Entry; Correction; Review; Context; Storage',
  ]) {
    const p = derivePackageReaderPromise({ ...f.promise.topicSnapshot, notes });
    expect(usesBoundedComparison(p)).toBe(false);
    const out = assembleSourceBrief(
      { centralUtilityName: 'Household Record Comparison', centralSource: block },
      {
        readerPromise: p,
        primaryKeyword: 'household',
        secondaryKeywords: [],
        topicTitle: p.topicSnapshot.title,
        categoryName: 'Household',
        searchIntent: 'informational',
        pinterestIntent: 'COMPARISON',
      } as BriefVariables,
    ) as { contentPackage: { centralSource: { block: unknown } } };
    expect(out.contentPackage.centralSource.block).toEqual(block);
  }
  expect(
    usesBoundedComparison({ ...f.promise, cardinality: { count: 5, unit: 'DIMENSIONS' } } as never),
  ).toBe(false);
  expect(JSON.stringify(block)).toBe(before);
});

it('rejects complete enumerated comparison recaps but allows an application to one dimension and preserves old prose contracts', () => {
  const f = designCases.comparison();
  f.plan.briefSnapshot.contentPackage!.narrativeOutput = 'plain-slot@6';
  const recap = 'Consider whether entry, corrections and review suit your records.';
  expect(comparisonRecapIssues(recap, f.plan)).not.toEqual([]);
  expect(
    comparisonRecapIssues(
      'For a correction, locate the entry you want to change and check your source record.',
      f.plan,
    ),
  ).toEqual([]);
  f.plan.briefSnapshot.contentPackage!.narrativeOutput = 'plain-slot@5';
  expect(comparisonRecapIssues(recap, f.plan)).toEqual([]);
});

it('uses an actual tracker context column; absent columns use an explicitly separate personal note', () => {
  const f = designCases.tracker();
  expect(trackerContextOperation(f.plan)).toContain('existing "Notes" column');
  const block = f.plan.objects[0]!.block;
  if (block.type !== 'table') throw Error('table');
  block.columns[2] = 'Amount source';
  expect(trackerContextOperation(f.plan)).toContain('separate personal note');
  expect(trackerContextOperation(f.plan)).not.toContain('if');
});
