import { expect, it } from 'vitest';
import { PlaywrightRenderer } from '@budgettrellis/creative-engine';
import fixture from '../../../creative-engine/src/artifact/fixtures/production-operation-incident.json';
import {
  extractVisualArtifacts,
  validateArtifact,
  type VisualArtifact,
} from '../../../creative-engine/src/artifact/model';
import { prepareArtifactSelection } from './artifact-batch';

it('reproduces production candidates, preserves historical artifacts, and runs revision 2 through unchanged real render/selection gates', async () => {
  const old = extractVisualArtifacts(fixture.article);
  expect(old).toEqual(fixture.candidates);
  expect(old.map((c) => c.id)).toEqual(
    fixture.jobs[0]!.payload.artifactSelection.rejected.map((r) => r.candidateId),
  );
  expect(old.every((c) => !c.payload.expenseLabel)).toBe(true);
  for (const c of old) expect(validateArtifact(c, fixture.article)).toEqual([]);
  const bound = extractVisualArtifacts(fixture.article, { sourceOperations: true });
  expect(bound).toHaveLength(3);
  expect(
    bound.every(
      (c) => c.payload.sourceOperation && validateArtifact(c, fixture.article).length === 0,
    ),
  ).toBe(true);
  const renderer = new PlaywrightRenderer();
  try {
    const result = await prepareArtifactSelection(fixture.article, [], (html) =>
      renderer.renderWithQA(html, { failOnQa: false }),
    );
    // Legacy path (no content plan): three cadence calculations, no lattice.
    expect(result.selection.considered).toBe(3);
    expect(result.accepted).toHaveLength(1);
    expect(result.accepted[0]!.evidence.artifact.payload.sourceOperation?.cadence).toBe('MONTHLY');
    expect(
      result.selection.rejected.filter((r) =>
        r.reasons.includes('PRESENTATION_OPERATION_UNSUPPORTED'),
      ),
    ).toHaveLength(2);
    expect(result.selection.approved).toBe(false);
  } finally {
    await renderer.close();
  }
});

it('rejects stale, copied, unknown and unnamed persisted operation references before rendering', () => {
  const candidate = extractVisualArtifacts(fixture.article, { sourceOperations: true }).find(
    (c) => c.payload.sourceOperation,
  )!;
  for (const patch of [
    { id: 'invented' },
    { name: '' },
    { revisionIdentity: 'old' },
    { articleId: 'other' },
  ]) {
    const tampered = structuredClone(candidate);
    Object.assign(tampered.payload.sourceOperation!, patch);
    expect(validateArtifact(tampered, fixture.article).length).toBeGreaterThan(0);
  }
  expect(validateArtifact(fixture.candidates[0] as VisualArtifact, fixture.article)).toEqual([]);
});
