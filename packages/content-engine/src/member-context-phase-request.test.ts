import { expect, it } from 'vitest';
import incident from './fixtures/development-plain30-phase-context.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { generateSkeletonNarrative } from './narrative-writer';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
it('actual preparation/explanation requests cannot receive the application-only instruction', async () => {
  const old = readContentPlan(incident.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@31';
  const c = {
      ...old.owner,
      topicTitle: old.topicTitle,
      internalLinks: old.internalLinks,
      readerPromise: old.readerPromise,
      brief,
    },
    catalog = buildPlanningCatalog(c, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, c, {
    catalogSemantics: 7,
  });
  const requests: TextGenerationRequest[] = [];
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
      if (id === 'section-2') {
        expect(r.system).toContain('APPLICATION FOCUS:');
        throw Error('CAPTURED_APPLICATION_REQUEST');
      }
      expect(r.system).not.toContain('APPLICATION FOCUS:');
      const secondary = JSON.parse(r.prompt).canonicalSources.find(
        (o: { block: { type: string } }) => o.block.type === 'table',
      );
      expect(secondary.block.rows).toHaveLength(1);
      return { data: incident.narrative[id][0], meta: meta(r) };
    },
    generateStructured: async (r: TextGenerationRequest) => {
      const full = JSON.parse(r.prompt).canonicalSources.find(
        (o: { block: { type: string } }) => o.block.type === 'table',
      );
      expect(full.block.rows).toHaveLength(6);
      return { data: { issues: [null] }, meta: meta(r) };
    },
  } as TextGenerationProvider;
  await expect(generateSkeletonNarrative(api, plan)).rejects.toThrow(
    'CAPTURED_APPLICATION_REQUEST',
  );
  expect(requests.map((r) => JSON.parse(r.prompt).requestedParagraph.id)).toEqual([
    'section-0',
    'section-1',
    'section-2',
  ]);
  expect(requests.every((r) => r.promptVersion === 'article-narrative-plain-slot@31')).toBe(true);
});
