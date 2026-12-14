import { expect, it } from 'vitest';
import incident from './fixtures/development-plain32-field-restatement.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import {
  generateSkeletonNarrative,
  NarrativeRecoveryError,
  readNarrativeCheckpoint,
  type NarrativeCheckpoint,
} from './narrative-writer';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';

function fixture() {
  const old = readContentPlan(incident.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@35';
  const ctx = {
    ...old.owner,
    topicTitle: old.topicTitle,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
    brief,
  };
  const catalog = buildPlanningCatalog(ctx, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((o) => o.id) }, ctx, {
    catalogSemantics: 7,
  });
}
function provider() {
  const writes: TextGenerationRequest[] = [],
    reviews: TextGenerationRequest[] = [];
  const meta = (r: TextGenerationRequest) => ({
    provider: 'fixture',
    model: 'fixture',
    timestamp: 'now',
    promptVersion: r.promptVersion,
    estimatedCostUsd: 0.001,
  });
  const api = {
    name: 'fixture',
    configured: true,
    generateText: async (r: TextGenerationRequest) => {
      writes.push(r);
      const id = JSON.parse(r.prompt).requestedParagraph.id as keyof typeof incident.narrative;
      return { data: incident.narrative[id][0], meta: meta(r) };
    },
    generateStructured: async (r: TextGenerationRequest) => {
      reviews.push(r);
      expect(r.promptVersion).toBe('article-source-review@37');
      return {
        data: {
          issues: [
            JSON.stringify(JSON.parse(r.prompt)).includes(
              'the field still holds the name of that item',
            )
              ? {
                  kind: 'REPETITION',
                  quote: 'the field still holds the name of that item',
                  reason:
                    'This scenario repeats the item-name assignment without a distinct entry detail.',
                }
              : null,
          ],
        },
        meta: meta(r),
      };
    },
  } as TextGenerationProvider;
  return { api, writes, reviews };
}
it('removes only exact rejected prose and re-reviews the whole paragraph without fabricating paid writing', async () => {
  const plan = fixture(),
    { api, writes, reviews } = provider();
  const result = await generateSkeletonNarrative(api, plan);
  const edit = result.checkpoint.sourceEdits?.[0];
  expect(edit).toBeDefined();
  expect(edit!.removedSentence).toBe(
    'If you are noting something you plan to obtain, the field still holds the name of that item.',
  );
  expect(result.narrative['section-1']).toEqual([edit!.after]);
  expect(result.narrative['section-0']).toEqual(incident.narrative['section-0']);
  expect(writes).toHaveLength(3);
  expect(reviews).toHaveLength(4);
  expect(result.checkpoint.calls).toHaveLength(7);
  expect(result.checkpoint.calls.filter((c) => !c.kind)).toHaveLength(writes.length);
  expect(result.checkpoint.calls.filter((c) => c.kind)).toHaveLength(reviews.length);
  expect(result.checkpoint.calls.reduce((n, c) => n + c.meta!.estimatedCostUsd!, 0)).toBeCloseTo(
    0.007,
  );
  expect(reviews.some((r) => JSON.stringify(JSON.parse(r.prompt)).includes(edit!.after))).toBe(
    true,
  );
  const resumed = await generateSkeletonNarrative(api, plan, { checkpoint: result.checkpoint });
  expect(resumed.checkpoint).toEqual(result.checkpoint);
  expect(writes).toHaveLength(3);
  expect(reviews).toHaveLength(4);
  for (const mutate of [
    (c: NarrativeCheckpoint) => {
      c.sourceEdits![0]!.after += ' Your cost is $50.';
    },
    (c: NarrativeCheckpoint) => {
      c.sourceEdits![0]!.before += ' Foreign source.';
    },
    (c: NarrativeCheckpoint) => {
      c.sourceEdits![0]!.sourceReviewCallId = c.calls[0]!.id;
    },
    (c: NarrativeCheckpoint) => {
      c.sourceEdits![0]!.removedSentence = 'Other sentence.';
    },
    (c: NarrativeCheckpoint) => {
      c.sourceEdits!.push(c.sourceEdits![0]!);
    },
    (c: NarrativeCheckpoint) => {
      c.valid['section-1'] = ['Forged unreverified paragraph.'];
    },
    (c: NarrativeCheckpoint) => {
      c.planIdentity = 'stale';
    },
  ]) {
    const forged = structuredClone(result.checkpoint);
    mutate(forged);
    expect(() => readNarrativeCheckpoint(forged, plan)).toThrow();
  }
});
it('an interrupted locally edited paragraph resumes with source review, preserving actual receipts', async () => {
  const plan = fixture(),
    { api, writes, reviews } = provider();
  let saved: NarrativeCheckpoint | undefined;
  await expect(
    generateSkeletonNarrative(api, plan, {
      onCheckpoint: async (c) => {
        saved = c;
        if (c.sourceEdits?.length && c.pendingReview?.['section-1'])
          throw Error('simulated lost lease');
      },
    }),
  ).rejects.toThrow('simulated lost lease');
  expect(saved!.valid['section-0']).toEqual(incident.narrative['section-0']);
  expect(saved!.pendingReview!['section-1']).toEqual([saved!.sourceEdits![0]!.after]);
  expect(writes).toHaveLength(2);
  expect(reviews).toHaveLength(2);
  const result = await generateSkeletonNarrative(api, plan, { checkpoint: saved });
  expect(result.checkpoint.sourceEdits).toHaveLength(1);
  expect(writes).toHaveLength(3);
  expect(reviews).toHaveLength(4);
  expect(result.checkpoint.calls).toHaveLength(7);
});

it('local deletion remains bounded and does not manufacture an acceptance or extra writing receipt', async () => {
  const plan = fixture(),
    { api, writes, reviews } = provider();
  const originalWrite = api.generateText.bind(api),
    originalReview = api.generateStructured.bind(api);
  const extra = [
    'You could keep this entry in your own folder.',
    'You might place this note beside your record.',
    'You may store the note with your papers.',
    'You could file your note after recording it.',
  ];
  api.generateText = async (r) => {
    const result = await originalWrite(r);
    if (JSON.parse(r.prompt).requestedParagraph.id === 'section-1')
      result.data += ' ' + extra.join(' ');
    return result;
  };
  api.generateStructured = async <T>(r: TextGenerationRequest) => {
    const result = await originalReview<T>(r);
    const text = JSON.stringify(JSON.parse(r.prompt)),
      quote = extra.find((sentence) => text.includes(sentence));
    if (quote)
      result.data = {
        issues: [
          {
            kind: 'REPETITION',
            quote,
            reason: 'The optional storage suggestion repeats the same placement use.',
          },
        ],
      } as T;
    return result;
  };
  try {
    await generateSkeletonNarrative(api, plan);
    throw Error('Expected bounded unresolved slot');
  } catch (error) {
    expect(error).toBeInstanceOf(NarrativeRecoveryError);
    if (!(error instanceof NarrativeRecoveryError)) throw error;
    expect(error.checkpoint.sourceEdits).toHaveLength(3);
    expect(error.checkpoint.valid['section-1']).toBeUndefined();
    expect(error.checkpoint.valid['section-0']).toEqual(incident.narrative['section-0']);
    expect(error.checkpoint.attempts['section-1']).toBe(3);
    expect(error.checkpoint.calls.filter((c) => !c.kind)).toHaveLength(writes.length);
    expect(error.checkpoint.calls.filter((c) => c.kind)).toHaveLength(reviews.length);
    expect(error.checkpoint.calls.length).toBeLessThanOrEqual(64);
    expect(() => readNarrativeCheckpoint(error.checkpoint, plan)).not.toThrow();
  }
});
