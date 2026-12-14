import { expect, it } from 'vitest';
import { assignV4Recipes } from './planning';
import { goldenFallbackDirections } from './fixture-directions';
import {
  creativeHash,
  structuralSignature,
  CERTIFIED_RECIPE_IDS,
} from '@budgettrellis/creative-engine';
import fixture from '../fixtures/batch3-rework.json';
const input = () => ({
  article: fixture.article,
  directions: goldenFallbackDirections(),
  count: 6,
});
it('does not let historical novelty ordering make an otherwise valid Golden batch impossible', () => {
  const first = assignV4Recipes(input());
  expect(first.complete).toBe(true);
  const history = new Map(
    first.selected.map((c) => [structuralSignature(c.spec).compositionArchetype, 1]),
  );
  const next = assignV4Recipes({ ...input(), history });
  expect(next.complete).toBe(true);
  expect(next.qa.passed).toBe(true);
  expect(next.selected.every((c) => CERTIFIED_RECIPE_IDS.includes(c.spec.templateKey))).toBe(true);
  expect(next.explored).toBeLessThanOrEqual(3000);
});
it('excludes exact historical identities without changing similarity thresholds or disguising hashes', () => {
  const first = assignV4Recipes(input());
  const forbiddenContentHashes = new Set(first.selected.map((c) => creativeHash(c.spec)));
  const next = assignV4Recipes({ ...input(), forbiddenContentHashes });
  expect(next.selected.every((c) => !forbiddenContentHashes.has(creativeHash(c.spec)))).toBe(true);
  const exhausted = assignV4Recipes({
    ...input(),
    forbiddenContentHashes: new Set(first.candidateHashes),
  });
  expect(exhausted.complete).toBe(false);
  expect(exhausted.selected).toHaveLength(0);
  expect(exhausted.reasons).toContain('BATCH_INCOMPLETE');
});

it('keeps actual Linux VIS collisions blocked and fills from bounded certified alternates', async () => {
  const { renderV4Finalists } = await import('./batch');
  const { representativeFixture } = await import('../../../creative-engine/src/design-lab/golden');
  const { composeGoldenSpec } = await import('@budgettrellis/creative-engine');
  const evidence = (await import('../fixtures/golden-linux-amd64.json')).default;
  const definitions = [
    ['EDITORIAL_MAGAZINE', 0],
    ['CHECKLIST_UTILITY', 1],
    ['STEP_SEQUENCE', 2],
    ['DECISION_TREE', 3],
    ['PAYCHECK_PLAN', 4],
    ['PROGRESS_JOURNEY', 5],
    ['RECEIPT_BREAKDOWN', 6],
    ['EQUATION_EXPLAINER', 7],
  ] as const;
  const candidates = definitions.map(([family, n]) => {
    const f = representativeFixture(family);
    return {
      id: family,
      spec: composeGoldenSpec({ family, facts: f.facts, context: f.id })!,
      direction: goldenFallbackDirections()[n]!,
    };
  });
  const render = async (spec: (typeof candidates)[number]['spec']) => {
    const family = definitions.find(([family]) =>
      spec.templateKey.endsWith(family.toLowerCase()),
    )![0];
    return {
      png: Buffer.from('fixture-owned-render'),
      qa: evidence.renders[
        family
      ] as unknown as import('@budgettrellis/creative-engine').RenderQaReport,
    };
  };
  const failed = await renderV4Finalists(candidates.slice(0, 6), render);
  expect(failed.complete).toBe(false);
  expect(failed.attempts.some((a) => a.reasons.some((r) => r.includes('PERCEPTUAL')))).toBe(true);
  const recovered = await renderV4Finalists(
    candidates.slice(0, 6),
    render,
    CERTIFIED_RECIPE_IDS,
    undefined,
    candidates.slice(6),
  );
  expect(
    recovered.complete,
    JSON.stringify(
      {
        attempts: recovered.attempts,
        accepted: recovered.accepted.map((c) => c.id),
        qa: recovered.qa,
      },
      null,
      2,
    ),
  ).toBe(true);
  expect(recovered.accepted).toHaveLength(6);
  expect(recovered.qa.passed).toBe(true);
  expect(recovered.renderAttempts).toBeLessThanOrEqual(10);
  expect(recovered.accepted.map((c) => c.id)).not.toContain('PAYCHECK_PLAN');
});

it('prefers article-bound information over generic alternatives without making taste a hard gate', () => {
  const plan = assignV4Recipes(input());
  expect(plan.complete).toBe(true);
  const keys = plan.selected.map((c) => c.spec.templateKey);
  expect(keys).toContain('v4.golden.v1.receipt_breakdown');
  expect(keys).toContain('v4.golden.v1.equation_explainer');
  expect(keys).not.toContain('v4.golden.v1.checklist_utility');
  const checklist = goldenFallbackDirections().filter((d) =>
    d.preferredArchetypes.includes('CHECKLIST'),
  );
  const stillEligible = assignV4Recipes({ ...input(), directions: checklist, count: 1 });
  expect(stillEligible.complete).toBe(true);
});
