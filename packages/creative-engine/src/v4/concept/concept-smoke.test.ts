import { it, expect } from 'vitest';
import { buildFactSheet } from '../../facts';
import { validateCreativeMath } from '../../facts';
import { CONCEPT_LIBRARY, conceptFromSeed } from './fallback';
import { compileConceptToPlan } from './compiler';
import { renderDesignPlan } from './renderer';
import { parseConceptPlan, conceptTerritoryCoherent } from './schema';
import { parseDesignPlan, planTextCollisions } from './design-plan';
import { structuralSignature } from '../../composition';
import { TOPOLOGY_PROMISES, CONCEPT_SEMANTIC_CONTRACTS } from './semantic';

const FACTS = buildFactSheet({ title: 'Save $5,000 in a year', blocks: [] })!;

it('every library concept compiles, renders and passes math + plan invariants', () => {
  const problems: string[] = [];
  for (const seed of CONCEPT_LIBRARY) {
    const concept = conceptFromSeed(seed, 'smoke-salt');
    if (conceptTerritoryCoherent(concept).length) problems.push(`${seed.id}: territory incoherent`);
    const compiled = compileConceptToPlan(concept, FACTS, `salt-${seed.id}`);
    if (planTextCollisions(compiled.plan).length) problems.push(`${seed.id}: plan text collisions`);
    const render = renderDesignPlan(compiled.plan, FACTS, 'sage', compiled.semantic, concept);
    const math = validateCreativeMath(render.texts, FACTS);
    if (math.status !== 'PASS')
      problems.push(`${seed.id}: math ${JSON.stringify(math.issues.map((i) => i.reason))}`);
    if (!render.html.includes('data-qa="headline"'))
      problems.push(`${seed.id}: no headline marker`);
    if (!render.html.includes('data-qa="cta"')) problems.push(`${seed.id}: no cta marker`);
    if (!render.manifest.nodes.length) problems.push(`${seed.id}: empty manifest`);
    // structural signature derives from real rendered regions
    const spec = {
      templateKey: 'v4.3.concept',
      layout: seed.id,
      headline: compiled.copy.headline,
      data: { concept, facts: FACTS, topology: seed.topology, composition: seed.composition },
    };
    const sig = structuralSignature(spec as never);
    if (!sig.signatureHash || sig.regionCount < 3)
      problems.push(`${seed.id}: weak structural signature`);
  }
  expect(problems).toEqual([]);
});

it('compilation is deterministic for the same salt and varies across salts', () => {
  const seed = CONCEPT_LIBRARY[0]!;
  const concept = conceptFromSeed(seed, 'a');
  const a = compileConceptToPlan(concept, FACTS, 'salt-1');
  const b = compileConceptToPlan(concept, FACTS, 'salt-1');
  expect(JSON.stringify(a.plan.nodes)).toBe(JSON.stringify(b.plan.nodes));
  const variants = new Set(
    Array.from({ length: 8 }, (_, i) =>
      JSON.stringify(compileConceptToPlan(concept, FACTS, `salt-${i}`).plan.nodes),
    ),
  );
  expect(variants.size).toBeGreaterThanOrEqual(2);
});

it('rejects unknown enums, literal numbers and unresolved fact refs', () => {
  const base = conceptFromSeed(CONCEPT_LIBRARY[0]!, 'a') as unknown as Record<string, unknown>;
  expect(() => parseConceptPlan({ ...base, territory: 'SPACE_STATION' })).toThrow(/territory/);
  expect(() =>
    parseConceptPlan({ ...base, headlineTemplate: 'Save 5000 dollars this year' }),
  ).toThrow(/literal numbers/);
  expect(() =>
    parseConceptPlan({ ...base, headlineTemplate: 'Save {fact:lottery_jackpot} now' }),
  ).toThrow(/unknown fact/);
});

it('every topology promise maps to a contract', () => {
  for (const [topology, promise] of Object.entries(TOPOLOGY_PROMISES))
    expect(CONCEPT_SEMANTIC_CONTRACTS[`topology:${topology}`]?.kinds).toContain(promise.kind);
});

it('design plan validation rejects unsafe geometry and unsupported primitives', () => {
  const concept = conceptFromSeed(CONCEPT_LIBRARY[0]!, 'a');
  const compiled = compileConceptToPlan(concept, FACTS, 'salt');
  const tampered = parseDesignPlan(JSON.parse(JSON.stringify(compiled.plan)));
  const headline = tampered.nodes.find((n) => n.id === 'headline')!;
  headline.box = { x: 0.01, y: 0.01, w: 0.2, h: 0.05 }; // crosses safe margins
  expect(() => parseDesignPlan(tampered)).toThrow(/safe margins/);
  const tampered2 = parseDesignPlan(JSON.parse(JSON.stringify(compiled.plan)));
  (tampered2.nodes.find((n) => n.id === 'headline')! as { kind: string }).kind = 'HOLOGRAM';
  expect(() => parseDesignPlan(tampered2)).toThrow(/unsupported primitive/);
});
