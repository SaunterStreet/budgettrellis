import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { artifactHeadlinePromiseIssues, artifactStandaloneIssues } from './standalone';
import {
  classifyRejection,
  extractVisualArtifacts,
  validateArtifact,
  type VisualArtifact,
} from './model';
import { renderArtifact } from './presentation';
const artifact = (text: string): VisualArtifact => ({
  version: 'article-artifact@1',
  id: 'a',
  kind: 'ACTION_CHECKLIST',
  purpose: 'routine',
  articleIdentity: '',
  sources: [],
  payload: { items: [{ label: text, detail: '' }] },
  distinctnessKey: 'a',
  continuation: { kind: 'EXPLANATION', blockIndices: [], label: 'Read more in the article' },
});
describe('standalone utility release contract', () => {
  it.each([
    'Fill in both comparison tables from the section above.',
    'Use the calculator below.',
    'Apply the earlier instructions.',
    'As discussed earlier, make the transfer.',
    'Compare the two circled items.',
  ])('blocks unresolved external context: %s', (text) =>
    expect(artifactStandaloneIssues(artifact(text))).toEqual(['UNRESOLVED_ARTICLE_CONTEXT']),
  );
  it.each([
    'Check whether actual spending is above planned.',
    'Write your total below the amount field.',
    'Pay the balance before your next paycheck.',
    'Week 1: Pay all bills due in the first half of the month and update the Paid column.',
  ])('retains self-contained relative wording: %s', (text) =>
    expect(artifactStandaloneIssues(artifact(text))).toEqual([]),
  );
  it('blocks the exact operator-rejected debt checklist through provenance validation and rendering', () => {
    const article = JSON.parse(
      readFileSync(
        join(
          __dirname,
          '../../../services/src/v4/fixtures/utility-promise/build-savings-or-pay-down-debt-first-a-practical-decision-guide.json',
        ),
        'utf8',
      ),
    );
    const rejected = extractVisualArtifacts(article).find((a) =>
      JSON.stringify(a.payload).includes('section above'),
    )!;
    expect(rejected).toBeDefined();
    expect(validateArtifact(rejected, article)).toContain('UNRESOLVED_ARTICLE_CONTEXT');
    expect(() => renderArtifact(rejected, article, 'OBJECT')).toThrow('UNRESOLVED_ARTICLE_CONTEXT');
    const decision = extractVisualArtifacts(article).find((a) => a.kind === 'DECISION')!;
    expect(validateArtifact(decision, article)).toEqual([]);
    expect(classifyRejection('UNRESOLVED_ARTICLE_CONTEXT')).toBe('CONTINUATION');
  });
});

it('blocks instructions to run a missing checklist or update a missing named table', () => {
  for (const detail of [
    'Run the checklist on one online cart before checkout.',
    'Calculate the Monthly Difference column by subtracting New Cost from Old Cost.',
  ]) {
    expect(artifactStandaloneIssues(artifact(detail))).toEqual(['UNRESOLVED_ARTICLE_CONTEXT']);
  }
});

it('requires a numbered list headline to deliver its visible items, not unrelated worksheet fields', () => {
  const form = {
    ...artifact(''),
    kind: 'WORKSHEET' as const,
    payload: {
      worksheet: { fields: Array.from({ length: 4 }, () => ({ label: 'Expense', hint: '' })) },
    },
  };
  expect(artifactHeadlinePromiseIssues(form, '10 Things to Check')).toEqual([
    'PROMISED_ITEM_COUNT_MISMATCH',
  ]);
  expect(artifactHeadlinePromiseIssues(form, '15 Expenses')).toEqual([
    'PROMISED_ITEM_COUNT_MISMATCH',
  ]);
  expect(artifactHeadlinePromiseIssues(form, '12-Month Savings Challenge')).toEqual([]);
  const checklist = {
    ...artifact(''),
    payload: {
      items: Array.from({ length: 10 }, () => ({ label: 'Check the source item', detail: '' })),
    },
  };
  expect(artifactHeadlinePromiseIssues(checklist, '10 Things to Check')).toEqual([]);
  expect(artifactHeadlinePromiseIssues(checklist, '12 Questions')).toEqual([
    'PROMISED_ITEM_COUNT_MISMATCH',
  ]);
});
