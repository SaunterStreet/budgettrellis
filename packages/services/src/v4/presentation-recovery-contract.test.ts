import { afterAll, expect, it } from 'vitest';
import { designedPackage } from '../../../content-engine/src/fixtures/designed-package';
import { PlaywrightRenderer } from '@budgettrellis/creative-engine';
import { prepareArtifactSelection } from './artifact-batch';
const renderer = new PlaywrightRenderer();
afterAll(() => renderer.close());
function categories() {
  return designedPackage(
    { title: '6 Household Equipment Categories', pinterestIntent: 'CATEGORY_SET' },
    {
      type: 'list',
      ordered: false,
      items: [
        'Venue or facility use costs',
        'Permits, applications, and required paperwork costs',
        'Supplies, materials, and equipment costs',
        'Food, beverage, and concession costs',
        'Promotion, printing, and advertising costs',
        'Prizes, incentives, and giveaway costs',
      ],
    },
  );
}
it('actual feed density can recover through a complete wider grammar within capacity', async () => {
  const f = categories();
  const attempts: Awaited<ReturnType<PlaywrightRenderer['renderWithQA']>>['qa'][] = [];
  const result = await prepareArtifactSelection(
    f.article,
    [],
    async (html) => {
      const rendered = await renderer.renderWithQA(html, { failOnQa: false });
      attempts.push(rendered.qa);
      return rendered;
    },
    [{ topology: 'category-cards', rejected: true }],
    f.promise,
  );
  expect(attempts.length).toBeGreaterThanOrEqual(2);
  expect(attempts[0]!.fontFit!.some((f) => /^category/.test(f.region) && (f.lines ?? 0) > 2)).toBe(
    true,
  );
  expect(
    result.accepted,
    JSON.stringify({ rejected: result.selection.rejected, attempts }, null, 2),
  ).toHaveLength(1);
  expect(result.accepted[0]!.spec.layout).toBe('category-cards-object');
  expect(result.funnel.presentationAttempts).toBeLessThanOrEqual(3);
  expect(result.presentationTrace[0]!.attempts).toHaveLength(result.funnel.presentationAttempts);
  expect(result.presentationTrace[0]!.attempts[0]!.reasons.length).toBeGreaterThan(0);
  expect(result.presentationTrace[0]!.attempts.at(-1)!.reasons).toEqual([]);
  expect(result.accepted[0]!.evidence.artifact.sources).toHaveLength(1);
}, 30000);
it('broken image evidence cannot trigger a geometry retry', async () => {
  let attempts = 0;
  const f = categories();
  const result = await prepareArtifactSelection(
    f.article,
    [],
    async (html) => {
      attempts++;
      const rendered = await renderer.renderWithQA(html, { failOnQa: false });
      return {
        ...rendered,
        qa: {
          ...rendered.qa,
          passed: false,
          issues: [{ kind: 'broken-image' as const, detail: 'Unavailable image' }],
        },
      };
    },
    [],
    f.promise,
  );
  expect(attempts).toBe(1);
  expect(result.accepted).toEqual([]);
}, 30000);
