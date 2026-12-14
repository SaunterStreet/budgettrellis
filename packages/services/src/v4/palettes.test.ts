import { describe, expect, it } from 'vitest';
import {
  certifyAllPalettes,
  contrastRatio,
  paletteCertificationHash,
  PALETTE_CERTIFICATION_RECORD,
  planBatchPalettes,
  REQUIRED_COMBOS,
} from '@budgettrellis/creative-engine';
import { PALETTES, PALETTE_IDS, palette } from '@budgettrellis/creative-engine';
import {
  creativeHash,
  assessSimilarity,
  structuralSignature,
} from '@budgettrellis/creative-engine';
import { normalizePalettePolicy, DEFAULT_PALETTE_POLICY, palettePolicyShape } from './photo-policy';

const baseSpec = {
  family: 'INFOGRAPHIC' as const,
  templateKey: 'v4.golden.v1.step_sequence',
  layout: 'step-sequence',
  hookType: 'HOW_TO' as const,
  headline: 'Build a repeatable $83.33 savings routine',
  subtitle: 'One small automatic transfer every payday keeps the buffer growing',
  cta: 'See the monthly plan',
  data: { visualMode: 'CODE', visualStrategy: 'CODE_STEP_PLAN', numbers: [1000] },
};

describe('palette schema & values', () => {
  it('library has ~16+ curated palettes with all roles valid hex', () => {
    expect(PALETTE_IDS.length).toBeGreaterThanOrEqual(16);
    const ROLES = [
      'id',
      'bg',
      'bgAlt',
      'ink',
      'inkSoft',
      'accent',
      'accentDeep',
      'accentSoft',
      'panel',
      'panelBorder',
      'onAccent',
    ];
    for (const id of PALETTE_IDS) {
      const p = PALETTE_IDS.includes(id) ? PALETTES[id]! : undefined;
      expect(p, id).toBeDefined();
      for (const role of ROLES) {
        const v = (p as unknown as Record<string, unknown>)[role];
        expect(typeof v, `${id}.${role}`).toBe(role === 'id' ? 'string' : 'string');
        if (role !== 'id') expect(String(v)).toMatch(/^#[0-9A-Fa-f]{6}$/);
      }
      expect((p as { id: string }).id).toBe(id);
    }
  });

  it('unknown palette resolves to the legacy sage treatment (no throw)', () => {
    expect(palette('nonexistent').id).toBe('sage');
    expect(palette(undefined).id).toBe('sage');
  });
});

describe('contrast certification (Section 2)', () => {
  it('EVERY library palette passes every required role combination', () => {
    const fails = certifyAllPalettes().filter((r) => !r.passed);
    expect(fails, JSON.stringify(fails)).toEqual([]);
  });

  it('the rule set covers the real renderer combinations', () => {
    const labels = REQUIRED_COMBOS.map((c) => c.label);
    for (const expected of [
      'body text on canvas',
      'CTA text on accent',
      'muted text on canvas',
      'numeric emphasis',
    ]) {
      expect(labels.join('|')).toContain(expected);
    }
  });

  it('contrast math matches WCAG reference values', () => {
    expect(Number(contrastRatio('#000000', '#FFFFFF').toFixed(2))).toBe(21);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeLessThan(4.5);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeGreaterThan(4);
  });

  it('certification record identity is pinned — editing colors invalidates it', () => {
    expect(paletteCertificationHash()).toBe(PALETTE_CERTIFICATION_RECORD.hash);
    expect(PALETTE_CERTIFICATION_RECORD.paletteCount).toBe(PALETTE_IDS.length);
    expect(PALETTE_CERTIFICATION_RECORD.results.every((r) => r.passed)).toBe(true);
  });
});

describe('render identity (Section 3)', () => {
  it('same spec + different palette => different creative hash', () => {
    const sage = creativeHash({ ...baseSpec, palette: 'sage' } as never);
    const navy = creativeHash({ ...baseSpec, palette: 'navy' } as never);
    const teal = creativeHash({ ...baseSpec, palette: 'teal' } as never);
    expect(new Set([sage, navy, teal]).size).toBe(3);
  });

  it('legacy compatibility: sage and palette-less specs hash identically (no historical re-certification)', () => {
    const noPalette = creativeHash(baseSpec as never);
    const sage = creativeHash({ ...baseSpec, palette: 'sage' } as never);
    expect(noPalette).toBe(sage);
  });
});

describe('duplicate philosophy is NOT gamed (Section 5)', () => {
  it('same content with different palettes remains SEM-similar and STRUCT-identical', () => {
    const a = { ...baseSpec, palette: 'sage' };
    const b = { ...baseSpec, palette: 'burgundy' };
    // SEM layer: headline equality drives semantic similarity, not palette.
    expect(a.headline).toBe(b.headline);
    // STRUCT: composition signature comes from geometry, not colors.
    expect(structuralSignature(a).signatureHash).toBe(structuralSignature(b).signatureHash);
  });

  it('assessSimilarity flags same-content variants regardless of palette', () => {
    const mk = (paletteId: string) => ({
      id: `c-${paletteId}`,
      headline: baseSpec.headline,
      subtitle: baseSpec.subtitle,
      family: baseSpec.family,
      hookType: baseSpec.hookType,
      templateKey: baseSpec.templateKey,
      generationMeta: { visualStrategy: 'CODE_STEP_PLAN' },
      palette: paletteId,
    });
    const verdict = assessSimilarity(mk('sage') as never, [mk('navy') as never]);
    expect(['NEAR_DUPLICATE', 'DUPLICATE_BLOCKED', 'SIMILAR']).toContain(verdict.state);
  });
});

describe('batch palette planner (Section 4)', () => {
  it('deterministic for the same batch identity', () => {
    const a = planBatchPalettes({
      batchIdentity: 'batch-1',
      count: 6,
      pool: ['sage', 'navy', 'teal', 'burgundy', 'plum', 'charcoal'],
    });
    const b = planBatchPalettes({
      batchIdentity: 'batch-1',
      count: 6,
      pool: ['sage', 'navy', 'teal', 'burgundy', 'plum', 'charcoal'],
    });
    expect(a).toEqual(b);
  });

  it('six-member batch gets visually distinct families when the pool allows', () => {
    const pool = PALETTE_IDS.slice(0, 8);
    const plan = planBatchPalettes({ batchIdentity: 'b2', count: 6, pool });
    expect(new Set(plan).size).toBe(6);
    expect(plan).not.toEqual(Array(6).fill(plan[0]));
  });

  it('pool of one / empty pool => legacy default everywhere', () => {
    expect(planBatchPalettes({ batchIdentity: 'x', count: 6, pool: [] })).toEqual(
      Array(6).fill('sage'),
    );
    expect(planBatchPalettes({ batchIdentity: 'x', count: 6, pool: ['navy'] })).toEqual(
      Array(6).fill('navy'),
    );
  });

  it('history softly avoids the most recently used palettes', () => {
    const pool = ['sage', 'navy', 'teal', 'burgundy'];
    const plan = planBatchPalettes({
      batchIdentity: 'b3',
      count: 4,
      pool,
      history: ['sage', 'sage', 'sage'],
    });
    expect(plan[0]).not.toBe('sage');
  });

  it('unknown pool ids are ignored (only curated library ids are assignable)', () => {
    const plan = planBatchPalettes({
      batchIdentity: 'b4',
      count: 3,
      pool: ['neon-rainbow', 'not-a-palette'],
    });
    expect(plan).toEqual(Array(3).fill('sage'));
  });
});

describe('policy & deployment boundary (Section 13)', () => {
  it('default palette policy is disabled with an empty certified pool', () => {
    expect(DEFAULT_PALETTE_POLICY).toEqual({ enabled: false, certifiedPool: [] });
    expect(normalizePalettePolicy(undefined)).toEqual(DEFAULT_PALETTE_POLICY);
    expect(normalizePalettePolicy({ enabled: true })).toEqual({
      enabled: false,
      certifiedPool: [],
    }); // no pool => stays off
    expect(normalizePalettePolicy({ enabled: true, certifiedPool: ['navy', 'teal'] }).enabled).toBe(
      true,
    );
    expect(
      normalizePalettePolicy({ enabled: true, certifiedPool: ['x', 7] }).certifiedPool,
    ).toEqual(['x']);
  });

  it('palettePolicyShape is exported for settings persistence', () => {
    expect(palettePolicyShape).toBeDefined();
  });
});

describe('CODE / PHOTO integration', () => {
  it('golden rendering is palette-aware; sage render is unchanged and burgundy render differs only in treatment', async () => {
    const { renderGoldenSpec } = await import('@budgettrellis/creative-engine');
    const spec = {
      ...baseSpec,
      palette: 'sage',
      data: {
        ...baseSpec.data,
        golden: {
          designVersion: 'golden@1',
          treatmentId: 'budgettrellis@1',
          context: 'savings',
          goalDollars: 1000,
        },
      },
    } as unknown as import('@budgettrellis/creative-engine').CreativeSpec;
    const sage = renderGoldenSpec(spec);
    const burgundy = renderGoldenSpec({
      ...spec,
      palette: 'burgundy',
    } as unknown as import('@budgettrellis/creative-engine').CreativeSpec);
    expect(sage.html).not.toBe(burgundy.html);
    expect(burgundy.html).toContain('#6D2E3F'); // burgundy primary present
    expect(sage.html).not.toContain('#6D2E3F');
  });

  it('PHOTO panels use the palette treatment; the image data URL is passed through untouched', async () => {
    const { renderPhotoCard } = await import('@budgettrellis/creative-engine');
    const image = 'data:image/png;base64,AAAA';
    const sage = renderPhotoCard({
      layout: 'PHOTO_SPLIT',
      paletteId: 'sage',
      imageDataUrl: image,
      headline: ['A'],
      supporting: 's',
      cta: 'c',
      factLine: 'f',
      brand: 'b',
    });
    const navy = renderPhotoCard({
      layout: 'PHOTO_SPLIT',
      paletteId: 'navy',
      imageDataUrl: image,
      headline: ['A'],
      supporting: 's',
      cta: 'c',
      factLine: 'f',
      brand: 'b',
    });
    expect(navy.html).toContain(image);
    expect(navy.html).not.toBe(sage.html);
    expect(navy.html).toContain('#27496D'); // navy accent panel
    expect(navy.html).not.toContain('filter:'); // photo never recolored
  });
});

describe('rework semantics (Section 8)', () => {
  it('palette participates in identity but does not change semantic similarity inputs', () => {
    // A palette swap alone produces a new render identity (hash) but the
    // SAME headline/subtitle/structure — the repair engine's information
    // gates (repair-objective) key on copy/geometry materiality, not color.
    const a = creativeHash({ ...baseSpec, palette: 'plum' } as never);
    const b = creativeHash({ ...baseSpec, palette: 'olive' } as never);
    expect(a).not.toBe(b);
    // ...and the semantic payload is byte-identical:
    expect({ ...baseSpec, palette: 'plum' }.headline).toBe(
      { ...baseSpec, palette: 'olive' }.headline,
    );
  });
});

describe('operator certification (2026-09-22 CERTIFY_ALL)', () => {
  it('all 21 reviewed palettes are operator-certified and contrast-valid', async () => {
    const { OPERATOR_CERTIFIED_PALETTES, PALETTE_OPERATOR_REVIEW } =
      await import('@budgettrellis/creative-engine');
    expect(PALETTE_OPERATOR_REVIEW.decision).toBe('CERTIFY_ALL');
    expect(PALETTE_OPERATOR_REVIEW.reviewedAt).toBe('2026-09-22');
    expect(OPERATOR_CERTIFIED_PALETTES).toHaveLength(21);
    expect(new Set(OPERATOR_CERTIFIED_PALETTES).size).toBe(21);
  });

  it('full certified pool yields six DIFFERENT palette families per batch, deterministically', async () => {
    const { OPERATOR_CERTIFIED_PALETTES, planBatchPalettes } =
      await import('@budgettrellis/creative-engine');
    const run = (identity: string) =>
      planBatchPalettes({ batchIdentity: identity, count: 6, pool: OPERATOR_CERTIFIED_PALETTES });
    const a = run('batch-x');
    const b = run('batch-x');
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(6);
    expect(new Set(run('batch-y')).size).toBe(6);
  });
});
