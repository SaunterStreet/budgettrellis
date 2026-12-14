import { describe, expect, it } from 'vitest';
import fixture from '../../creative-engine/src/artifact/fixtures/production-jsonb-incident.json';
import { readStudioBatchContext } from './studio-batch';
import { creativeBatchSequence, currentCreativeBatch } from './creative-state';
import { progressPayload } from './v4/jobs';

describe('Studio persisted batch display boundary', () => {
  it('reconstructs the exact completed production artifact without rewriting any stored data', () => {
    const before = JSON.stringify(fixture);
    const result = readStudioBatchContext([fixture.creative], fixture.article.id);
    expect(result.error).toBeNull();
    expect(result.context?.active.map((c) => c.id)).toEqual([fixture.creative.id]);
    expect(result.context?.qa.passed).toBe(true);
    expect(result.context?.expectedCount).toBe(1);
    expect(JSON.stringify(fixture)).toBe(before);
  });
  it.each([
    null,
    {},
    { artifact: {} },
    { artifact: { version: 'older' } },
    { artifact: [] },
    'unknown',
  ])(
    'keeps partial or unexpected artifact data unavailable, never inventing a QA pass: %j',
    (data) => {
      const result = readStudioBatchContext([{ ...fixture.creative, data }], fixture.article.id);
      expect(result.context).toBeNull();
      expect(result.error).toBeTruthy();
    },
  );
  it('renders a valid empty review context before any artifact run or after a zero-result job', () => {
    const result = readStudioBatchContext([], fixture.article.id);
    expect(result.error).toBeNull();
    expect(result.context?.active).toEqual([]);
  });
  it.each([
    undefined,
    null,
    [],
    'old',
    { batchSeq: {} },
    { batchSeq: { toString: {} } },
    { batchSeq: -1 },
    { batchSeq: 'NaN' },
  ])(
    'does not lose older rows or throw because their batch metadata is incomplete: %j',
    (metadata) => {
      expect(creativeBatchSequence(metadata)).toBe(0);
      const row = { ...fixture.creative, generationMeta: metadata };
      expect(currentCreativeBatch([row], fixture.article.id).creatives).toEqual([row]);
    },
  );
  it('retains numeric legacy batch sequence values', () => {
    expect(creativeBatchSequence({ batchSeq: '12' })).toBe(12);
    expect(creativeBatchSequence({ batchSeq: 12 })).toBe(12);
  });
  it('treats malformed progress numbers as unavailable counters without throwing', () => {
    expect(
      progressPayload({
        v4Progress: { stage: 'RENDERING', completed: { toString: {} }, total: 'NaN' },
      }),
    ).toEqual({ stage: 'RENDERING', completed: 0, total: 0 });
    expect(progressPayload({ v4Progress: { stage: {} } })).toBeNull();
  });
});
