import { expect, it } from 'vitest';
import incident from './fixtures/development-plain32-field-restatement.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import {
  generateSkeletonNarrative,
  readNarrativeCheckpoint,
  type NarrativeCheckpoint,
} from './narrative-writer';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
function plan() {
  const old = readContentPlan(incident.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@35';
  brief.contentPackage!.narrativeComposition = 'coherent-draft@1';
  const c = {
      ...old.owner,
      topicTitle: old.topicTitle,
      internalLinks: old.internalLinks,
      readerPromise: old.readerPromise,
      brief,
    },
    catalog = buildPlanningCatalog(c, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((o) => o.id) }, c, {
    catalogSemantics: 7,
  });
}
function provider(rejectMain = false) {
  const requests: TextGenerationRequest[] = [],
    meta = (r: TextGenerationRequest) => ({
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
      requests.push(r);
      expect(JSON.parse(r.prompt).requestedParagraph.id).toBe('section-1');
      return {
        data: 'For a combined supply order, you could put the actual item names together in the period’s entry.',
        meta: meta(r),
      };
    },
    generateStructured: async (r: TextGenerationRequest) => {
      requests.push(r);
      const body = JSON.parse(r.prompt);
      if (r.promptVersion === 'article-coherent-draft@1') {
        expect(body.paragraphs).toHaveLength(3);
        expect(r.system).toContain('one coherent practical article');
        return {
          data: {
            prose: body.paragraphs.map(
              (p: { id: keyof typeof incident.narrative }) => incident.narrative[p.id][0],
            ),
          },
          meta: meta(r),
        };
      }
      return {
        data: {
          issues: body.candidates.map((c: { paragraphs?: string[]; copy?: string[] }) =>
            rejectMain && JSON.stringify(c).includes('the field still holds the name of that item')
              ? {
                  kind: 'SOURCE_SCOPE',
                  quote: 'the field still holds the name of that item',
                  reason:
                    'This retained fixture requests a bounded replacement for the selected field explanation.',
                }
              : null,
          ),
        },
        meta: meta(r),
      };
    },
  } as TextGenerationProvider;
  return { api, requests };
}
it('one coherent draft retains exact plan objects, validates each paragraph and accounts for two actual paid calls', async () => {
  const p = plan(),
    before = JSON.stringify(p),
    { api, requests } = provider();
  const result = await generateSkeletonNarrative(api, p);
  expect(result.narrative).toEqual(incident.narrative);
  expect(requests).toHaveLength(2);
  expect(result.checkpoint.calls[0]!.slotIds).toEqual(['section-0', 'section-1', 'section-2']);
  expect(result.checkpoint.calls[0]!.draftProse).toEqual(
    Object.values(incident.narrative).map((v) => v[0]),
  );
  expect(result.checkpoint.attempts).toEqual({ 'section-0': 1, 'section-1': 1, 'section-2': 1 });
  expect(result.checkpoint.calls.every((c) => c.meta?.estimatedCostUsd === 0.001)).toBe(true);
  expect(JSON.stringify(p)).toBe(before);
  expect(readContentPlan(p)).toEqual(p);
  await generateSkeletonNarrative(api, p, { checkpoint: result.checkpoint });
  expect(requests).toHaveLength(2);
  for (const mutate of [
    (c: NarrativeCheckpoint) => {
      c.valid['section-0'] = ['An unreverified replacement paragraph.'];
    },
    (c: NarrativeCheckpoint) => {
      c.calls[0]!.meta!.promptVersion = 'forged-draft';
    },
    (c: NarrativeCheckpoint) => {
      c.calls[0]!.slotIds.reverse();
    },
    (c: NarrativeCheckpoint) => {
      c.calls[0]!.draftProse!.pop();
    },
    (c: NarrativeCheckpoint) => {
      c.planIdentity = 'foreign';
    },
  ]) {
    const forged = structuredClone(result.checkpoint);
    mutate(forged);
    expect(() => readNarrativeCheckpoint(forged, p)).toThrow();
  }
});
it('a rejected paragraph is repaired locally while the joint draft siblings and paid receipt stay intact', async () => {
  const p = plan(),
    { api, requests } = provider(true),
    result = await generateSkeletonNarrative(api, p);
  expect(result.narrative['section-0']).toEqual(incident.narrative['section-0']);
  expect(result.narrative['section-2']).toEqual(incident.narrative['section-2']);
  expect(result.narrative['section-1']![0]).not.toContain(
    'the field still holds the name of that item',
  );
  expect(requests.filter((r) => r.promptVersion === 'article-coherent-draft@1')).toHaveLength(1);
  expect(requests.filter((r) => r.task === 'article.from-plan')).toHaveLength(2);
  expect(result.checkpoint.calls).toHaveLength(4);
  expect(result.checkpoint.attempts).toEqual({ 'section-0': 1, 'section-1': 2, 'section-2': 1 });
});
it('joint draft interrupted before source review resumes without paying for another draft', async () => {
  const p = plan(),
    { api, requests } = provider();
  let saved: NarrativeCheckpoint | undefined;
  await expect(
    generateSkeletonNarrative(api, p, {
      onCheckpoint: async (c) => {
        saved = c;
        if (c.pendingReview && Object.keys(c.pendingReview).length) throw Error('lost lease');
      },
    }),
  ).rejects.toThrow('lost lease');
  expect(requests).toHaveLength(1);
  expect(saved!.pendingReview).toEqual(incident.narrative);
  const result = await generateSkeletonNarrative(api, p, { checkpoint: saved });
  expect(result.narrative).toEqual(incident.narrative);
  expect(requests).toHaveLength(2);
});
