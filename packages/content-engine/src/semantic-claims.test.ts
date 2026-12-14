import { expect, it } from 'vitest';
import incident from './fixtures/development-semantic-realization.json';
import { readContentPlan, compilePlanSelection, type PlanBrief } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import {
  compileSemanticClaims,
  verifySemanticClaims,
  literalFinancialRoles,
  validateSemanticDraft,
} from './semantic-claims';
import { planHash } from './plan-contract';

function brief(): PlanBrief {
  return structuredClone(readContentPlan(incident.plan).briefSnapshot);
}
it('roles accumulate observations and financial meaning; bare cost/owner cannot establish paid or available money', () => {
  expect(literalFinancialRoles('Expected contribution recorded as anticipated')).toEqual([
    'EXPECTED',
    'RECORDED',
  ]);
  expect(literalFinancialRoles('Cost; contribution owner')).toEqual(['UNKNOWN']);
  expect(literalFinancialRoles('planned contribution')).toEqual(['PLANNED']);
  expect(literalFinancialRoles('received amount recorded')).toEqual(['RECORDED', 'RECEIVED']);
});
it('a displayed worksheet column never grants capabilities to an external bank, receipt or app or per-row ownership', () => {
  const b = brief();
  b.calculationRequests = [];
  b.contentPackage!.centralSource = {
    sectionIndex: 1,
    block: { type: 'table', columns: ['Expected cost', 'Contribution owner'], rows: [['', '']] },
  };
  const g = compileSemanticClaims(b);
  expect(g.claims.filter((c) => c.relation === 'HAS_COLUMN')).toHaveLength(2);
  expect(
    g.claims
      .filter((c) => c.modality === 'STRUCTURAL')
      .every((c) => c.actor === 'DISPLAYED_UTILITY' && c.scope !== 'CALCULATION'),
  ).toBe(true);
  expect(g.claims.some((c) => JSON.stringify(c).includes('PER_ROW_OWNER'))).toBe(false);
  expect(g.rules.externalCapabilities).toBe('NO_INFERENCE');
  expect(g.claims.find((c) => c.relation === 'MAY_ENTER_PERSONAL_INPUT')?.modality).toBe(
    'PERSONAL_OPTIONAL',
  );
});
it('complete source actions carry global and ordered scope rather than isolated nouns', () => {
  const b = brief();
  b.calculationRequests = [];
  b.contentPackage!.centralSource = {
    sectionIndex: 1,
    block: {
      type: 'list',
      ordered: true,
      items: ['List every hobby you spend money on.', 'Review those hobby purchases.'],
    },
  };
  const g = compileSemanticClaims(b);
  expect(g.claims[1]!.binding.exact).toEqual({
    item: 'Review those hobby purchases.',
    ordered: true,
    position: 1,
    completeScope: ['List every hobby you spend money on.', 'Review those hobby purchases.'],
  });
});
it('decision claims preserve all confirmed states and explicit unresolved semantics', () => {
  const b = brief();
  b.calculationRequests = [];
  delete b.contentPackage!.centralSource;
  b.contentPackage!.decisionMap = {
    version: 'decision-map@2',
    inputs: ['Item available', 'Planned cost fits'],
    cases: [
      { answers: [true, true], choice: 'Borrow' },
      { answers: [true, false], choice: 'Wait' },
      { answers: [false, true], choice: 'Buy' },
      { answers: [false, false], choice: null },
    ],
  };
  const g = compileSemanticClaims(b);
  expect(g.claims.filter((c) => c.relation === 'MAPS_CONFIRMED_STATE')).toHaveLength(4);
  expect(g.claims.find((c) => c.relation === 'PRESERVES_UNRESOLVED')!.binding.exact).toMatchObject({
    unknown: expect.stringContaining('not No'),
  });
  const changed = structuredClone(b);
  changed.contentPackage!.decisionMap!.cases[3]!.choice = 'Buy';
  expect(compileSemanticClaims(changed).id).not.toBe(g.id);
});
it('every semantic field and exact source change alters identity; re-sealing a forged graph cannot authorize it', () => {
  const b = brief();
  b.contentPackage!.semanticClaims = compileSemanticClaims(b);
  const g = verifySemanticClaims(b);
  for (const field of [
    'actor',
    'relation',
    'scope',
    'modality',
    'financialRoles',
    'binding',
  ] as const) {
    const changed = structuredClone(b);
    const c = changed.contentPackage!.semanticClaims!.claims[0]!;
    Object.assign(c, {
      [field]:
        field === 'financialRoles'
          ? ['PAID']
          : field === 'binding'
            ? { ...c.binding, sourceHash: 'a'.repeat(64) }
            : 'forged',
    });
    changed.contentPackage!.semanticClaims!.id = planHash(changed.contentPackage!.semanticClaims);
    expect(() => verifySemanticClaims(changed)).toThrow();
  }
  const source = structuredClone(b);
  source.calculationRequests![0]!.cadence = 'WEEKLY';
  expect(() => verifySemanticClaims(source)).toThrow();
  expect(verifySemanticClaims(b)).toEqual(g);
});
it('normal sealed plan lifecycle owns semantic graph and historical plans remain byte-identical', () => {
  const old = readContentPlan(incident.plan),
    copy = JSON.stringify(old),
    b = brief();
  b.contentPackage!.narrativeComposition = 'semantic-claims@1';
  b.contentPackage!.semanticClaims = compileSemanticClaims(b);
  const c = {
    ...old.owner,
    topicTitle: old.topicTitle,
    brief: b,
    readerPromise: old.readerPromise,
    internalLinks: old.internalLinks,
  };
  const catalog = buildPlanningCatalog(c, 7);
  const p = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, c, {
    catalogSemantics: 7,
  });
  expect(readContentPlan(p)).toEqual(p);
  expect(p.id).not.toBe(old.id);
  expect(JSON.stringify(readContentPlan(old))).toBe(copy);
  const foreign = structuredClone(p);
  foreign.owner.articleId = 'foreign';
  expect(() => readContentPlan(foreign)).toThrow();
});
it('personal framing cannot waive sentence binding; coverage rejects untagged, foreign or reordered sentences', () => {
  const g = compileSemanticClaims(brief()),
    draft = {
      paragraphs: [
        {
          id: 'section-0',
          sentences: [
            {
              text: 'You could record a personal note beside the result.',
              claimIds: [g.claims[0]!.id],
              personalAction: 'NOTE',
            },
          ],
        },
      ],
    };
  expect(validateSemanticDraft(draft, g, ['section-0'])).toEqual(draft);
  for (const ids of [[], ['a'.repeat(64)], [g.claims[0]!.id, g.claims[0]!.id]]) {
    const bad = structuredClone(draft);
    bad.paragraphs[0]!.sentences[0]!.claimIds = ids;
    expect(() => validateSemanticDraft(bad, g, ['section-0'])).toThrow();
  }
  expect(() => validateSemanticDraft(draft, g, ['section-1'])).toThrow();
});
