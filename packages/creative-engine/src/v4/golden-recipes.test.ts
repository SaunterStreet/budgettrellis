import { describe, it, expect } from 'vitest';
import {
  composeGoldenSpec,
  goldenCapacity,
  goldenRecipeId,
  GOLDEN_TREATMENT,
} from './golden-recipes';
import { CERTIFIED_RECIPE_IDS } from './certified';
import { renderCreative } from '../templates';
import { GOLDEN_FIXTURES, renderGolden, representativeFixture } from '../design-lab/golden';
import { GOLDEN_OPERATOR_REVIEW } from '../design-lab/operator-review';
import { structuralSignature } from '../composition';
import { validateCreativeSpecMath } from '../facts';
describe('production Golden adapter', () => {
  it('binds nested renderer money to current article facts, including after tampering', () => {
    const facts = GOLDEN_FIXTURES[0]!.facts;
    const spec = composeGoldenSpec({ family: 'STEP_SEQUENCE', facts })!;
    expect(validateCreativeSpecMath(spec, facts).status).toBe('PASS');
    expect(validateCreativeSpecMath(spec, null).status).toBe('BLOCKED');
    expect(
      validateCreativeSpecMath(spec, {
        ...facts,
        targets: facts.targets.map((t) => ({ ...t, amount: t.amount + 1 })),
      }).status,
    ).toBe('BLOCKED');
    for (const goalDollars of [9999, facts.targets[0]!.amount, 0, Number.NaN]) {
      const forged = {
        ...spec,
        data: { ...spec.data, golden: { ...spec.data.golden!, goalDollars } },
      };
      expect(validateCreativeSpecMath(forged, facts).status).toBe('BLOCKED');
    }
    expect(validateCreativeSpecMath({ ...spec, data: {} }, facts).status).toBe('BLOCKED');
  });
  it('renders the exact eight reviewed reference designs through the normal entry point', () => {
    for (const d of GOLDEN_OPERATOR_REVIEW.filter((d) => d.decision === 'CERTIFY')) {
      const f = representativeFixture(d.family);
      const spec = composeGoldenSpec({ family: d.family, facts: f.facts, context: f.id })!;
      expect(CERTIFIED_RECIPE_IDS).toContain(spec.templateKey);
      expect(renderCreative(spec), d.family).toBe(renderGolden(d.family, f).html);
    }
  });
  it('refuses all four pending compositions in production even when rendering is valid', () => {
    for (const d of GOLDEN_OPERATOR_REVIEW.filter((d) => d.decision === 'REWORK')) {
      expect(CERTIFIED_RECIPE_IDS).not.toContain(goldenRecipeId(d.family));
      const f = representativeFixture(d.family);
      const spec = composeGoldenSpec({ family: d.family, facts: f.facts, context: f.id })!;
      expect(spec).not.toBeNull();
      expect(() => renderCreative(spec)).toThrow('not certified');
    }
  });
  it('rejects unbound money, unknown treatment and stale implementation versions', () => {
    const spec = composeGoldenSpec({
      family: 'EQUATION_EXPLAINER',
      facts: GOLDEN_FIXTURES[0]!.facts,
    })!;
    expect(goldenCapacity({ ...spec, headline: 'Save $999,999 today' }).length).toBeGreaterThan(0);
    expect(
      goldenCapacity({ ...spec, data: { ...spec.data, visualStrategy: 'CODE_HEADLINE' } }),
    ).toContain('strategy does not match recipe grammar');
    expect(
      goldenCapacity({
        ...spec,
        data: { ...spec.data, golden: { ...spec.data.golden!, treatmentId: 'random' as never } },
      }).length,
    ).toBeGreaterThan(0);
    expect(
      goldenCapacity({
        ...spec,
        data: {
          ...spec.data,
          golden: { ...spec.data.golden!, designVersion: 'golden@2' as never },
        },
      }).length,
    ).toBeGreaterThan(0);
  });
  it('requires annual facts rather than relabelling a different savings horizon', () => {
    expect(
      composeGoldenSpec({
        family: 'PAYCHECK_PLAN',
        facts: { ...GOLDEN_FIXTURES[0]!.facts, months: 6 },
      }),
    ).toBeNull();
  });
  it('does not count a treatment as a distinct topology', () => {
    const spec = composeGoldenSpec({ family: 'STEP_SEQUENCE', facts: GOLDEN_FIXTURES[0]!.facts })!;
    expect(GOLDEN_TREATMENT.id).toBe('budgettrellis@1');
    const recolored = { ...spec, palette: 'another' };
    expect(structuralSignature(recolored)).toEqual(structuralSignature(spec));
  });
});
