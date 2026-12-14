import { describe, expect, it } from 'vitest';
import article from './fixtures/sinking-fund.json';
import { extractVisualArtifacts } from './model';
import { buildArtifactSpec, renderArtifactSpec, validateArtifactCurrentSource } from './spec';
import { renderCreative } from '../templates';
import { structuralSignature, structuralSimilarity } from '../composition';
import { validateCreativeSpecMath } from '../facts';
import { validateCreativeSemanticReadiness } from '../v4/semantic-readiness';
const artifact = extractVisualArtifacts(article).find(
  (a) => a.payload.facts?.goalDollars === 1200,
)!;
const spec = buildArtifactSpec(artifact, article);
describe('persisted artifact adapter and existing safety authorities', () => {
  it('dispatches the exact canonical PNG HTML and real geometry', () => {
    expect(renderCreative(spec)).toBe(renderArtifactSpec(spec).html);
    expect(structuralSignature(spec).recipeRegions?.length).toBeGreaterThan(5);
    expect(structuralSignature(spec).compositionArchetype).toBe('ARTIFACT_CALCULATION_OBJECT');
    expect(
      structuralSimilarity(structuralSignature(spec), structuralSignature(structuredClone(spec))),
    ).toBe(1);
  });
  it('uses the selected $1200 example rather than the article first example for math', () => {
    expect(validateCreativeSpecMath(spec, null).status).toBe('PASS');
    expect(validateCreativeSemanticReadiness(spec, null)).toMatchObject({
      applicable: true,
      status: 'PASS',
    });
  });
  it('blocks forged values and missing source payload without falling into legacy readiness', () => {
    const forged = structuredClone(spec);
    forged.data.artifact!.payload.facts!.goalDollars = 9999;
    for (const broken of [forged, { ...spec, data: {} }]) {
      expect(() => renderCreative(broken)).toThrow();
      expect(validateCreativeSpecMath(broken, null).status).toBe('BLOCKED');
      expect(validateCreativeSemanticReadiness(broken, null)).toMatchObject({
        applicable: true,
        status: 'BLOCKED',
      });
    }
  });
  it('rejects metadata copy that contradicts rendered canonical content', () => {
    expect(() => renderCreative({ ...spec, headline: 'Guaranteed wealth every week' })).toThrow(
      'ARTIFACT_SPEC_MISMATCH:headline',
    );
  });
  it('keeps historical rendering reproducible while denying stale source authorization', () => {
    const changed = { ...article, title: `${article.title} changed` };
    expect(validateArtifactCurrentSource(spec, article)).toEqual([]);
    expect(validateArtifactCurrentSource(spec, changed)).toEqual(['STALE_ARTICLE']);
    expect(renderCreative(spec)).toBe(renderArtifactSpec(spec).html);
  });
  it('does not impose an artifact contract on legacy creatives', () => {
    expect(
      validateArtifactCurrentSource({ ...spec, templateKey: 'number-hook.giant-number' }, null),
    ).toEqual([]);
  });
});
