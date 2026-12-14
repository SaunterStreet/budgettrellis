import { createHash } from 'node:crypto';
import legacyHashes from './fixtures/photo-legacy-hashes.json';
import { expect, it } from 'vitest';
import {
  photoInformationDensity,
  photoInfoDesignApproved,
  renderPhotoInfoCard,
} from '@budgettrellis/creative-engine';
import {
  LEGACY_GENERIC_STEPS,
  productionPhotoCertificationInput,
} from './photo-certification-fixtures';
const layouts = ['PHOTO_FLOW', 'PHOTO_LEDGER', 'PHOTO_COMPARISON', 'PHOTO_STEPS'] as const;
it('retains all eighteen historical generic-step failures as negatives for every palette and headline', () => {
  const base = productionPhotoCertificationInput('PHOTO_STEPS', 'owned');
  for (const paletteId of ['sage', 'navy', 'burgundy', 'teal', 'charcoal', 'mustard'])
    for (const headline of [
      ['Starter fund'],
      ['Turn each paycheck', 'into progress'],
      ['Build the fund', 'without feeling', 'broke doing it'],
    ]) {
      const result = photoInformationDensity({
        ...base,
        paletteId,
        headline,
        steps: LEGACY_GENERIC_STEPS,
      });
      expect(result.passed).toBe(false);
      expect(result.reason).toContain('0 fact-bearing');
    }
});
it('certifies production modules with actual facts under all treatments without changing legacy version identity', () => {
  for (const layout of layouts)
    for (const treatment of ['classic', 'scrim', 'feed'] as const) {
      const input = { ...productionPhotoCertificationInput(layout, 'owned'), treatment };
      expect(photoInformationDensity(input).passed).toBe(true);
      expect(renderPhotoInfoCard(input).version).toBe('photo-info@1');
      expect(photoInfoDesignApproved(layout)).toBe(true);
    }
  const step = productionPhotoCertificationInput('PHOTO_STEPS', 'owned');
  expect(step.steps?.items.map((s) => s.detail)).toContain('$1,200');
  expect(step.steps?.items.map((s) => s.detail)).toContain('$100 per month');
});

it('all historical treatment HTML stays byte identical to 0811caa; feed-v2 is explicit and limited to brand safe margin', () => {
  for (const record of legacyHashes.rows) {
    const input = {
      ...productionPhotoCertificationInput(record.layout as (typeof layouts)[number], 'owned'),
      treatment: record.treatment as 'classic' | 'scrim' | 'feed',
      paletteId: 'sage',
      headline: ['Starter fund'],
    };
    const card = renderPhotoInfoCard(input);
    expect(createHash('sha256').update(card.html).digest('hex')).toBe(record.htmlSha);
    expect(card.version).toBe('photo-info@1');
    if (record.treatment === 'feed') {
      const next = renderPhotoInfoCard({ ...input, treatment: 'feed-v2' });
      expect(next.version).toBe('photo-info@2');
      expect(next.html).toBe(card.html.replace('left:70px;top:48px;', 'left:70px;top:60px;'));
      expect(photoInformationDensity({ ...input, treatment: 'feed-v2' }).passed).toBe(true);
    }
  }
});
