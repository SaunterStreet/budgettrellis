import { describe, expect, it } from 'vitest';
import { buildPlanningCatalog, decisionRows, comparisonAlternatives } from './plan-catalog';
import { compilePlanSelection, articlePlanIssues, type PlanContext } from './content-plan';
import { creativeReadiness } from './utility-readiness';
import {
  extractVisualArtifacts,
  validateArtifact,
  type VisualArtifact,
} from '../../creative-engine/src/artifact/model';
import { renderArtifact } from '../../creative-engine/src/artifact/presentation';

const ctx = (outline: { heading: string; points: string[] }[]): PlanContext => ({
  articleId: 'dc-test',
  projectId: 'p',
  topicId: 't',
  briefId: 'b',
  topicTitle: 'Decision and Comparison Test',
  internalLinks: [],
  brief: {
    angle: 'a',
    wordTarget: 1500,
    keywords: [],
    outline: outline as never,
    calculationRequests: [],
  },
});

const plan = (outline: { heading: string; points: string[] }[]) =>
  compilePlanSelection(
    { objectIds: buildPlanningCatalog(ctx(outline), 2).entries.map((e) => e.id) },
    ctx(outline),
    { catalogSemantics: 2 },
  );

const article = (p: ReturnType<typeof plan>) => ({
  id: 'dc-test',
  title: 'Decision and Comparison Test',
  content: { contentPlan: p, blocks: p.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })) },
});

describe('DECISION canonical contract', () => {
  it('recognizer: explicit if→choose branches with two outcomes', () => {
    const d = decisionRows([
      'If the repair costs more than half the price of a new one, choose Replace.',
      'If the appliance is under 10 years old, choose Repair.',
      'Consider your feelings about the machine.',
    ])!;
    expect(d.rows).toHaveLength(2);
    expect(new Set(d.rows.map((r) => r[1])).size).toBe(2);
  });

  it('recognizer rejects: single branch, three outcomes, rhetorical questions', () => {
    expect(decisionRows(['If it breaks, choose Repair.'])).toBeNull();
    expect(decisionRows(['If A, choose X.', 'If B, choose Y.', 'If C, choose Z.'])).toBeNull();
    expect(decisionRows(['What if the repair fails?'])).toBeNull();
    expect(decisionRows(['Think about whether you trust the machine.'])).toBeNull();
  });

  it('catalog seals a decision table; readiness = READY with DECISION family', () => {
    const p = plan([
      {
        heading: 'Repair or replace?',
        points: [
          'If the repair costs more than half a new unit, choose Replace.',
          'If the machine is newer than ten years, choose Repair.',
        ],
      },
    ]);
    expect(p.objects).toHaveLength(1);
    expect(p.objects[0]!.block).toMatchObject({ type: 'table', columns: ['If', 'Choose'] });
    const r = creativeReadiness(p, 'PINTEREST_ORIENTED');
    expect(r.state).toBe('READY');
    expect(r.canonicalUtilities[0]).toMatchObject({ family: 'DECISION' });
  });

  it('V8 extracts the canonical DECISION with verbatim conditions and two outcomes', () => {
    const p = plan([
      {
        heading: 'Repair or replace the appliance?',
        points: [
          'If the repair costs more than half a new unit, choose Replace.',
          'If the machine is newer than ten years, choose Repair.',
        ],
      },
    ]);
    const a = article(p);
    expect(articlePlanIssues(a)).toEqual([]);
    const artifacts = extractVisualArtifacts(a) as VisualArtifact[];
    const decision = artifacts.find((x) => x.kind === 'DECISION')!;
    expect(decision).toBeDefined();
    expect(decision.payload.decision!.conditions.length).toBeGreaterThanOrEqual(1);
    expect(new Set([decision.payload.decision!.yes, decision.payload.decision!.no]).size).toBe(2);
    expect(validateArtifact(decision, a)).toEqual([]);
    const html = renderArtifact(decision, a).html;
    expect(html.length).toBeGreaterThan(500);
  });

  it('tampering with a sealed decision condition breaks validation', () => {
    const p = plan([
      {
        heading: 'Repair or replace the appliance?',
        points: [
          'If the repair costs more than half a new unit, choose Replace.',
          'If the machine is newer than ten years, choose Repair.',
        ],
      },
    ]);
    const a = article(p);
    const decision = extractVisualArtifacts(a).find((x) => x.kind === 'DECISION')!;
    const tampered = structuredClone(a);
    const table = tampered.content.blocks.find(
      (b) => (b as { columns?: string[] }).columns?.[0] === 'If',
    ) as { rows: string[][] };
    table.rows[0]![0] = 'If the repair is free, choose Replace.';
    expect(validateArtifact(decision, tampered).length).toBeGreaterThan(0);
  });
});

describe('COMPARISON canonical contract', () => {
  it('recognizer: named alternatives with explicit difference lead line', () => {
    const c = comparisonAlternatives([
      'High-Yield Savings vs Regular Savings: HYSA pays meaningfully more interest; regular savings offers same-day transfers.',
      'Both are FDIC insured.',
    ])!;
    expect(c.left).toBe('High-Yield Savings');
    expect(c.right).toBe('Regular Savings');
  });

  it('recognizer rejects: two unrelated nouns, no difference stated', () => {
    expect(comparisonAlternatives(['Budgeting vs Saving: both matter.'])).toBeNull(); // dimension under 8 chars
    expect(
      comparisonAlternatives(['Talk about groceries and insurance in one section.']),
    ).toBeNull();
    expect(comparisonAlternatives([])).toBeNull();
  });

  it('catalog seals a comparison table; readiness READY with COMPARISON family; V8 extracts it', () => {
    const p = plan([
      {
        heading: 'Where to keep the fund',
        points: [
          'High-Yield Savings vs Regular Savings: HYSA pays meaningfully more interest; regular savings offers same-day transfers.',
        ],
      },
    ]);
    expect(p.objects).toHaveLength(1);
    expect(p.objects[0]!.block).toMatchObject({
      type: 'table',
      columns: expect.arrayContaining(['High-Yield Savings', 'Regular Savings']),
    });
    const r = creativeReadiness(p, 'PINTEREST_ORIENTED');
    expect(r.state).toBe('READY');
    expect(r.canonicalUtilities[0]).toMatchObject({ family: 'COMPARISON' });
    const a = article(p);
    expect(articlePlanIssues(a)).toEqual([]);
    const comparison = extractVisualArtifacts(a).find((x) => x.kind === 'COMPARISON')!;
    expect(comparison).toBeDefined();
    expect(comparison.payload.alternativeNames).toEqual(['High-Yield Savings', 'Regular Savings']);
    expect(validateArtifact(comparison, a)).toEqual([]);
    const html = renderArtifact(comparison, a).html;
    expect(html).toContain('High-Yield Savings');
    expect(html).toContain('Regular Savings');
  });
});

describe('seal safety and characterization', () => {
  it('catalog v1 semantics never see decision/comparison objects', () => {
    const outline = [
      {
        heading: 'Repair or replace?',
        points: [
          'If the repair costs more than half a new unit, choose Replace.',
          'If the machine is newer than ten years, choose Repair.',
        ],
      },
    ];
    expect(buildPlanningCatalog(ctx(outline), 1).entries).toHaveLength(0);
    expect(buildPlanningCatalog(ctx(outline), 2).entries.length).toBeGreaterThan(0);
  });

  it('v2-sealed plans without decision sections verify unchanged', () => {
    const p = plan([{ heading: 'Steps', points: ['List every bill.', 'Mark each date.'] }]);
    const sealed = JSON.parse(JSON.stringify(p));
    // recompiling the same selection reproduces the same seal even with the
    // new recognizers present (they add no entry for this outline).
    const again = compilePlanSelection(
      {
        objectIds: buildPlanningCatalog(
          ctx([{ heading: 'Steps', points: ['List every bill.', 'Mark each date.'] }]),
          2,
        ).entries.map((e) => e.id),
      },
      ctx([{ heading: 'Steps', points: ['List every bill.', 'Mark each date.'] }]),
      { catalogSemantics: 2 },
    );
    expect(again.id).toBe(sealed.id);
  });
});
