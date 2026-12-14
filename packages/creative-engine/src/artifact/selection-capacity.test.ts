import { describe, expect, it } from 'vitest';
import sinking from './fixtures/sinking-fund.json';
import tracker from './fixtures/corpus/no-spend.json';
import schedule from './fixtures/corpus/paycheck.json';
import {
  extractVisualArtifacts,
  selectArtifactCandidates,
  type ArtifactCandidateEvidence,
} from './model';

const candidates: ArtifactCandidateEvidence[] = [
  extractVisualArtifacts(sinking).find((a) => a.kind === 'COMPARISON')!,
  extractVisualArtifacts(sinking).find((a) => a.kind === 'WORKSHEET')!,
  extractVisualArtifacts(tracker).find((a) => a.kind === 'TRACKER')!,
  extractVisualArtifacts(schedule).find((a) => a.kind === 'SCHEDULE')!,
].map((artifact) => ({
  id: artifact.id,
  artifact,
  presentation: 'OBJECT',
  hardReasons: [],
  renderPassed: true,
  readableAt236: true,
  review: {
    standaloneValue: true,
    visualThesis: true,
    saveValue: true,
    explanation: 'Independent useful mechanisms with passing evidence.',
  },
}));

describe('bounded recommendation contract', () => {
  it.each([0, 1, 2, 3])('accepts %i qualified distinct jobs without filling a quota', (count) => {
    const result = selectArtifactCandidates(candidates.slice(0, count));
    expect(result.selected).toHaveLength(count);
    expect(result.approved).toBe(false);
    expect(result.outcome).toBe(count ? 'RECOMMENDED_FOR_HUMAN_REVIEW' : 'NO_QUALIFIED_OUTPUT');
  });
  it('selects a stable maximum of three among four strong independent jobs', () => {
    const result = selectArtifactCandidates(candidates);
    expect(result.selected.map((c) => c.id)).toEqual(candidates.slice(0, 3).map((c) => c.id));
    expect(result.rejected).toEqual([
      { id: candidates[3]!.id, reasons: ['BOUNDED_SELECTION_FULL'] },
    ]);
    expect(selectArtifactCandidates(structuredClone(candidates))).toEqual(result);
  });
  it('does not use a technically valid but weak job to fill an available slot', () => {
    const weak = structuredClone(candidates);
    weak[1]!.review.saveValue = false;
    weak[2]!.readableAt236 = false;
    weak[3]!.review.visualThesis = false;
    const result = selectArtifactCandidates(weak);
    expect(result.selected.map((c) => c.id)).toEqual([weak[0]!.id]);
    expect(result.rejected.flatMap((c) => c.reasons)).toEqual(
      expect.arrayContaining([
        'INSUFFICIENT_STANDALONE_VALUE',
        'FEED_UNREADABLE',
        'PRESENTATION_DOES_NOT_HELP',
      ]),
    );
  });
});
