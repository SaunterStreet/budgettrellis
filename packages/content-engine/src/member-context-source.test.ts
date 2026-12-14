import { expect, it } from 'vitest';
import incident from './fixtures/development-plain23-entry-context.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { assembleSourceBrief } from './source-planning';
import { assessPlanPromise } from './reader-promise';
import { compileArticleSkeleton, assembleArticleSkeleton } from './article-skeleton';
import { extractVisualArtifacts } from '../../creative-engine/src/artifact/model';
import { reviewFreshSourceUtility } from './source-utility-review';
import type { BriefVariables } from './prompts';
import { briefOutputSchema } from './contracts';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
function fixture() {
  const old = readContentPlan(incident.cases.find((c) => c.id === 'ar2-holdout-01')!.plan);
  const block = old.objects[0]!.block;
  if (block.type !== 'list') throw Error('fixture');
  const raw = {
    centralUtilityName: old.briefSnapshot.contentPackage!.centralUtilityName,
    centralSource: structuredClone(block),
    memberContext: [
      {
        member: block.items[0]!,
        detail:
          'Identify which current appliance the conversation concerns using its recorded model and serial number.',
      },
      {
        member: block.items[1]!,
        detail:
          'Describe the actual scope of the shared costs and contributions recorded for the household.',
      },
      {
        member: block.items[2]!,
        detail:
          'Bring the recorded repairs and maintenance relevant to the appliance being discussed.',
      },
    ],
  };
  const vars: BriefVariables = {
    readerPromise: old.readerPromise,
    authoringVersion: 'article-skeleton@3',
    requireContentPackage: true,
    topicTitle: old.topicTitle,
    categoryName: 'Household',
    primaryKeyword: old.topicTitle,
    secondaryKeywords: [],
    searchIntent: 'informational',
    pinterestIntent: 'PINTEREST_ORIENTED',
    internalLinks: [],
  };
  const brief = briefOutputSchema.parse(assembleSourceBrief(raw, vars));
  brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    internalLinks: [],
    readerPromise: old.readerPromise,
    brief,
  };
  return { old, raw, vars, brief, context };
}
it('supporting material uses the existing secondary source lifecycle while the complete promised object stays central', () => {
  const { old, raw, context } = fixture();
  const catalog = buildPlanningCatalog(context, 7);
  expect(catalog.entries).toHaveLength(2);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  expect(readContentPlan(plan)).toEqual(plan);
  expect(plan.objects[0]!.block).toEqual(old.objects[0]!.block);
  expect(plan.objects[1]!.sourceSections).toEqual([0]);
  expect(plan.objects[1]!.verification).toBe('SOURCE_AUTHORED');
  expect(plan.briefSnapshot.contentPackage!.articleSections.map((s) => s.role)).toEqual([
    'SECONDARY',
    'CENTRAL',
    'APPLICATION',
  ]);
  expect(assessPlanPromise(plan).objectIds).toEqual([plan.objects[0]!.id]);
  const skeleton = compileArticleSkeleton(plan);
  expect(skeleton.sections[0]!.objects.map((o) => o.id)).toContain(plan.objects[1]!.id);
  expect(skeleton.sections[1]!.objects.map((o) => o.id)).toContain(plan.objects[0]!.id);
  const article = {
    id: plan.owner.articleId,
    title: plan.topicTitle,
    content: {
      contentPlan: plan,
      blocks: assembleArticleSkeleton(
        skeleton,
        plan,
        Object.fromEntries(
          skeleton.slots.map((slot) => [
            slot.id,
            [
              slot.sectionIndex == null
                ? 'For your appliance conversation, consider the records relevant to the appliance and the costs you are discussing.'
                : slot.sectionIndex === 0
                  ? 'If you have the relevant appliance records, inspect their actual scope.'
                  : slot.sectionIndex === 1
                    ? 'Use the complete named records for your conversation.'
                    : 'You can note the context of your own completed discussion.',
            ],
          ]),
        ),
      ),
    },
  };
  const artifacts = extractVisualArtifacts(article, { sourceOperations: true });
  expect(artifacts.some((a) => a.payload.planSource?.objectIds.includes(plan.objects[0]!.id))).toBe(
    true,
  );
  const support = plan.objects[1]!.block;
  if (support.type !== 'table') throw Error('fixture');
  expect(support.rows).toEqual(raw.memberContext.map((c) => [c.member, c.detail]));
});
it('missing, renamed, reordered and foreign members cannot acquire a supporting source binding', () => {
  const { raw, vars } = fixture();
  for (const mutate of [
    (r: typeof raw) => {
      r.memberContext.pop();
    },
    (r: typeof raw) => {
      r.memberContext[0]!.member = 'Foreign source member';
    },
    (r: typeof raw) => {
      r.memberContext.reverse();
    },
  ]) {
    const changed = structuredClone(raw);
    mutate(changed);
    expect(() => assembleSourceBrief(changed, vars)).toThrow(/exact central member/);
  }
});
it('changed secondary content and cross-article seals fail; source quantities cannot be smuggled through context', () => {
  const { raw, vars, context } = fixture();
  const catalog = buildPlanningCatalog(context, 7),
    plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
      catalogSemantics: 7,
    });
  const forged = structuredClone(plan);
  const b = forged.objects[1]!.block;
  if (b.type === 'table') b.rows[0]![1] = 'Changed source statement';
  expect(() => readContentPlan(forged)).toThrow();
  const foreign = structuredClone(plan);
  foreign.owner.articleId = 'foreign';
  expect(() => readContentPlan(foreign)).toThrow();
  const quantified = structuredClone(raw);
  quantified.memberContext[0]!.detail = 'Reserve $50 for every household appliance purchase.';
  const brief = briefOutputSchema.parse(assembleSourceBrief(quantified, vars));
  brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  expect(() => buildPlanningCatalog({ ...context, brief }, 7)).toThrow(/unsupported assertion/);
});
it('bounded additional review sees all exact supporting material and cannot grant authority outside it', async () => {
  const { brief, vars } = fixture();
  const requests: TextGenerationRequest[] = [];
  const api = {
    generateStructured: async (r: TextGenerationRequest) => {
      requests.push(r);
      return {
        data: { issue: null },
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: r.promptVersion,
          timestamp: 'now',
        },
      };
    },
  } as unknown as TextGenerationProvider;
  expect((await reviewFreshSourceUtility(api, brief, vars)).issues).toEqual([]);
  expect(requests[0]!.promptVersion).toBe('source-utility-review@19');
  expect(JSON.parse(requests[0]!.prompt).source.secondarySources).toEqual(
    brief.contentPackage!.secondarySources,
  );
  expect(requests[0]!.system).toContain('Necessary standalone qualifications must remain visible');
});

it('the exact example/use shape has a code-owned opening only in the new contract', () => {
  const { context } = fixture();
  const compile = (narrativeOutput: 'plain-slot@27' | 'plain-slot@28') => {
    const brief = structuredClone(context.brief);
    brief.contentPackage!.narrativeOutput = narrativeOutput;
    delete brief.contentPackage!.narrativeComposition;
    const catalog = buildPlanningCatalog({ ...context, brief }, 7);
    return compilePlanSelection(
      { objectIds: catalog.entries.map((e) => e.id) },
      { ...context, brief },
      { catalogSemantics: 7 },
    );
  };
  const current = compile('plain-slot@28');
  expect(readContentPlan(current)).toEqual(current);
  expect(compileArticleSkeleton(current).slots.map((s) => s.id)).toEqual([
    'section-0',
    'section-1',
    'section-2',
  ]);
  expect(compileArticleSkeleton(compile('plain-slot@27')).slots.map((s) => s.id)).toEqual([
    'opening',
    'section-0',
    'section-1',
    'section-2',
  ]);
  const changed = structuredClone(current);
  changed.briefSnapshot.contentPackage!.secondarySources![0]!.block = {
    type: 'table',
    columns: ['Member', 'Foreign field'],
    rows: [['foreign', 'unbound']],
  };
  expect(() => compileArticleSkeleton(changed)).toThrow();
});

it('fresh unordered-set application uses the explained member and only its exact supporting writing row', async () => {
  const { memberContextWritingView } = await import('./member-context-writing-view');
  const { context } = fixture();
  const compile = (version: 'plain-slot@29' | 'plain-slot@30' | 'plain-slot@31') => {
    const brief = structuredClone(context.brief);
    brief.contentPackage!.narrativeOutput = version;
    delete brief.contentPackage!.narrativeComposition;
    const c = { ...context, brief },
      catalog = buildPlanningCatalog(c, 7);
    return compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, c, {
      catalogSemantics: 7,
    });
  };
  const old = compile('plain-slot@29'),
    plan = compile('plain-slot@30');
  const currentSlots = compileArticleSkeleton(compile('plain-slot@31')).slots;
  expect(currentSlots.find((s) => s.sectionIndex === 2)!.sourceFocus).toEqual(
    currentSlots.find((s) => s.sectionIndex === 1)!.sourceFocus,
  );
  const slots = compileArticleSkeleton(plan).slots;
  expect(slots.find((s) => s.sectionIndex === 2)!.sourceFocus).toEqual(
    slots.find((s) => s.sectionIndex === 1)!.sourceFocus,
  );
  expect(
    compileArticleSkeleton(old).slots.find((s) => s.sectionIndex === 2)!.sourceFocus,
  ).not.toEqual(compileArticleSkeleton(old).slots.find((s) => s.sectionIndex === 1)!.sourceFocus);
  const before = JSON.stringify(plan),
    view = memberContextWritingView(plan, 2)!;
  expect(view.block.rows).toHaveLength(1);
  expect(view.block.rows[0]![0]).toBe(slots.find((s) => s.sectionIndex === 1)!.sourceFocus!.entry);
  expect(plan.objects[1]!.block.type === 'table' && plan.objects[1]!.block.rows).toHaveLength(3);
  expect(JSON.stringify(plan)).toBe(before);
  expect(memberContextWritingView(old, 2)).toBeUndefined();
  const forged = structuredClone(plan);
  forged.owner.articleId = 'foreign';
  expect(() => memberContextWritingView(forged, 2)).toThrow();
});
