import { expect, it } from 'vitest';
import { designedPackage, designCases } from './fixtures/designed-package';
import { planHash } from './plan-contract';
import { buildPlanningCatalog } from './plan-catalog';
import { compilePlanSelection } from './content-plan';
import {
  compileArticleSkeleton,
  assembleArticleSkeleton,
  narrativeBatchSchema,
  type ArticleSkeleton,
  sectionPeriodSource,
} from './article-skeleton';

function prose(s: ArticleSkeleton) {
  return Object.fromEntries(
    s.slots.map((slot) => [
      slot.id,
      [
        'Use your own household records to decide which information is still missing before acting.',
      ],
    ]),
  );
}
it('preserves complete source structure across every utility family', () => {
  for (const build of Object.values(designCases)) {
    const f = build(),
      before = planHash(f.plan),
      skeleton = compileArticleSkeleton(f.plan),
      blocks = assembleArticleSkeleton(skeleton, f.plan, prose(skeleton));
    expect(blocks.filter((b) => b.sourceObjectId)).toEqual(
      f.plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })),
    );
    expect(blocks.filter((b) => b.type === 'heading').map((b) => b.text)).toEqual(
      f.plan.briefSnapshot.outline.map((s) => s.heading),
    );
    expect(planHash(f.plan)).toBe(before);
  }
});
it('a complete twenty-member source survives independently of Pinterest capacity', () => {
  const items = Array.from({ length: 20 }, (_, i) => `Household supply category ${i + 1}`);
  const f = designedPackage(
    { title: '20 Household Supply Categories', pinterestIntent: 'CATEGORY_SET' },
    { type: 'list', ordered: false, items },
  );
  const skeleton = compileArticleSkeleton(f.plan);
  const list = assembleArticleSkeleton(skeleton, f.plan, prose(skeleton)).find(
    (b) => b.type === 'list',
  );
  expect(list?.type === 'list' && list.items).toEqual(items);
});
it('model-created tables, discriminators and extra structure keys cannot enter narrative slots', () => {
  const s = compileArticleSkeleton(designCases.checklist().plan);
  const schema = narrativeBatchSchema(s.slots);
  for (const bad of [
    { slots: [{ id: 'opening', type: 'table', rows: [['injected']] }] },
    { slots: [{ id: 'opening', paragraphs: [{ type: 'list', items: ['injected'] }] }] },
    {
      slots: [
        { id: 'opening', paragraphs: ['A useful introduction explaining the records to bring.'] },
      ],
      blocks: [],
    },
  ])
    expect(schema.safeParse(bad).success).toBe(false);
  const content = prose(s);
  content.opening = ['- Create a competing checklist with unowned source meaning.'];
  expect(() => assembleArticleSkeleton(s, designCases.checklist().plan, content)).toThrow();
});
it('missing slots and forged or cross-article skeletons fail before assembly', () => {
  const f = designCases.worksheet(),
    s = compileArticleSkeleton(f.plan);
  const missing = prose(s);
  delete missing['section-0'];
  expect(() => assembleArticleSkeleton(s, f.plan, missing)).toThrow();
  const forged = structuredClone(s);
  forged.sections[0]!.heading = 'Unplanned heading';
  expect(() => assembleArticleSkeleton(forged, f.plan, prose(s))).toThrow();
  expect(() => assembleArticleSkeleton(s, designCases.reference().plan, prose(s))).toThrow();
});

it('period binding uses exact source identity rather than conflicting explanation goals', () => {
  const f = designedPackage(
    { title: 'A 3-Day Household Records Challenge', pinterestIntent: 'CHALLENGE' },
    {
      type: 'list',
      ordered: true,
      items: ['Day 1: Gather records.', 'Day 2: Sort records.', 'Day 3: Review missing records.'],
    },
  );
  const before = planHash(f.plan);
  expect(sectionPeriodSource(f.plan, 'Day 2: Sort records')).toEqual({
    objectId: f.plan.objects[0]!.id,
    entry: 'Day 2: Sort records.',
  });
  expect(() => sectionPeriodSource(f.plan, 'Day 4: Finish')).toThrow('exactly one');
  expect(sectionPeriodSource(f.plan, 'Review your records')).toBeUndefined();
  expect(planHash(f.plan)).toBe(before);
});

it('the compiled period slot overrides a conflicting planning goal without editing the plan', () => {
  const f = designedPackage(
    { title: 'A 3-Day Household Records Challenge', pinterestIntent: 'CHALLENGE' },
    {
      type: 'list',
      ordered: true,
      items: ['Day 1: Gather records.', 'Day 2: Sort records.', 'Day 3: Review gaps.'],
    },
  );
  const context = structuredClone(f.context);
  context.brief.outline[0]!.heading = 'Day 2: Sort records';
  context.brief.contentPackage!.articleSections[0]!.explanationGoal =
    'Gather records without sorting them.';
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection(
    { objectIds: catalog.entries.map((entry) => entry.id) },
    context,
    { catalogSemantics: 7 },
  );
  const before = planHash(plan);
  const slot = compileArticleSkeleton(plan).slots[1]!;
  expect(slot.periodSource?.entry).toBe('Day 2: Sort records.');
  expect(slot.purpose).not.toContain('without sorting');
  expect(plan.briefSnapshot.contentPackage!.articleSections[0]!.explanationGoal).toBe(
    'Gather records without sorting them.',
  );
  expect(planHash(plan)).toBe(before);
});
