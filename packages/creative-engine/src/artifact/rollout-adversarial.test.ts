import { describe, expect, it } from 'vitest';
import { extractVisualArtifacts, type ArtifactArticle } from './model';

function article(blocks: ArtifactArticle['content']['blocks']): ArtifactArticle {
  return {
    id: 'adversarial-rollout',
    title: 'Article with unsupported utility',
    content: { blocks },
  };
}
function kinds(blocks: ArtifactArticle['content']['blocks']) {
  return extractVisualArtifacts(article(blocks)).map((artifact) => artifact.kind);
}

describe('production artifact extraction rejects unsupported useful-value claims', () => {
  it('does not turn generic encouragement into a fund setup checklist', () => {
    expect(
      kinds([
        {
          type: 'list',
          items: ['Use your money wisely.', 'Try to do your best.', 'Keep your hopes up.'],
        },
        {
          type: 'paragraph',
          text: 'We hope you enjoyed this article. Thank you for visiting our website.',
        },
      ]),
    ).not.toContain('ACTION_CHECKLIST');
  });

  it('rejects generic encouragement even when the continuation repeats its words', () => {
    expect(
      kinds([
        {
          type: 'list',
          items: ['Use your money wisely.', 'Try to do your best.', 'Keep your hopes up.'],
        },
        {
          type: 'paragraph',
          text: 'Keep your hopes high and your thoughts positive. Anyone can feel good about money.',
        },
      ]),
    ).not.toContain('ACTION_CHECKLIST');
  });

  it('does not treat an unrelated nearby paragraph as implementation continuation', () => {
    expect(
      kinds([
        {
          type: 'list',
          items: [
            'Open a separate savings account.',
            'Automate a transfer on payday.',
            'Name the account for your goal.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Our website uses cookies to improve your browsing experience.',
        },
      ]),
    ).not.toContain('ACTION_CHECKLIST');
  });

  it('does not turn warnings about irregular pay into a positive payday schedule', () => {
    expect(
      kinds([
        {
          type: 'list',
          ordered: true,
          items: [
            'Do not assume a first paycheck arrives monthly.',
            'Never promise bills against a second paycheck; there may be no second.',
            'A third paycheck might not exist for irregular workers.',
            'On payday, no fixed schedule is possible.',
          ],
        },
        {
          type: 'paragraph',
          text: 'Our website uses cookies to improve your browsing experience.',
        },
      ]),
    ).not.toContain('SCHEDULE');
  });

  it('does not infer financial decision branches from a generic emergency definition', () => {
    expect(
      kinds([
        {
          type: 'paragraph',
          text: 'An emergency must be unexpected, necessary, and urgent — all three must be true.',
        },
        {
          type: 'list',
          items: [
            'Counts: evacuating a building during a fire.',
            'Does not count: a routine practice drill.',
          ],
        },
      ]),
    ).not.toContain('DECISION');
  });
});
