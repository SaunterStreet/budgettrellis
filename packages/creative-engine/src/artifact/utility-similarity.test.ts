import { expect, it } from 'vitest';
import retained from './fixtures/production-needs-vs-wants-repaired-source.json';
import old from './fixtures/production-needs-vs-wants-live-maintenance.json';
import { extractVisualArtifacts, type ArtifactArticle } from './model';
import { buildArtifactSpec } from './spec';
import { compareCreatives, V3_SIMILARITY_THRESHOLDS, type CompareInput } from '../similarity';
const article = retained as ArtifactArticle;
const filter = extractVisualArtifacts(article).find((a) =>
  JSON.stringify(a.payload).includes('meaningfully harder'),
)!;
const spec = buildArtifactSpec(filter, article, 'OBJECT', { topology: 'steps-numbered-rail' });
const current = { headline: spec.headline, subtitle: spec.subtitle, spec };
const prior = {
  headline: old.headline,
  subtitle: old.subtitle,
  spec: old as unknown as CompareInput['spec'],
};
it('the exact approved maintenance pin does not occupy the distinct repaired central filter just because both say Needs vs Wants', () => {
  expect(compareCreatives(current, prior).semantic).toBeLessThan(
    V3_SIMILARITY_THRESHOLDS.semanticBlock,
  );
});
it('retains duplicate blocking for identical utility copy in disjoint source rows, shared sources, legacy and cross-article rows', () => {
  const twin = structuredClone(spec);
  twin.data.artifact!.payload.planSource!.objectIds = ['a'.repeat(64)];
  expect(compareCreatives(current, { ...current, spec: twin }).semantic).toBe(1);
  expect(compareCreatives(current, current).semantic).toBe(1);
  const cross = structuredClone(old);
  cross.data.artifactArticle.id = 'another';
  cross.data.artifact.payload.planSource.articleId = 'another';
  expect(
    compareCreatives(current, { ...prior, spec: cross as unknown as CompareInput['spec'] })
      .semantic,
  ).toBe(1);
  const legacy = structuredClone(old);
  delete (legacy.data.artifact.payload as { planSource?: unknown }).planSource;
  expect(
    compareCreatives(current, { ...prior, spec: legacy as unknown as CompareInput['spec'] })
      .semantic,
  ).toBe(1);
});
