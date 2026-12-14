import { expect, it } from 'vitest';
import { designCases } from './fixtures/designed-package';
import { compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { compileArticleSkeleton } from './article-skeleton';
import { narrativeTruthIssues } from './narrative-truth';
import { narrativeQualityIssues } from './narrative-quality';
import { plainSlotNarrativePrompt } from './narrative-prompt';
import { SOURCE_REVIEW_6_PROMPT } from './source-review-prompt';

function fresh(
  make = designCases.checklist,
  output: 'plain-slot@2' | 'plain-slot@3' = 'plain-slot@3',
) {
  const f = make();
  f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  f.context.brief.contentPackage!.narrativeOutput = output;
  const c = buildPlanningCatalog(f.context, 7);
  return compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
}
it('the exact machine-clean probe sequence and conclusive-record constructions fail both slot and assembled checks', () => {
  const p = fresh();
  for (const text of [
    'Use the conversation to cover the practical questions in order rather than jumping straight to who pays what.',
    'Return to the appliance section and confirm the refrigerator is named there, since that single detail decides whether the ownership check is answered or still pending.',
  ]) {
    expect(narrativeTruthIssues([text], p)).not.toEqual([]);
    expect(narrativeQualityIssues([{ type: 'paragraph', text }], p)).not.toEqual([]);
    expect(narrativeTruthIssues([text], fresh(designCases.checklist, 'plain-slot@2'))).toEqual([]);
  }
  for (const text of [
    'The independent prompts have no required order.',
    'If you have an appliance receipt, you can inspect its description before making your own note.',
    'That detail does not prove ownership; keep the question open for checking.',
  ])
    expect(narrativeTruthIssues([text], p)).toEqual([]);
});
it('a comparison does not require already owning both alternatives', () => {
  const p = fresh(designCases.comparison);
  expect(
    narrativeTruthIssues(
      ['The comparison only becomes useful once you have both sets of records.'],
      p,
    ),
  ).not.toEqual([]);
  expect(
    narrativeTruthIssues(
      [
        'If you have a purchase record, you can check its description while comparing the alternatives.',
      ],
      p,
    ),
  ).toEqual([]);
});
it('a new critic and writing contract changes skeleton identity while retaining old sealed contracts', () => {
  const p = fresh();
  const old = fresh(designCases.checklist, 'plain-slot@2');
  expect(compileArticleSkeleton(p).reviewContract).toMatchObject({
    promptVersion: 'article-source-review@6',
    writerPromptVersion: 'article-narrative-plain-slot@3',
    representationVersion: 'narrative-representation@5',
  });
  expect(compileArticleSkeleton(old).reviewContract!.promptVersion).toBe('article-source-review@5');
  expect(compileArticleSkeleton(p).id).not.toBe(compileArticleSkeleton(old).id);
  expect(plainSlotNarrativePrompt(p, 0)).toContain(
    'Use requestedParagraph.sourceFocus as the exact entry',
  );
  expect(plainSlotNarrativePrompt(old, 0)).not.toContain(
    'Use requestedParagraph.sourceFocus as the exact entry',
  );
  expect(SOURCE_REVIEW_6_PROMPT).toContain('a conditional clause does not excuse');
});
