import { expect, it } from 'vitest';
import { REPAIR_DESIGNS } from './repair-contracts';
import decisions from './repair-certification.json';
import {
  composeGoldenSpec,
  goldenRecipeId,
  renderGoldenSpec,
  goldenDesignApproved,
} from '../v4/golden-recipes';
import { GOLDEN_FIXTURES } from './golden';
import { renderRepairGolden } from './repair-render';
import {
  validateCreativeSemanticReadiness,
  validateSemanticManifest,
  semanticPromiseFor,
} from '../v4/semantic-readiness';
import { CERTIFIED_RECIPE_IDS } from '../v4/certified';
import { structuralSignature, structuralSimilarity } from '../composition';
it('admits six evidence-bound geometries and leaves visual/perceptual rejects unavailable', () => {
  expect(decisions.accepted).toHaveLength(6);
  for (const d of decisions.accepted) {
    expect(goldenDesignApproved(d.family as never)).toBe(true);
    expect(CERTIFIED_RECIPE_IDS).toContain(goldenRecipeId(d.family as never));
  }
  for (const d of decisions.rejected)
    expect(CERTIFIED_RECIPE_IDS).not.toContain(goldenRecipeId(d.family as never));
  const specs = decisions.accepted.map((d) =>
    composeGoldenSpec({ family: d.family as never, facts: GOLDEN_FIXTURES[0]!.facts })!,
  );
  for (let i = 0; i < specs.length; i++)
    for (let j = i + 1; j < specs.length; j++)
      expect(
        structuralSimilarity(structuralSignature(specs[i]!), structuralSignature(specs[j]!)),
      ).toBeLessThan(0.85);
});
it('every semantic manifest entry refers to actual rendered text nodes', () => {
  for (const d of REPAIR_DESIGNS) {
    const spec = composeGoldenSpec({ family: d.id, facts: GOLDEN_FIXTURES[0]!.facts })!;
    const rendered = renderGoldenSpec(spec);
    expect(validateCreativeSemanticReadiness(spec, GOLDEN_FIXTURES[0]!.facts).status).toBe('PASS');
    for (const n of rendered.semanticManifest.nodes) {
      expect(n.regions.length).toBeGreaterThan(0);
      for (const region of n.regions) {
        expect(rendered.html).toContain(`data-region="${region}"`);
        expect(n.text).toContain(rendered.copyByRegion[region]);
      }
    }
    const broken = { ...rendered.semanticManifest, nodes: [] };
    expect(
      validateSemanticManifest(semanticPromiseFor(spec), broken, GOLDEN_FIXTURES[0]!.facts).length,
    ).toBeGreaterThan(0);
  }
});
it('rejects manifest-only numeric truth when actual visible copy was tampered with', () => {
  expect(() =>
    renderRepairGolden('GOAL_ANNOTATION', GOLDEN_FIXTURES[0]!, false, {
      MONTHLY: '$123.45 each month',
    }),
  ).toThrow('RENDERED_FACT_NOT_BOUND');
  const r = renderRepairGolden('DECISION_MATRIX', GOLDEN_FIXTURES[0]!, false, {
    BRANCH_AMOUNT_0: '$123.45',
  });
  expect(
    validateSemanticManifest(
      { kind: 'DECISION', cadence: 'MIXED_ALTERNATIVES', factIds: [] },
      r.semanticManifest,
      GOLDEN_FIXTURES[0]!.facts,
    ).some((i) => i.code === 'RENDERED_FACT_NOT_BOUND'),
  ).toBe(true);
});
