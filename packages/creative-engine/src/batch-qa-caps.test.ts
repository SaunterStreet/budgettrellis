import { describe, expect, it } from 'vitest';
import { checkBatchDiversity, type BatchItem } from './variation';

/** Flat batch items as evaluateCurrentBatch builds them (spec fields top-level). */
const item = (id: string, over: Partial<BatchItem> = {}): BatchItem =>
  ({
    id,
    family: 'CHECKLIST',
    hookType: 'LIST',
    templateKey: `v4.3.${id}`,
    layout: id,
    headline: `Headline for ${id}`,
    subtitle: '',
    cta: `Cta for ${id}`,
    visualStrategy: 'CONCEPT_CHECKLIST',
    compositionArchetype: 'TOP_HEAVY',
    ...over,
  }) as BatchItem;

describe('batch class caps — incremental activation (2026-09-25 incident)', () => {
  it('flags 3-of-a-kind at THREE members, not only from the fourth', () => {
    const report = checkBatchDiversity([item('a'), item('b'), item('c')]);
    expect(report.passed).toBe(false);
    expect(report.violations.join(' ')).toMatch(/FAMILY_CAP: 3 creatives in family CHECKLIST/);
    expect(report.violations.join(' ')).toMatch(/HOOK_CAP: 3 creatives with hook LIST/);
    // The violation names the members that exhausted the axis.
    expect(report.violations.join(' ')).toMatch(/FAMILY_CAP[^\]]*\[a,b,c\]/);
  });

  it('two of a kind is legal at any size', () => {
    expect(
      checkBatchDiversity([
        item('a', { compositionArchetype: 'TOP_HEAVY', headline: 'Five notes one funded year' }),
        item('b', {
          compositionArchetype: 'BOTTOM_HEAVY',
          headline: 'The plain checklist that works',
        }),
        item('c', {
          family: 'COMPARISON',
          hookType: 'NUMBER',
          visualStrategy: 'CONCEPT_COMPARISON',
          compositionArchetype: 'LEFT_RAIL',
          headline: 'A year in three cells',
        }),
      ]).passed,
    ).toBe(true);
  });

  it('an inherited violation is still visible when a 4th unrelated member joins', () => {
    const violations = checkBatchDiversity([
      item('a'),
      item('b'),
      item('c'),
      item('d', {
        family: 'COMPARISON',
        hookType: 'NUMBER',
        visualStrategy: 'CONCEPT_COMPARISON',
        compositionArchetype: 'BOTTOM_HEAVY',
      }),
    ]).violations.join(' ');
    expect(violations).toMatch(/FAMILY_CAP/);
    expect(violations).toMatch(/HOOK_CAP[^\]]*\[a,b,c\]/);
  });

  it('hook and strategy caps fire with member ids too', () => {
    expect(
      checkBatchDiversity([
        item('a', { family: 'CHECKLIST', hookType: 'NUMBER' }),
        item('b', { family: 'CHECKLIST', hookType: 'NUMBER' }),
        item('c', { family: 'COMPARISON', hookType: 'NUMBER' }),
      ]).violations.join(' '),
    ).toMatch(/HOOK_CAP: 3 creatives with hook NUMBER \(max 2\) \[a,b,c\]/);
    expect(
      checkBatchDiversity([
        item('a', { visualStrategy: 'CONCEPT_PROCESS', compositionArchetype: 'TOP_HEAVY' }),
        item('b', { visualStrategy: 'CONCEPT_PROCESS', compositionArchetype: 'BOTTOM_HEAVY' }),
        item('c', { visualStrategy: 'CONCEPT_PROCESS', compositionArchetype: 'LEFT_RAIL' }),
      ]).violations.join(' '),
    ).toMatch(/STRATEGY_CAP: 3 creatives with strategy CONCEPT_PROCESS \(max 2\) \[a,b,c\]/);
  });
});

import { evaluateCurrentBatch } from './batch-qa';
import { extractVisualArtifacts } from './artifact/model';
import { buildArtifactSpec } from './artifact/spec';
import sinking from './artifact/fixtures/sinking-fund.json';

describe('artifact adapter template classification', () => {
  it('retains the two-per-presentation cap and does not trust forged layout diversity', () => {
    const artifact = extractVisualArtifacts(sinking).find((a) => a.kind === 'COMPARISON')!;
    const spec = buildArtifactSpec(artifact, sinking);
    const members = ['a', 'b', 'c'].map((id) => ({ id, spec }));
    expect(evaluateCurrentBatch(members).violations.join(' ')).toContain('TEMPLATE_CAP');
    const forged = members.map((m) => ({ ...m, spec: { ...m.spec, layout: m.id } }));
    expect(evaluateCurrentBatch(forged).violations.join(' ')).toContain('TEMPLATE_CAP');
  });
});
