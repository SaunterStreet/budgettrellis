import { expect, it } from 'vitest';
import incident from './fixtures/development-semantic-realization.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { compileSemanticClaims } from './semantic-claims';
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
  brief.contentPackage!.narrativeComposition = 'semantic-claims@1';
  brief.contentPackage!.semanticClaims = compileSemanticClaims(brief);
  const c = {
      ...old.owner,
      topicTitle: old.topicTitle,
      brief,
      readerPromise: old.readerPromise,
      internalLinks: old.internalLinks,
    },
    catalog = buildPlanningCatalog(c, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, c, {
    catalogSemantics: 7,
  });
}
function provider(rejectMain = false) {
  const requests: TextGenerationRequest[] = [];
  let rejected = false;
  const api = {
    name: 'fixture',
    configured: true,
    generateText: async () => {
      throw Error('Semantic realization must not use an unbound text response.');
    },
    generateStructured: async (r: TextGenerationRequest) => {
      requests.push(r);
      const p = JSON.parse(r.prompt);
      expect(p.authoritativeResponseSchema).toEqual(r.schemaHint);
      const meta = {
        provider: 'fixture',
        model: 'fixture',
        timestamp: 'now',
        promptVersion: r.promptVersion,
        estimatedCostUsd: 0.001,
      };
      if (r.promptVersion === 'article-semantic-realization@1')
        return {
          data: {
            paragraphs: p.requestedParagraphs.map((s: { id: keyof typeof incident.narrative }) => ({
              id: s.id,
              sentences: [
                ...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(
                  incident.narrative[s.id][0]!,
                ),
              ].map((t) => ({
                text: t.segment.trim(),
                claimIds: [p.claimGraph.claims[0].id],
                personalAction: null,
              })),
            })),
          },
          meta,
        };
      const out = structuredClone(p.reviewShape);
      if (rejectMain && !rejected) {
        const main = out.paragraphs.find((x: { id: string }) => x.id === 'section-1');
        if (main) {
          main.sentences[0].supported = false;
          main.sentences[0].reason =
            'The fixture demands a bounded re-realization of this complete sentence.';
          rejected = true;
        }
      }
      return { data: out, meta };
    },
  } as TextGenerationProvider;
  return { api, requests };
}
it('real source plan → semantic prose → every-sentence review → assembly uses two actual paid receipts; resume spends nothing', async () => {
  const p = plan(),
    before = JSON.stringify(p),
    { api, requests } = provider(),
    r = await generateSkeletonNarrative(api, p);
  expect(r.narrative).toEqual(incident.narrative);
  expect(requests).toHaveLength(2);
  expect(r.checkpoint.calls.every((c) => c.meta?.estimatedCostUsd === 0.001)).toBe(true);
  expect(r.checkpoint.calls[0]!.semanticDraft!.paragraphs).toHaveLength(3);
  expect(
    r.checkpoint.calls[1]!.semanticReview!.paragraphs.every((x) =>
      x.sentences.every((s) => s.supported),
    ),
  ).toBe(true);
  expect(readNarrativeCheckpoint(r.checkpoint, p)).toEqual(r.checkpoint);
  await generateSkeletonNarrative(api, p, { checkpoint: r.checkpoint });
  expect(requests).toHaveLength(2);
  expect(JSON.stringify(p)).toBe(before);
});
it('an unsupported sentence cannot enter accepted prose; bounded repair preserves reviewed siblings and actual receipts', async () => {
  const p = plan(),
    { api, requests } = provider(true),
    r = await generateSkeletonNarrative(api, p);
  expect(r.checkpoint.calls).toHaveLength(4);
  expect(r.checkpoint.calls[1]!.failures!['section-1']).toBeDefined();
  expect(r.checkpoint.attempts).toEqual({ 'section-0': 1, 'section-1': 2, 'section-2': 1 });
  expect(
    JSON.parse(requests[2]!.prompt).requestedParagraphs.map((x: { id: string }) => x.id),
  ).toEqual(['section-1']);
  expect(r.narrative['section-0']).toEqual(incident.narrative['section-0']);
  expect(r.narrative['section-2']).toEqual(incident.narrative['section-2']);
});
it('paid draft interrupted before coverage review resumes without re-drafting or duplicate accounting', async () => {
  const p = plan(),
    { api, requests } = provider();
  let saved: NarrativeCheckpoint | undefined;
  await expect(
    generateSkeletonNarrative(api, p, {
      onCheckpoint: async (c) => {
        saved = c;
        if (c.pendingReview && Object.keys(c.pendingReview).length) throw Error('lease expired');
      },
    }),
  ).rejects.toThrow('lease expired');
  expect(requests).toHaveLength(1);
  const r = await generateSkeletonNarrative(api, p, { checkpoint: saved });
  expect(r.narrative).toEqual(incident.narrative);
  expect(requests).toHaveLength(2);
});
it('forged coverage, sentence order, verdict, current copy and stale/cross-article evidence fail reverification', async () => {
  const p = plan(),
    { api } = provider(),
    r = await generateSkeletonNarrative(api, p);
  const mutations: ((c: NarrativeCheckpoint) => void)[] = [
    (c) => {
      c.valid['section-0'] = ['Different unreviewed current prose.'];
    },
    (c) => {
      c.calls[0]!.semanticDraft!.paragraphs[0]!.sentences[0]!.claimIds = ['a'.repeat(64)];
    },
    (c) => {
      c.calls[1]!.semanticReview!.paragraphs[0]!.sentences.pop();
    },
    (c) => {
      c.calls[1]!.semanticReview!.paragraphs[0]!.sentences[0]!.supported = false;
      c.calls[1]!.semanticReview!.paragraphs[0]!.sentences[0]!.reason =
        'Forged unsupported verdict.';
    },
    (c) => {
      c.calls[1]!.reviewedCopy!['section-0'] = 'a'.repeat(64);
    },
    (c) => {
      c.calls[0]!.slotIds.reverse();
    },
    (c) => {
      c.attempts['section-0'] = 2;
    },
    (c) => {
      c.planIdentity = 'foreign';
    },
  ];
  for (const mutate of mutations) {
    const c = structuredClone(r.checkpoint);
    mutate(c);
    expect(() => readNarrativeCheckpoint(c, p)).toThrow();
  }
});
