import { expect, it } from 'vitest';
import { designedPackage } from './fixtures/designed-package';
import { designedSourceIssues } from './content-package';
it('a comparison headline cannot promise three dimensions while showing four', () => {
  const f = designedPackage(
    { title: 'Pantry List vs Meal List', pinterestIntent: 'COMPARISON' },
    {
      type: 'table',
      caption: 'Pantry List vs Meal List',
      columns: ['Dimension', 'Pantry List', 'Meal List'],
      rows: [
        ['Starting point', 'Current stock', 'Planned meals'],
        ['Purpose', 'Track supply', 'List ingredients'],
        ['Construction', 'Check stock', 'Read recipes'],
        ['Update', 'When stock changes', 'When meals change'],
      ],
    },
    undefined,
    'Pantry List vs Meal List: Three Planning Dimensions',
  );
  const p = f.context.brief.contentPackage!;
  p.narrativeOutput = 'plain-slot@3';
  expect(designedSourceIssues(p, f.promise).join(' ')).toContain('declares 3 source members');
  p.centralUtilityName = 'Pantry List vs Meal List: Four Planning Dimensions';
  expect(designedSourceIssues(p, f.promise)).toEqual([]);
  p.centralUtilityName = 'Pantry List vs Meal List: 3 Planning Dimensions';
  expect(designedSourceIssues(p, f.promise).join(' ')).toContain('declares 3 source members');
  p.narrativeOutput = 'plain-slot@2';
  expect(designedSourceIssues(p, f.promise)).toEqual([]);
});

it('vertical worksheet captions describe fields, not imaginary complete records', () => {
  const f = designedPackage(
    { title: 'Household Expense Worksheet', pinterestIntent: 'WORKSHEET' },
    {
      type: 'table',
      caption: 'One row per household need',
      columns: ['Field', 'Your entry'],
      rows: [
        ['Expense', ''],
        ['Planned cost', ''],
        ['Available funds', ''],
      ],
    },
  );
  const p = f.context.brief.contentPackage!;
  p.narrativeOutput = 'plain-slot@3';
  expect(designedSourceIssues(p, f.promise).join(' ')).toContain('actual form orientation');
  const block = p.centralSource!.block;
  if (block.type !== 'table') throw Error('Expected table');
  block.caption = 'Write your entry beside each field';
  expect(designedSourceIssues(p, f.promise)).toEqual([]);
  block.caption = 'One row per household need';
  p.narrativeOutput = 'plain-slot@2';
  expect(designedSourceIssues(p, f.promise)).toEqual([]);
});
