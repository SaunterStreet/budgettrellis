import { expect, it } from 'vitest';
import incident from './fixtures/development-plain32-field-restatement.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { compileArticleSkeleton } from './article-skeleton';
import { generateSkeletonNarrative } from './narrative-writer';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
it.each(['plain-slot@34', 'plain-slot@35'] as const)(
  'normal %s writing views remain phase-consistent without losing critic evidence',
  async (version) => {
    const old = readContentPlan(incident.plan),
      brief = structuredClone(old.briefSnapshot);
    brief.contentPackage!.narrativeOutput = version;
    const ctx = {
      ...old.owner,
      topicTitle: old.topicTitle,
      internalLinks: old.internalLinks,
      readerPromise: old.readerPromise,
      brief,
    };
    const catalog = buildPlanningCatalog(ctx, 7),
      plan = compilePlanSelection({ objectIds: catalog.entries.map((o) => o.id) }, ctx, {
        catalogSemantics: 7,
      });
    const skeleton = compileArticleSkeleton(plan),
      requests: TextGenerationRequest[] = [],
      reviews: TextGenerationRequest[] = [];
    const before = JSON.stringify(plan);
    const meta = (r: TextGenerationRequest) => ({
      provider: 'fixture',
      model: 'fixture',
      promptVersion: r.promptVersion,
      timestamp: 'now',
    });
    const api = {
      name: 'fixture',
      configured: true,
      generateText: async (r: TextGenerationRequest) => {
        requests.push(r);
        const id = JSON.parse(r.prompt).requestedParagraph.id as keyof typeof incident.narrative;
        return { data: incident.narrative[id][0], meta: meta(r) };
      },
      generateStructured: async (r: TextGenerationRequest) => {
        reviews.push(r);
        const source = JSON.parse(r.prompt).canonicalSources[0];
        expect(source.block.columns).toEqual(['Week', 'Supply', 'Cost', 'Notes']);
        return { data: { issues: [null] }, meta: meta(r) };
      },
    } as TextGenerationProvider;
    await generateSkeletonNarrative(api, plan);
    const req = JSON.parse(
        requests.find((r) => JSON.parse(r.prompt).requestedParagraph.id === 'section-1')!.prompt,
      ),
      slot = req.requestedParagraph;
    expect(req.canonicalSources[0].block.columns).toEqual(['Week', 'Supply']);
    if (version === 'plain-slot@35') {
      expect(slot.neighboringSources[0].block.columns).toEqual(['Week', 'Supply']);
      expect(slot.sourceUseContext.fieldLabels).toEqual(['Week', 'Supply']);
      expect(slot.sourceUseContext.monetaryEntries).toEqual([]);
      expect(slot.purpose).toBe(slot.readerOperation);
      for (const request of requests) {
        const current = JSON.parse(request.prompt).requestedParagraph;
        const actual = skeleton.slots.find((s) => s.id === current.id)!;
        expect(current.purpose).toBe(actual.readerOperation ?? actual.purpose);
      }
    } else {
      expect(slot.neighboringSources[0].block.columns).toEqual(['Week', 'Supply', 'Cost', 'Notes']);
      expect(slot.sourceUseContext.fieldLabels).toEqual(['Week', 'Supply', 'Cost', 'Notes']);
      expect(slot.purpose).toBe('Develop the completed personal result or context.');
    }
    expect(reviews).toHaveLength(3);
    expect(JSON.stringify(plan)).toBe(before);
    expect(readContentPlan(plan)).toEqual(plan);
    expect(readContentPlan(old)).toEqual(old);
  },
);
