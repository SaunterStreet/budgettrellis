import { expect, it } from 'vitest';
import { designCases } from '../../../content-engine/src/fixtures/designed-package';
import { readContentPlan, articlePlanIssues } from '../../../content-engine/src/content-plan';
import { assessPlanPromise } from '../../../content-engine/src/reader-promise';
import { sourcePackageReadiness } from '../../../services/src/source-package-readiness';
import { extractVisualArtifacts } from './model';
import { renderArtifact } from './presentation';
import { compatibleTopologies } from './presentation-diversity';
import { packagePresentationIssues } from './package-presentation';
import { buildArtifactSpec, validateArtifactCurrentSource } from './spec';
for (const [kind, build] of Object.entries(designCases)) {
  it(`new ${kind} source verifies, extracts and visibly carries all meaning without changing its seal`, () => {
    const f = build(),
      before = JSON.stringify(f.plan);
    expect(assessPlanPromise(f.plan).state).toBe('FULFILLED');
    expect(articlePlanIssues(f.article)).toEqual([]);
    expect(readContentPlan(f.plan)).toEqual(f.plan);
    expect(sourcePackageReadiness(f.plan).state).toBe('COMPATIBLE');
    const artifacts = extractVisualArtifacts(f.article, { sourceOperations: true });
    expect(artifacts.length).toBeGreaterThan(0);
    for (const a of artifacts)
      for (const topology of compatibleTopologies(a)) {
        const result = renderArtifact(a, f.article, 'OBJECT', { topology });
        expect(packagePresentationIssues(a, f.article, result.texts)).toEqual([]);
        expect(result.texts.join(' ')).not.toMatch(/YES TO ALL|^\?$/);
        const spec = buildArtifactSpec(a, f.article);
        expect(
          validateArtifactCurrentSource(spec, { ...f.article, id: 'another-article' }),
        ).not.toEqual([]);
        const forged = structuredClone(f.article);
        forged.content.contentPlan.objects[0]!.block = {
          type: 'paragraph',
          text: 'Forged replacement source',
        };
        expect(() => readContentPlan(forged.content.contentPlan)).toThrow();
      }
    expect(JSON.stringify(f.plan)).toBe(before);
  });
}
it('omitted reference meanings, tracker fields or decision conditions fail visible-source validation', () => {
  for (const build of [designCases.reference, designCases.tracker, designCases.decision]) {
    const f = build(),
      a = extractVisualArtifacts(f.article, { sourceOperations: true })[0]!;
    expect(packagePresentationIssues(a, f.article, [f.context.topicTitle])).not.toEqual([]);
  }
});
it('three-way title parsing retains every choice without changing historical @2 semantics', async () => {
  const { deriveReaderPromise, derivePackageReaderPromise } =
    await import('../../../content-engine/src/reader-promise');
  const topic = {
    title: 'Keep, Donate, or Sell: A Household Decision Guide',
    pinterestIntent: 'DECISION_RULE',
  };
  expect(derivePackageReaderPromise(topic).minimumOutcomes).toBe(3);
  expect(deriveReaderPromise(topic, 'TOPIC', 'reader-promise@2').minimumOutcomes).toBe(2);
});
it('new source payload tampering, changed prose and missing source stamps fail re-extraction', async () => {
  const { validateArtifact } = await import('./model');
  for (const build of Object.values(designCases)) {
    const f = build(),
      a = extractVisualArtifacts(f.article, { sourceOperations: true })[0]!,
      forged = structuredClone(a);
    forged.payload = { ...forged.payload, purposeOverride: 'invented importance' } as never;
    expect(validateArtifact(forged, f.article)).not.toEqual([]);
    const changed = structuredClone(f.article);
    changed.content.blocks[0] = { type: 'paragraph', text: 'Different source revision context' };
    expect(validateArtifact(a, changed)).toContain('STALE_ARTICLE');
    const stale = structuredClone(f.article);
    stale.content.blocks = stale.content.blocks.map((b) => {
      const { sourceObjectId: _id, ...rest } = b;
      return rest;
    });
    expect(validateArtifact(a, stale)).not.toEqual([]);
  }
});
it('unchecked forged calculation inputs cannot acquire a new verified calculation payload', () => {
  const f = designCases.calculation(),
    block = structuredClone(f.plan.objects[0]!.block);
  if (block.type !== 'example' || !block.check) throw Error('Expected checked fixture');
  block.check.expect = { monthlyDollars: 999 };
  const a = extractVisualArtifacts(
    { id: 'unsealed', title: f.context.topicTitle, content: { blocks: [block] } },
    { designedPackage: true, fromPlanObjects: true, sourceOperations: true },
  );
  expect(a.some((x) => x.payload.checkedCalculation)).toBe(false);
});
