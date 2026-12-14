import { describe, it, expect } from 'vitest';
import fixture from './fixtures/capstone-batch11.json';
import { compileRelationshipScene, selectRelationshipScene } from './relational-scene';
import { parseConceptPlan } from './schema';
import { buildFactSheet } from '../../facts';
import { structuralSignature, structuralSimilarity } from '../../composition';
import { validateCreativeSemanticReadiness } from '../semantic-readiness';
import type { CreativeSpec } from '../../types';
const facts = buildFactSheet({ title: 'Save $5,000 in a year', blocks: [] })!;
const seed = (layout: string) =>
  parseConceptPlan(fixture.specs.find((s) => s.layout === layout)!.data.concept);
describe('relational admission without generation or provider work', () => {
  it.each(fixture.specs)('fulfills $layout through actual composed semantic evidence', (raw) => {
    const spec = structuredClone(raw) as CreativeSpec;
    const c = parseConceptPlan(spec.data.concept);
    const f = spec.data.facts as typeof facts;
    const decision = selectRelationshipScene(c, f);
    expect(decision.selection).toBeDefined();
    spec.data.relationshipScene = decision.selection;
    expect(
      validateCreativeSemanticReadiness(
        spec,
        f,
        fixture.directions[raw.layout as keyof typeof fixture.directions],
      ).status,
    ).toBe('PASS');
  });
  it('click accumulation reveals six actual deposits; save reveals twelve with cent-exact totals', () => {
    for (const [mode, count] of [
      ['PARTIAL_REVEAL', 6],
      ['REFERENCE_SAVE', 12],
    ] as const) {
      const c = { ...seed('deposit-cards'), communicationMode: mode };
      const d = selectRelationshipScene(c, facts);
      expect(d.selection).toBeDefined();
      const scene = compileRelationshipScene(c, facts, d.selection);
      expect(scene.objects.filter((o) => o.evidence.role === 'LEDGER_ROW')).toHaveLength(count);
      expect(scene.objects.find((o) => o.evidence.role === 'TOTAL')!.evidence.value).toBe(
        (count * 41667) / 100,
      );
    }
  });
  it('puts the exact six-month accumulation on the progress object, not an invented rounded target', () => {
    const c = seed('weekly-pace');
    const scene = compileRelationshipScene(c, facts, selectRelationshipScene(c, facts).selection);
    expect(scene.objects.find((o) => o.node === 'midValue')!.evidence.value).toBe(2500.02);
    expect(scene.geometry.some((g) => g.id === 'midpoint-leader')).toBe(true);
  });
  it('does not turn warning signs into routine steps merely because topology matches', () => {
    expect(
      selectRelationshipScene({ ...seed('save-more-list'), angle: 'MISTAKE_TO_AVOID' }, facts)
        .selection,
    ).toBeUndefined();
  });
  it('retains bounded capacity instead of shrinking long copy or huge values', () => {
    expect(
      selectRelationshipScene({ ...seed('weekly-pace'), headlineTemplate: 'A'.repeat(80) }, facts)
        .selection,
    ).toBeUndefined();
    expect(
      selectRelationshipScene(
        seed('weekly-pace'),
        buildFactSheet({ title: 'Save $1,200,000 in a year', blocks: [] })!,
      ).selection,
    ).toBeUndefined();
  });
  it('same visual geometry cannot become unique by relabeling its old composition or concept ID', () => {
    const spec = structuredClone(
      fixture.specs.find((s) => s.layout === 'two-paths-two-weeks'),
    ) as CreativeSpec;
    spec.data.relationshipScene = selectRelationshipScene(
      parseConceptPlan(spec.data.concept),
      spec.data.facts as typeof facts,
    ).selection;
    const other = structuredClone(spec);
    other.layout = 'renamed';
    other.data.composition = 'WHITESPACE_LED';
    other.data.concept = {
      ...parseConceptPlan(other.data.concept),
      conceptId: 'renamed',
      composition: 'WHITESPACE_LED',
    };
    expect(structuralSignature(spec).compositionArchetype).toBe('RELATIONAL_CONVERGE');
    expect(structuralSignature(spec).signatureHash).toBe(structuralSignature(other).signatureHash);
    expect(structuralSimilarity(structuralSignature(spec), structuralSignature(other))).toBe(1);
  });
});
