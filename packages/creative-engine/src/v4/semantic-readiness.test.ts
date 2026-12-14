import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/batch4-semantic.json';
import { buildFactSheet } from '../facts';
import { composeGoldenSpec, renderGoldenSpec } from './golden-recipes';
import {
  goldenSemanticManifest,
  GOLDEN_SEMANTIC_CONTRACTS,
  type SemanticPromise,
} from './semantic-model';
import {
  explicitCadences,
  semanticPromiseFor,
  validateCreativeSemanticReadiness,
  validateSemanticManifest,
  semanticRepairMode,
} from './semantic-readiness';
import type { CreativeSpec } from '../types';
const facts = buildFactSheet({ title: fixture.articleTitle, blocks: [] })!;
const spec = (family: keyof typeof GOLDEN_SEMANTIC_CONTRACTS) =>
  composeGoldenSpec({ family, facts })!;
const result = (family: keyof typeof GOLDEN_SEMANTIC_CONTRACTS, promise?: SemanticPromise) =>
  validateCreativeSemanticReadiness(spec(family), facts, promise ? { promise } : undefined);
describe('V4.1 semantic fidelity — actual Golden regions, no AI or persisted stamps', () => {
  it.each(fixture.creatives)('preserves captured Batch 4 $expected regression', (row) => {
    const r = validateCreativeSemanticReadiness(row.spec as CreativeSpec, facts, row.direction);
    expect(r.status).toBe(row.expected);
    if (row.expected === 'PASS') {
      expect(row.spec.subtitle).toBe('');
      expect(r.manifest!.nodes.some((n) => n.role === 'CONTEXT')).toBe(true);
    } else expect(r.issues.some((i) => i.code === 'INTENT_CADENCE_MISMATCH')).toBe(true);
  });
  it.each(Object.keys(GOLDEN_SEMANTIC_CONTRACTS) as (keyof typeof GOLDEN_SEMANTIC_CONTRACTS)[])(
    '%s has a valid supported semantic case',
    (family) => {
      expect(result(family).issues).toEqual([]);
    },
  );
  function changed(
    family: keyof typeof GOLDEN_SEMANTIC_CONTRACTS,
    mutate: (copy: Record<string, string>) => void,
    promise?: SemanticPromise,
  ) {
    const s = spec(family),
      copy = { ...renderGoldenSpec(s).copyByRegion };
    mutate(copy);
    return validateSemanticManifest(
      promise ?? semanticPromiseFor(s),
      goldenSemanticManifest(family, copy),
      facts,
    );
  }
  it('requires actual numbered step nodes, not a STEP_SEQUENCE id or manifest stamp', () => {
    expect(
      changed('STEP_SEQUENCE', (c) => {
        delete c.ACTION_01;
        delete c.ACTION_02;
      }).some((i) => i.code === 'PROCESS_WITHOUT_STEPS'),
    ).toBe(true);
  });
  it('does not let a semantic annotation contradict its actual rendered unit/ordering', () => {
    expect(
      changed('STEP_SEQUENCE', (c) => {
        c.DETAIL_02 = '$416.67 each week.';
      }).some((i) => i.code === 'INTENT_CADENCE_MISMATCH'),
    ).toBe(true);
    expect(
      changed('STEP_SEQUENCE', (c) => {
        c.NUMBER_03 = '01';
      }).some((i) => i.code === 'PROCESS_WITHOUT_STEPS'),
    ).toBe(true);
    expect(
      changed('RECEIPT_BREAKDOWN', (c) => {
        c.TOTAL_LABEL = '26 PAYCHECK DEPOSITS';
      }).some((i) => i.code === 'INTENT_CADENCE_MISMATCH'),
    ).toBe(true);
  });
  it('requires distinct decision branches and bound outcomes/counts', () => {
    expect(
      changed('DECISION_TREE', (c) => {
        delete c.PATH_BIWEEKLY;
      }).some((i) => i.code === 'DECISION_WITHOUT_BRANCHES'),
    ).toBe(true);
    expect(
      changed('DECISION_TREE', (c) => {
        c.PATH_BIWEEKLY = 'MONTHLY';
      }).some((i) => i.code === 'DECISION_WITHOUT_BRANCHES'),
    ).toBe(true);
    expect(
      changed('DECISION_TREE', (c) => {
        c.COUNT_BIWEEKLY = '24 transfers a year';
      }).some((i) => i.code === 'DECISION_WITHOUT_BRANCHES'),
    ).toBe(true);
  });
  it('validates equation cents, operator and actual period count', () => {
    expect(
      changed('EQUATION_EXPLAINER', (c) => {
        c.RESULT = '= $5,000.00';
      }).some((i) => i.code === 'INVALID_EQUATION'),
    ).toBe(true);
    expect(
      changed('EQUATION_EXPLAINER', (c) => {
        c.MULTIPLIER = '+ 12';
      }).some((i) => i.code === 'INVALID_EQUATION'),
    ).toBe(true);
    expect(renderGoldenSpec(spec('EQUATION_EXPLAINER')).copyByRegion.RESULT).toBe('= $5,000.04');
  });
  it('distinguishes all explicit cadence tokens including 24 versus 26', () => {
    for (const [text, cadence] of [
      ['daily', 'DAILY'],
      ['weekly', 'WEEKLY'],
      ['every two weeks', 'BIWEEKLY'],
      ['per-paycheck', 'BIWEEKLY'],
      ['twice monthly', 'TWICE_MONTHLY'],
      ['semi-monthly', 'TWICE_MONTHLY'],
      ['monthly', 'MONTHLY'],
    ] as const)
      expect(explicitCadences(text)).toEqual([cadence]);
    expect(
      result('PAYCHECK_PLAN', { kind: 'PROCESS', cadence: 'TWICE_MONTHLY', factIds: [] }).status,
    ).toBe('BLOCKED');
    expect(
      result('PAYCHECK_PLAN', { kind: 'PROCESS', cadence: 'MONTHLY', factIds: [] }).status,
    ).toBe('BLOCKED');
  });
  it('does not infer cadence from dollar amount or blindly trust declared headline metadata', () => {
    expect(explicitCadences('$192.31')).toEqual([]);
    const s = { ...spec('RECEIPT_BREAKDOWN'), headline: 'Your weekly savings breakdown' };
    expect(
      validateCreativeSemanticReadiness(s, facts, {
        promise: { kind: 'BREAKDOWN', cadence: 'MONTHLY', factIds: [] },
      }).issues.some((i) => i.code === 'INTENT_CADENCE_MISMATCH'),
    ).toBe(true);
  });
  it('permits one-fact editorial but blocks a thin reference promise', () => {
    expect(result('EDITORIAL_MAGAZINE').status).toBe('PASS');
    expect(
      result('EDITORIAL_MAGAZINE', {
        kind: 'REFERENCE',
        cadence: 'ANNUAL',
        factIds: ['annual_goal'],
      }).issues.some((i) => i.code === 'REFERENCE_TOO_THIN'),
    ).toBe(true);
    expect(
      result('DECISION_TREE', {
        kind: 'REFERENCE',
        cadence: 'MIXED_ALTERNATIVES',
        factIds: ['annual_goal', 'monthly_target'],
      }).status,
    ).toBe('PASS');
  });
  it('requires current article facts and rendered promised values', () => {
    const noBiweekly = { ...facts, targets: facts.targets.filter((t) => t.cadence !== 'BIWEEKLY') };
    expect(validateCreativeSemanticReadiness(spec('PAYCHECK_PLAN'), noBiweekly).status).toBe(
      'BLOCKED',
    );
    expect(
      validateCreativeSemanticReadiness(spec('STEP_SEQUENCE'), {
        ...facts,
        goalDollars: 9000,
      }).issues.some((i) => i.code === 'RENDERED_FACT_NOT_BOUND'),
    ).toBe(true);
    expect(
      result('EDITORIAL_MAGAZINE', {
        kind: 'EDITORIAL',
        cadence: 'ANNUAL',
        factIds: ['weekly_target'],
      }).issues.some((i) => i.code === 'CLAIM_NOT_RENDERED'),
    ).toBe(true);
  });
  it('requires a progress destination and blocks fabricated observed progress', () => {
    expect(
      changed('PROGRESS_JOURNEY', (c) => {
        delete c.DESTINATION;
      }).some((i) => i.code === 'MISSING_SEMANTIC_ROLE'),
    ).toBe(true);
    expect(
      result('PROGRESS_JOURNEY', {
        kind: 'PROGRESS',
        cadence: 'ANNUAL',
        factIds: ['annual_goal'],
        progress: 'ACTUAL',
      }).issues.some((i) => i.code === 'UNSUPPORTED_ACTUAL_PROGRESS'),
    ).toBe(true);
  });
  it('keeps generic checklist specificity advisory, independent of critic taste', () => {
    const r = result('CHECKLIST_UTILITY');
    expect(r.status).toBe('PASS');
    expect(r.advisories).toHaveLength(1);
    expect(
      r
        .manifest!.nodes.filter((n) => n.role === 'ACTION')
        .every((n) => n.specificity === 'GENERIC_ACTION'),
    ).toBe(true);
  });
  it('binds identity to current facts, promise and contract; ignores stored semanticPass', () => {
    const s = spec('EDITORIAL_MAGAZINE');
    const good = validateCreativeSemanticReadiness(s, facts);
    const bad = validateCreativeSemanticReadiness(s, facts, {
      promise: { kind: 'REFERENCE', cadence: 'ANNUAL', factIds: [] },
      semanticPass: true,
    });
    expect(good.identity).not.toBe(bad.identity);
    expect(bad.status).toBe('BLOCKED');
  });
  it('legacy V3 is not reinterpreted as Golden semantics; unknown V4 fails closed', () => {
    expect(
      validateCreativeSemanticReadiness(
        { ...spec('STEP_SEQUENCE'), templateKey: 'legacy', data: {} },
        facts,
      ).applicable,
    ).toBe(false);
    expect(
      validateCreativeSemanticReadiness(
        { ...spec('STEP_SEQUENCE'), templateKey: 'v4.unknown' },
        facts,
      ).status,
    ).toBe('BLOCKED');
  });
  it('maps hard failures into existing bounded repair modes', () => {
    expect(semanticRepairMode('INTENT_CADENCE_MISMATCH')).toBe('LAYOUT');
    expect(semanticRepairMode('MISSING_SUPPORTING_CONTEXT')).toBe('COPY');
  });
  it('manifest nodes correspond to actual emitted HTML regions and values', () => {
    for (const family of Object.keys(
      GOLDEN_SEMANTIC_CONTRACTS,
    ) as (keyof typeof GOLDEN_SEMANTIC_CONTRACTS)[]) {
      const r = renderGoldenSpec(spec(family));
      for (const n of r.semanticManifest.nodes)
        for (const region of n.regions) {
          expect(r.html).toContain(`data-region="${region}"`);
          expect(n.text).toContain(r.copyByRegion[region]);
        }
    }
  });
});
