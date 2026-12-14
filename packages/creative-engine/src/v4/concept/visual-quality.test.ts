import { describe, expect, it } from 'vitest';
import { buildFactSheet } from '../../facts';
import { CONCEPT_LIBRARY, conceptFromSeed } from './fallback';
import {
  evaluateVisualQuality,
  FEED_GATES,
  hierarchyFor,
  type VisualQualityInput,
} from './visual-profile';
import { contentBudgetFor, parseConceptPlan, type ConceptPlan } from './schema';
import { compileConceptToPlan } from './compiler';
import { renderDesignPlan } from './renderer';
import {
  photoInformationDensity,
  photoInfoRepresentativeInput,
  renderPhotoInfoCard,
  type PhotoInfoLayoutId,
} from '../photo-info-layouts';

const seedConcept = (id: string): ConceptPlan => {
  const seed = CONCEPT_LIBRARY.find((c) => c.id === id);
  if (!seed) throw new Error(`missing seed ${id}`);
  return conceptFromSeed(seed, 'v44-test');
};
const facts = buildFactSheet({ title: 'Save $1,200 in a year', blocks: [] })!;

const base = (
  concept: ConceptPlan,
  over: Partial<VisualQualityInput> = {},
): VisualQualityInput => ({
  headlineFontPx: 72,
  bodyFontPx: 36,
  minFontPx: 26,
  ctaFontPx: 34,
  heroFontPx: 110,
  contentCoveragePct: 30,
  borderCount: 0,
  labelCount: 2,
  tableRowCount: 0,
  materialityFidelity: true,
  concept,
  ...over,
});
const failedGates = (r: ReturnType<typeof evaluateVisualQuality>) =>
  r.hard.filter((g) => !g.passed).map((g) => g.gate);

describe('V4.4 content budget', () => {
  it('reserves the largest proof budget for FULL_INFORMATION only', () => {
    expect(contentBudgetFor('FULL_INFORMATION')).toEqual({ proofUnits: 5, supportUnits: 2 });
    expect(contentBudgetFor('REFERENCE_SAVE')).toEqual({ proofUnits: 4, supportUnits: 1 });
    expect(contentBudgetFor('PARTIAL_REVEAL')).toEqual({ proofUnits: 2, supportUnits: 1 });
    expect(contentBudgetFor('CURIOSITY_GAP')).toEqual({ proofUnits: 2, supportUnits: 1 });
  });

  it('matches the compiler proof budget for every communication mode', async () => {
    const { modeShape } = await import('./visual-profile');
    const modes = [
      'CURIOSITY_GAP',
      'QUESTION',
      'SURPRISING_NUMBER',
      'PARTIAL_REVEAL',
      'BEFORE_AFTER',
      'PROMISE',
      'MISTAKE',
      'CHECKLIST_PREVIEW',
      'RESULT_PREVIEW',
      'PROCESS_PREVIEW',
      'COMPARISON_TEASE',
      'QUICK_WIN',
      'REFERENCE_SAVE',
      'FULL_INFORMATION',
    ] as const;
    for (const mode of modes)
      expect(contentBudgetFor(mode).proofUnits).toBe(modeShape(mode).proofUnits);
  });
});

describe('V4.4 hierarchy contract', () => {
  it('requires a NUMBER hook to carry a hero larger than its own type', () => {
    const numberProfile = hierarchyFor('NUMBER');
    expect(numberProfile.hero[0]).toBeGreaterThanOrEqual(numberProfile.hook[0]);
  });

  it('gives QUESTION hooks bigger type than NUMBER hooks', () => {
    expect(hierarchyFor('QUESTION').hook[0]).toBeGreaterThan(hierarchyFor('NUMBER').hook[0]);
  });

  it('feed gates stay at Pinterest-readable floors', () => {
    expect(FEED_GATES.hookMinPx).toBeGreaterThanOrEqual(58);
    expect(FEED_GATES.heroMinPx).toBeGreaterThanOrEqual(96);
    expect(FEED_GATES.ctaMinPx).toBeGreaterThanOrEqual(30);
    expect(FEED_GATES.minAnyTextPx).toBeGreaterThanOrEqual(26);
    expect(FEED_GATES.hierarchyRatioMin).toBeGreaterThanOrEqual(2);
  });
});

describe('V4.4 visual-quality critic hard gates', () => {
  const concept = seedConcept('receipt-year');
  it('receipt-year is a NUMBER-led concept', () => expect(concept.primaryHookKind).toBe('NUMBER'));

  it('passes a feed-first render', () => {
    const report = evaluateVisualQuality(base(concept));
    expect(failedGates(report)).toEqual([]);
    expect(report.hardPassed).toBe(true);
  });

  it('fails a hook that is unreadable at feed size', () => {
    const report = evaluateVisualQuality(base(concept, { headlineFontPx: 40 }));
    expect(failedGates(report)).toContain('feed-hook-readable');
    expect(report.hardPassed).toBe(false);
  });

  it('fails a NUMBER concept whose hero number is feed-weak', () => {
    const report = evaluateVisualQuality(base(concept, { heroFontPx: 90 }));
    expect(failedGates(report)).toContain('feed-hero-readable');
  });

  it('fails an unreadable CTA and feed-unsafe minimum text', () => {
    expect(failedGates(evaluateVisualQuality(base(concept, { ctaFontPx: 20 })))).toContain(
      'cta-readable',
    );
    expect(failedGates(evaluateVisualQuality(base(concept, { minFontPx: 20 })))).toContain(
      'min-text-feed-safe',
    );
  });

  it('fails hierarchy collapse (anchor < 2x body)', () => {
    expect(failedGates(evaluateVisualQuality(base(concept, { bodyFontPx: 90 })))).toContain(
      'visual-hierarchy',
    );
  });

  it('fails missing materiality markers (concept name must be visually TRUE)', () => {
    expect(
      failedGates(evaluateVisualQuality(base(concept, { materialityFidelity: false }))),
    ).toContain('concept-fidelity');
  });

  it('quiet canvas needs a dominant anchor', () => {
    const weak = evaluateVisualQuality(
      base(concept, { contentCoveragePct: 15, heroFontPx: 90, headlineFontPx: 72 }),
    );
    expect(failedGates(weak)).toContain('dead-space-has-anchor');
    const justified = evaluateVisualQuality(
      base(concept, { contentCoveragePct: 15, heroFontPx: 124 }),
    );
    expect(failedGates(justified)).toEqual([]);
  });

  it('advisory weaknesses never block on their own (no auto-approve, no auto-reject)', () => {
    const report = evaluateVisualQuality(
      base(concept, { borderCount: 30, labelCount: 30, tableRowCount: 12 }),
    );
    expect(report.dimensions.modernity).toBeLessThan(0.5);
    expect(report.hardPassed).toBe(true);
  });
});

describe('V4.4 copy template discipline', () => {
  it('round-trips a valid seed concept', () => {
    expect(() =>
      parseConceptPlan(JSON.parse(JSON.stringify(seedConcept('receipt-year')))),
    ).not.toThrow();
  });

  it('rejects literal digits in CTA copy', () => {
    const raw = { ...seedConcept('receipt-year'), ctaTemplate: 'See all 12 months' };
    expect(() => parseConceptPlan(raw)).toThrow(/literal numbers/);
  });

  it('rejects literal digits in support copy', () => {
    const raw = { ...seedConcept('receipt-year'), supportTemplate: 'The 12-month map, printed' };
    expect(() => parseConceptPlan(raw)).toThrow(/literal numbers/);
  });
});

describe('V4.4 renderer regressions', () => {
  it('preserves QUOTE line breaks as text, never as literal HTML', () => {
    const concept = seedConcept('editorial-quote');
    const compiled = compileConceptToPlan(concept, facts, 'br-fix');
    const nodes = compiled.plan.nodes.map((n) =>
      n.kind === 'QUOTE' ? { ...n, text: 'Alpha line\nBeta line' } : n,
    );
    const render = renderDesignPlan(
      { ...compiled.plan, nodes },
      facts,
      'sage',
      compiled.semantic,
      concept,
    );
    expect(render.html).toContain('Alpha line\nBeta line');
    expect(render.html).toContain('white-space:pre-line');
    expect(render.html).not.toContain('&lt;br&gt;');
  });
});

describe('V4.6.1 actual-render blind spots', () => {
  it('flags a large empty bounded container but allows intentional whitespace', async () => {
    const { PlaywrightRenderer } = await import('../../renderer');
    const renderer = new PlaywrightRenderer();
    try {
      const bad = await renderer.renderWithQA(
        '<!doctype html><body data-composition="test" style="width:1000px;height:1500px"><section data-v45-node="CARD" data-v45-role="dominant" style="position:absolute;left:80px;top:500px;width:840px;height:400px;background:white;border-radius:24px;box-shadow:0 10px 20px #999"></section></body>',
        { failOnQa: false },
      );
      expect(bad.qa.issues.some((issue) => issue.kind === 'empty-significant-container')).toBe(
        true,
      );
      const good = await renderer.renderWithQA(
        '<!doctype html><body data-composition="test" style="width:1000px;height:1500px"><section data-v45-node="PAPER_REGION" data-v45-role="decor" data-v45-intentional="material-background" style="position:absolute;left:80px;top:500px;width:840px;height:400px;background:white"></section></body>',
        { failOnQa: false },
      );
      expect(good.qa.issues.some((issue) => issue.kind === 'empty-significant-container')).toBe(
        false,
      );
      expect(good.qa.metrics.decorativeDeadMassShare).toBe(0);
      const dead = await renderer.renderWithQA(
        '<!doctype html><body data-composition="test" style="width:1000px;height:1500px"><section data-v45-node="PANEL" data-v45-role="decor" style="position:absolute;left:80px;top:400px;width:300px;height:600px;background:#dfe"></section></body>',
        { failOnQa: false },
      );
      expect(dead.qa.metrics.decorativeDeadMassShare).toBeGreaterThan(0);
      const repeated = await renderer.renderWithQA(
        '<!doctype html><body data-composition="test" style="width:1000px;height:1500px">' +
          Array.from(
            { length: 4 },
            () =>
              `<section data-v45-node="CARD" data-v45-role="proof" style="position:absolute;left:80px;top:1400px;width:200px;height:120px;background:#fff"></section>`,
          ).join('') +
          '</body>',
        { failOnQa: false },
      );
      expect(repeated.qa.metrics.identicalPanelGroups).toBeGreaterThan(0);
    } finally {
      await renderer.close();
    }
  });

  it('renders worksheet material with meaningful fields instead of an empty rail', async () => {
    const concept = seedConcept('notebook-worksheet');
    const compiled = compileConceptToPlan(concept, facts, 'worksheet-hotfix');
    const render = renderDesignPlan(compiled.plan, facts, 'midnight', compiled.semantic, concept);
    expect(render.html).toContain('YEARLY COST');
    expect(render.html).toContain('PER PAYCHECK');
    expect(render.html).toContain('TRANSFER DAY');
    expect(render.html).toContain('data-v45-node="PAPER_REGION"');
    const { PlaywrightRenderer } = await import('../../renderer');
    const renderer = new PlaywrightRenderer();
    try {
      const out = await renderer.renderWithQA(render.html, { failOnQa: false });
      expect(out.qa.passed).toBe(true);
      expect(out.qa.issues.some((issue) => issue.kind === 'empty-significant-container')).toBe(
        false,
      );
      expect(out.qa.metrics.decorativeDeadMassShare).toBe(0);
    } finally {
      await renderer.close();
    }
  });
});

describe('V4.4 photo treatments', () => {
  const layouts: PhotoInfoLayoutId[] = [
    'PHOTO_FLOW',
    'PHOTO_LEDGER',
    'PHOTO_COMPARISON',
    'PHOTO_STEPS',
  ];

  it('keeps the default render byte-identical to explicit classic (V4.2 certification preserved)', () => {
    for (const layout of layouts) {
      const rep = photoInfoRepresentativeInput(layout);
      const def = renderPhotoInfoCard(rep);
      const classic = renderPhotoInfoCard({ ...rep, treatment: 'classic' });
      expect(def.html).toBe(classic.html);
      expect(def.version).toBe('photo-info@1');
    }
  });

  it('scrim keeps the certified information module and density contract', () => {
    for (const layout of layouts) {
      const input = { ...photoInfoRepresentativeInput(layout), treatment: 'scrim' as const };
      const scrim = renderPhotoInfoCard(input);
      expect(scrim.html).not.toBe(renderPhotoInfoCard({ ...input, treatment: 'classic' }).html);
      expect(scrim.html).toContain('data-qa="body"');
      expect(photoInformationDensity(input).passed).toBe(true);
    }
  });

  it('scrim headline is white over a gradient (magazine-cover treatment)', () => {
    const scrim = renderPhotoInfoCard({
      ...photoInfoRepresentativeInput('PHOTO_LEDGER'),
      treatment: 'scrim',
    });
    expect(scrim.html).toContain('color:#FFFFFF');
    expect(scrim.html).toContain('text-shadow');
    expect(scrim.html).toContain('linear-gradient');
  });

  it('scrim never collides with the module zone, even at 3 headline lines + wrapped kicker', () => {
    const input = {
      ...photoInfoRepresentativeInput('PHOTO_LEDGER'),
      treatment: 'scrim' as const,
      headline: ['Route every single paycheck', 'into the one big goal', 'you refuse to skip'],
      kicker: 'A calm biweekly transfer routine that survives busy months and surprise bills',
    };
    const html = renderPhotoInfoCard(input).html;
    const headlineBlock = html.match(/data-qa="headline"[^>]*top:(\d+)px/);
    expect(headlineBlock).not.toBeNull();
    const top = Number(headlineBlock![1]);
    const lineH = Math.round(58 * 1.12);
    const kickerH = 12 + 2 * Math.round(26 * 1.3);
    // Earliest certified module zone starts at top:650 — keep a margin.
    expect(top + input.headline.length * lineH + kickerH).toBeLessThanOrEqual(645);
    expect(top).toBeGreaterThanOrEqual(300);
  });
});
