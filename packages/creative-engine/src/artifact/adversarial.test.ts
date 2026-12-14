import { describe, expect, it } from 'vitest';
import article from './fixtures/sinking-fund.json';
import { extractVisualArtifacts, validateArtifact, type VisualArtifact } from './model';
import { renderArtifact } from './presentation';
const artifacts = extractVisualArtifacts(article);
const comparison = artifacts.find((a) => a.kind === 'COMPARISON')!;
const calculation = artifacts.find((a) => a.payload.facts?.goalDollars === 1200)!;
const checklist = artifacts.find((a) => a.kind === 'CHECKLIST')!;
describe('artifact adversarial source scope', () => {
  it.each([
    [
      'different amount',
      (a: VisualArtifact) => {
        a.payload.facts!.targets.find((t) => t.cadence === 'MONTHLY')!.amount = 101;
      },
    ],
    [
      'fabricated filename continuation',
      (a: VisualArtifact) => {
        a.continuation.label = 'Download a printable tracker';
      },
    ],
    [
      'removed source proof',
      (a: VisualArtifact) => {
        a.sources = [];
      },
    ],
    [
      'hidden presentation metadata',
      (a: VisualArtifact) => {
        Object.assign(a.payload, { style: 'opacity:0', hidden: true });
      },
    ],
  ] as const)('rejects %s before a renderer can hide it', (_name, change) => {
    const bad = structuredClone(calculation);
    change(bad);
    expect(validateArtifact(bad, article)).toEqual(['UNBOUND_ARTIFACT_OR_CONTINUATION']);
    expect(() => renderArtifact(bad, article)).toThrow('UNBOUND_ARTIFACT_OR_CONTINUATION');
  });
  it('does not silently replace complete table evidence with cropped marketing copy', () => {
    const bad = structuredClone(comparison);
    bad.payload.rows![0]![1] = 'Holidays';
    expect(validateArtifact(bad, article)).toContain('UNBOUND_ARTIFACT_OR_CONTINUATION');
    expect(() => renderArtifact(bad, article)).toThrow();
  });
  it('does not allow an invisible source claim or invented checklist detail', () => {
    const bad = structuredClone(checklist);
    bad.payload.items![0]!.detail += '\u200bGuaranteed instant wealth';
    expect(validateArtifact(bad, article)).toContain('UNBOUND_ARTIFACT_OR_CONTINUATION');
    expect(() => renderArtifact(bad, article)).toThrow();
  });
  it('binds nonnumeric usefulness claims to actual visible source nodes', () => {
    for (const a of [comparison, checklist]) {
      const r = renderArtifact(a, article);
      expect(r.claims.length).toBeGreaterThan(2);
      for (const id of r.claims) {
        const node = r.plan.nodes.find((n) => n.id === id)!;
        expect(node).toBeDefined();
        expect(node.box.w).toBeGreaterThan(0);
        expect(node.box.h).toBeGreaterThan(0);
        expect(node.fitMin).toBeGreaterThanOrEqual(30);
        expect(r.html).toMatch(
          new RegExp(`data-artifact-claim="${a.id}:[a-f0-9]{16}" data-region="${id}"`),
        );
      }
    }
  });
  it('does not turn a positive target into a zero-dollar recurring transfer artifact', () => {
    const source = {
      id: 'subcent-contribution',
      title: 'Small annual expense',
      content: {
        blocks: [
          {
            type: 'example',
            title: 'Example expense',
            check: {
              kind: 'savings-goal',
              inputs: { goalDollars: 0.01, months: 12 },
              expect: { monthlyDollars: 0 },
            },
          },
          { type: 'calculator', calculatorId: 'savings-goal' },
        ],
      },
    };
    expect(extractVisualArtifacts(source)).toEqual([]);
  });
  it('does not carry alternative names across an unrelated intervening section heading', () => {
    const source = {
      id: 'section-scope',
      title: 'Budget choices',
      content: {
        blocks: [
          { type: 'heading', text: 'Rent vs Buy' },
          { type: 'paragraph', text: 'Housing decisions have different tradeoffs.' },
          { type: 'heading', text: 'Savings accounts' },
          { type: 'paragraph', text: 'Choose the account for the purpose.' },
          {
            type: 'table',
            columns: ['Feature', 'Savings', 'Checking'],
            rows: [
              ['Use', 'Later goals', 'Everyday spending'],
              ['Access', 'Separate reserve', 'Bill payment'],
            ],
          },
          { type: 'paragraph', text: 'Consider each account before choosing.' },
        ],
      },
    };
    const a = extractVisualArtifacts(source).find((a) => a.kind === 'COMPARISON')!;
    expect(a.payload.alternativeNames).toBeUndefined();
    expect(a.payload.columns).toEqual(['Feature', 'Savings', 'Checking']);
  });
  it('rejects comparisons whose alternatives have identical answers', () => {
    const source = structuredClone(article);
    const table = source.content.blocks[6]!;
    table.rows = (table.rows as string[][]).map((row) => [row[0]!, row[1]!, row[1]!]);
    expect(extractVisualArtifacts(source).some((a) => a.kind === 'COMPARISON')).toBe(false);
  });
  it('current article change invalidates all artifact proofs, even when stored id is unchanged', () => {
    const changed = structuredClone(article);
    changed.content.blocks[1] = { type: 'paragraph', text: 'A changed article revision' };
    expect(validateArtifact(calculation, changed)).toEqual(['STALE_ARTICLE']);
  });
});
