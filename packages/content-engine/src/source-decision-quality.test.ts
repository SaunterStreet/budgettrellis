import { expect, it } from 'vitest';
import { designCases } from './fixtures/designed-package';
import { sourceDecisionQualityIssues } from './source-decision-quality';
import { deriveReaderPromise } from './reader-promise';
it('rejects an unreachable third outcome before a new source is sealed', () => {
  const f = designCases.decision();
  const block = f.context.brief.contentPackage!.centralSource!.block;
  if (block.type !== 'table') throw Error('fixture');
  block.rows = [
    ['The printer problem is one the reader can identify and address', 'Keep'],
    ['The printer problem is not one the reader can identify and address', 'Donate'],
    ['Otherwise', 'Sell'],
  ];
  expect(sourceDecisionQualityIssues(f.context.brief, f.promise)).toHaveLength(1);
  const old = deriveReaderPromise(f.promise.topicSnapshot, 'TOPIC', 'reader-promise@4');
  expect(sourceDecisionQualityIssues(f.context.brief, old)).toEqual([]);
});
it('does not infer exhaustiveness from shared prerequisites or distinct conditions', () => {
  const f = designCases.decision();
  expect(sourceDecisionQualityIssues(f.context.brief, f.promise)).toEqual([]);
  const block = f.context.brief.contentPackage!.centralSource!.block;
  if (block.type !== 'table') throw Error('fixture');
  block.rows = [
    ['You need the equipment and borrowing is available', 'Keep'],
    ['You need the equipment and borrowing is not available', 'Donate'],
    ['Otherwise', 'Sell'],
  ];
  expect(sourceDecisionQualityIssues(f.context.brief, f.promise)).toEqual([]);
});
