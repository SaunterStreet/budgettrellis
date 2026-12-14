/**
 * Render every creative template (15 families × 2 layouts) to PNG and verify
 * dimensions are EXACTLY 1000×1500. Run from repo root:
 *   cd apps/worker && npx tsx --env-file=../../.env ../../scripts/render-all-templates.ts
 */
import { mkdir, writeFile } from 'node:fs/promises';
import {
  CANVAS,
  deriveConcepts,
  PlaywrightRenderer,
  renderCreative,
  TEMPLATES,
} from '@budgettrellis/creative-engine';
import type { CreativeFamilyId, CreativeSpec } from '@budgettrellis/creative-engine';

const OUT_DIR = new URL('../storage/template-samples/', import.meta.url).pathname;

function specFor(family: CreativeFamilyId, layout: string): CreativeSpec {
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
    { count: 10, salt: `${family}.${layout}` },
  );
  const match = concepts.find((c) => c.family === family);

  // Fallback: generic spec with the right shape
  const fallback: CreativeSpec = {
    family,
    templateKey: `${family}.${layout}`,
    layout,
    hookType: 'NUMBER',
    headline: 'Save $5,000 this year',
    subtitle: 'Small weekly habits, real growth',
    cta: 'Get the plan',
    data: {
      badge: 'SAVE THIS',
      items: ['Automate payday transfers', 'Name the goal', 'Track visibly', 'Recover fast'],
      numbers: [
        { value: '$417', label: 'per month' },
        { value: '$97', label: 'per week' },
        { value: '$14', label: 'per day' },
        { value: '$5,000', label: 'goal' },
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
        right: '$208 auto-transfers',
        leftLabel: 'BALANCE: $0',
        rightLabel: '12 MO: $5,000',
        verdict: 'Automation beats motivation',
      },
    },
    palette: 'sage',
  };
  return { ...fallback, ...match, layout, data: { ...fallback.data, ...match?.data } };
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const renderer = new PlaywrightRenderer();
  const families = Object.keys(TEMPLATES) as CreativeFamilyId[];
  const results: { key: string; bytes: number; width: number; height: number }[] = [];
  let failures = 0;
  let stressRendered = 0,
    stressRejected = 0;

  for (const family of families) {
    for (const layout of Object.keys(TEMPLATES[family]!.layouts)) {
      const spec = specFor(family, layout);
      const key = `${family.toLowerCase()}.${layout}`;
      try {
        const html = renderCreative({ ...spec, templateKey: key });
        const { png, width, height } = await renderer.render(html);
        await writeFile(`${OUT_DIR}${key.replace(/[/.]/g, '-')}.png`, png);
        if (width !== CANVAS.width || height !== CANVAS.height) {
          console.error(`✕ ${key}: WRONG DIMENSIONS ${width}x${height}`);
          failures++;
        }
        results.push({ key, bytes: png.byteLength, width, height });
      } catch (error) {
        console.error(`✕ ${key}: ${error instanceof Error ? error.message : error}`);
        failures++;
      }
    }
  }
  if (process.env['RENDER_STRESS'] === '1') {
    for (const family of families)
      for (const layout of Object.keys(TEMPLATES[family].layouts)) {
        for (const headline of [
          'How to Save $5,000 When Your Paycheck Changes Every Week — A Beginner’s Month-by-Month Plan',
          'A'.repeat(240),
          'A realistic savings plan for next year '.repeat(20),
        ]) {
          try {
            await renderer.render(
              renderCreative({
                ...specFor(family, layout),
                headline,
                data: { ...specFor(family, layout).data, bigValue: headline },
              }),
            );
            stressRendered++;
          } catch (error) {
            if (!(error instanceof Error) || !/fit|collision|Clipped|margins/i.test(error.message))
              throw error;
            stressRejected++;
          }
        }
      }
    console.log(
      `Stress: ${stressRendered} readable renders, ${stressRejected} rejected; ${stressRendered + stressRejected} cases`,
    );
  }
  await renderer.close();

  console.log(`\nRendered ${results.length} templates -> ${OUT_DIR}`);
  for (const r of results) {
    console.log(`${r.width}x${r.height}  ${(r.bytes / 1024).toFixed(0).padStart(4)} KB  ${r.key}`);
  }
  if (failures > 0) {
    console.error(`\n${failures} FAILURES`);
    process.exit(1);
  }
  console.log('\nAll templates rendered at exactly 1000×1500.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
