import { expect, it } from 'vitest';
import {
  ProviderResponseError,
  type TextGenerationProvider,
  type TextGenerationRequest,
} from '@budgettrellis/ai';
import incidents from './fixtures/development-plain11-delivery.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { readerTaskOutline } from './reader-task-outline';
import { buildPlanningCatalog } from './plan-catalog';
import { compileArticleSkeleton } from './article-skeleton';
import {
  generateSkeletonNarrative,
  readNarrativeCheckpoint,
  type NarrativeCheckpoint,
} from './narrative-writer';
import { blocksToPlainText } from './blocks';
import { assembleArticleSkeleton } from './article-skeleton';
import { packageArticleIssues } from './content-package';
import { narrativeTruthIssues } from './narrative-truth';
import { plainProsePartCopy as copy } from './fixtures/plain-prose-parts';
function fixture(
  output: 'plain-slot@12' | 'plain-slot@13' | 'plain-slot@14' | 'plain-slot@15' = 'plain-slot@15',
  articleId?: string,
) {
  const old = readContentPlan(incidents.cases[0]!.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = output;
  const context = {
    ...old.owner,
    ...(articleId ? { articleId } : {}),
    topicTitle: old.topicTitle,
    brief: readerTaskOutline(brief as Parameters<typeof readerTaskOutline>[0], old.readerPromise!),
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
  };
  const c = buildPlanningCatalog(context, 7);
  return compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
}
function provider(
  writes: TextGenerationRequest[],
  reviews: TextGenerationRequest[],
  review: (r: TextGenerationRequest, n: number) => unknown = () => ({ issues: [null] }),
): TextGenerationProvider {
  const meta = (r: TextGenerationRequest) => ({
    provider: 'fixture',
    model: 'fixture',
    promptVersion: r.promptVersion,
    timestamp: 'now',
  });
  return {
    name: 'fixture',
    configured: true,
    generateText: async (r) => {
      writes.push(r);
      const s = JSON.parse(r.prompt).requestedParagraph;
      return {
        data:
          s.id === 'section-0.context' && s.previousFailure?.length
            ? 'When you ask about the planned contribution, quote the wording that is unclear and ask which purchase it refers to. Let the writer describe the purpose they intended, then keep that answer beside your own question so you can bring their explanation into the discussion.'
            : copy[s.id]!,
        meta: meta(r),
      };
    },
    generateStructured: async (r) => {
      reviews.push(r);
      return { data: review(r, reviews.length) as never, meta: meta(r) };
    },
  };
}
it('code assembles distinct short prose units into the original sections and preserves every source byte', async () => {
  const p = fixture(),
    s = compileArticleSkeleton(p),
    writes: TextGenerationRequest[] = [],
    reviews: TextGenerationRequest[] = [];
  expect(s.slots.map((x) => x.id)).toEqual(Object.keys(copy));
  expect(s.sections.find((s) => s.index === 0)!.proseSlotIds).toEqual([
    'section-0.main',
    'section-0.context',
  ]);
  const r = await generateSkeletonNarrative(provider(writes, reviews), p);
  expect(writes).toHaveLength(5);
  expect(reviews).toHaveLength(5);
  expect(writes.every((r) => r.thinkingBudget === 0)).toBe(true);
  expect(
    reviews.every(
      (r) => r.thinkingBudget === 0 && r.thinkingEffort === undefined && r.maxOutputTokens === 1200,
    ),
  ).toBe(true);
  const blocks = assembleArticleSkeleton(s, p, r.narrative);
  expect(
    blocks
      .filter((b) => b.type === 'paragraph')
      .some(
        (b) =>
          b.type === 'paragraph' &&
          b.text === copy['section-0.main'] + ' ' + copy['section-0.context'],
      ),
  ).toBe(true);
  expect(blocksToPlainText(blocks).split(/\s+/).length).toBeGreaterThanOrEqual(300);
  expect(
    blocks.filter((b) => 'sourceObjectId' in b).map(({ sourceObjectId: _id, ...b }) => b),
  ).toEqual(p.objects.map((o) => o.block));
  expect(packageArticleIssues(blocks, p)).toEqual([]);
  expect(readNarrativeCheckpoint(r.checkpoint, p)).toEqual(r.checkpoint);
  expect(() => readNarrativeCheckpoint(r.checkpoint, fixture('plain-slot@12'))).toThrow();
  expect(() =>
    readNarrativeCheckpoint(r.checkpoint, fixture('plain-slot@15', 'different-article')),
  ).toThrow();
  const forged = structuredClone(r.checkpoint);
  forged.valid['section-0.foreign'] = ['Unowned slot.'];
  expect(() => readNarrativeCheckpoint(forged, p)).toThrow();
});
it('pending review of a returned main unit resumes without paying to rewrite it', async () => {
  const p = fixture(),
    writes: TextGenerationRequest[] = [],
    reviews: TextGenerationRequest[] = [];
  let checkpoint: NarrativeCheckpoint | undefined;
  await expect(
    generateSkeletonNarrative(
      provider(writes, reviews, (_r, n) => {
        if (n === 2) throw Error('review unavailable');
        return { issues: [null] };
      }),
      p,
      {
        onCheckpoint: async (c) => {
          checkpoint = c;
        },
      },
    ),
  ).rejects.toThrow('review unavailable');
  expect(checkpoint!.pendingReview!['section-0.main']).toEqual([copy['section-0.main']]);
  const r = await generateSkeletonNarrative(provider(writes, reviews), p, { checkpoint });
  expect(writes).toHaveLength(5);
  expect(
    writes.filter((r) => JSON.parse(r.prompt).requestedParagraph.id === 'section-0.main'),
  ).toHaveLength(1);
  expect(r.narrative['section-0.main']).toEqual([copy['section-0.main']]);
});
it('source rejection repairs only the context unit while keeping the accepted main unit', async () => {
  const p = fixture(),
    writes: TextGenerationRequest[] = [],
    reviews: TextGenerationRequest[] = [];
  const r = await generateSkeletonNarrative(
    provider(writes, reviews, (_r, n) =>
      n === 3
        ? {
            issues: [
              {
                kind: 'SOURCE_SCOPE',
                quote: 'completed payment',
                reason: 'Fixture material source defect in this context unit.',
              },
            ],
          }
        : { issues: [null] },
    ),
    p,
  );
  expect(r.checkpoint.attempts['section-0.context']).toBe(2);
  expect(r.checkpoint.attempts['section-0.main']).toBe(1);
  expect(writes).toHaveLength(6);
});
it('personal felt ease and literal record-frequency questions are not empirical rankings', () => {
  const p = fixture();
  expect(
    narrativeTruthIssues(
      ['Which cost feels easiest to label with what you want from the conversation?'],
      p,
    ),
  ).toEqual([]);
  expect(
    narrativeTruthIssues(
      ['Look at your own entries and ask how often the same purchase appears.'],
      p,
    ),
  ).toEqual([]);
  expect(
    narrativeTruthIssues(['Most families often use this method because it is easiest.'], p),
  ).not.toEqual([]);
});

it('grouped prose context retains static-example gates and actual form fields', async () => {
  const { default: prior } = await import('./fixtures/development-plain10-writing-guidance.json');
  const { readerCopyQualityIssues } = await import('./reader-copy-quality');
  const { worksheetContextOperation } = await import('./narrative-use-context');
  const p = structuredClone(readContentPlan(prior.cases.find((c) => c.id.endsWith('-34'))!.plan));
  p.briefSnapshot.contentPackage!.narrativeOutput = 'plain-slot@13';
  expect(
    readerCopyQualityIssues(
      'Use your separate calculator; the displayed example accepts your own input figures.',
      p,
    ).join(' '),
  ).toContain('static example');
  expect(
    readerCopyQualityIssues(
      'Use your separate calculator; the displayed example does not need a login but accepts your own inputs.',
      p,
    ).join(' '),
  ).toContain('static example');
  expect(
    readerCopyQualityIssues(
      'The displayed example does not accept your own inputs. Use a separate calculator for personal figures.',
      p,
    ),
  ).toEqual([]);
  const form = readContentPlan(prior.cases.find((c) => c.id.endsWith('-31'))!.plan);
  expect(worksheetContextOperation(form)).toContain('existing "Notes" field');
});

it('pending context review resumes without rewriting the accepted main or returned context', async () => {
  const p = fixture(),
    writes: TextGenerationRequest[] = [],
    reviews: TextGenerationRequest[] = [];
  let checkpoint: NarrativeCheckpoint | undefined;
  await expect(
    generateSkeletonNarrative(
      provider(writes, reviews, (_r, n) => {
        if (n === 3) throw Error('context review unavailable');
        return { issues: [null] };
      }),
      p,
      {
        onCheckpoint: async (c) => {
          checkpoint = c;
        },
      },
    ),
  ).rejects.toThrow('context review unavailable');
  expect(checkpoint!.valid['section-0.main']).toEqual([copy['section-0.main']]);
  expect(checkpoint!.pendingReview!['section-0.context']).toEqual([copy['section-0.context']]);
  await generateSkeletonNarrative(provider(writes, reviews), p, { checkpoint });
  expect(writes).toHaveLength(5);
  expect(
    writes.filter((r) => JSON.parse(r.prompt).requestedParagraph.id === 'section-0.context'),
  ).toHaveLength(1);
});

it.each(['WRITE', 'SOURCE_REVIEW'])(
  'paid context %s failure keeps usage and accepted neighbors across restart',
  async (phase) => {
    const p = fixture(),
      writes: TextGenerationRequest[] = [],
      reviews: TextGenerationRequest[] = [];
    let checkpoint: NarrativeCheckpoint | undefined,
      failed = false;
    const metadata = {
      provider: 'fixture',
      model: 'fixture',
      promptVersion:
        phase === 'WRITE' ? 'article-narrative-plain-slot@15' : 'article-source-review@17',
      timestamp: 'now',
      inputTokens: 1200,
      outputTokens: 4096,
      thinkingTokens: 4096,
      estimatedCostUsd: 0.0053,
    };
    const error = new ProviderResponseError(
      'fixture',
      'incomplete completion (finish_reason=length)',
      undefined,
      undefined,
      metadata,
    );
    const api = provider(writes, reviews, (_r, n) => {
      if (phase === 'SOURCE_REVIEW' && n === 3 && !failed) {
        failed = true;
        throw error;
      }
      return { issues: [null] };
    });
    const generateText = api.generateText.bind(api);
    api.generateText = async (req) => {
      if (
        phase === 'WRITE' &&
        !failed &&
        JSON.parse(req.prompt).requestedParagraph.id === 'section-0.context'
      ) {
        failed = true;
        writes.push(req);
        throw error;
      }
      return generateText(req);
    };
    await expect(
      generateSkeletonNarrative(api, p, {
        onCheckpoint: async (c) => {
          checkpoint = c;
        },
      }),
    ).rejects.toBe(error);
    expect(checkpoint!.valid['section-0.main']).toEqual([copy['section-0.main']]);
    expect(
      checkpoint!.calls.filter((c) => c.status === 'FAILED' && c.meta?.outputTokens === 4096),
    ).toHaveLength(1);
    expect(JSON.stringify(checkpoint)).not.toContain('reasoning_content');
    const completed = await generateSkeletonNarrative(api, p, { checkpoint });
    expect(
      writes.filter((r) => JSON.parse(r.prompt).requestedParagraph.id === 'section-0.main'),
    ).toHaveLength(1);
    expect(completed.narrative['section-0.context']).toEqual([copy['section-0.context']]);
  },
);
it('the earlier granular contract retains its original bounded low-effort reviewer', async () => {
  const writes: TextGenerationRequest[] = [],
    reviews: TextGenerationRequest[] = [];
  await generateSkeletonNarrative(provider(writes, reviews), fixture('plain-slot@13'));
  expect(
    reviews.every(
      (r) =>
        r.thinkingBudget === 1024 &&
        r.thinkingEffort === 'low' &&
        r.maxOutputTokens === 4096 &&
        r.promptVersion === 'article-source-review@15',
    ),
  ).toBe(true);
});
