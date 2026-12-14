import { isRepairDesign, REPAIR_DESIGNS } from './repair-contracts';
import repairCertification from './repair-certification.json';
import { describe, expect, it } from 'vitest';
import { GOLDEN_CONTRACTS, GOLDEN_RUBRIC } from './contracts';
import { GOLDEN_FIXTURES, GOLDEN_SCOPES, renderGolden, representativeFixture } from './golden';
import { renderGoldenArtDirected } from '../v4/golden-recipes';
import { CERTIFIED_RECIPE_IDS } from '../v4/certified';
import { GOLDEN_OPERATOR_REVIEW } from './operator-review';
import { goldenRecipeId } from '../v4/golden-recipes';

describe('offline Golden design contracts', () => {
  it('preserves twelve original designs/eight operator decisions and separately admits reviewed repair evidence', () => {
    expect(
      new Set(GOLDEN_CONTRACTS.filter((c) => !isRepairDesign(c.id)).map((c) => c.id)).size,
    ).toBe(12);
    expect(GOLDEN_RUBRIC).toContain('FAMILY_SEMANTIC_FIDELITY');
    expect(
      CERTIFIED_RECIPE_IDS.filter(
        (id) => !repairCertification.accepted.some((d) => goldenRecipeId(d.family as never) === id),
      ),
    ).toEqual(
      GOLDEN_OPERATOR_REVIEW.filter((d) => d.decision === 'CERTIFY').map((d) =>
        goldenRecipeId(d.family),
      ),
    );
  });
  it('renders all supported contexts deterministically with canonical math', () => {
    const before = JSON.stringify(GOLDEN_FIXTURES);
    let count = 0;
    for (const c of GOLDEN_CONTRACTS)
      for (const f of GOLDEN_FIXTURES) {
        if (GOLDEN_SCOPES[c.id] && GOLDEN_SCOPES[c.id] !== f.id) continue;
        const a = renderGolden(c.id, f);
        expect(a.math.status, c.id + '/' + f.id).toBe('PASS');
        expect(renderGolden(c.id, f)).toEqual(a);
        expect(a.html).not.toMatch(/https?:|base64|<script/);
        count++;
      }
    expect(count).toBe(26 + REPAIR_DESIGNS.length * 3);
    expect(JSON.stringify(GOLDEN_FIXTURES)).toBe(before);
  });
  it('rejects content outside measured capacity rather than silently shrinking it', () => {
    expect(() => renderGolden('CALENDAR_PLAN', GOLDEN_FIXTURES[0]!)).toThrow('CAPACITY');
    expect(() => renderGolden('COMPARISON', { ...GOLDEN_FIXTURES[0]!, goal: 999999 })).toThrow();
  });
  it('sums only homogeneous deposits and keeps actual rounded arithmetic', () => {
    const equation = renderGolden('EQUATION_EXPLAINER', GOLDEN_FIXTURES[0]!);
    expect(equation.texts).toContain('$416.67');
    expect(equation.texts).toContain('× 12');
    expect(equation.texts).toContain('= $5,000.04');
    const receipt = renderGolden('RECEIPT_BREAKDOWN', GOLDEN_FIXTURES[2]!);
    expect(receipt.texts.filter((t) => t === '$200.00')).toHaveLength(12);
    expect(receipt.texts).toContain('$2,400.00');
    expect(receipt.texts.some((t) => t.includes('NOT A BANK STATEMENT'))).toBe(true);
  });
  it('places actual September 2026 dates on a Monday-first calendar', () => {
    const r = renderGolden('CALENDAR_PLAN', GOLDEN_FIXTURES[2]!);
    expect(r.regions.find((r) => r.primitive === 'DAY_1')?.x).toBe(200);
    expect(r.regions.find((r) => r.primitive === 'DAY_30')?.x).toBe(320);
    expect(r.regions.filter((r) => r.primitive.startsWith('DAY_'))).toHaveLength(30);
  });
  it('keeps certified Golden output byte-stable while opt-in art direction is versioned', () => {
    const base = renderGolden('PROGRESS_JOURNEY', representativeFixture('PROGRESS_JOURNEY')).html;
    const art = renderGoldenArtDirected({
      family: 'INFOGRAPHIC',
      hookType: 'CHALLENGE',
      templateKey: 'v4.golden.v1.progress_journey',
      layout: 'progress-journey',
      headline: 'Four checkpoints on the way to the annual goal',
      subtitle: '',
      cta: 'See the checkpoints',
      palette: 'sage',
      data: {
        recipeId: 'v4.golden.v1.progress_journey',
        golden: {
          designVersion: 'golden@1',
          treatmentId: 'budgettrellis@1',
          context: 'savings',
          goalDollars: 5000,
        },
      },
    } as never);
    expect(renderGolden('PROGRESS_JOURNEY', representativeFixture('PROGRESS_JOURNEY')).html).toBe(
      base,
    );
    expect(art.html).not.toBe(base);
    expect(art.html).toContain('data-v45-art-direction="golden-art@1"');
  });

  it('does not turn monochrome into a new geometry identity', () => {
    for (const c of GOLDEN_CONTRACTS) {
      const f = representativeFixture(c.id);
      expect(renderGolden(c.id, f, true).regions).toEqual(renderGolden(c.id, f).regions);
    }
  });
});
