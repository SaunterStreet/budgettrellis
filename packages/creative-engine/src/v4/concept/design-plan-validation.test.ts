import { describe, expect, it } from 'vitest';
import { DESIGN_PLAN_VERSION, parseDesignPlan, planTextCollisions } from './design-plan';

function validPlan() {
  return {
    version: DESIGN_PLAN_VERSION,
    conceptId: 'validation-proof',
    nodes: [
      {
        id: 'headline',
        kind: 'TEXT',
        role: 'headline',
        box: { x: 0.1, y: 0.1, w: 0.8, h: 0.15 },
        text: 'Build a saving habit',
      },
      {
        id: 'hero',
        kind: 'NUMBER',
        role: 'dominant',
        box: { x: 0.1, y: 0.3, w: 0.8, h: 0.3 },
        text: '{fact:annual_goal}',
      },
      {
        id: 'cta',
        kind: 'CTA',
        role: 'cta',
        box: { x: 0.1, y: 0.8, w: 0.8, h: 0.1 },
        text: 'See the plan',
      },
    ],
  };
}

describe('DesignPlan fail-closed validation', () => {
  it('rejects an oversize condition without silently deleting its final qualification', () => {
    const plan = validPlan(),
      original =
        'Check the confirmed record. '.repeat(10) + 'Never treat an unknown input as false.';
    plan.nodes[0]!.text = original;
    expect(() => parseDesignPlan(plan)).toThrow(/text too long/);
    expect(plan.nodes[0]!.text).toBe(original);
  });
  it.each([
    ['label', 60],
    ['value', 40],
    ['semanticRole', 20],
    ['cadence', 16],
  ] as const)('rejects oversize item %s rather than clipping meaning', (field, limit) => {
    const plan = validPlan();
    Object.assign(plan.nodes[1]!, { items: [{ [field]: 'x'.repeat(limit + 1) }] });
    expect(() => parseDesignPlan(plan)).toThrow(new RegExp(`item ${field} exceeds ${limit}`));
  });
  it('rejects excess members and oversized variants instead of retaining only a prefix', () => {
    const plan = validPlan();
    Object.assign(plan.nodes[1]!, {
      items: Array.from({ length: 15 }, (_, i) => ({ label: 'Member ' + i })),
    });
    expect(() => parseDesignPlan(plan)).toThrow(/items exceed 14/);
    Object.assign(plan.nodes[1]!, { items: [], variant: 'x'.repeat(25) });
    expect(() => parseDesignPlan(plan)).toThrow(/variant exceeds 24/);
  });
  it('preserves all in-budget item fields byte for byte', () => {
    const plan = validPlan(),
      item = {
        label: 'Confirm purpose (not amount)',
        value: 'Not yet confirmed',
        semanticRole: 'local_record',
        cadence: 'monthly',
      };
    Object.assign(plan.nodes[1]!, { items: [item], variant: 'scene-anchor' });
    expect(parseDesignPlan(plan).nodes[1]!.items).toEqual([item]);
  });

  it('rejects unknown or missing roles instead of treating content as safe-margin-exempt decor', () => {
    for (const role of ['proof-typo', undefined]) {
      const plan = validPlan();
      plan.nodes.push({
        id: 'escaped',
        kind: 'TEXT',
        role: role as never,
        box: { x: 0, y: 0, w: 0.5, h: 0.1 },
        text: 'Visible claim',
      });
      expect(() => parseDesignPlan(plan)).toThrow(/unsupported role/);
    }
  });

  it.each(['z', 'fitMax', 'fitMin', 'rotate', 'emphasis', 'tracking', 'lineHeight'])(
    'rejects nonfinite %s before bounds checks',
    (property) => {
      for (const value of [NaN, Infinity, -Infinity, 'not-a-number']) {
        const plan = validPlan();
        Object.assign(plan.nodes[0]!, { [property]: value });
        expect(() => parseDesignPlan(plan)).toThrow(new RegExp(`${property} must be finite`));
      }
    },
  );

  it('preserves valid finite typography and layer properties', () => {
    const plan = validPlan();
    Object.assign(plan.nodes[0]!, {
      z: 2,
      fitMin: 30,
      fitMax: 80,
      rotate: 1,
      emphasis: 2,
      tracking: 0.04,
      lineHeight: 1.2,
    });
    expect(parseDesignPlan(plan).nodes[0]).toMatchObject({
      z: 2,
      fitMin: 30,
      fitMax: 80,
      rotate: 1,
      emphasis: 2,
      tracking: 0.04,
      lineHeight: 1.2,
    });
  });

  it('does not hide text collisions behind different paint layers', () => {
    const plan = parseDesignPlan(validPlan());
    const headline = plan.nodes[0]!;
    plan.nodes.push({
      id: 'obscuring-copy',
      kind: 'TEXT',
      role: 'proof',
      box: { ...headline.box },
      text: 'Competing copy',
      z: 2,
    });
    expect(planTextCollisions(plan)).toContainEqual({ a: 'headline', b: 'obscuring-copy' });
  });

  it('still permits a non-text backing panel behind content', () => {
    const plan = parseDesignPlan(validPlan());
    plan.nodes.push({
      id: 'backing',
      kind: 'PANEL',
      role: 'decor',
      box: { ...plan.nodes[0]!.box },
      z: -1,
    });
    expect(planTextCollisions(plan)).toEqual([]);
  });
});
