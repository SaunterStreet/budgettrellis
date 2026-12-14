import { expect, it } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import incidents from './fixtures/development-plain18-cohesive-prose.json';
import quotas from './fixtures/development-plain17-prose-quotas.json';
import delivery from './fixtures/development-plain11-delivery.json';
import { readContentPlan, compilePlanSelection, type ContentPlan } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { readerTaskOutline } from './reader-task-outline';
import { compileArticleSkeleton, assembleArticleSkeleton } from './article-skeleton';
import { generateSkeletonNarrative, readNarrativeCheckpoint } from './narrative-writer';
import { plainSlotNarrativePrompt } from './narrative-prompt';
import { preparationProseTask } from './utility-prose-task';
import { readerCopyQualityIssues, recordingMemoryBenefitIssues } from './reader-copy-quality';
import { plainProsePartCopy } from './fixtures/plain-prose-parts';
import { planHash } from './plan-contract';
function fresh(old: ContentPlan) {
  const brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@19';
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    readerPromise: old.readerPromise,
    internalLinks: old.internalLinks,
    brief: readerTaskOutline(brief as Parameters<typeof readerTaskOutline>[0], old.readerPromise!),
  };
  const c = buildPlanningCatalog(context, 7);
  return compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
}
it.each(incidents.cases)(
  'retained $id becomes cohesive operation paragraphs with full canonical source and final article floor',
  (c) => {
    const old = readContentPlan(c.plan),
      p = fresh(old),
      s = compileArticleSkeleton(p);
    expect(s.slots.map((s) => s.id)).toEqual(['section-0', 'section-2']);
    expect(
      s.slots.every(
        (s) =>
          s.prosePart == null &&
          s.minimumWords == null &&
          s.minParagraphs === 1 &&
          s.maxParagraphs === 1,
      ),
    ).toBe(true);
    expect(s.minimumWords).toBe(300);
    expect(s.reviewContract!.promptVersion).toBe('article-source-review@21');
    expect(p.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
    expect(readContentPlan(p)).toEqual(p);
    expect(compileArticleSkeleton(old).id).toBe(c.narrativeCheckpoint.skeletonId);
    for (const index of [0, 2])
      expect(plainSlotNarrativePrompt(p, index)).toContain('A clarification question is optional');
  },
);
it('the all/every retained routine gets an occasion, never a narrower category or record subset', () => {
  const p = fresh(readContentPlan(quotas.cases.find((c) => c.id === 'ar2-holdout-14')!.plan));
  // Same general gathering class, independent of a particular topic/member.
  expect(preparationProseTask(p, 'MAIN')).toContain('all/every/only coverage');
  expect(preparationProseTask(p, 'MAIN')).toContain('do not choose a narrower');
  expect(p.briefSnapshot.contentPackage!.articleSections[0]!.explanationGoal).toContain(
    'complete coverage',
  );
});
it('exact retained memory-benefit copy fails locally; optional actual checks and negation remain permitted', () => {
  const c = incidents.cases.find((c) => c.id === 'ar2-holdout-06')!,
    p = fresh(readContentPlan(c.plan));
  const text = c.article.blocks
    .filter((b) => b.type === 'paragraph')
    .map((b) => b.text!)
    .join(' ');
  expect(recordingMemoryBenefitIssues(text, p)).not.toEqual([]);
  expect(readerCopyQualityIssues(text, p).some((s) => s.includes('memory benefit'))).toBe(true);
  expect(
    readerCopyQualityIssues(text, readContentPlan(c.plan)).some((s) =>
      s.includes('memory benefit'),
    ),
  ).toBe(false);
  for (const copy of [
    'You can keep the receipt beside your personal annotation and inspect its actual wording.',
    'A note does not help you remember every detail.',
    'Which context would you want to look up beside this entry later?',
  ])
    expect(recordingMemoryBenefitIssues(copy, p)).toEqual([]);
});
it('unowned first-person experiences fail while a literal recipient question remains permitted', () => {
  const p = fresh(readContentPlan(incidents.cases[0]!.plan));
  expect(
    readerCopyQualityIssues(
      'For my model-building hobby, I chose the past year and recorded the limit.',
      p,
    ).some((s) => s.includes('first-person')),
  ).toBe(true);
  expect(
    readerCopyQualityIssues(
      'You can ask the contributor, “Which amount did I record in my notes?”',
      p,
    ).some((s) => s.includes('first-person')),
  ).toBe(false);
});
it('paid paragraph receipts use bounded low source review and preserve accepted paragraph identities across restart', async () => {
  const p = fresh(readContentPlan(delivery.cases[0]!.plan)),
    before = planHash(p),
    writes: TextGenerationRequest[] = [],
    reviews: TextGenerationRequest[] = [];
  const meta = (r: TextGenerationRequest) => ({
    provider: 'fixture',
    model: 'fixture',
    promptVersion: r.promptVersion,
    timestamp: 'now',
  });
  const provider: TextGenerationProvider = {
    name: 'fixture',
    configured: true,
    generateText: async (r) => {
      writes.push(r);
      const id = JSON.parse(r.prompt).requestedParagraph.id;
      return {
        data: plainProsePartCopy[id + '.main'] + ' ' + plainProsePartCopy[id + '.context'],
        meta: meta(r),
      };
    },
    generateStructured: async (r) => {
      reviews.push(r);
      return { data: { issues: [null] } as never, meta: meta(r) };
    },
  };
  const result = await generateSkeletonNarrative(provider, p);
  expect(writes).toHaveLength(2);
  expect(reviews).toHaveLength(2);
  expect(writes.every((r) => r.thinkingBudget === 0)).toBe(true);
  expect(
    reviews.every(
      (r) => r.thinkingBudget === 1024 && r.thinkingEffort === 'low' && r.maxOutputTokens === 8192,
    ),
  ).toBe(true);
  const next = JSON.parse(writes[1]!.prompt);
  expect(next.acceptedParagraphs).toHaveLength(1);
  expect(next.acceptedParagraphs[0].id).toBe('section-0');
  expect(next.otherSectionTasks.map((x: { id: string }) => x.id)).toContain('section-0');
  expect(JSON.parse(reviews[1]!.prompt).acceptedParagraphs[0].copy).toEqual(
    result.narrative['section-0'],
  );
  expect(readNarrativeCheckpoint(result.checkpoint, p)).toEqual(result.checkpoint);
  expect(
    (await generateSkeletonNarrative(provider, p, { checkpoint: result.checkpoint })).narrative,
  ).toEqual(result.narrative);
  expect(writes).toHaveLength(2);
  expect(reviews).toHaveLength(2);
  expect(
    assembleArticleSkeleton(result.skeleton, p, result.narrative)
      .filter((b) => 'sourceObjectId' in b)
      .map(({ sourceObjectId: _id, ...b }) => b),
  ).toEqual(p.objects.map((o) => o.block));
  expect(planHash(readContentPlan(p))).toBe(before);
});

it('an open personal memory question is not an asserted benefit; definite and presupposing claims still fail', () => {
  const p = fresh(readContentPlan(incidents.cases[0]!.plan));
  p.briefSnapshot.contentPackage!.narrativeOutput = 'plain-slot@20';
  const question =
    "Would a brief note about the club's own reason help you recall the choice later?";
  expect(recordingMemoryBenefitIssues(question, p)).toEqual([]);
  for (const copy of [
    'A brief note helps you recall the choice later.',
    'Why does a brief note help you recall the choice later?',
    'Would you keep a note? The note helps you recall the choice later.',
    'You can write a note so you can recall the choice later.',
  ])
    expect(recordingMemoryBenefitIssues(copy, p)).not.toEqual([]);
  p.briefSnapshot.contentPackage!.narrativeOutput = 'plain-slot@19';
  expect(recordingMemoryBenefitIssues(question, p)).not.toEqual([]);
});
