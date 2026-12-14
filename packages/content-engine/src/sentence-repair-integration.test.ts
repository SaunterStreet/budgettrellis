import { expect, it } from 'vitest';
import incident from './fixtures/development-plain32-field-restatement.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { generateSkeletonNarrative } from './narrative-writer';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';

it('sentence repair preserves raw paid response, rechecks the full paragraph, and resumes without duplicating accepted calls', async () => {
  const old = readContentPlan(incident.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@34';
  const ctx = {
      ...old.owner,
      topicTitle: old.topicTitle,
      internalLinks: old.internalLinks,
      readerPromise: old.readerPromise,
      brief,
    },
    catalog = buildPlanningCatalog(ctx, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((o) => o.id) }, ctx, {
    catalogSemantics: 7,
  });
  const writes: TextGenerationRequest[] = [],
    reviews: string[] = [],
    replacement =
      'For a combined supply order, you could put the actual item names together in the period’s entry.';
  const meta = (r: TextGenerationRequest) => ({
    provider: 'fixture',
    model: 'fixture',
    timestamp: 'now',
    promptVersion: r.promptVersion,
    inputTokens: 100,
    outputTokens: 40,
    estimatedCostUsd: 0.001,
  });
  const api = {
    name: 'fixture',
    configured: true,
    generateText: async (r: TextGenerationRequest) => {
      writes.push(r);
      const data = JSON.parse(r.prompt),
        id = data.requestedParagraph.id as keyof typeof incident.narrative;
      if (data.requestedRepair) {
        expect(r.variables?.responseContract).toBe('plain-sentence-repair@1');
        expect(data.requestedRepair.sentence).toBe(
          'If you are noting something you plan to obtain, the field still holds the name of that item.',
        );
        return { data: replacement, meta: meta(r) };
      }
      return { data: incident.narrative[id][0], meta: meta(r) };
    },
    generateStructured: async (r: TextGenerationRequest) => {
      const text = JSON.stringify(JSON.parse(r.prompt));
      reviews.push(text);
      expect(r.promptVersion).toBe('article-source-review@36');
      return {
        data: {
          issues: [
            text.includes('the field still holds the name of that item')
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
  const result = await generateSkeletonNarrative(api, plan),
    repairRequest = writes.find((r) => JSON.parse(r.prompt).requestedRepair)!;
  expect(repairRequest).toBeDefined();
  const repair = JSON.parse(repairRequest.prompt).requestedRepair;
  expect(result.narrative['section-1']).toEqual([repair.before + replacement + repair.after]);
  expect(result.narrative['section-0']).toEqual(incident.narrative['section-0']);
  expect(result.checkpoint.calls.some((c) => c.rawText === replacement)).toBe(true);
  expect(result.checkpoint.calls).toHaveLength(8);
  expect(
    reviews.some(
      (text) =>
        text.includes(repair.before) &&
        text.includes(replacement) &&
        text.includes(repair.after.trim()),
    ),
  ).toBe(true);
  const resumed = await generateSkeletonNarrative(api, plan, { checkpoint: result.checkpoint });
  expect(resumed.narrative).toEqual(result.narrative);
  expect(resumed.checkpoint.calls).toEqual(result.checkpoint.calls);
  expect(writes).toHaveLength(4);
  const forged = structuredClone(result.checkpoint);
  forged.valid['section-1'] = ['Changed unreverified article text.'];
  await expect(generateSkeletonNarrative(api, plan, { checkpoint: forged })).rejects.toThrow();
  expect(readContentPlan(old)).toEqual(old);
});

it('an unowned quantitative sentence cannot bypass full-paragraph QA through partial repair', async () => {
  const { NarrativeRecoveryError } = await import('./narrative-writer');
  const old = readContentPlan(incident.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@34';
  const ctx = {
      ...old.owner,
      topicTitle: old.topicTitle,
      internalLinks: old.internalLinks,
      readerPromise: old.readerPromise,
      brief,
    },
    catalog = buildPlanningCatalog(ctx, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((o) => o.id) }, ctx, {
    catalogSemantics: 7,
  });
  let partialReached = false,
    writes = 0;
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
      writes++;
      const data = JSON.parse(r.prompt),
        id = data.requestedParagraph.id as keyof typeof incident.narrative;
      if (data.requestedRepair) {
        partialReached = true;
        return { data: 'Your supply entry has a cost of $50.', meta: meta(r) };
      }
      const prose = incident.narrative[id][0];
      return {
        data:
          partialReached && id === 'section-1'
            ? prose + ' Your supply entry has a cost of $50.'
            : prose,
        meta: meta(r),
      };
    },
    generateStructured: async (r: TextGenerationRequest) => ({
      data: {
        issues: [
          JSON.stringify(JSON.parse(r.prompt)).includes(
            'the field still holds the name of that item',
          )
            ? {
                kind: 'REPETITION',
                quote: 'the field still holds the name of that item',
                reason: 'The hypothetical setting repeats the same field assignment.',
              }
            : null,
        ],
      },
      meta: meta(r),
    }),
  } as TextGenerationProvider;
  try {
    await generateSkeletonNarrative(api, plan);
    throw Error('Expected quantitative rejection');
  } catch (error) {
    expect(error).toBeInstanceOf(NarrativeRecoveryError);
    if (!(error instanceof NarrativeRecoveryError)) throw error;
    expect(partialReached).toBe(true);
    expect(error.checkpoint.valid['section-1']).toBeUndefined();
    expect(error.checkpoint.valid['section-0']).toEqual(incident.narrative['section-0']);
    expect(error.checkpoint.attempts['section-1']).toBe(3);
    expect(
      error.checkpoint.calls.some((c) => c.rawText === 'Your supply entry has a cost of $50.'),
    ).toBe(true);
    expect(error.checkpoint.calls.filter((c) => !c.kind)).toHaveLength(writes);
    expect(error.checkpoint.calls.every((c) => c.meta?.estimatedCostUsd === 0.001)).toBe(true);
  }
});
