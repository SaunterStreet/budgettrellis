import { describe, expect, it } from 'vitest';
import { creativeHash, type CreativeSpec } from '@budgettrellis/creative-engine';
import { qaCleanCandidate, previewReadiness } from './portfolio-qa.server';
import { portfolioReviewMetadata, selectionRevision } from './portfolio-review';

const spec: CreativeSpec = {
  family: 'CHECKLIST',
  templateKey: 'checklist.utility-card',
  layout: 'utility-card',
  hookType: 'LIST',
  headline: 'A weekly money checklist',
  subtitle: 'Use this routine',
  cta: 'Save for Sunday',
  data: { items: ['Check bills', 'Review spending'] },
  palette: 'sage',
};
const hash = creativeHash(spec);
const row = {
  status: 'RENDERED',
  mediaAssetId: 'asset',
  generationMeta: {
    qaSpecHash: hash,
    mathGuard: { status: 'PASS' },
    renderQa: { passed: true, specHash: hash, mediaAssetId: 'asset' },
  },
};

describe('portfolio gallery display contract', () => {
  it('preview can wait only for human article approval, never source/truth/QA failures', () => {
    const waiting = {
      ready: false,
      checks: [
        { name: 'current-math', passed: true },
        { name: 'article-published-or-approved', passed: false, detail: 'QA' },
      ],
    };
    expect(previewReadiness(waiting)).toEqual({ visible: true, awaitingArticleApproval: true });
    expect(
      previewReadiness({
        ...waiting,
        checks: [...waiting.checks, { name: 'artifact-current-source', passed: false }],
      }).visible,
    ).toBe(false);
    expect(previewReadiness({ ready: false }).visible).toBe(false);
    expect(
      previewReadiness({
        ready: false,
        checks: [{ name: 'article-published-or-approved', passed: false, detail: 'ARCHIVED' }],
      }).visible,
    ).toBe(false);
    expect(previewReadiness({ ready: true })).toEqual({
      visible: true,
      awaitingArticleApproval: false,
    });
  });
  it('missing or malformed timestamps disable selection instead of inventing a revision', () => {
    expect(selectionRevision(undefined)).toBeUndefined();
    expect(selectionRevision('invalid')).toBeUndefined();
    expect(selectionRevision({ at: '2026-10-08' })).toBeUndefined();
    expect(selectionRevision(new Date('2026-10-08T02:00:00.000Z'))).toBe(
      '2026-10-08T02:00:00.000Z',
    );
  });
  it('QA-clean requires the current spec, asset and passing math/render stamps', () => {
    expect(qaCleanCandidate(row, spec)).toBe(true);
    expect(qaCleanCandidate({ ...row, status: 'NOT_SELECTED' }, spec)).toBe(true);
    expect(qaCleanCandidate({ ...row, status: 'REJECTED' }, spec)).toBe(false);
    expect(qaCleanCandidate(row, { ...spec, headline: 'Changed copy after render' })).toBe(false);
    expect(qaCleanCandidate({ ...row, mediaAssetId: 'new' }, spec)).toBe(false);
    expect(qaCleanCandidate({ ...row, generationMeta: { renderQa: { passed: true } } }, spec)).toBe(
      false,
    );
    expect(qaCleanCandidate({ ...row, generationMeta: null }, spec)).toBe(false);
  });
  it('reads concise portfolio evidence and cannot infer recent distinctness from absence', () => {
    expect(
      portfolioReviewMetadata(
        {
          portfolio: {
            version: 'creative-portfolio@1',
            topology: 'numbered-rail',
            utilityLabel: 'Complete weekly routine',
            materiallyDistinctFromRecent: false,
          },
        },
        spec,
      ),
    ).toEqual({
      portfolio: true,
      role: null,
      topology: 'numbered-rail',
      family: 'CHECKLIST',
      utility: 'Complete weekly routine',
      recentDistinctness: false,
    });
    expect(
      portfolioReviewMetadata({ portfolio: { version: 'future', topology: {} } }, spec)
        .recentDistinctness,
    ).toBeNull();
    expect(portfolioReviewMetadata(null, spec).portfolio).toBe(false);
  });
  it('labels explicit package roles without treating the display hint as approval authority', () => {
    for (const role of ['PRIMARY', 'SECONDARY'])
      expect(
        portfolioReviewMetadata(
          { portfolio: { version: 'creative-portfolio@1', utilityRole: role } },
          spec,
        ).role,
      ).toBe(role);
    expect(
      portfolioReviewMetadata(
        { portfolio: { version: 'creative-portfolio@1', utilityRole: 'central-looking' } },
        spec,
      ).role,
    ).toBeNull();
    expect(
      qaCleanCandidate({ ...row, generationMeta: { portfolio: { utilityRole: 'PRIMARY' } } }, spec),
    ).toBe(false);
  });
});
