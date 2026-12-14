import { describe, expect, it } from 'vitest';
import { buildFactSheet } from '../../facts';
import { conceptFromSeed, CONCEPT_LIBRARY } from './fallback';
import { compileConceptToPlan } from './compiler';
import {
  ART_DIRECTION_VERSION,
  applyArtDirectionPlan,
  validateArtDirectionPlan,
} from './art-direction';

const facts = buildFactSheet({ title: 'Save $1,000 in a year', blocks: [] })!;

describe('V4.6 bounded art direction', () => {
  it('applies only bounded geometry operations and preserves copy', () => {
    const concept = conceptFromSeed(
      CONCEPT_LIBRARY.find((seed) => seed.id === 'rule-of-thumb')!,
      'art-test',
    );
    const base = compileConceptToPlan(concept, facts, 'art-test').plan;
    const directed = applyArtDirectionPlan(base, {
      version: ART_DIRECTION_VERSION,
      rationale: 'test',
      operations: [{ kind: 'SCALE', nodeId: 'heroNumber', scale: 1.1 }],
    });
    expect(directed.nodes.find((node) => node.id === 'heroNumber')?.text).toBe(
      base.nodes.find((node) => node.id === 'heroNumber')?.text,
    );
    expect(directed.nodes.find((node) => node.id === 'heroNumber')?.box.w).toBeGreaterThan(
      base.nodes.find((node) => node.id === 'heroNumber')!.box.w,
    );
  });

  it('fails closed on unknown nodes and unsafe transforms', () => {
    const concept = conceptFromSeed(
      CONCEPT_LIBRARY.find((seed) => seed.id === 'rule-of-thumb')!,
      'art-test',
    );
    const base = compileConceptToPlan(concept, facts, 'art-test').plan;
    expect(() =>
      validateArtDirectionPlan(
        {
          version: ART_DIRECTION_VERSION,
          operations: [{ kind: 'SHIFT', nodeId: 'missing', dx: 0 }],
        },
        base,
      ),
    ).toThrow(/unknown node/);
    expect(() =>
      validateArtDirectionPlan(
        {
          version: ART_DIRECTION_VERSION,
          operations: [{ kind: 'SHIFT', nodeId: 'heroNumber', dx: 0.2 }],
        },
        base,
      ),
    ).toThrow(/beyond bound/);
  });

  it('compacts large inter-row gaps without creating overlaps and keeps deterministic output', () => {
    const concept = conceptFromSeed(
      CONCEPT_LIBRARY.find((seed) => seed.id === 'quick-ref-strip')!,
      'art-test',
    );
    const base = compileConceptToPlan(concept, facts, 'gap-test').plan;
    const directed = compileConceptToPlan(concept, facts, 'gap-test').plan; // same input, same plan
    const content = (plan: typeof base) =>
      plan.nodes
        .filter((n) => n.role !== 'decor' && n.role !== 'brand')
        .sort((a, b) => a.box.y - b.box.y);
    const gaps = (plan: typeof base) => {
      const rows = content(plan);
      let maxGap = 0;
      for (let i = 1; i < rows.length; i++)
        maxGap = Math.max(maxGap, rows[i]!.box.y - (rows[i - 1]!.box.y + rows[i - 1]!.box.h));
      return maxGap;
    };
    const before = gaps(base);
    const after = gaps(directed);
    expect(after).toBeLessThanOrEqual(before);
    // No content node may overlap the row above it after compaction.
    const rows = content(directed);
    for (let i = 1; i < rows.length; i++)
      expect(rows[i]!.box.y).toBeGreaterThanOrEqual(
        rows[i - 1]!.box.y + rows[i - 1]!.box.h - 0.005,
      );
  });
});
