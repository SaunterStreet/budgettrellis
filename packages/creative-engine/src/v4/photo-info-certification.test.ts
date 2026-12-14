import { describe, expect, it } from 'vitest';
import {
  CERTIFIED_PHOTO_INFO_LAYOUTS,
  PHOTO_INFO_OPERATOR_REVIEW,
  photoInfoDesignApproved,
  photoInfoLayoutCertified,
  photoInfoLayoutForSeed,
  photoInformationDensity,
  photoInfoRepresentativeInput,
  renderPhotoInfoCard,
  type PhotoInfoLayoutId,
} from './photo-info-layouts';
import { PLANNING_PHOTO_LAYOUTS, PHOTO_LAYOUT_IDS, renderPhotoCard } from './photo-layouts';

/**
 * V4.2 PHOTO production activation (operator certification 2026-09-24).
 * These tests pin the activation invariants: the certified pool is exactly
 * the four reviewed families, the record still matches the reviewed design,
 * planning derives from the record (no second allowlist), legacy sparse
 * layouts are excluded from NEW planning yet remain renderable, and the
 * information-density hard gate stays active.
 */

const FOUR: PhotoInfoLayoutId[] = ['PHOTO_FLOW', 'PHOTO_LEDGER', 'PHOTO_COMPARISON', 'PHOTO_STEPS'];

describe('V4.2 photo operator certification', () => {
  it('certified pool is exactly FLOW / LEDGER / COMPARISON / STEPS', () => {
    expect([...CERTIFIED_PHOTO_INFO_LAYOUTS].sort()).toEqual([...FOUR].sort());
  });

  it('every certified layout decision is CERTIFY with a bound review record', () => {
    for (const id of FOUR) {
      const d = PHOTO_INFO_OPERATOR_REVIEW[id];
      expect(d.decision).toBe('CERTIFY');
      expect(d.reviewedAt).toBe('2026-09-24');
      expect(d.referenceHtmlSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(d.reviewedPngSha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('current code still renders the reviewed reference design (hash binding)', () => {
    for (const id of FOUR) {
      expect(photoInfoDesignApproved(id), `${id} drifted from the certified design`).toBe(true);
    }
  });

  it('certification invalidates when the reviewed design drifts', () => {
    // Simulated drift: a record hash that no longer matches the render.
    const d = PHOTO_INFO_OPERATOR_REVIEW['PHOTO_FLOW']!;
    const before = d.referenceHtmlSha256;
    (d as { referenceHtmlSha256?: string }).referenceHtmlSha256 = '0'.repeat(64);
    expect(photoInfoDesignApproved('PHOTO_FLOW')).toBe(false);
    (d as { referenceHtmlSha256?: string }).referenceHtmlSha256 = before;
    expect(photoInfoDesignApproved('PHOTO_FLOW')).toBe(true);
  });

  it('planning derives from the certification record, not a second allowlist', () => {
    expect(new Set(CERTIFIED_PHOTO_INFO_LAYOUTS)).toEqual(
      new Set(
        (Object.entries(PHOTO_INFO_OPERATOR_REVIEW) as [PhotoInfoLayoutId, { decision: string }][])
          .filter(([, d]) => d.decision === 'CERTIFY')
          .map(([id]) => id),
      ),
    );
  });
});

describe('V4.2 planning activation', () => {
  it('photoInfoLayoutForSeed returns only certified layouts and reaches all four', () => {
    const seen = new Set<PhotoInfoLayoutId>();
    for (let i = 0; i < 500; i++) {
      const pick = photoInfoLayoutForSeed(`seed-${i}`);
      expect(photoInfoLayoutCertified(pick)).toBe(true);
      seen.add(pick);
    }
    expect([...seen].sort()).toEqual([...FOUR].sort());
  });

  it('legacy sparse layouts are excluded from NEW planning', () => {
    expect(PLANNING_PHOTO_LAYOUTS).toEqual([]);
  });

  it('legacy layouts remain renderable for historical assets', () => {
    expect(PHOTO_LAYOUT_IDS).toEqual(['PHOTO_HERO', 'PHOTO_SPLIT', 'PHOTO_OVERLAY']);
    const card = renderPhotoCard({
      layout: 'PHOTO_HERO',
      paletteId: 'sage',
      imageDataUrl: 'data:image/jpeg;base64,LEGACY',
      headline: ['Historical asset'],
      supporting: 'legacy render path stays available for already-created creatives',
      factLine: '$1,200 goal · $46.15 per paycheck',
      cta: 'Read the plan',
      brand: 'BudgetTrellis',
    } as never);
    expect(card.html).toContain('Historical asset');
  });

  it('required-PHOTO planning has certified capacity (>=1 info-dense layout)', () => {
    // The >=1 PHOTO batch invariant is satisfiable purely from the certified
    // V4.2 pool — no fallback to legacy sparse layouts exists or is needed.
    expect(CERTIFIED_PHOTO_INFO_LAYOUTS.length).toBeGreaterThanOrEqual(1);
    for (const id of CERTIFIED_PHOTO_INFO_LAYOUTS) {
      const density = photoInformationDensity(photoInfoRepresentativeInput(id));
      expect(density.passed, `${id}: ${density.reason}`).toBe(true);
    }
  });
});

describe('information-density hard gate stays active', () => {
  it('headline + single metric + CTA alone never qualifies', () => {
    const verdict = photoInformationDensity({
      layout: 'PHOTO_FLOW',
      imageDataUrl: 'x',
      headline: ['Only a headline'],
      cta: 'Read',
      brand: 'BT',
    });
    expect(verdict.passed).toBe(false);
    expect(verdict.reason).toContain('insufficient');
  });

  it('a flow with fewer than 3 populated nodes is sparse', () => {
    const verdict = photoInformationDensity({
      layout: 'PHOTO_FLOW',
      imageDataUrl: 'x',
      headline: ['Two nodes only'],
      cta: 'Read',
      brand: 'BT',
      flow: {
        nodes: [
          { label: 'A', value: '1' },
          { label: 'B', value: '2' },
        ],
      },
    });
    expect(verdict.passed).toBe(false);
  });

  it('every representative certified render passes density and renders', () => {
    for (const id of FOUR) {
      const input = photoInfoRepresentativeInput(id);
      const density = photoInformationDensity(input);
      expect(density.passed, `${id}: ${density.reason}`).toBe(true);
      const card = renderPhotoInfoCard(input);
      expect(card.version).toBe('photo-info@1');
      expect(card.moduleCount).toBeGreaterThanOrEqual(2);
    }
  });
});
