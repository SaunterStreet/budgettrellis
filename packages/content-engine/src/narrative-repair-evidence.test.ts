import { expect, it } from 'vitest';
import incident from './fixtures/development-plain28-slot-repair.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { narrativeRepairEvidence } from './narrative-repair-evidence';
it('exact retained repair failures provide literal repeated spans while earlier prose stays fixed', () => {
  for (const c of incident.cases) {
    const old = readContentPlan(c.plan);
    const brief = structuredClone(old.briefSnapshot);
    brief.contentPackage!.narrativeOutput = 'plain-slot@29';
    const context = {
      ...old.owner,
      topicTitle: old.topicTitle,
      internalLinks: old.internalLinks,
      readerPromise: old.readerPromise,
      brief,
    };
    const catalog = buildPlanningCatalog(context, 7);
    const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
      catalogSemantics: 7,
    });
    const accepted = Object.fromEntries(
      Object.entries(c.accepted).filter((entry): entry is [string, string[]] => !!entry[1]),
    );
    const before = JSON.stringify({ plan, accepted });
    const evidence = narrativeRepairEvidence(plan, accepted, c.candidate, c.failure.reasons)!;
    expect(
      evidence.repeatedSentences.length +
        evidence.repeatedOpenings.length +
        evidence.quotedDefects.length,
    ).toBeGreaterThan(0);
    for (const match of evidence.repeatedSentences) {
      expect(c.candidate.some((p) => p.includes(match.candidate))).toBe(true);
      expect(
        Object.values(c.accepted)
          .flat()
          .some((p) => p.includes(match.alreadyExplained)),
      ).toBe(true);
    }
    expect(JSON.stringify({ plan, accepted })).toBe(before);
    expect(narrativeRepairEvidence(old, accepted, c.candidate)).toBeUndefined();
    const changed = structuredClone(plan);
    changed.owner.articleId = 'foreign';
    expect(() => narrativeRepairEvidence(changed, accepted, c.candidate)).toThrow();
  }
});

it('the new writer receipts verify and resume without writing or charging accepted paragraphs twice', async () => {
  const { default: incident } =
    await import('./fixtures/development-plain28-complete-source-context.json');
  const { generateSkeletonNarrative } = await import('./narrative-writer');
  const old = readContentPlan(incident.plan);
  const brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@29';
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
    brief,
  };
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  const requests: import('@budgettrellis/ai').TextGenerationRequest[] = [];
  const api = {
    name: 'fixture',
    configured: true,
    generateText: async (request: import('@budgettrellis/ai').TextGenerationRequest) => {
      requests.push(request);
      const id = JSON.parse(request.prompt).requestedParagraph
        .id as keyof typeof incident.narrative;
      return {
        data: incident.narrative[id][0],
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: request.promptVersion,
          timestamp: 'now',
        },
      };
    },
    generateStructured: async (request: import('@budgettrellis/ai').TextGenerationRequest) => {
      requests.push(request);
      return {
        data: { issues: [null] },
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: request.promptVersion,
          timestamp: 'now',
        },
      };
    },
  } as import('@budgettrellis/ai').TextGenerationProvider;
  const result = await generateSkeletonNarrative(api, plan);
  expect(result.narrative).toEqual(incident.narrative);
  expect(requests).toHaveLength(6);
  const resumed = await generateSkeletonNarrative(api, plan, { checkpoint: result.checkpoint });
  expect(resumed.narrative).toEqual(result.narrative);
  expect(resumed.checkpoint.calls).toEqual(result.checkpoint.calls);
  expect(requests).toHaveLength(6);
});
