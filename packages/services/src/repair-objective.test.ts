import { expect, it } from 'vitest';
import { composeGoldenSpec, buildFactSheet } from '@budgettrellis/creative-engine';
import { repairObjective, validateRepairObjective, validateRepairCritic } from './repair-objective';
import captured from './v4/fixtures/critic-reason-evidence.json';
import { criticSchemaV2 } from './v4/contracts';
const facts = buildFactSheet({ title: 'Save $5,000 in a year', blocks: [] })!;
it('rejects the exact pointless progress COPY despite valid math and different headline bytes', () => {
  const parent = composeGoldenSpec({
    family: 'PROGRESS_JOURNEY',
    facts,
    headline: 'Four checkpoints on the way to the annual goal',
  })!;
  const child = { ...parent, headline: 'Your next step: ' + parent.headline };
  const objective = repairObjective('COPY', {
    visualCritic: {
      result: { problems: ['TOO_SPARSE', 'LOW_INFORMATION_VALUE', 'GENERIC_LAYOUT'] },
    },
  });
  expect(validateRepairObjective(objective, parent, child)).toEqual(
    expect.arrayContaining([
      'REPAIR_NO_MATERIAL_COPY_CHANGE',
      'REPAIR_GEOMETRY_UNCHANGED',
      'REPAIR_INFORMATION_NOT_IMPROVED',
    ]),
  );
  const result = { ...criticSchemaV2.parse(captured), problems: objective.reasonCodes };
  expect(validateRepairCritic(objective, result)).toHaveLength(3);
  expect(validateRepairCritic(objective, { ...result, scrollStop: 'STRONG' })).toHaveLength(3);
  expect(validateRepairCritic(objective)).toEqual(['REPAIR_CRITIC_UNAVAILABLE']);
  expect(validateRepairCritic(objective, { ...result, problems: [] })).toEqual([]);
});
it('does not infer a successful targeted repair from an unrelated improved rating', () => {
  const objective = repairObjective('LAYOUT', {
    visualCritic: { result: { problems: ['LOW_INFORMATION_VALUE', 'GENERIC_LAYOUT'] } },
  });
  const result = criticSchemaV2.parse(captured);
  expect(
    validateRepairCritic(objective, {
      ...result,
      informationValue: 'HIGH',
      problems: objective.reasonCodes,
    }),
  ).toHaveLength(2);
  expect(validateRepairCritic(objective, { ...result, problems: ['GENERIC_LAYOUT'] })).toEqual([]);
  expect(validateRepairCritic(objective, { ...result, problems: ['PHOTO_IRRELEVANT'] })).toEqual([
    'REPAIR_INTRODUCED_PROBLEM:PHOTO_IRRELEVANT',
  ]);
});
it('keeps subjective approval separate and preserves deterministic semantic reasons', () => {
  expect(repairObjective('HOOK', {}, ['INTENT_CADENCE_MISMATCH'])).toMatchObject({
    requiresCritic: false,
    semanticReasons: ['INTENT_CADENCE_MISMATCH'],
  });
  expect(validateRepairCritic(repairObjective('COPY', {}))).toEqual([]);
});

import batch5 from './fixtures/batch5-repair-quality.json';
import { buildBatchContext, replacementCandidates, validateReplacement } from './creative-repair';
import { factSheetFor } from './creative-state';
import { replacementDirection } from './v4/recipe-rework';
import {
  DIRECTOR_RECIPE_IDS,
  CERTIFIED_RECIPE_IDS,
  validateCreativeSemanticReadiness,
} from '@budgettrellis/creative-engine';
it('old editorial HOOK has no solution in the old vocabulary, while new reference semantics safely change mechanism', () => {
  const context = buildBatchContext(batch5.rows, batch5.article.id),
    facts = factSheetFor(batch5.article),
    id = '48a14f60-7d9e-4614-b22c-74bef55bad75';
  expect(
    replacementCandidates(context, id, 'HOOK', batch5.article, facts, DIRECTOR_RECIPE_IDS).filter(
      (c) => c.validation.ok,
    ),
  ).toHaveLength(0);
  const candidates = replacementCandidates(
    context,
    id,
    'HOOK',
    batch5.article,
    facts,
    CERTIFIED_RECIPE_IDS,
  ).filter((c) => c.validation.ok);
  expect(candidates.length).toBeGreaterThan(1);
  const chosen = candidates[0]!.spec,
    parent = context.active.find((c) => c.id === id)!;
  expect(chosen.hookType).toBe('NUMBER');
  expect(chosen.templateKey).toBe('v4.golden.v1.reference_strip');
  const direction = replacementDirection(
    (parent.generationMeta as { direction: unknown }).direction,
    chosen,
    'HOOK',
  );
  expect(direction).toMatchObject({
    promise: { kind: 'REFERENCE', cadence: 'MIXED_ALTERNATIVES' },
  });
  expect(validateCreativeSemanticReadiness(chosen, facts, direction).status).toBe('PASS');
});
it('COPY can improve a targeted CTA within the same grammar without pretending to solve geometry', () => {
  const context = buildBatchContext(batch5.rows, batch5.article.id),
    id = '48a14f60-7d9e-4614-b22c-74bef55bad75',
    parent = context.active.find((c) => c.id === id)!;
  parent.generationMeta = {
    ...(parent.generationMeta as object),
    visualCritic: { result: { problems: ['CTA_TOO_WEAK'] } },
  };
  parent.spec.cta = 'Read more';
  const copies = replacementCandidates(
    context,
    id,
    'COPY',
    batch5.article,
    factSheetFor(batch5.article),
  ).filter((c) => c.validation.ok);
  expect(copies.length).toBeGreaterThan(0);
  expect(copies[0]!.spec.templateKey).toBe(parent.spec.templateKey);
  expect(copies[0]!.spec.cta).not.toBe('Read more');
  expect(
    validateReplacement(context, id, 'COPY', copies[0]!.spec, factSheetFor(batch5.article)).ok,
  ).toBe(true);
});
