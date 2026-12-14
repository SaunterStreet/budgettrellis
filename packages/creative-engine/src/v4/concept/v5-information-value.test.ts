import { describe, expect, it } from 'vitest';
import { buildFactSheet } from '../../facts';
import { conceptFromSeed, CONCEPT_LIBRARY, compileConceptToPlan, renderDesignPlan } from './index';
import { informationIntent } from './schema';
import { evaluateVisualQuality } from './visual-profile';

const facts = buildFactSheet({ title: 'Save $1,200 in a year', blocks: [] })!;

const renderFor = (id: string) => {
  const seed = CONCEPT_LIBRARY.find((s) => s.id === id)!;
  const concept = conceptFromSeed(seed, 'v5-test');
  const compiled = compileConceptToPlan(concept, facts, 'v5-test');
  const render = renderDesignPlan(compiled.plan, facts, 'sage', compiled.semantic, concept);
  return { concept, compiled, render };
};

describe('V5 information-value model', () => {
  it('classifies intent from the communication mode', () => {
    expect(informationIntent('FULL_INFORMATION')).toBe('SAVE');
    expect(informationIntent('REFERENCE_SAVE')).toBe('SAVE');
    expect(informationIntent('CURIOSITY_GAP')).toBe('CLICK');
    expect(informationIntent('QUESTION')).toBe('CLICK');
  });

  it('click-intent pins carry the honest next-step promise in copy and semantics', () => {
    for (const id of ['minimal-stat', 'surprise-number', 'what-if-equation']) {
      const { render } = renderFor(id);
      expect(render.html).toMatch(/on the page/);
      expect(compiledSemanticRoles(render)).toContain('NEXT_STEP');
    }
  });

  it('save-intent pins restate the cadence weekly (exact fact, no invention)', () => {
    const { render } = renderFor('calendar-plan');
    expect(render.html).toContain('That comes to');
    expect(render.html).toContain('$23.08'); // 1200 / 52, derived — never invented
  });

  it('a pin that renders its result cannot promise "the answer" (destination honesty)', () => {
    const { render } = renderFor('what-if-equation');
    expect(render.html).not.toMatch(/See the answer/i);
    expect(render.html).toMatch(/See how it works/i);
  });

  it('the probe counts distinct useful units (calibrated floor/ceiling via evaluateVisualQuality)', () => {
    const base = {
      headlineFontPx: 96,
      bodyFontPx: 30,
      minFontPx: 26,
      ctaFontPx: 34,
      heroFontPx: 132,
      contentCoveragePct: 34,
      borderCount: 2,
      labelCount: 3,
      tableRowCount: 2,
      materialityFidelity: true,
      concept: conceptFromSeed(
        CONCEPT_LIBRARY.find((s) => s.id === 'surprise-number')!,
        'v5-test',
      ),
    };
    const strong = evaluateVisualQuality({ ...base, usefulUnits: 5 });
    expect(strong.informationClass).toBe('STRONG');
    expect(strong.hard.find((h) => h.gate === 'information-value-floor')?.passed).toBe(true);
    expect(strong.hard.find((h) => h.gate === 'leaves-reason-to-click')?.passed).toBe(true);

    const under = evaluateVisualQuality({ ...base, usefulUnits: 1 });
    expect(under.informationClass).toBe('UNDER_INFORMATIVE');
    expect(under.hardPassed).toBe(false);

    const over = evaluateVisualQuality({ ...base, usefulUnits: 12 });
    expect(over.informationClass).toBe('OVER_COMPLETE');
    expect(over.hard.find((h) => h.gate === 'leaves-reason-to-click')?.passed).toBe(false);

    const save = evaluateVisualQuality({
      ...base,
      usefulUnits: 12,
      concept: conceptFromSeed(
        CONCEPT_LIBRARY.find((s) => s.id === 'calendar-plan')!,
        'v5-test',
      ),
    });
    expect(save.informationClass).toBe('STRONG'); // save intent may fully disclose

    const legacy = evaluateVisualQuality(base); // no probe units: gates skipped
    expect(legacy.hard.find((h) => h.gate === 'information-value-floor')).toBeUndefined();
  });
});

function compiledSemanticRoles(render: ReturnType<typeof renderDesignPlan>): string[] {
  return render.manifest.nodes.map((n) => String(n.role));
}
