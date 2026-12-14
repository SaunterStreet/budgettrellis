import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import incident from '../../../../../packages/creative-engine/src/artifact/fixtures/production-jsonb-incident.json';

let creatives: unknown[] = [];
let jobs: unknown[] = [];
let history: unknown[] = [];
let waitingForArticle = false;
beforeEach(() => {
  creatives = [structuredClone(incident.creative)];
  jobs = [structuredClone(incident.job)];
  history = [];
  waitingForArticle = false;
});

vi.mock('@budgettrellis/database', () => ({
  getDb: () => ({
    article: {
      findMany: async () => [incident.article],
      findUnique: async () => ({ ...incident.article, creatives }),
    },
    creative: { findMany: async () => history },
    generationJob: { findMany: async () => jobs },
  }),
}));
vi.mock('@budgettrellis/services', async (original) => ({
  ...(await original<typeof import('@budgettrellis/services')>()),
  getV4PolicySafe: async () => ({ policy: { grammar: true }, error: null }),
  photoPolicy: async () => ({ enabled: false }),
  runwayStatus: async () => null,
  validateCreativePublishSafety: async () => ({
    ready: false,
    issues: [
      waitingForArticle ? 'article-published-or-approved (QA)' : 'Current checks still required',
    ],
    ...(waitingForArticle
      ? {
          checks: [
            { name: 'artifact-current-source', passed: true },
            { name: 'article-published-or-approved', passed: false, detail: 'QA' },
          ],
        }
      : {}),
  }),
}));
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
vi.mock('@/components/admin/ContentPlanSummary', () => import('./ContentPlanSummary'));
vi.mock('@/components/admin/ArticleRepairSummary', () => import('./ArticleRepairSummary'));
vi.mock('@/components/admin/review-metadata', () => import('./review-metadata'));
vi.mock('@/components/admin/creative-job-display', () => import('./creative-job-display'));
vi.mock('@/components/admin/CreativeJobFeedback', () => import('./CreativeJobFeedback'));
vi.mock('@/components/admin/CreativeReviewCard', () => import('./CreativeReviewCard'));
vi.mock('@/components/admin/portfolio-review', () => import('./portfolio-review'));
vi.mock('@/components/admin/portfolio-qa.server', () => import('./portfolio-qa.server'));
vi.mock('@/components/admin/CreativePreview', () => import('./CreativePreview'));
vi.mock('@/components/admin/ui', () => ({
  AdminCard: ({ children }: { children: React.ReactNode }) =>
    React.createElement('section', {}, children),
}));
vi.mock('@/components/admin/StudioControls', () => ({
  StudioControls: () => React.createElement('div', {}, 'Generation controls'),
}));
import StudioPage from '../../app/admin/(dashboard)/studio/page';
vi.stubGlobal('React', React);
afterAll(() => vi.unstubAllGlobals());

describe('Studio incident route SSR', () => {
  it('keeps clean previews in the main gallery while human article approval is pending', async () => {
    waitingForArticle = true;
    const html = renderToStaticMarkup(
      await StudioPage({ searchParams: Promise.resolve({ articleId: incident.article.id }) }),
    );
    expect(html).toContain('Creative candidates: 1 QA-clean');
    expect(html).toContain('Review and approve the article');
    expect(html).toMatch(/disabled=""[^>]*>Approve/);
    expect(html).not.toContain('member(s) are currently hard-blocked');
  });
  it('renders the exact production article, creative and completed job using real batch diagnostics', async () => {
    const page = await StudioPage({
      searchParams: Promise.resolve({ articleId: incident.article.id }),
    });
    const html = renderToStaticMarkup(page);
    expect(html).toContain('Creative Studio');
    expect(html).toContain(`/admin/articles/${incident.article.id}`);
    expect(html).toContain('1 recommended for human review.');
    expect(html).toContain('Useful artifact');
    expect(html).toContain('Current checks still required');
    expect(html).not.toContain('Batch diagnostics unavailable');
  });
});

describe('Studio legitimate persisted states', () => {
  const render = async () =>
    renderToStaticMarkup(
      await StudioPage({ searchParams: Promise.resolve({ articleId: incident.article.id }) }),
    );
  it('renders an article without any artifact run', async () => {
    creatives = [];
    jobs = [];
    expect(await render()).toContain('No active creatives');
  });
  it('renders a legacy creative batch without artifact metadata', async () => {
    creatives = [
      {
        ...incident.creative,
        templateKey: 'checklist.utility-card',
        family: 'CHECKLIST',
        layout: 'utility-card',
        data: { items: ['Set a goal', 'Save weekly', 'Review monthly'] },
        generationMeta: null,
      },
    ];
    jobs = [{ ...incident.job, payload: { operation: 'V4_BATCH' } }];
    const html = await render();
    expect(html).toContain('Creative Studio');
    expect(html).toContain('Rendered · QA passed');
    expect(html).toContain('Current checks still required');
    expect(html).not.toContain('Useful artifact');
  });
  it.each(['PENDING', 'RUNNING', 'FAILED'])(
    'renders a %s artifact job with missing result metadata',
    async (status) => {
      creatives = [];
      jobs = [
        {
          ...incident.job,
          status,
          error: status === 'FAILED' ? 'SOURCE_CHANGED' : null,
          payload: { operation: 'ARTIFACT_BATCH' },
        },
      ];
      expect(await render()).toContain(
        status === 'FAILED' ? 'This job failed' : 'Planning directions',
      );
    },
  );
  it.each([0, 1, 2, 3])(
    'renders %i recommendations without creating or changing a job',
    async (selected) => {
      if (!selected) creatives = [];
      jobs = [
        {
          ...incident.job,
          payload: {
            ...incident.job.payload,
            artifactSelection: {
              ...incident.job.payload.artifactSelection,
              selected,
              rendered: selected,
              outcome: selected ? 'SELECTED_FOR_REVIEW' : 'NO_QUALIFIED_OUTPUT',
            },
          },
        },
      ];
      expect(await render()).toContain(
        selected ? `${selected} recommended for human review.` : 'No qualifying creatives found',
      );
      expect(jobs).toHaveLength(1);
    },
  );
  it('renders incomplete provenance, malformed current/history metadata and unavailable diagnostics', async () => {
    creatives = [
      {
        ...incident.creative,
        data: { artifact: {} },
        generationMeta: {
          batchSeq: {},
          parentCreativeId: {},
          reworkMode: {},
          artifactPresentation: { selectionReasons: 'older' },
          concept: { fingerprint: {} },
          photoRequired: { required: true, reason: {} },
        },
      },
    ];
    history = [
      {
        ...incident.creative,
        id: 'older',
        status: 'REJECTED',
        generationMeta: {
          rejection: { reason: {}, note: {} },
          supersededByCreativeId: {},
        },
      },
    ];
    jobs = [{ ...incident.job, payload: { operation: 'ARTIFACT_BATCH', artifactSelection: {} } }];
    const html = await render();
    expect(html).toContain('Artifact details unavailable');
    expect(html).toContain('Batch diagnostics unavailable');
    expect(html).toContain('result details unavailable');
    expect(html).toContain('History');
  });
});

it('renders new content plan progress and handles incomplete metadata without an SSR exception', async () => {
  const { ContentPlanSummary } = await import('./ContentPlanSummary');
  const { planFixture } =
    await import('../../../../../packages/content-engine/src/fixtures/content-plan-test-helpers');
  const { article } = planFixture({
    id: 'empty',
    title: 'Reflect on priorities',
    content: { blocks: [] },
  });
  const render = (content: unknown) =>
    renderToStaticMarkup(
      React.createElement(ContentPlanSummary, {
        content,
        status: 'QA',
        qa: { passed: true },
        selectedUtilities: [],
      }),
    );
  expect(render(article.content)).toContain('content plan needs central utility');
  expect(render(article.content)).toContain('Reader promise:');
  expect(render(article.content)).toContain('AMBIGUOUS');
  expect(render(article.content)).toContain('Selected utility:');
  expect(render(article.content)).toContain('None — no current source-bound utility selected.');
  expect(render(article.content)).toContain('Plan fulfillment:');
  expect(render(article.content)).toContain('MISSING');
  expect(render(article.content)).toContain('human approval pending');
  expect(render({ blocks: [] })).toBe('');
  for (const contentPlan of [null, {}, { version: 'older' }, { objects: [null] }])
    expect(render({ contentPlan })).toContain('Content plan needs review');
});
