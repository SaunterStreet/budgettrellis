import { expect, it } from 'vitest';
import incidents from './fixtures/development-plain21-operation-focus.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { readerTaskOutline } from './reader-task-outline';
import { compileArticleSkeleton } from './article-skeleton';
import { focusedWritingSource } from './narrative-writer';
import { decisionProseBoundaryIssues } from './decision-prose-boundary';
import { sourceStartsWithPreparation } from './utility-prose-task';
import { planHash } from './plan-contract';

function fresh(id: string) {
  const old = readContentPlan(incidents.find((x) => x.id === id)!.plan);
  const brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@23';
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
    brief: readerTaskOutline(brief as Parameters<typeof readerTaskOutline>[0], old.readerPromise!),
  };
  const catalog = buildPlanningCatalog(context, 7);
  return {
    old,
    plan: compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
      catalogSemantics: 7,
    }),
  };
}

it('the exact machine-clean decision incident cannot retell branch logic in fresh prose', () => {
  const { old, plan } = fresh('ar2-holdout-16');
  const incident = incidents.find((x) => x.id === 'ar2-holdout-16')!;
  const paragraphs = incident.article.blocks
    .filter((b) => b.type === 'paragraph')
    .map((b) => b.text!);
  expect(paragraphs.filter((text) => decisionProseBoundaryIssues(text, plan).length)).toHaveLength(
    2,
  );
  expect(paragraphs.flatMap((text) => decisionProseBoundaryIssues(text, old))).toEqual([]);
  for (const copy of [
    'If you have a lender’s message, check which trip its confirmation covers.',
    'Keep your confirmed input context beside your own recorded choice.',
  ])
    expect(decisionProseBoundaryIssues(copy, plan)).toEqual([]);
  expect(plan.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
  expect(readContentPlan(plan)).toEqual(plan);
});

it.each(['ar2-holdout-24', 'ar2-holdout-25'])(
  'tracker %s separates monetary preparation, item explanation and completed context',
  (id) => {
    const { old, plan } = fresh(id),
      before = planHash(plan),
      skeleton = compileArticleSkeleton(plan);
    const prep = skeleton.slots.find((s) => s.sectionIndex === 0)!,
      explanation = skeleton.slots.find((s) => s.sectionIndex === 1)!,
      application = skeleton.slots.find((s) => s.sectionIndex === 2)!;
    expect(prep.sourceFocus!.entry).toBe('Cost');
    expect(explanation.sourceFocus!.entry).not.toBe('Cost');
    expect(explanation.sourceFocus!.entry).not.toBe('Notes');
    expect(application.sourceFocus!.entry).toBe('Notes');
    const object = plan.objects[0]!,
      view = focusedWritingSource(object, explanation, 'TRACKER', true, true);
    expect(view.block).toMatchObject({
      columns: [
        object.block.type === 'table' ? object.block.columns[0] : '',
        explanation.sourceFocus!.entry,
      ],
    });
    expect(JSON.stringify(view.block)).not.toContain('Notes');
    expect(focusedWritingSource(object, explanation, 'TRACKER', true).block).toEqual(object.block);
    expect(plan.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
    expect(planHash(readContentPlan(plan))).toBe(before);
    expect(compileArticleSkeleton(old).id).toBe(
      incidents.find((x) => x.id === id)!.narrativeCheckpoint.skeletonId,
    );
  },
);

it('later-period preparation is left in its canonical period without changing historical first-action detection', () => {
  const blocks = [
    {
      type: 'list' as const,
      ordered: true,
      items: [
        'Day 1: List every hobby expense.',
        'Day 2: Gather the records for every listed expense.',
      ],
    },
  ];
  expect(sourceStartsWithPreparation('CHALLENGE', blocks, true)).toBe(false);
  expect(sourceStartsWithPreparation('CHALLENGE', blocks, true, true)).toBe(true);
  expect(sourceStartsWithPreparation('STEP_PROCESS', blocks, true, true)).toBe(false);
});
