import { createHash } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { GOLDEN_OPERATOR_REVIEW } from './operator-review';
import { renderGolden, representativeFixture } from './golden';
describe('operator decision integrity', () => {
  it('binds exactly eight certifications to unchanged reference designs', () => {
    const approved = GOLDEN_OPERATOR_REVIEW.filter((d) => d.decision === 'CERTIFY');
    expect(approved.map((d) => d.family)).toEqual([
      'EDITORIAL_MAGAZINE',
      'CHECKLIST_UTILITY',
      'STEP_SEQUENCE',
      'DECISION_TREE',
      'PAYCHECK_PLAN',
      'PROGRESS_JOURNEY',
      'RECEIPT_BREAKDOWN',
      'EQUATION_EXPLAINER',
    ]);
    for (const d of approved) {
      const html = renderGolden(d.family, representativeFixture(d.family)).html;
      expect(createHash('sha256').update(html).digest('hex'), d.family).toBe(d.referenceHtmlSha256);
      expect(d.reviewedPngSha256).toMatch(/^[a-f0-9]{64}$/);
    }
  });
  it('keeps all four redesigns unapproved regardless of machine passing', () => {
    expect(
      GOLDEN_OPERATOR_REVIEW.filter((d) => d.decision === 'REWORK').map((d) => d.family),
    ).toEqual(['COMPARISON', 'CALENDAR_PLAN', 'STAT_DASHBOARD', 'ENVELOPE_BUDGET']);
  });
});
