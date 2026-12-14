import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  COMPOSITIONS,
  compositionForTemplateKey,
  structuralSignature,
  structuralSimilarity,
} from './composition';
import {
  dHashFromGray,
  hammingHex,
  layoutFingerprint,
  layoutSimilarity,
  perceptualSimilarity,
} from './perceptual';
import { renderCreative, type CreativeSpec } from './index';

/**
 * V3 mandatory regression fixtures (task Part 26 A–D + registry sanity).
 * The clean Batch 1 pairs (#1 vs #4 hero-timelines, #3 vs #5 challenge
 * cards) were labeled sim UNIQUE by V2 while looking like the same Pin —
 * they MUST now fail same-batch structural diversity.
 */

const batch1 = JSON.parse(
  readFileSync(new URL('./fixtures/batch1/batch1.json', import.meta.url), 'utf8'),
) as Array<CreativeSpec & { __photoFixture?: boolean }>;

function normalizeFixture(c: (typeof batch1)[number]): CreativeSpec {
  if (c.__photoFixture || c.data.backgroundImage === '__FIXTURE_PHOTO__') {
    // Deterministic stand-in background so the photo composition renders.
    return {
      ...c,
      data: {
        ...c.data,
        backgroundImage:
          'data:image/svg+xml;base64,' +
          Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1500"><rect width="1000" height="1500" fill="#8a9a8b"/><circle cx="500" cy="700" r="300" fill="#6d7f6e"/></svg>',
          ).toString('base64'),
      },
    };
  }
  return c;
}

const byTemplate = (key: string): CreativeSpec =>
  normalizeFixture(batch1.find((c) => c.templateKey === key)!);

describe('composition registry sanity (Part 2)', () => {
  it('every registered production template key maps to exactly one archetype', () => {
    const keys = [
      'number-hook.giant-number',
      'number-hook.split-stat',
      'number-hook.hero-timeline',
      'number-hook.paycheck-hero',
      'calculator.stat-grid',
      'calculator.equation',
      'curiosity.question-card',
      'curiosity.open-loop',
      'minimal-typography.centered',
      'minimal-typography.split-left',
      'editorial.magazine',
      'editorial.split',
      'editorial.photo-cover',
      'editorial.photo-split',
      'listicle.counted-rows',
      'listicle.card-stack',
      'checklist.checkbox-card',
      'checklist.full-bleed',
      'checklist.utility-card',
      'step-by-step.numbered-path',
      'step-by-step.zigzag',
      'step-by-step.ladder',
      'mistakes.crossed-rows',
      'mistakes.strike-list',
      'problem-solution.split',
      'problem-solution.stacked',
      'comparison.versus',
      'comparison.balance',
      'comparison.cadence-table',
      'table.milestones',
      'table.minimal',
      'infographic.milestone-bars',
      'infographic.icon-grid',
      'infographic.progress-meter',
      'savings-challenge.tracker',
      'savings-challenge.calendar',
      'savings-challenge.challenge-card',
      'illustration.growing-jar',
      'illustration.sprout-field',
      'illustration.photo-scene',
    ];
    for (const key of keys) expect(compositionForTemplateKey(key).archetype, key).toBeTruthy();
  });

  it('no two archetypes share the same full rendering grammar (names are not diversity)', () => {
    for (let i = 0; i < COMPOSITIONS.length; i++) {
      for (let j = i + 1; j < COMPOSITIONS.length; j++) {
        const a = COMPOSITIONS[i]!;
        const b = COMPOSITIONS[j]!;
        const grammarA = Object.values(a.grammar);
        const grammarB = Object.values(b.grammar);
        const shared = grammarA.filter((v, k) => v === grammarB[k]).length;
        expect(shared, `${a.archetype} vs ${b.archetype}`).toBeLessThan(grammarA.length);
      }
    }
  });

  it('every archetype has at least one layout and every layout is claimed exactly once', () => {
    const layouts = COMPOSITIONS.flatMap((c) => c.layouts);
    expect(new Set(layouts).size).toBe(layouts.length);
    for (const c of COMPOSITIONS) expect(c.layouts.length).toBeGreaterThan(0);
  });
});

describe('FIXTURE A — the clean Batch 1 duplicate pairs (mandatory)', () => {
  const hero1 = byTemplate('number-hook.hero-timeline'); // "Paid Every 2 Weeks?…" (#1)
  const hero2 = batch1.filter((c) => c.templateKey === 'number-hook.hero-timeline')[1]!; // "Could You Save…" (#4)
  const challenge1 = byTemplate('savings-challenge.challenge-card'); // "$0 to $5,000…" (#3)
  const challenge2 = batch1.filter((c) => c.templateKey === 'savings-challenge.challenge-card')[1]!; // 52-deposit (#5)

  it('#1 vs #4 (hero-timelines): structural similarity BLOCKS same batch (V2 said UNIQUE)', () => {
    const sim = structuralSimilarity(structuralSignature(hero1), structuralSignature(hero2));
    expect(sim).toBeGreaterThanOrEqual(0.85);
  });

  it('#3 vs #5 (challenge-cards): structural similarity BLOCKS same batch', () => {
    const sim = structuralSimilarity(
      structuralSignature(challenge1),
      structuralSignature(challenge2),
    );
    expect(sim).toBeGreaterThanOrEqual(0.85);
  });

  it('the batch as a whole fails one-per-archetype diversity', () => {
    const archetypes = batch1.map((c) => compositionForTemplateKey(c.templateKey).archetype);
    expect(new Set(archetypes).size).toBeLessThan(archetypes.length); // duplicates exist
  });

  it('cross-pair (#1 vs #3) is structurally distinct (sanity — not everything blocks)', () => {
    const sim = structuralSimilarity(
      structuralSignature(byTemplate('number-hook.hero-timeline')),
      structuralSignature(byTemplate('savings-challenge.challenge-card')),
    );
    expect(sim).toBeLessThan(0.8); // far below the 0.85 same-batch block
  });
});

describe('FIXTURE B — same headline, radically different layout', () => {
  it('semantic similarity high, structural similarity low', () => {
    const a = structuralSignature({
      templateKey: 'number-hook.giant-number',
      headline: 'Could You Save $13.70 a Day?',
      data: { bigValue: '$13.70' },
    });
    const b = structuralSignature({
      templateKey: 'checklist.utility-card',
      headline: 'Could You Save $13.70 a Day?',
      data: { items: ['a', 'b', 'c', 'd', 'e'] },
    });
    expect(structuralSimilarity(a, b)).toBeLessThan(0.7); // distinct grammars, well under the 0.85 block
  });
});

describe('FIXTURE C — different headline, identical geometry', () => {
  it('structural similarity stays high and must block same batch', () => {
    const a = structuralSignature({
      templateKey: 'number-hook.hero-timeline',
      headline: 'Paid Every 2 Weeks? Save $192.31 Per Paycheck',
      data: {
        bigValue: '$5,000',
        numbers: [
          { value: '$416.67' },
          { value: '$192.31' },
          { value: '$96.15' },
          { value: '$13.70' },
        ],
      },
    });
    const b = structuralSignature({
      templateKey: 'number-hook.hero-timeline',
      headline: 'Totally Different Words About Saving Money',
      data: {
        bigValue: '$5,000',
        numbers: [
          { value: '$416.67' },
          { value: '$192.31' },
          { value: '$96.15' },
          { value: '$13.70' },
        ],
      },
    });
    expect(structuralSimilarity(a, b)).toBeGreaterThanOrEqual(0.85);
  });
});

describe('FIXTURE D — same archetype, different variant', () => {
  it('STEP_SEQUENCE variants remain structurally similar (same archetype = same grammar)', () => {
    const a = structuralSignature({
      templateKey: 'step-by-step.numbered-path',
      data: { items: ['one', 'two', 'three', 'four', 'five'] },
    });
    const b = structuralSignature({
      templateKey: 'step-by-step.ladder',
      data: { progress: [{ percent: 25 }, { percent: 50 }, { percent: 75 }, { percent: 100 }] },
    });
    expect(structuralSimilarity(a, b)).toBeGreaterThan(0.5);
    // ...and therefore cannot co-occur in a normal batch (one per archetype).
  });
});

describe('perceptual primitives', () => {
  it('dHash: identical images → distance 0; inverted → large distance', () => {
    const gray = Array.from({ length: 9 }, (_, r) =>
      Array.from({ length: 8 }, (_, c) => (r * 8 + c) % 256),
    );
    const h1 = dHashFromGray(gray);
    const h2 = dHashFromGray(gray);
    const inverted = gray.map((row) => row.map((v) => 255 - v));
    expect(hammingHex(h1, h2)).toBe(0);
    expect(perceptualSimilarity(h1, h2)).toBe(1);
    expect(hammingHex(h1, dHashFromGray(inverted))).toBeGreaterThan(20);
  });

  it('layout fingerprint: same boxes → 1.0; moved headline → < 1.0', () => {
    const canvas = { width: 1000, height: 1500 };
    const a = layoutFingerprint(
      [
        { x: 100, y: 100, width: 800, height: 200, kind: 'headline' },
        { x: 100, y: 400, width: 800, height: 900, kind: 'content' },
      ],
      canvas,
    );
    const same = layoutFingerprint(
      [
        { x: 100, y: 100, width: 800, height: 200, kind: 'headline' },
        { x: 100, y: 400, width: 800, height: 900, kind: 'content' },
      ],
      canvas,
    );
    const moved = layoutFingerprint(
      [
        { x: 100, y: 900, width: 800, height: 200, kind: 'headline' },
        { x: 100, y: 100, width: 800, height: 700, kind: 'content' },
      ],
      canvas,
    );
    expect(layoutSimilarity(a, same)).toBe(1);
    expect(layoutSimilarity(a, moved)).toBeLessThan(0.95);
  });

  it('fixture render sanity: the photo fixture renders (stand-in background)', () => {
    const html = renderCreative(
      normalizeFixture(batch1.find((c) => c.templateKey === 'editorial.photo-cover')!),
    );
    expect(html).toContain('data:image');
    expect(html.length).toBeGreaterThan(500);
  });
});

void fileURLToPath;

describe('FIXTURE A (perceptual) — real Chromium dHash on the batch-1 pairs', () => {
  it('duplicate pairs measure high perceptual similarity; distinct pairs clearly lower', async () => {
    const { PlaywrightRenderer } = await import('./renderer');
    const renderer = new PlaywrightRenderer();
    try {
      const keys = [
        'number-hook.hero-timeline',
        'number-hook.hero-timeline',
        'savings-challenge.challenge-card',
        'savings-challenge.challenge-card',
        'editorial.photo-cover',
      ];
      const picks: CreativeSpec[] = [];
      const seen = new Map<string, number>();
      for (const key of keys) {
        const n = seen.get(key) ?? 0;
        seen.set(key, n + 1);
        const matches = batch1.filter((c) => c.templateKey === key);
        picks.push(normalizeFixture(matches[n]!));
      }
      const outs: {
        dHash: string;
        layoutFingerprint: {
          grid: string;
          textAreaRatio: number;
          imageAreaRatio: number;
          occupancyRatio: number;
        };
      }[] = [];
      for (const spec of picks) {
        const html = renderCreative(spec);
        const out = await renderer.renderWithQA(html, { failOnQa: false });
        expect(out.qa.perceptual?.dHash, `${spec.templateKey} perceptual captured`).toBeTruthy();
        outs.push(out.qa.perceptual!);
      }
      const sim = (i: number, j: number) => perceptualSimilarity(outs[i]!.dHash, outs[j]!.dHash);
      const heroPair = sim(0, 1);
      const challengePair = sim(2, 3);
      const cross1 = sim(0, 2);
      const cross2 = sim(0, 4);
      // Report the calibration numbers for the record.
      console.log(
        `perceptual calibration: heroPair=${heroPair.toFixed(2)} challengePair=${challengePair.toFixed(2)} cross(hero,challenge)=${cross1.toFixed(2)} cross(hero,photo)=${cross2.toFixed(2)}`,
      );
      expect(heroPair).toBeGreaterThan(cross1);
      expect(challengePair).toBeGreaterThan(cross1);
      // Same geometry + tone must sit above the same-batch block threshold.
      expect(Math.min(heroPair, challengePair)).toBeGreaterThanOrEqual(0.8);
    } finally {
      await renderer.close();
    }
  }, 60_000);
});
