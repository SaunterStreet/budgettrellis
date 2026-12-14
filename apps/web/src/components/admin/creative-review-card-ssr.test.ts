import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { specFromRow } from '@budgettrellis/services';
import incident from '../../../../../packages/creative-engine/src/artifact/fixtures/production-jsonb-incident.json';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock('@/app/actions/creatives', () => ({
  approveCreativeAction: vi.fn(),
  enqueueRenderAction: vi.fn(),
  recomposeCreativeAction: vi.fn(),
  rejectCreativeAction: vi.fn(),
  notSelectCreativeAction: vi.fn(),
  reconsiderCreativeAction: vi.fn(),
  reworkCreativeAction: vi.fn(),
  runGuardsAction: vi.fn(),
  publishSafetyAction: vi.fn(),
}));
import { CreativeReviewCard } from './CreativeReviewCard';
vi.stubGlobal('React', React);
afterAll(() => vi.unstubAllGlobals());

describe('artifact card server rendering', () => {
  const spec = specFromRow(incident.creative as unknown as Parameters<typeof specFromRow>[0]);
  const render = (meta: Record<string, unknown>, value = spec) =>
    renderToStaticMarkup(
      React.createElement(CreativeReviewCard, {
        articleId: incident.article.id,
        creativeId: incident.creative.id,
        spec: value,
        html: null,
        status: incident.creative.status,
        canApprove: false,
        readiness: { ready: false, issues: ['Current checks still required'] },
        hasPng: true,
        meta,
        previewPlan: 'png',
      }),
    );
  it('renders the exact persisted incident creative with disabled approval', () => {
    const html = render(incident.creative.generationMeta);
    expect(html).toContain('Useful artifact');
    expect(html).toContain('Current checks still required');
    expect(html).toContain('disabled=""');
  });
  it('renders incomplete and unexpected optional audit metadata without changing approval', () => {
    const html = render({
      artifactPresentation: { visibleValue: { nested: true }, selectionReasons: 'legacy string' },
      similarity: { state: 'SIMILAR_WARNING', layers: {} },
      renderQa: { issues: 'legacy string' },
      visualCritic: { result: { problems: {}, evidence: [null] } },
    });
    expect(html).toContain('Useful artifact');
    expect(html).toContain('Current checks still required');
  });
  it('reports unsupported provenance while retaining the stored image and disabled approval', () => {
    const html = render({}, {
      ...spec,
      data: { ...spec.data, artifact: {} },
    } as unknown as typeof spec);
    expect(html).toContain('Artifact details unavailable');
    expect(html).toContain(`/api/creatives/${incident.creative.id}/png`);
    expect(html).toContain('Current checks still required');
  });
  it('shows primary and secondary source roles with topology and QA without enabling approval', () => {
    for (const role of ['PRIMARY', 'SECONDARY']) {
      const html = render({
        portfolio: {
          version: 'creative-portfolio@1',
          utilityRole: role,
          utilityLabel: 'A complete companion',
          topology: 'worksheet-fill-in-card',
        },
      });
      expect(html).toContain(role);
      expect(html).toContain('worksheet-fill-in-card');
      expect(html).toContain('A complete companion');
      expect(html).toContain('disabled=""');
    }
  });
});
