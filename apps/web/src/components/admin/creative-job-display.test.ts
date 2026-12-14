import { describe, expect, it } from 'vitest';
import { creativeJobDisplay } from './creative-job-display';
import { readArtifactDisplayMetadata } from './artifact-review';

const base = { operation: 'ARTIFACT_BATCH', selectionMode: 'ARTIFACT_SELECTION' };
const summary = (selected: number) => ({
  version: 'artifact-selection@1',
  outcome: selected ? 'SELECTED_FOR_REVIEW' : 'NO_QUALIFIED_OUTPUT',
  selected,
  considered: 4,
  rendered: 3,
  maxFinals: 3,
  rejected: [{ candidateId: 'unsupported', reason: 'PRESENTATION_NOT_CERTIFIED' }],
});
describe('Studio persisted workflow display', () => {
  it.each([null, {}, [], false, { artifactSelection: { selected: 1 } }])(
    'does not infer successful selection from missing/older metadata %j',
    (partial) => {
      const payload = { ...base, ...(partial && typeof partial === 'object' ? partial : {}) };
      expect(creativeJobDisplay(payload, 'COMPLETED').stage).toBe(
        'Selection complete — result details unavailable',
      );
    },
  );
  it.each(['PENDING', 'RUNNING'])('renders %s without result metadata', (status) => {
    expect(creativeJobDisplay(base, status).stage).toBe('Planning directions');
  });
  it.each([0, 1, 2, 3])(
    'renders successful selection of %i and rejected candidates',
    (selected) => {
      const display = creativeJobDisplay(
        { ...base, artifactSelection: summary(selected) },
        'COMPLETED',
      );
      expect(display.stage).toBe(
        selected ? 'Selected for human review' : 'Selection complete — no qualifying outputs',
      );
      expect(display.selection?.rejected).toHaveLength(1);
    },
  );
  it('keeps failed jobs failed even when partial results exist', () => {
    expect(creativeJobDisplay({ ...base, artifactSelection: summary(1) }, 'FAILED').stage).toBe(
      'FAILED',
    );
    expect(creativeJobDisplay({ operation: 'V4_BATCH' }, 'COMPLETED').stage).toBe(
      'Rendered · QA passed',
    );
    expect(creativeJobDisplay(null, 'PENDING').selection).toBeNull();
  });
  it('ignores unexpected artifact display fields without manufacturing provenance', () => {
    expect(
      readArtifactDisplayMetadata({
        artifactPresentation: {
          id: 'persisted',
          visibleValue: { bad: true },
          selectionReasons: 'older format',
        },
        artifactNovelty: { result: 'NO_EQUIVALENT_LIVE_VALUE', liveRowsChecked: {} },
      }),
    ).toEqual({
      artifactPresentation: { id: 'persisted' },
      artifactNovelty: { result: 'NO_EQUIVALENT_LIVE_VALUE' },
    });
    expect(readArtifactDisplayMetadata(null)).toEqual({});
  });
});

describe('older review audit metadata', () => {
  it('keeps unknown diagnostics unavailable without turning a partial result into passing QA', async () => {
    const { readReviewMetadata } = await import('./review-metadata');
    const meta = readReviewMetadata({
      renderQa: { passed: 'true', issues: 'old format', metrics: { minFontPx: {} } },
      similarity: { state: 'DUPLICATE_BLOCKED', layers: { semantic: 0.8 } },
      visualCritic: { result: { problems: {}, evidence: [{ dimension: null }] } },
      mathGuard: { status: 'BLOCKED', issues: [null] },
    });
    expect(meta.renderQa).toEqual({ metrics: {} });
    expect(meta.similarity).toEqual({ state: 'DUPLICATE_BLOCKED' });
    expect(meta.visualCritic).toEqual({ result: {} });
    expect(meta.mathGuard).toEqual({ status: 'BLOCKED' });
  });
});
