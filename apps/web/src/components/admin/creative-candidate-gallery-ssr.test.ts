import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { creativeHash } from '@budgettrellis/creative-engine';
import {
  currentCreativeBatch,
  specFromRow,
} from '../../../../../packages/services/src/creative-state';
import incident from '../../../../../packages/creative-engine/src/artifact/fixtures/production-jsonb-incident.json';

const result = vi.hoisted(() => ({
  ready: true,
  issues: [] as string[],
  checks: undefined as undefined | { name: string; passed: boolean; detail?: string }[],
}));
vi.mock('@budgettrellis/services', async () => ({
  ...(await import('../../../../../packages/services/src/creative-state')),
  previewPlanFor: () => 'png',
  validateCreativePublishSafety: async () => ({ ...result }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock('@/app/actions/creatives', () => ({
  approveCreativeAction: vi.fn(),
  enqueueRenderAction: vi.fn(),
  recomposeCreativeAction: vi.fn(),
  rejectCreativeAction: vi.fn(),
  reworkCreativeAction: vi.fn(),
  runGuardsAction: vi.fn(),
  publishSafetyAction: vi.fn(),
  notSelectCreativeAction: vi.fn(),
  reconsiderCreativeAction: vi.fn(),
}));
import { CreativeCandidateGallery } from './CreativeCandidateGallery';
vi.stubGlobal('React', React);
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  result.ready = true;
  result.issues = [];
  result.checks = undefined;
});

function candidate(id: string, status = 'RENDERED') {
  const row = structuredClone(incident.creative) as unknown as Parameters<typeof specFromRow>[0];
  row.id = id;
  row.status = status as typeof row.status;
  row.updatedAt = new Date('2026-10-08T02:00:00.000Z');
  const hash = creativeHash(specFromRow(row));
  row.generationMeta = {
    batchSeq: 8,
    qaSpecHash: hash,
    mathGuard: { status: 'PASS' },
    renderQa: { passed: true, specHash: hash, mediaAssetId: row.mediaAssetId },
    portfolio: {
      version: 'creative-portfolio@1',
      topology: 'action-cards',
      utilityLabel: 'Weekly money reset',
      materiallyDistinctFromRecent: true,
    },
  };
  return row;
}
describe('candidate gallery shows current good alternatives', () => {
  it('shows clean source-safe previews before article approval, with selection buttons disabled', async () => {
    result.ready = false;
    result.issues = ['article-published-or-approved (QA)'];
    result.checks = [
      { name: 'artifact-current-source', passed: true },
      { name: 'article-published-or-approved', passed: false, detail: 'QA' },
    ];
    const html = renderToStaticMarkup(
      await CreativeCandidateGallery({
        articleId: incident.article.id,
        rows: [candidate('waiting')],
      }),
    );
    expect(html).toContain('Creative candidates: 1 QA-clean');
    expect(html).toContain('/api/creatives/waiting/png');
    expect(html).toContain('Review and approve the article');
    expect(html).toMatch(/disabled=""[^>]*>Approve/);
    expect(html).toMatch(/disabled=""[^>]*>Not select/);
    expect(html).not.toContain('Publish now');
  });
  it('shows native236 options with approve/reject/pass-over, and reconsider for a passed-over option', async () => {
    const rows = [candidate('first'), candidate('second', 'NOT_SELECTED')];
    expect(currentCreativeBatch(rows, incident.article.id).creatives).toHaveLength(2);
    const html = renderToStaticMarkup(
      await CreativeCandidateGallery({ articleId: incident.article.id, rows }),
    );
    expect(html).toContain('Creative candidates: 2 QA-clean');
    expect(html).toContain('236px feed review');
    expect(html).toContain('Weekly money reset');
    expect(html).not.toContain('Central utility:');
    expect(html).toContain('Distinct from recent profile presentations');
    expect(html).toContain('Not select');
    expect(html).toContain('Reconsider');
    expect(html).toContain('Reject');
    expect(html).toContain('expectedUpdatedAt');
    expect(html).not.toContain('Publish now');
  });
  it('hides stale render, rejected history, an earlier batch and current source failures', async () => {
    const stale = candidate('stale');
    stale.headline = 'Changed after rendering';
    const old = candidate('old');
    old.generationMeta = { ...(old.generationMeta as object), batchSeq: 7 };
    const rows = [stale, old, candidate('rejected', 'REJECTED')];
    const html = renderToStaticMarkup(
      await CreativeCandidateGallery({ articleId: incident.article.id, rows }),
    );
    expect(html).toContain('Creative candidates: 0 QA-clean');
    expect(html).not.toContain('/api/creatives/');
    result.ready = false;
    result.issues = ['artifact-current-source'];
    const failed = renderToStaticMarkup(
      await CreativeCandidateGallery({
        articleId: incident.article.id,
        rows: [candidate('forged')],
      }),
    );
    expect(failed).toContain('Creative candidates: 0 QA-clean');
    expect(failed).not.toContain('/api/creatives/forged/png');
  });
});
