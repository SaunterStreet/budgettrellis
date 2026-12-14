import { expect, it } from 'vitest';
import {
  ProviderResponseError,
  type TextGenerationProvider,
  type TextGenerationRequest,
} from '@budgettrellis/ai';
import saturation from './fixtures/development-paid-critic-reasoning-saturation.json';
import delivery from './fixtures/development-plain11-delivery.json';
import { plainProsePartCopy } from './fixtures/plain-prose-parts';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { readerTaskOutline } from './reader-task-outline';
import { compileArticleSkeleton, assembleArticleSkeleton } from './article-skeleton';
import {
  generateSkeletonNarrative,
  readNarrativeCheckpoint,
  type NarrativeCheckpoint,
} from './narrative-writer';
import { paidCriticTruncation } from './critic-completion-recovery';
import { planHash } from './plan-contract';
const centralCopy =
  'The check refers to the amount you and the other person actually discussed. If your own note lists more than one appliance, read the description beside the amount before treating it as the entry for this purchase. A figure recorded for a different item remains a different context. You can ask the person who wrote that note which purchase it covers rather than infer the scope from the amount alone.';
function plan() {
  const old = readContentPlan(delivery.cases[0]!.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@21';
  const c = {
    ...old.owner,
    topicTitle: old.topicTitle,
    readerPromise: old.readerPromise,
    internalLinks: old.internalLinks,
    brief: readerTaskOutline(brief as Parameters<typeof readerTaskOutline>[0], old.readerPromise!),
  };
  const catalog = buildPlanningCatalog(c, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, c, {
    catalogSemantics: 7,
  });
}
const paidMeta = {
  provider: 'deepseek',
  model: 'deepseek-flash',
  promptVersion: 'article-source-review@23',
  timestamp: 'now',
  inputTokens: 2458,
  outputTokens: 8192,
  thinkingTokens: 8192,
  tokenUsageSource: 'provider' as const,
  estimatedCostUsd: 0.010568,
};
const paidError = () =>
  new ProviderResponseError(
    'deepseek',
    'incomplete completion (finish_reason=length; check max_tokens vs thinking budget)',
    undefined,
    undefined,
    paidMeta,
  );
function provider(error?: Error, reject = false) {
  const writes: TextGenerationRequest[] = [],
    reviews: TextGenerationRequest[] = [];
  const api: TextGenerationProvider = {
    name: 'fixture',
    configured: true,
    generateText: async (r) => {
      writes.push(r);
      const id = JSON.parse(r.prompt).requestedParagraph.id;
      return {
        data:
          id === 'section-1'
            ? centralCopy
            : plainProsePartCopy[id + '.main'] + ' ' + plainProsePartCopy[id + '.context'],
        meta: {
          provider: 'fixture',
          model: 'fixture',
          timestamp: 'now',
          promptVersion: r.promptVersion,
        },
      };
    },
    generateStructured: async (r) => {
      reviews.push(r);
      if (error && reviews.length === 2) throw error;
      return {
        data: {
          issues: [
            reject && reviews.length === 2
              ? {
                  kind: 'UNSUPPORTED_CLAIM',
                  quote: 'The check refers',
                  reason:
                    'A material valid rejection must use paragraph repair, not critic-verdict fishing.',
                }
              : null,
          ],
        } as never,
        meta: {
          provider: 'fixture',
          model: 'fixture',
          timestamp: 'now',
          promptVersion: r.promptVersion,
        },
      };
    },
  };
  return { api, writes, reviews };
}
it('three distinct whole paragraphs preserve exact canonical source, placement and final article floor', async () => {
  const p = plan(),
    before = planHash(p),
    s = compileArticleSkeleton(p),
    f = provider();
  expect(s.slots.map((x) => x.id)).toEqual(['section-0', 'section-1', 'section-2']);
  expect(s.slots.every((x) => x.prosePart == null && x.minimumWords == null)).toBe(true);
  expect(s.slots[1]!.readerOperation).toContain('one actual suggestion');
  const r = await generateSkeletonNarrative(f.api, p),
    blocks = assembleArticleSkeleton(s, p, r.narrative);
  expect(f.writes).toHaveLength(3);
  expect(f.reviews).toHaveLength(3);
  const i = blocks.findIndex((b) => 'sourceObjectId' in b);
  expect(blocks[i + 1]).toEqual({ type: 'paragraph', text: centralCopy });
  expect(
    blocks.filter((b) => 'sourceObjectId' in b).map(({ sourceObjectId: _id, ...b }) => b),
  ).toEqual(p.objects.map((o) => o.block));
  expect(planHash(readContentPlan(p))).toBe(before);
  expect(readNarrativeCheckpoint(r.checkpoint, p)).toEqual(r.checkpoint);
});
it('exact paid reasoning saturation retries only the unchanged verdict with thinking disabled and retains both receipt identities', async () => {
  const p = plan(),
    f = provider(paidError()),
    r = await generateSkeletonNarrative(f.api, p);
  expect(f.writes).toHaveLength(3);
  expect(f.reviews).toHaveLength(4);
  expect(f.reviews[1]!.thinkingBudget).toBe(1024);
  expect(f.reviews[2]!.thinkingBudget).toBe(0);
  expect(f.reviews[2]!.thinkingEffort).toBeUndefined();
  expect(JSON.parse(f.reviews[1]!.prompt).candidates).toEqual(
    JSON.parse(f.reviews[2]!.prompt).candidates,
  );
  expect(f.reviews[1]!.schemaHint).toEqual(f.reviews[2]!.schemaHint);
  expect(f.reviews[1]!.system).toEqual(f.reviews[2]!.system);
  expect(r.checkpoint.calls).toHaveLength(7);
  expect(r.checkpoint.calls.find((c) => c.status === 'FAILED')!.meta!.criticCompletionFailure).toBe(
    'LENGTH_TRUNCATED',
  );
  expect(
    r.checkpoint.calls.find((c) => c.meta?.completionRecovery)!.meta!.completionRecovery!.firstMeta,
  ).toEqual(paidMeta);
});
it('restart after the paid failure preserves the pending paragraph and does not rewrite accepted neighbors', async () => {
  const p = plan(),
    f = provider(paidError());
  let saved: NarrativeCheckpoint | undefined,
    interrupted = false;
  await expect(
    generateSkeletonNarrative(f.api, p, {
      onCheckpoint: async (c) => {
        saved = structuredClone(c);
        if (!interrupted && c.calls.some((x) => x.meta?.criticCompletionFailure)) {
          interrupted = true;
          throw Error('isolated checkpoint interruption');
        }
      },
    }),
  ).rejects.toThrow('isolated checkpoint interruption');
  expect(saved!.valid['section-0']).toBeDefined();
  const before = saved!.valid['section-0'];
  const r = await generateSkeletonNarrative(f.api, p, { checkpoint: saved });
  expect(f.writes).toHaveLength(3);
  expect(f.reviews).toHaveLength(4);
  expect(r.narrative['section-0']).toEqual(before);
  expect(f.reviews[2]!.thinkingBudget).toBe(0);
});
it('no timeout, unaccounted response or non-reasoning truncation enters completion recovery', () => {
  for (const error of [
    new Error('timeout'),
    new ProviderResponseError('fixture', 'network failure', 503),
    new ProviderResponseError('fixture', 'incomplete completion (finish_reason=length; x)'),
    new ProviderResponseError(
      'fixture',
      'incomplete completion (finish_reason=length; x)',
      undefined,
      undefined,
      { ...paidMeta, thinkingTokens: 0 },
    ),
    new ProviderResponseError(
      'fixture',
      'incomplete completion (finish_reason=length; x)',
      undefined,
      undefined,
      { ...paidMeta, tokenUsageSource: 'estimated' },
    ),
  ])
    expect(paidCriticTruncation(error)).toBeUndefined();
  expect(paidCriticTruncation(paidError())).toEqual(paidMeta);
});

it('the retained real paid critic incident is eligible without changing its observed usage or copy', () => {
  const before = JSON.stringify(saturation);
  const error = new ProviderResponseError('deepseek', saturation.message, undefined, undefined, {
    ...saturation.metadata,
    tokenUsageSource: 'provider',
  });
  expect(paidCriticTruncation(error)).toEqual(saturation.metadata);
  expect(saturation.metadata.outputTokens).toBe(8192);
  expect(saturation.metadata.thinkingTokens).toBe(8192);
  expect(JSON.stringify(saturation)).toBe(before);
});
