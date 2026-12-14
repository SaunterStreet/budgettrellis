import { describe, expect, it } from 'vitest';
import { artifactVisibleValue, readArtifactReview } from './artifact-review';
describe('Studio canonical artifact display', () => {
  it('does not mistake partial generation metadata for canonical provenance', () => {
    expect(
      readArtifactReview({
        artifact: { kind: 'CALCULATION', continuation: { label: 'Calculator' } },
      }),
    ).toBeNull();
  });
  it('fails harmlessly for malformed provenance rather than crashing the review page', () => {
    for (const data of [null, {}, { artifact: { sources: [null] } }])
      expect(readArtifactReview(data)).toBeNull();
  });
  it('displays source-bound purpose, presentation and continuation from persisted spec', () => {
    const artifact = {
      id: 'a',
      kind: 'CALCULATION',
      purpose: 'Split a real bill',
      articleIdentity: 'hash',
      sources: [{ blockIndex: 1, hash: 'source' }],
      continuation: { label: 'Use the calculator', blockIndices: [2] },
    };
    expect(readArtifactReview({ artifact, presentation: 'OBJECT' })).toEqual({
      ...artifact,
      presentation: 'OBJECT',
    });
  });
  it('keeps source/debug material out of normal value summaries and bounds copy', () => {
    expect(
      artifactVisibleValue({
        artifact: {
          payload: {
            planSource: {
              planId: 'hidden-plan-hash',
              objectIds: ['hidden-object'],
              articleId: 'hidden-article',
              revisionIdentity: 'hidden-revision',
            },
            sourceOperation: { id: 'hidden-operation', name: 'technical operation', units: 'USD' },
            schedule: {
              entries: [{ trigger: 'Payday', action: 'Transfer', sourceText: 'hidden raw source' }],
            },
          },
        },
      }),
    ).toBe('Payday · Transfer');
    expect(
      artifactVisibleValue({ artifact: { payload: { text: 'x'.repeat(1000) } } })?.length,
    ).toBe(350);
  });
});

// Historical/partial records remain readable, but must not acquire provenance claims.
describe('artifact provenance display boundaries', () => {
  const artifact = {
    id: 'a',
    kind: 'WORKSHEET',
    purpose: 'Plan a cost',
    articleIdentity: 'hash',
    sources: [{ blockIndex: 0, hash: 'source' }],
    continuation: { label: 'Read the method', blockIndices: [1] },
  };
  it('does not label empty or invalid source references as recorded provenance', () => {
    for (const sources of [[], [{ blockIndex: -1, hash: 'source' }], [{ blockIndex: 0, hash: '' }]])
      expect(readArtifactReview({ artifact: { ...artifact, sources } })).toBeNull();
  });
  it('requires an actual continuation reference', () => {
    expect(
      readArtifactReview({
        artifact: { ...artifact, continuation: { label: 'Next', blockIndices: [] } },
      }),
    ).toBeNull();
  });
});
