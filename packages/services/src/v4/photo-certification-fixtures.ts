/** Certification@2 uses the SAME article-bound module builder as production.
 * The old zero-fact step payload is retained as a negative test, not silently
 * promoted or removed from history. Historical renderer identities remain
 * photo-info@1. The separately versioned safe-margin fix is feed-v2/photo-info@2.
 */
import type { PhotoInfoCardInput, PhotoInfoLayoutId } from '@budgettrellis/creative-engine';
import { factSheetFor } from '../creative-state';
import { infoModuleFor } from './photo-batch';
export const PHOTO_CERTIFICATION_VERSION = 'photo-certification@2';
export const LEGACY_GENERIC_STEPS: NonNullable<PhotoInfoCardInput['steps']> = {
  items: [
    { n: '01', title: 'Choose the expense', detail: 'one predictable yearly cost' },
    { n: '02', title: 'Set the target', detail: 'what it costs per year' },
    { n: '03', title: 'Divide by months', detail: 'the monthly number' },
    { n: '04', title: 'Automate the transfer' },
  ],
};
export function productionPhotoCertificationInput(
  layout: PhotoInfoLayoutId,
  imageDataUrl: string,
): PhotoInfoCardInput {
  const facts = factSheetFor({
    title: 'Build a $1,200 annual savings fund',
    content: {
      blocks: [
        {
          type: 'example',
          check: { kind: 'savings-goal', inputs: { goalDollars: 1200, months: 12 } },
        },
      ],
    },
  });
  if (!facts) throw new Error('CERTIFICATION_FACTS_MISSING');
  for (let i = 0; i < 128; i++) {
    const module = infoModuleFor(`photo-certification:${i}`, facts, 'paycheck');
    if (module.layout === layout)
      return {
        layout,
        imageDataUrl,
        headline: ['Build a repeatable', 'savings routine'],
        cta: 'See the plan',
        brand: 'BudgetTrellis',
        ...module,
      };
  }
  throw new Error(`CERTIFICATION_LAYOUT_UNREACHABLE:${layout}`);
}
