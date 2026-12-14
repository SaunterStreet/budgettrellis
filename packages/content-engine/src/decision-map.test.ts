import { expect, it } from 'vitest';
import { compileDecisionMap, decisionMapSourceIssues, type DecisionMap } from './decision-map';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { packageContractIssues } from './content-package';
import { readerTaskOutline } from './reader-task-outline';
import incident from './fixtures/shadowed-decision-outcome.json';
import { designCases } from './fixtures/designed-package';

const map: DecisionMap = {
  version: 'decision-map@1',
  inputs: ['Cost fits your budget', 'Date is free'],
  cases: [
    { answers: [false, false], choice: 'Skip' },
    { answers: [true, false], choice: 'Reconsider' },
    { answers: [false, true], choice: 'Skip' },
    { answers: [true, true], choice: 'Book' },
  ],
};
it('the retained overlapping-branch incident remains readable, while new rows have disjoint reachable outcomes', () => {
  const old = readContentPlan(incident.plan);
  expect(old.objects[0]!.block).toEqual(incident.source);
  const b = compileDecisionMap(map);
  expect(b.rows).toEqual([
    ['Cost fits your budget: No', 'Skip'],
    ['Cost fits your budget: Yes AND Date is free: No', 'Reconsider'],
    ['Cost fits your budget: Yes AND Date is free: Yes', 'Book'],
  ]);
  expect(decisionMapSourceIssues(map, b)).toEqual([]);
  expect(readContentPlan(incident.plan)).toEqual(old);
});
it('confirmed unavailable alternatives remain unresolved instead of becoming an invented default', () => {
  const m: DecisionMap = {
    ...map,
    inputs: ['Cash is available', 'Card is available'],
    cases: [
      { answers: [false, false], choice: null },
      { answers: [true, false], choice: 'Cash' },
      { answers: [false, true], choice: 'Card' },
      { answers: [true, true], choice: 'Cash' },
    ],
  };
  expect(compileDecisionMap(m).rows).toEqual([
    ['Cash is available: Yes', 'Cash'],
    ['Cash is available: No AND Card is available: Yes', 'Card'],
  ]);
  expect(compileDecisionMap(m).caption).toContain('unresolved');
});
it('every combination must be declared once, with useful distinct complete criteria', () => {
  for (const mutate of [
    (m: DecisionMap) => {
      m.cases.pop();
    },
    (m: DecisionMap) => {
      m.cases[1]!.answers = [false, false];
    },
    (m: DecisionMap) => {
      m.cases[0]!.answers = [false];
    },
    (m: DecisionMap) => {
      m.inputs[1] = m.inputs[0]!;
    },
    (m: DecisionMap) => {
      m.inputs[1] = 'Date is not free';
    },
    (m: DecisionMap) => {
      m.inputs[1] = 'Date is free or flexible';
    },
    (m: DecisionMap) => {
      m.inputs[1] = 'Date is';
    },
    (m: DecisionMap) => {
      m.cases.forEach((r) => {
        r.choice = r.answers[0] ? 'Book' : 'Skip';
      });
    },
  ]) {
    const m = structuredClone(map);
    mutate(m);
    expect(() => compileDecisionMap(m)).toThrow();
  }
});
it('all three-input functions compile to equivalent rows, preserving every input label', () => {
  // Enumerate all binary outcome assignments with three declared criteria.
  // Unused criteria are rejected; every accepted function has exact coverage.
  for (let mask = 1; mask < 255; mask++) {
    const m: DecisionMap = {
      version: 'decision-map@1',
      inputs: ['Budget fits', 'Date fits', 'Place fits'],
      cases: Array.from({ length: 8 }, (_, bits) => ({
        answers: [0, 1, 2].map((i) => Boolean(bits & (1 << i))),
        choice: mask & (1 << bits) ? 'Go' : 'Wait',
      })),
    };
    try {
      const b = compileDecisionMap(m);
      expect(decisionMapSourceIssues(m, b)).toEqual([]);
      expect(b.rows.flat().join(' ')).not.toContain('Otherwise');
    } catch (error) {
      expect(String(error)).toContain('unused criterion');
    }
  }
});
it('map and compiled source bind normally inside a seal, with forged or changed source rejected', () => {
  const f = designCases.decision();
  const m: DecisionMap = {
    ...map,
    cases: map.cases.map((r) => ({
      ...r,
      choice: r.choice === 'Skip' ? 'Sell' : r.choice === 'Book' ? 'Keep' : 'Donate',
    })),
  };
  const brief = structuredClone(f.context.brief);
  brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  brief.contentPackage!.decisionMap = m;
  brief.contentPackage!.centralSource = { sectionIndex: 1, block: compileDecisionMap(m) };
  f.context.brief = readerTaskOutline({ ...brief, claims: brief.claims ?? [] }, f.promise);
  expect(packageContractIssues(f.context.brief, f.promise)).toEqual([]);
  const c = buildPlanningCatalog(f.context, 7);
  const plan = compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
  expect(plan.objects).toHaveLength(1);
  expect(readContentPlan(plan)).toEqual(plan);
  const changed = structuredClone(f.context.brief);
  const b = changed.contentPackage!.centralSource!.block;
  if (b.type !== 'table') throw Error('table');
  b.rows[0]![0] = 'Another unsupported condition';
  expect(packageContractIssues(changed, f.promise).join(' ')).toContain('do not match');
  const forged = structuredClone(plan);
  forged.briefSnapshot.contentPackage!.decisionMap!.cases[0]!.choice = 'Keep';
  expect(() => readContentPlan(forged)).toThrow();
});

it('accepts the complete 81-character criterion as source without clipping, while historical v1 retains its bound', () => {
  const criterion =
    'Farther parking has the lower total cost you confirmed for the same planned visit';
  expect(criterion).toHaveLength(81);
  const complete: DecisionMap = {
    version: 'decision-map@2',
    inputs: [criterion],
    cases: [
      { answers: [false], choice: 'Closer parking' },
      { answers: [true], choice: 'Farther parking' },
    ],
  };
  const source = compileDecisionMap(complete);
  expect(source.rows.every((row) => row[0]!.startsWith(criterion))).toBe(true);
  expect(decisionMapSourceIssues(complete, source)).toEqual([]);
  expect(() => compileDecisionMap({ ...complete, version: 'decision-map@1' })).toThrow();
  expect(() => compileDecisionMap({ ...complete, inputs: ['x'.repeat(121)] })).toThrow();
  expect(() =>
    compileDecisionMap({ ...complete, inputs: [criterion + ' or the date fits'] }),
  ).toThrow(/complete positive criteria/);
  expect(() => compileDecisionMap({ ...complete, cases: complete.cases.slice(0, 1) })).toThrow();
});
