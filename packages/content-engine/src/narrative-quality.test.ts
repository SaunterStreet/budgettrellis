import { expect, it } from 'vitest';
import { designCases, designedPackage } from './fixtures/designed-package';
import { compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { narrativeQualityIssues } from './narrative-quality';
import { decisionReadingProtocol } from './narrative-guidance';
import { packageProseIssues } from './content-package';
function plan(f = designCases.decision()) {
  f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  const catalog = buildPlanningCatalog(f.context, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
}
it('unknown defaults fail final prose QA; only exact code-owned guidance is admitted', () => {
  const p = plan();
  const good = decisionReadingProtocol(p)!;
  expect(narrativeQualityIssues([{ type: 'paragraph', text: good }], p)).toEqual([]);
  for (const text of [
    'If no earlier row matches, use the final row.',
    'The default is your fallback when you lack information.',
    `${good} Otherwise the final row applies.`,
  ])
    expect(packageProseIssues([{ type: 'paragraph', text }], p)).not.toEqual([]);
});
it('complete recaps fail without a special enumeration introduction', () => {
  const f = designedPackage(
    { title: '3 Household Cost Categories', pinterestIntent: 'CATEGORY_SET' },
    {
      type: 'list',
      ordered: false,
      items: ['Garden materials', 'Cleaning supplies', 'Routine repairs'],
    },
  );
  const p = plan(f);
  expect(
    packageProseIssues(
      [
        {
          type: 'paragraph',
          text: 'The list names garden materials, cleaning supplies and routine repairs before you open your own record.',
        },
      ],
      p,
    ),
  ).not.toEqual([]);
  expect(
    narrativeQualityIssues(
      [
        {
          type: 'paragraph',
          text: 'Check the purchase description in your own receipt before recording its category.',
        },
      ],
      p,
    ),
  ).toEqual([]);
});
it('construction filler and repeated openings cannot pass final assembled QA', () => {
  const p = plan(designCases.worksheet());
  expect(
    narrativeQualityIssues(
      [{ type: 'paragraph', text: 'This article answers a narrow planning question.' }],
      p,
    ),
  ).not.toEqual([]);
  expect(
    narrativeQualityIssues(
      [
        {
          type: 'paragraph',
          text: 'Bring your existing household records before reading the form.',
        },
        {
          type: 'paragraph',
          text: 'Bring your existing household records to check a missing entry.',
        },
      ],
      p,
    ),
  ).not.toEqual([]);
});
