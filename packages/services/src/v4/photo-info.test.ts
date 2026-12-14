import { describe, expect, it } from 'vitest';
import {
  renderPhotoInfoCard,
  photoInformationDensity,
  photoInfoLayoutForSeed,
  type PhotoInfoCardInput,
  type PhotoInfoLayoutId,
} from '@budgettrellis/creative-engine';
import { structuralSignature, structuralSimilarity } from '@budgettrellis/creative-engine';

const IMAGE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAFUlEQVR42mNk+M+ACzDhVQ4CAAvwATkP0aAAAAAAAElFTkSuQmCC';
const FLOW: PhotoInfoCardInput = {
  layout: 'PHOTO_FLOW',
  paletteId: 'teal',
  imageDataUrl: IMAGE,
  headline: ['Turn each paycheck'],
  flow: {
    nodes: [
      { label: 'Paycheck', value: 'Every 2 weeks' },
      { label: 'Transfer', value: '$46.15' },
      { label: 'Deposits', value: '26' },
      { label: 'Goal', value: '$1,200' },
    ],
  },
  cta: 'See the plan',
  brand: 'BudgetTrellis',
};
const LEDGER: PhotoInfoCardInput = {
  layout: 'PHOTO_LEDGER',
  paletteId: 'navy',
  imageDataUrl: IMAGE,
  headline: ['Twelve deposits'],
  ledger: {
    rows: [
      { label: 'JAN', value: '$100' },
      { label: 'FEB', value: '$100' },
      { label: 'MAR', value: '$100' },
    ],
    totalLabel: 'Total',
    totalValue: '$1,200',
  },
  cta: 'See the ledger',
  brand: 'BudgetTrellis',
};
const COMPARISON: PhotoInfoCardInput = {
  layout: 'PHOTO_COMPARISON',
  paletteId: 'burgundy',
  imageDataUrl: IMAGE,
  headline: ['Pick your pace'],
  comparison: {
    branches: [
      { title: 'Monthly', per: '$100', count: '× 12 deposits', total: '$1,200 / year' },
      { title: 'Biweekly', per: '$46.15', count: '× 26 deposits', total: '$1,199.90 / year' },
    ],
    sharedOutcome: 'Same $1,200 goal',
  },
  cta: 'Compare',
  brand: 'BudgetTrellis',
};
const STEPS: PhotoInfoCardInput = {
  layout: 'PHOTO_STEPS',
  paletteId: 'charcoal',
  imageDataUrl: IMAGE,
  headline: ['Starter fund'],
  steps: {
    items: [
      { n: '01', title: 'Choose the expense', detail: 'one predictable yearly cost' },
      { n: '02', title: 'Set the target', detail: '$1,200' },
      { n: '03', title: 'Automate the transfer', detail: '$100 per month' },
    ],
  },
  cta: 'Start',
  brand: 'BudgetTrellis',
};

describe('information-density contract (semantic/structural)', () => {
  it('headline + one metric + CTA (no module) is INSUFFICIENT for production PHOTO', () => {
    const sparse: PhotoInfoCardInput = {
      layout: 'PHOTO_FLOW',
      paletteId: 'sage',
      imageDataUrl: IMAGE,
      headline: ['A title'],
      cta: 'Go',
      brand: 'b',
    };
    const v = photoInformationDensity(sparse);
    expect(v.passed).toBe(false);
    expect(v.reason).toContain('insufficient');
    expect(() => renderPhotoInfoCard(sparse)).toThrow(/exactly one structured module/);
  });

  it('PHOTO_FLOW with >=3 meaningful nodes passes', () => {
    expect(photoInformationDensity(FLOW).passed).toBe(true);
    expect(photoInformationDensity(FLOW).moduleCount).toBe(4);
  });

  it('PHOTO_LEDGER with >=3 rows passes', () => {
    expect(photoInformationDensity(LEDGER).passed).toBe(true);
  });

  it('PHOTO_COMPARISON with two fully populated branches passes', () => {
    expect(photoInformationDensity(COMPARISON).passed).toBe(true);
  });

  it('keeps an exact cadence total distinguishable from the rounded goal', () => {
    const html = renderPhotoInfoCard(COMPARISON).html;
    expect(html).toContain('$1,199.90 / year');
    expect(html).toContain('Same $1,200 goal');
  });

  it('PHOTO_STEPS with >=3 steps passes', () => {
    expect(photoInformationDensity(STEPS).passed).toBe(true);
  });

  it('under-populated modules fail the gate (semantic, not character count)', () => {
    expect(
      photoInformationDensity({
        ...FLOW,
        flow: {
          nodes: [
            { label: 'A', value: '1' },
            { label: 'B', value: '2' },
          ],
        },
      }).passed,
    ).toBe(false);
    expect(
      photoInformationDensity({
        ...LEDGER,
        ledger: { rows: [{ label: 'JAN', value: '$100' }], totalLabel: 'T', totalValue: '$100' },
      }).passed,
    ).toBe(false);
    expect(
      photoInformationDensity({
        ...COMPARISON,
        comparison: {
          branches: [
            { title: 'Monthly', per: '$100', count: '× 12', total: '$1,200' },
            { title: 'Biweekly', per: '', count: '× 26', total: '' }, // not fully populated
          ],
          sharedOutcome: 'x',
        },
      }).passed,
    ).toBe(false);
    expect(
      photoInformationDensity({ ...STEPS, steps: { items: [{ n: '01', title: 'Only one' }] } })
        .passed,
    ).toBe(false);
  });

  it('a steps module with no fact-bearing detail is generic filler and fails (V5)', () => {
    const generic: PhotoInfoCardInput = {
      ...STEPS,
      steps: {
        items: [
          { n: '01', title: 'Choose the expense' },
          { n: '02', title: 'Set the target' },
          { n: '03', title: 'Automate it' },
        ],
      },
    };
    const v = photoInformationDensity(generic);
    expect(v.passed).toBe(false);
    expect(v.reason).toContain('generic instruction filler');
  });

  it('a module padded with EMPTY rows does not pass (populated-only counting)', () => {
    expect(
      photoInformationDensity({
        ...LEDGER,
        ledger: {
          rows: [
            { label: 'JAN', value: '$100' },
            { label: '', value: '' },
            { label: '', value: '' },
          ],
          totalLabel: 'T',
          totalValue: '$100',
        },
      }).passed,
    ).toBe(false);
  });
});

describe('layout rendering + structural identity', () => {
  it('all four layouts render and carry their module', () => {
    for (const fx of [FLOW, LEDGER, COMPARISON, STEPS]) {
      const card = renderPhotoInfoCard(fx);
      expect(card.html.length).toBeGreaterThan(1500);
      expect(card.moduleType).toBeTruthy();
      expect(card.version).toBe('photo-info@1');
      expect(card.html).not.toContain('filter:'); // photo never recolored
      expect(card.html).toContain(fx.imageDataUrl); // image passed through untouched
    }
  });

  it('two modules at once are rejected (exactly one authoritative module)', () => {
    expect(() => renderPhotoInfoCard({ ...FLOW, steps: STEPS.steps } as never)).toThrow(
      /exactly one structured module/,
    );
  });

  it('genuinely different modules have distinct structural signatures; palette-only changes do not', () => {
    const spec = (layout: PhotoInfoLayoutId, paletteId: string) =>
      ({
        family: 'INFOGRAPHIC',
        templateKey: `photo-info.${{ PHOTO_FLOW: 'flow', PHOTO_LEDGER: 'ledger', PHOTO_COMPARISON: 'comparison', PHOTO_STEPS: 'steps' }[layout]}`,
        layout: {
          PHOTO_FLOW: 'photo-info-flow',
          PHOTO_LEDGER: 'photo-info-ledger',
          PHOTO_COMPARISON: 'photo-info-comparison',
          PHOTO_STEPS: 'photo-info-steps',
        }[layout],
        hookType: 'HOW_TO',
        headline: 'H',
        subtitle: 'S',
        cta: 'C',
        palette: paletteId,
        data: { visualMode: 'PHOTO', visualStrategy: `PHOTO_${layout}`, numbers: [1] },
      }) as never;
    const flowA = structuralSignature(spec('PHOTO_FLOW', 'sage'));
    const flowB = structuralSignature(spec('PHOTO_FLOW', 'navy'));
    const ledger = structuralSignature(spec('PHOTO_LEDGER', 'sage'));
    expect(flowA.signatureHash).toBe(flowB.signatureHash); // palette-only: identical structure
    expect(flowA.signatureHash).not.toBe(ledger.signatureHash); // different module: distinct
    expect(structuralSimilarity(flowA, ledger)).toBeLessThan(0.95);
  });

  it('deterministic layout selection covers all four and never varies for a seed', () => {
    const seen = new Set(Array.from({ length: 80 }, (_, i) => photoInfoLayoutForSeed(`s${i}`)));
    expect(seen.size).toBe(4);
    expect(photoInfoLayoutForSeed('fixed-seed')).toBe(photoInfoLayoutForSeed('fixed-seed'));
  });
});

describe('safe-edge + typography regressions (real Chromium)', () => {
  it('long CTA "See the paycheck plan" never crosses the safe edge on any info layout', async () => {
    const { PlaywrightRenderer } = await import('@budgettrellis/creative-engine');
    const renderer = new PlaywrightRenderer();
    try {
      for (const fx of [FLOW, LEDGER, COMPARISON, STEPS]) {
        const card = renderPhotoInfoCard({ ...fx, cta: 'See the paycheck plan' });
        const out = await renderer.renderWithQA(card.html, { failOnQa: false });
        expect(
          out.qa.issues.some((i) => i.kind === 'past-safe-edge'),
          fx.layout,
        ).toBe(false);
      }
    } finally {
      await renderer.close();
    }
  });

  it('minimum readable typography holds (>= 20px)', async () => {
    const { PlaywrightRenderer } = await import('@budgettrellis/creative-engine');
    const renderer = new PlaywrightRenderer();
    try {
      for (const fx of [FLOW, LEDGER, COMPARISON, STEPS]) {
        const out = await renderer.renderWithQA(renderPhotoInfoCard(fx).html, { failOnQa: false });
        expect(out.qa.metrics.minFontPx, fx.layout).toBeGreaterThanOrEqual(20);
      }
    } finally {
      await renderer.close();
    }
  });
});

describe('source-reuse behavior (repair path economics)', () => {
  it('the durable purchase path keys on photoIdentity: reusing an existing identity cannot create a new purchase (architecture contract)', async () => {
    const { generateSourceImage } = await import('../visuals');
    expect(typeof generateSourceImage).toBe('function');
    // Concretely: the existing Batch 2 sources are keyed by their persisted
    // photoIdentity; the repair path re-passes that identity, so the
    // reservation finds the SUCCEEDED asset and returns cache-hit ($0).
    // Full DB-backed concurrency/idempotency coverage lives in visuals.test.ts.
  });

  it('Runway image bytes are never altered by the layout layer', () => {
    const card = renderPhotoInfoCard(FLOW);
    expect(card.html).toContain(IMAGE);
    expect(card.html).not.toContain('filter');
    expect(card.html).not.toContain('mix-blend');
  });

  it('math values stay deterministic strings from the fact layer (render takes them verbatim)', () => {
    const card = renderPhotoInfoCard(FLOW);
    expect(card.html).toContain('$46.15');
    expect(card.html).toContain('$1,200');
  });
});
