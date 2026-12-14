import { describe, expect, it } from 'vitest';
import { buildFactSheet } from '../../facts';
import type { CreativeSpec } from '../../types';
import { compileConceptToPlan } from './compiler';
import { CONCEPT_LIBRARY, conceptFromSeed } from './fallback';
import { renderConceptSpec, renderDesignPlan } from './renderer';
import {
  RELATIONSHIP_VERSION,
  compileRelationshipScene,
  validateRelationshipScene,
  type RelationshipSelection,
} from './relational-scene';

const facts = buildFactSheet({ title: 'Save $5,000 in a year', blocks: [] })!;
const concept = conceptFromSeed(
  CONCEPT_LIBRARY.find((seed) => seed.topology === 'COMPARISON')!,
  'relationship-audit',
);
const selection: RelationshipSelection = { version: RELATIONSHIP_VERSION, mechanism: 'CONVERGE' };
const scene = () => compileRelationshipScene(concept, facts, selection);
const spec = (): CreativeSpec =>
  ({
    templateKey: 'v4.3.concept',
    layout: concept.conceptId,
    headline: 'Choose your saving rhythm',
    palette: 'sage',
    data: {
      concept,
      facts,
      topology: concept.topology,
      composition: concept.composition,
      conceptSalt: 'relationship-audit',
    },
  }) as CreativeSpec;

describe('relationship scene executable evidence', () => {
  it('accepts the unchanged compiler output deterministically', () => {
    expect(scene()).toEqual(scene());
    expect(() => validateRelationshipScene(scene(), facts)).not.toThrow();
  });

  it('rejects changing the mechanism label without compiling its promised graph', () => {
    const tampered = scene();
    tampered.selection.mechanism = 'FILL_YEAR';
    expect(() => validateRelationshipScene(tampered, facts)).toThrow();
  });

  it('rejects missing material geometry even when all relationship metadata remains', () => {
    const tampered = scene();
    tampered.geometry = [];
    expect(() => validateRelationshipScene(tampered, facts)).toThrow();
  });

  it.each(['value', 'text', 'factId', 'cadence'] as const)(
    'rejects false %s on an existing semantic object',
    (field) => {
      const tampered = scene();
      const object = tampered.objects.find((entry) => entry.node === 'monthly')!;
      if (field === 'value') object.evidence.value = 999999;
      if (field === 'text') object.evidence.text = 'Guaranteed wealth';
      if (field === 'factId') object.evidence.factId = 'biweekly_target';
      if (field === 'cadence') object.evidence.cadence = 'DAILY';
      expect(() => validateRelationshipScene(tampered, facts)).toThrow();
    },
  );

  it('rejects an existing but semantically unrelated connector endpoint', () => {
    const tampered = scene();
    tampered.relations[0]!.to = 'footer';
    expect(() => validateRelationshipScene(tampered, facts)).toThrow();
  });

  it('rejects exchanging monthly and biweekly evidence without moving the actual bound text', () => {
    const tampered = scene();
    const monthly = tampered.objects.find((entry) => entry.node === 'monthly')!;
    const biweekly = tampered.objects.find((entry) => entry.node === 'biweekly')!;
    [monthly.evidence, biweekly.evidence] = [biweekly.evidence, monthly.evidence];
    expect(() => validateRelationshipScene(tampered, facts)).toThrow();
  });

  it('rejects a graphic path that no longer matches its claimed measured bounds', () => {
    const tampered = scene();
    tampered.geometry[0]!.path = 'M 9000 9000 L 9010 9010';
    expect(() => validateRelationshipScene(tampered, facts)).toThrow();
  });

  it('rejects duplicate edges that omit one of the two visible alternatives', () => {
    const tampered = scene();
    tampered.relations[1] = { ...tampered.relations[0]! };
    expect(() => validateRelationshipScene(tampered, facts)).toThrow();
  });

  it('rejects a scene graphic with zero visible extent hidden behind old valid bounds', () => {
    const tampered = scene();
    tampered.geometry[0]!.path = 'M 500 500';
    expect(() => validateRelationshipScene(tampered, facts)).toThrow();
  });

  it('rejects false visible cadence even when the evidence text was changed to match', () => {
    const tampered = scene();
    const label = tampered.plan.nodes.find((node) => node.id === 'monthlyLabel')!;
    label.text = 'DAILY';
    const monthly = tampered.objects.find((entry) => entry.node === 'monthly')!;
    monthly.evidence.text = monthly.evidence.text.replace('MONTHLY', 'DAILY');
    expect(() => validateRelationshipScene(tampered, facts)).toThrow();
  });

  it('rejects invisible material that retains its graph metadata and bounds', () => {
    const tampered = scene();
    tampered.geometry[0]!.fill = 'none';
    tampered.geometry[0]!.stroke = false;
    expect(() => validateRelationshipScene(tampered, facts)).toThrow();
  });

  it('rejects a different path topology even when its declared extents remain identical', () => {
    const tampered = scene();
    const graphic = tampered.geometry[0]!;
    const { x, y, width, height } = graphic.bounds;
    graphic.path = `M ${x} ${y} L ${x + width} ${y} L ${x + width} ${y + height} L ${x} ${y + height} Z`;
    expect(() => validateRelationshipScene(tampered, facts)).toThrow();
  });

  it('rejects a topology-incompatible selection before rendering', () => {
    expect(() =>
      compileRelationshipScene(concept, facts, { ...selection, mechanism: 'ACCUMULATE' }),
    ).toThrow(/TOPOLOGY/);
  });

  it('rejects swapping the semantic topology hint while retaining a different parsed concept', () => {
    const payload = spec();
    payload.data.relationshipScene = selection;
    payload.data.topology = 'LEDGER';
    expect(() => renderConceptSpec(payload)).toThrow(/TOPOLOGY/);
  });

  it('preserves exact legacy HTML with absent and explicitly undefined opt-in selection', () => {
    const payload = spec();
    const compiled = compileConceptToPlan(concept, facts, 'relationship-audit');
    const legacy = renderDesignPlan(compiled.plan, facts, 'sage', compiled.semantic, concept);
    const absent = renderConceptSpec(payload);
    const undefinedSelection = renderConceptSpec({
      ...payload,
      data: { ...payload.data, relationshipScene: undefined },
    });
    expect(absent.html).toBe(legacy.html);
    expect(undefinedSelection.html).toBe(legacy.html);
    expect(absent.manifest).toEqual(legacy.manifest);
    expect(undefinedSelection.regions).toEqual(legacy.regions);
  });
});
