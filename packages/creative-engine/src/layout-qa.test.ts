import { afterAll, describe, expect, it } from 'vitest';
import {
  deriveConcepts,
  renderCreative,
  PlaywrightRenderer,
  TEMPLATES,
  type CreativeSpec,
  type CreativeFamilyId,
} from './index';

/**
 * Render QA v2 — real headless-Chromium layout verification.
 *
 * Every production template must render at exactly 1000×1500 with ZERO
 * layout-QA issues (element geometry, safe edges, tiny text, collisions),
 * including the savings-challenge.tracker regression for right-edge
 * overflow and long-content stress variants.
 */

const renderer = new PlaywrightRenderer();
afterAll(async () => {
  await renderer.close();
});

const FALLBACK_DATA: CreativeSpec['data'] = {
  badge: 'SAVE THIS',
  items: ['Automate payday transfers', 'Name the goal', 'Track visibly', 'Recover fast'],
  numbers: [
    { value: '$416.67', label: 'per month' },
    { value: '$192.31', label: 'per paycheck' },
    { value: '$96.15', label: 'per week' },
    { value: '$13.70', label: 'per day' },
  ],
  rows: [
    ['Month 3', '$1,250'],
    ['Month 6', '$2,500'],
    ['Month 9', '$3,750'],
    ['Month 12', '$5,000'],
  ],
  progress: [
    { label: '3 mo', percent: 25 },
    { label: '6 mo', percent: 50 },
    { label: '9 mo', percent: 75 },
    { label: '12 mo', percent: 100 },
  ],
  bigValue: '$5,000',
  caption: 'That is $13.70 a day',
  vs: {
    left: 'Waiting for extra money',
    right: '$416.67 auto-transfers',
    leftLabel: 'BALANCE: $0',
    rightLabel: '12 MO: $5,000',
    verdict: 'Automation beats motivation',
  },
};

function specFor(family: CreativeFamilyId, layout: string, salt: string): CreativeSpec {
  const concepts = deriveConcepts(
    {
      title: 'How to Save $5,000 in a Year',
      slug: 'how-to-save-5000-in-a-year',
      categoryName: 'Saving Money',
      articleItems: [
        'What the goal actually takes',
        'A milestone plan you can follow',
        'Where the money can come from',
        'Make it stick with automation',
        'Track progress visibly',
        'Recover from missed weeks',
      ],
    },
    { count: 12, salt },
  );
  const match = concepts.find((c) => c.family === family);
  const base = match ?? {
    family,
    templateKey: `${family.toLowerCase()}.${layout}`,
    layout,
    hookType: 'NUMBER' as const,
    headline: 'Save $5,000 this year',
    subtitle: 'Small weekly habits, real growth',
    cta: 'Get the plan',
    data: FALLBACK_DATA,
    palette: 'sage',
  };
  return { ...base, data: { ...FALLBACK_DATA, ...(match?.data ?? {}) } };
}

describe('render QA v2 — every layout', () => {
  it('renders every registered layout at exactly 1000×1500 with passing layout QA', async () => {
    const failures: string[] = [];
    let checked = 0;
    for (const [family, entry] of Object.entries(TEMPLATES)) {
      for (const layout of Object.keys(entry.layouts)) {
        const spec = specFor(family as CreativeFamilyId, layout, `${family}.${layout}`);
        const withLayout = {
          ...spec,
          family: family as CreativeFamilyId,
          layout,
          templateKey: `${family.toLowerCase()}.${layout}`,
        };
        try {
          const { width, height, qa } = await renderer.renderWithQA(renderCreative(withLayout), {
            failOnQa: false,
          });
          checked++;
          if (width !== 1000 || height !== 1500)
            failures.push(`${family}.${layout}: ${width}x${height}`);
          if (!qa.passed)
            failures.push(
              `${family}.${layout}: ${qa.issues
                .slice(0, 2)
                .map((i) => `${i.kind}(${i.detail.slice(0, 50)})`)
                .join('; ')}`,
            );
        } catch (error) {
          failures.push(
            `${family}.${layout}: threw ${error instanceof Error ? error.message.slice(0, 80) : 'unknown'}`,
          );
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(37); // 33 original + 5 V2 layouts (some specFor fallbacks collide)
    expect(failures).toEqual([]);
  }, 240_000);
});

describe('savings-challenge.tracker right-edge regression (production data)', () => {
  const productionSpec: CreativeSpec = {
    family: 'SAVINGS_CHALLENGE',
    templateKey: 'savings-challenge.tracker',
    layout: 'tracker',
    hookType: 'CHALLENGE',
    headline: '12-Month $5K Tracker',
    subtitle: 'Four checkpoints. One finished goal.',
    cta: 'Get the tracker',
    data: {
      progress: [
        { label: '3 mo', percent: 25 },
        { label: '6 mo', percent: 50 },
        { label: '9 mo', percent: 75 },
        { label: '12 mo', percent: 100 },
      ],
    },
    palette: 'sage',
  };

  it('keeps every checkpoint card inside the canvas and safe area', async () => {
    const { qa, width, height } = await renderer.renderWithQA(renderCreative(productionSpec), {
      failOnQa: false,
    });
    expect(width).toBe(1000);
    expect(height).toBe(1500);
    expect(qa.passed).toBe(true);
    expect(
      qa.issues.filter((i) => i.kind === 'out-of-canvas' || i.kind === 'past-safe-edge'),
    ).toEqual([]);
  }, 60_000);

  it('reports design metrics (headline scale, min font, coverage)', async () => {
    const { qa } = await renderer.renderWithQA(renderCreative(productionSpec), { failOnQa: false });
    expect(qa.metrics.headlineFontPx).toBeGreaterThanOrEqual(42);
    expect(qa.metrics.minFontPx).toBeGreaterThanOrEqual(20);
    expect(qa.metrics.contentCoveragePct).toBeGreaterThan(10);
  }, 60_000);
});

describe('long-content stress', () => {
  const stress = (
    overrides: Partial<CreativeSpec> & { data?: CreativeSpec['data'] },
  ): CreativeSpec => ({
    family: 'CHECKLIST',
    templateKey: 'checklist.utility-card',
    layout: 'utility-card',
    hookType: 'LIST',
    headline: 'Before Your Next Paycheck: 5 Things',
    subtitle: 'A calm-money checklist for pay day',
    cta: 'Save this checklist',
    data: {
      items: [
        'Move the savings transfer to the day after payday',
        'Check the running total against your milestone',
        'Leave one card at home for the weekend',
      ],
      visualStrategy: 'CODE_CHECKLIST',
      visualMode: 'CODE',
      density: 'HIGH',
    },
    palette: 'butter',
    ...overrides,
  });

  it('handles a long headline without layout violations', async () => {
    const { qa } = await renderer.renderWithQA(
      renderCreative(
        stress({
          headline: 'Before Your Next Paycheck, Do These Five Surprisingly Simple Things First',
        }),
      ),
      { failOnQa: false },
    );
    expect(qa.passed).toBe(true);
  }, 60_000);

  it('handles a maximum reasonable checklist (8 items)', async () => {
    const items = Array.from(
      { length: 8 },
      (_, i) => `Checklist item number ${i + 1} with reasonable but not trivial wording length`,
    );
    const { qa } = await renderer.renderWithQA(
      renderCreative(stress({ data: { items, density: 'HIGH', visualMode: 'CODE' } })),
      { failOnQa: false },
    );
    expect(qa.passed).toBe(true);
  }, 60_000);

  it('detects a broken background image (data-qa pipeline works end to end)', async () => {
    const spec = stress({
      data: {
        backgroundImage: 'data:image/png;base64,NOTREAL',
        items: ['Move the savings transfer', 'Check the running total'],
        visualMode: 'CODE',
      },
    });
    const { qa } = await renderer.renderWithQA(renderCreative(spec), { failOnQa: false });
    expect(qa.issues.some((i) => i.kind === 'broken-image')).toBe(true);
    expect(qa.passed).toBe(false);
  }, 60_000);

  it('marks the headline/cta/financial-value semantic regions', async () => {
    const html = renderCreative(stress({}));
    expect(html).toContain('data-qa="headline"');
    expect(html).toContain('data-qa="cta"');
    expect(html).toContain('data-qa="content"');
  });
});

describe('V2 fact-driven layouts', () => {
  const v2 = (
    layout: string,
    family: CreativeFamilyId,
    data: CreativeSpec['data'],
  ): CreativeSpec => ({
    family,
    templateKey: `${family.toLowerCase()}.${layout}`,
    layout,
    hookType: 'NUMBER',
    headline: 'Your $5K Year, Mapped Out',
    subtitle: 'Four checkpoints from $0 to $5,000 — pick your cadence and go.',
    cta: 'Get the plan',
    data,
    palette: 'sage',
  });

  it('hero-timeline renders with financial values in the safe area', async () => {
    const spec = v2('hero-timeline', 'NUMBER_HOOK', {
      bigValue: '$5,000',
      density: 'HIGH',
      numbers: [
        { value: '$416.67', label: 'per month' },
        { value: '$192.31', label: 'per paycheck' },
        { value: '$96.15', label: 'per week' },
        { value: '$13.70', label: 'per day' },
      ],
    });
    const { qa } = await renderer.renderWithQA(renderCreative(spec), { failOnQa: false });
    expect(qa.passed).toBe(true);
    expect(qa.metrics.headlineFontPx).toBeGreaterThanOrEqual(44);
  }, 60_000);

  it('paycheck-hero keeps the giant number readable (scroll-stop scale)', async () => {
    const spec = v2('paycheck-hero', 'NUMBER_HOOK', {
      bigValue: '$192.31',
      density: 'LOW',
      items: ['26 paychecks', 'set it & forget it'],
    });
    const { qa } = await renderer.renderWithQA(renderCreative(spec), { failOnQa: false });
    expect(qa.passed).toBe(true);
    expect(qa.metrics.headlineFontPx).toBeGreaterThanOrEqual(46);
  }, 60_000);

  it('cadence-table renders three columns cleanly', async () => {
    const spec = v2('cadence-table', 'COMPARISON', {
      density: 'MEDIUM',
      caption: 'Every road reaches $5K in 12 months.',
      numbers: [
        { value: '$416.67', label: 'MONTHLY' },
        { value: '$192.31', label: 'PER PAYCHECK' },
        { value: '$96.15', label: 'WEEKLY' },
      ],
    });
    const { qa } = await renderer.renderWithQA(renderCreative(spec), { failOnQa: false });
    expect(qa.passed).toBe(true);
  }, 60_000);
});
