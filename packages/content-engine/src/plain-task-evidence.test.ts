import { expect, it } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import incident from './fixtures/development-length-recovery.json';
import { designCases } from './fixtures/designed-package';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { generateSkeletonNarrative, readNarrativeCheckpoint } from './narrative-writer';
import { compileArticleSkeleton, assembleArticleSkeleton } from './article-skeleton';
import { blocksToPlainText } from './blocks';
import { reviewFreshSourceUtility } from './source-utility-review';
import type { BriefVariables } from './prompts';
import { narrativeTruthIssues, openingPurposeIssues } from './narrative-truth';

function recompile(raw: unknown) {
  const old = readContentPlan(raw),
    before = JSON.stringify(old);
  const brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@7';
  brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    brief,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
  };
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  expect(plan.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
  expect(JSON.stringify(readContentPlan(raw))).toBe(before);
  return plan;
}
function p(fn: (r: TextGenerationRequest) => unknown): TextGenerationProvider {
  const result = (r: TextGenerationRequest) => ({
    data: fn(r),
    meta: {
      provider: 'offline',
      model: 'offline',
      promptVersion: r.promptVersion,
      timestamp: 'now',
    },
  });
  return {
    name: 'offline',
    configured: true,
    generateText: async (r) => result(r) as never,
    generateStructured: async (r) => result(r) as never,
  };
}

it('repairs the exact returned underlength incident with a code-calculated replacement budget and unchanged source/neighbors', async () => {
  const plan = recompile(incident.plan),
    writes: TextGenerationRequest[] = [],
    reviews: TextGenerationRequest[] = [];
  const n = incident.narrative as Record<string, string[]>;
  const result = await generateSkeletonNarrative(
    p((r) => {
      if (r.task === 'article.source-review') {
        reviews.push(r);
        return { issues: [null] };
      }
      writes.push(r);
      const slot = JSON.parse(r.prompt).requestedParagraph;
      const original = n[slot.id]![0]!;
      return slot.minimumReplacementWords
        ? original +
            ' If you want to revisit that classification, you can keep a dated explanation beside the particular expense and identify the question you want to discuss. Share that entry and its context together with the person reviewing your fundraiser record, rather than replacing the category names.'
        : original;
    }),
    plan,
  );
  expect(writes).toHaveLength(4);
  const repair = JSON.parse(writes.at(-1)!.prompt).requestedParagraph;
  expect(repair.minimumReplacementWords).toBeGreaterThan(repair.previousWords);
  expect(repair.targetWords).toBe(repair.minimumReplacementWords + 10);
  expect(result.narrative.opening).toEqual(n.opening);
  expect(result.narrative['section-0']).toEqual(n['section-0']);
  expect(
    blocksToPlainText(assembleArticleSkeleton(result.skeleton, plan, result.narrative))
      .split(/\s+/)
      .filter(Boolean).length,
  ).toBeGreaterThanOrEqual(300);
  const before = JSON.stringify(plan);
  const view = JSON.parse(writes[1]!.prompt);
  expect(view.canonicalSources[0].block.items).toHaveLength(1);
  expect(JSON.parse(reviews[1]!.prompt).canonicalSources[0].block.items).toHaveLength(7);
  expect(JSON.parse(reviews[0]!.prompt).candidates[0].sourceUseContext).toEqual(
    result.skeleton.slots[0]!.sourceUseContext,
  );
  expect(JSON.stringify(plan)).toBe(before);
  expect(readNarrativeCheckpoint(result.checkpoint, plan)).toEqual(result.checkpoint);
  await generateSkeletonNarrative(
    p(() => {
      throw Error('duplicate paid call');
    }),
    plan,
    { checkpoint: result.checkpoint },
  );
});

it('reference preparation has no forced first term and the old skeleton retains its exact focus contract', () => {
  const f = designCases.reference();
  f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  f.context.brief.contentPackage!.narrativeOutput = 'plain-slot@6';
  const c = buildPlanningCatalog(f.context, 7);
  const old = compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
  expect(compileArticleSkeleton(old).slots[1]!.sourceFocus).toBeDefined();
  const fresh = recompile(old);
  expect(compileArticleSkeleton(fresh).slots.every((slot) => !slot.sourceFocus)).toBe(true);
  expect(() =>
    readNarrativeCheckpoint({ skeletonId: 'forged', planIdentity: 'forged' }, fresh),
  ).toThrow();
});

it('calculation review sees the checked registry output without requiring the provider to author arithmetic', async () => {
  const f = designCases.calculation();
  const reviewBrief = structuredClone(f.context.brief);
  reviewBrief.contentPackage!.narrativeOutput = 'plain-slot@7';
  reviewBrief.contentPackage!.authoringVersion = 'article-skeleton@3';
  let request: TextGenerationRequest | undefined;
  const result = await reviewFreshSourceUtility(
    p((r) => {
      request = r;
      return { issue: null };
    }),
    reviewBrief,
    { readerPromise: f.promise, topicTitle: f.context.topicTitle } as BriefVariables,
  );
  expect(result.issues).toEqual([]);
  const checked = JSON.parse(request!.prompt).source.checkedCalculations[0];
  expect(checked.check.inputs).toEqual({ goalDollars: 480, months: 6 });
  expect(checked.check.expect).toEqual({ monthlyDollars: 80 });
  expect(request!.promptVersion).toBe('source-utility-review@5');
  expect(request!.system).toContain('existing code formula registry');
  const old = recompile(f.plan);
  expect(old.objects[0]!.block).toEqual(f.plan.objects[0]!.block);
});

it('generic opening instructions and unsupported behavioral/recall/time claims fail while personal reflection stays available', () => {
  const plan = recompile(incident.plan);
  expect(
    openingPurposeIssues('Work through each period and carry out its action in order.', plan),
  ).not.toEqual([]);
  expect(
    openingPurposeIssues(
      'When you are preparing a school fundraiser, you can organize the costs you plan to discuss.',
      plan,
    ),
  ).toEqual([]);
  for (const copy of [
    'The usual instinct is to defend your choices.',
    'A half-finished note tells you more later than a tidy entry.',
    'Filling it in takes only a moment.',
  ])
    expect(narrativeTruthIssues([copy], plan)).not.toEqual([]);
  expect(
    narrativeTruthIssues(['You can take a moment to reflect on the note you want to share.'], plan),
  ).toEqual([]);
});
