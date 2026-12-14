import { expect, it } from 'vitest';
import incident from './fixtures/development-decision-copy-capacity.json';
import { extractVisualArtifacts, classifyRejection } from './model';
import { renderArtifact } from './presentation';
import { sourcePackageReadiness } from '../../../services/src/source-package-readiness';
import { readContentPlan } from '../../../content-engine/src/content-plan';
it('the exact development decision keeps every condition and fails presentation capacity before any clipping', () => {
  const before = JSON.stringify(incident),
    article = incident.article,
    plan = readContentPlan(incident.plan);
  const artifacts = extractVisualArtifacts(article, { sourceOperations: true });
  const decision = artifacts.find((a) => a.kind === 'DECISION')!;
  expect(decision.payload.branches!.map((b) => b.condition)).toEqual(
    plan.objects[0]!.block.type === 'table' ? plan.objects[0]!.block.rows.map((r) => r[0]) : [],
  );
  expect(() => renderArtifact(decision, article, 'OBJECT')).toThrow(
    /ARTIFACT_PRESENTATION_CAPACITY: condition1 complete source copy/,
  );
  const ready = sourcePackageReadiness(plan);
  expect(ready.state).toBe('STRUCTURE_LIMIT');
  expect(ready).toMatchObject({ blockerKind: 'CAPACITY_OR_TOPOLOGY' });
  expect(ready.reasons.join(' ')).toContain('complete source copy');
  expect(classifyRejection(ready.reasons[0]!)).toBe('PRESENTATION_UNSUPPORTED');
  expect(JSON.stringify(incident)).toBe(before);
  expect(readContentPlan(incident.plan)).toEqual(plan);
});
it('real worker selection reports an honest capacity zero without rendering shortened conditions', async () => {
  const { prepareArtifactSelection } = await import('../../../services/src/v4/artifact-batch');
  let renders = 0;
  const result = await prepareArtifactSelection(incident.article, [], async () => {
    renders++;
    throw Error('oversized source must not reach Chromium');
  });
  expect(renders).toBe(0);
  expect(result.renders).toBe(0);
  expect(result.accepted).toEqual([]);
  expect(result.selection.outcome).toBe('NO_QUALIFIED_OUTPUT');
  expect(
    result.selection.rejected.some((r) =>
      r.reasons.some((s) => s.startsWith('ARTIFACT_PRESENTATION_CAPACITY:')),
    ),
  ).toBe(true);
  expect(result.funnel.presentationAttempts).toBeGreaterThan(0);
  expect(result.funnel.presentationAttempts).toBeLessThanOrEqual(3);
});
