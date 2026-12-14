import { expect, it } from 'vitest';
import incidents from './fixtures/development-plain21-operation-focus.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { readerTaskOutline } from './reader-task-outline';
import { buildPlanningCatalog } from './plan-catalog';
import { compileArticleSkeleton } from './article-skeleton';
import { generateSkeletonNarrative, readNarrativeCheckpoint } from './narrative-writer';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import { decisionCriterionWritingView } from './decision-criterion-writing-view';
import { planHash } from './plan-contract';

it('real failed branch prose receives one exact sealed input instead of a competing routing table', () => {
  const plan = readContentPlan(incidents.find((x) => x.id === 'ar2-holdout-16')!.plan),
    before = planHash(plan);
  const views = [0, 1, 2].map((index) => decisionCriterionWritingView(plan, index));
  expect(views.map((v) => v.block.decisionCriterion)).toEqual(
    plan.briefSnapshot.contentPackage!.decisionMap!.inputs,
  );
  expect(views.every((v) => v.objectId === plan.objects[0]!.id)).toBe(true);
  for (const view of views) {
    expect(Object.keys(view.block)).toEqual(['decisionCriterion']);
    expect(JSON.stringify(view.block)).not.toMatch(/Borrow|Buy|Wait|: Yes|: No|AND|OR/);
  }
  expect(planHash(readContentPlan(plan))).toBe(before);
});

it('a changed source, forged criterion or foreign binding cannot produce a writing view', () => {
  const plan = readContentPlan(incidents.find((x) => x.id === 'ar2-holdout-16')!.plan);
  for (const change of [
    (p: typeof plan) => {
      p.owner.articleId = 'foreign-article';
    },
    (p: typeof plan) => {
      p.briefSnapshot.contentPackage!.decisionMap!.inputs[0] = 'Invented criterion';
    },
    (p: typeof plan) => {
      if (p.objects[0]!.block.type === 'table') p.objects[0]!.block.rows[0]![1] = 'Buy';
    },
  ]) {
    const forged = structuredClone(plan);
    change(forged);
    expect(() => decisionCriterionWritingView(forged, 1)).toThrow();
  }
  expect(() => decisionCriterionWritingView(plan, 3)).toThrow();
});

it('the normal slot writer receives each exact criterion while reviewers retain every branch and resumed receipts are reused', async () => {
  const old = readContentPlan(incidents.find((x) => x.id === 'ar2-holdout-16')!.plan);
  const raw = structuredClone(old.briefSnapshot);
  raw.contentPackage!.narrativeOutput = 'plain-slot@24';
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
    brief: readerTaskOutline(raw as Parameters<typeof readerTaskOutline>[0], old.readerPromise!),
  };
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  const writes: TextGenerationRequest[] = [],
    reviews: TextGenerationRequest[] = [];
  const copy = [
    'If you have a message from a person offering equipment, inspect which gear and trip that message covers. A description for a different trip may need clarification before you use it as your own confirmed information. You can ask the person which dates their offer concerns and keep their actual wording beside your trip details.',
    'The spending-funds criterion concerns this gear. If you keep a personal budget entry, check which purchase and purpose its wording describes. You may have an entry for a different item, so inspect its actual scope rather than substituting a figure from that entry. A question about the intended purchase can clarify the information you are checking.',
    'If you have already confirmed your trip timing, your own note can describe which trip that confirmation belongs to. You might keep the date and place beside the confirmation when they are relevant to your completed information. If someone else uses your note, a question about which trip it describes can clarify that context without assigning an outcome.',
  ];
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
      const id = (r.variables!.slots as { id: string }[])[0]!.id;
      return { data: copy[Number(id.at(-1))]!, meta: meta(r) };
    },
    generateStructured: async (r) => {
      reviews.push(r);
      return { data: { issues: [null] } as never, meta: meta(r) };
    },
  };
  const result = await generateSkeletonNarrative(provider, plan);
  expect(writes).toHaveLength(3);
  expect(reviews).toHaveLength(3);
  for (const [index, request] of writes.entries()) {
    const payload = JSON.parse(request.prompt);
    expect(payload.canonicalSources[0].block).toEqual({
      decisionCriterion: old.briefSnapshot.contentPackage!.decisionMap!.inputs[index],
    });
    expect(payload.requestedParagraph.sourceFocus.entry).toBe(
      payload.canonicalSources[0].block.decisionCriterion,
    );
    expect(request.promptVersion).toBe('article-narrative-plain-slot@24');
  }
  for (const request of reviews)
    expect(JSON.parse(request.prompt).canonicalSources[0].block).toEqual(plan.objects[0]!.block);
  expect(readNarrativeCheckpoint(result.checkpoint, plan)).toEqual(result.checkpoint);
  await generateSkeletonNarrative(provider, plan, { checkpoint: result.checkpoint });
  expect(writes).toHaveLength(3);
  expect(reviews).toHaveLength(3);
  expect(() => readNarrativeCheckpoint(result.checkpoint, old)).toThrow(/stale/);
  expect(compileArticleSkeleton(old).id).toBe(
    incidents.find((x) => x.id === 'ar2-holdout-16')!.narrativeCheckpoint.skeletonId,
  );
  expect(plan.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
});

it('the exact two-input incident assigns the other criterion to central explanation without changing older sealed projection', async () => {
  const { default: two } = await import('./fixtures/development-plain25-two-criteria.json');
  const old = readContentPlan(two.plan),
    raw = structuredClone(old.briefSnapshot);
  raw.contentPackage!.narrativeOutput = 'plain-slot@27';
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
    brief: readerTaskOutline(raw as Parameters<typeof readerTaskOutline>[0], old.readerPromise!),
  };
  const catalog = buildPlanningCatalog(context, 7),
    plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
      catalogSemantics: 7,
    });
  const inputs = old.briefSnapshot.contentPackage!.decisionMap!.inputs;
  expect(inputs).toHaveLength(2);
  expect(decisionCriterionWritingView(old, 0).sourceFocus.entry).toBe(inputs[0]);
  expect(decisionCriterionWritingView(old, 1).sourceFocus.entry).toBe(inputs[0]);
  expect(decisionCriterionWritingView(plan, 0).sourceFocus.entry).toBe(inputs[0]);
  expect(decisionCriterionWritingView(plan, 1).sourceFocus.entry).toBe(inputs[1]);
  expect(plan.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
  expect(readContentPlan(plan)).toEqual(plan);
});
