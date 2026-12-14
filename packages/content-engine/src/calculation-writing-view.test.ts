import { expect, it } from 'vitest';
import incident from './fixtures/development-plain24-calculation-focus.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { readerTaskOutline } from './reader-task-outline';
import { compileArticleSkeleton } from './article-skeleton';
import { calculationWritingView } from './calculation-writing-view';
import { generateSkeletonNarrative, readNarrativeCheckpoint } from './narrative-writer';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import { SOURCE_REVIEW_CALCULATION_FOCUS_PROMPT } from './source-review-prompt';
function fresh(index = 0) {
  const old = readContentPlan(incident.cases[index]!.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@26';
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
    brief: readerTaskOutline(brief as Parameters<typeof readerTaskOutline>[0], old.readerPromise!),
  };
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
  return { old, plan };
}
it('exact failed calculation sources now allocate different literal inputs and result context; all source values remain sealed', () => {
  for (let i = 0; i < incident.cases.length; i++) {
    const { old, plan } = fresh(i);
    const b = plan.objects[0]!.block;
    if (b.type !== 'example' || !b.check) throw Error('fixture');
    const views = [0, 1, 2].map((n) => calculationWritingView(plan, n));
    expect(views.map((v) => v.sourceFocus.entry)).toEqual([
      Object.keys(b.check.inputs).sort()[0],
      Object.keys(b.check.inputs).sort()[1],
      Object.keys(b.check.expect).sort()[0],
    ]);
    expect(views[0]!.block.inputFields).toHaveLength(1);
    expect(views[1]!.block.inputFields).toHaveLength(1);
    expect(views[2]!.block.inputFields).toEqual([]);
    expect(JSON.stringify(views.map((v) => v.block))).not.toContain('720');
    expect(plan.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
    expect(readContentPlan(plan)).toEqual(plan);
    expect(compileArticleSkeleton(old).id).toBe(incident.cases[i]!.narrativeCheckpoint.skeletonId);
    expect(compileArticleSkeleton(plan).slots.map((s) => s.sourceFocus?.entry)).toEqual(
      views.map((v) => v.sourceFocus.entry),
    );
  }
});
it('changed input/source and foreign ownership cannot create a writing projection', () => {
  const { plan } = fresh();
  for (const mutate of [
    (p: typeof plan) => {
      p.owner.articleId = 'foreign';
    },
    (p: typeof plan) => {
      const b = p.objects[0]!.block;
      if (b.type === 'example' && b.check) b.body = 'Changed source';
    },
  ]) {
    const forged = structuredClone(plan);
    mutate(forged);
    expect(() => calculationWritingView(forged, 1)).toThrow();
  }
  expect(() => calculationWritingView(plan, 3)).toThrow();
});
it('normal writer receives only its assigned field, reviewer retains the whole calculation, resume cannot double-charge', async () => {
  const { plan } = fresh();
  const requests: TextGenerationRequest[] = [];
  const copy = [
    'If you have already chosen an amount to save for your telescope purchase, inspect the purpose you attached to that goal in your own record. You may be saving toward only part of the purchase, so keep the scope you actually chose rather than substituting a price from another entry. If you have not named that purpose yet, you can describe what you intend the saving to cover beside your own goal before using your separate calculator.',
    'Your own timeframe concerns when you intend to have the chosen saving available. If you have a target date in your personal plan, check which occasion that date refers to before using the timeframe in your separate calculator. A date for another purchase is a different plan. You can keep the intended occasion beside the date when that context is useful, or ask yourself which occasion you actually mean. Leave your already prepared goal unchanged while you inspect this different input.',
    'After using your separate calculator, you can describe the personal purpose beside your own result. If you have recorded that result in a savings note, keep your chosen purchase scope with it so the entry identifies the plan you actually calculated. You might share the completed note with someone who is discussing that purchase with you. Ask which context they want to see alongside your result rather than guessing their needs or calculating a different result for them.',
  ];
  const meta = (r: TextGenerationRequest) => ({
    provider: 'fixture',
    model: 'fixture',
    promptVersion: r.promptVersion,
    timestamp: 'now',
  });
  const api: TextGenerationProvider = {
    name: 'fixture',
    configured: true,
    generateText: async (r) => {
      requests.push(r);
      const p = JSON.parse(r.prompt),
        i = Number(p.requestedParagraph.id.at(-1));
      expect(p.canonicalSources[0].block).toEqual(calculationWritingView(plan, i).block);
      expect(r.promptVersion).toBe('article-narrative-plain-slot@26');
      return { data: copy[i]!, meta: meta(r) };
    },
    generateStructured: async (r) => {
      requests.push(r);
      expect(r.system).toBe(SOURCE_REVIEW_CALCULATION_FOCUS_PROMPT);
      expect(JSON.parse(r.prompt).canonicalSources[0].block).toEqual(plan.objects[0]!.block);
      return { data: { issues: [null] } as never, meta: meta(r) };
    },
  };
  const out = await generateSkeletonNarrative(api, plan);
  expect(requests).toHaveLength(6);
  const resumed = await generateSkeletonNarrative(
    {
      ...api,
      generateText: async () => {
        throw Error('duplicate');
      },
      generateStructured: async () => {
        throw Error('duplicate');
      },
    },
    plan,
    { checkpoint: out.checkpoint },
  );
  expect(resumed.checkpoint.calls).toEqual(out.checkpoint.calls);
  const stale = structuredClone(out.checkpoint);
  stale.planIdentity = 'f'.repeat(64);
  expect(() => readNarrativeCheckpoint(stale, plan)).toThrow();
});

it('percent input/result labels retain their actual source-bound meaning while numeric values stay outside the writing view', async () => {
  const { default: percent } = await import('./fixtures/development-percent-writing-labels.json');
  for (const c of percent.cases) {
    const plan = readContentPlan(c.plan),
      request = plan.briefSnapshot.calculationRequests![0]!;
    expect(request.kind).toBe('percent');
    expect(request.labels).toBeDefined();
    const views = [0, 1, 2].map((i) => calculationWritingView(plan, i));
    expect(views.map((v) => v.sourceFocus.entry)).toEqual(['total', 'value', 'percent']);
    expect(views.map((v) => v.block.fieldLabel)).toEqual([
      request.labels!.total,
      request.labels!.value,
      request.labels!.percent,
    ]);
    for (const v of views) expect(JSON.stringify(v.block)).not.toMatch(/\d/);
    const wrong = structuredClone(plan);
    wrong.briefSnapshot.calculationRequests![0]!.labels!.total = 'Unrelated spending';
    expect(() => calculationWritingView(wrong, 1)).toThrow();
  }
});

it('computed contributions cannot become spending caps or availability, while ordinary questions and negation remain intact', async () => {
  const { readerCopyQualityIssues } = await import('./reader-copy-quality');
  const { plan } = fresh();
  const brief = structuredClone(plan.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@27';
  const c = {
    ...plan.owner,
    topicTitle: plan.topicTitle,
    internalLinks: plan.internalLinks,
    readerPromise: plan.readerPromise,
    brief: readerTaskOutline(brief as Parameters<typeof readerTaskOutline>[0], plan.readerPromise!),
  };
  const catalog = buildPlanningCatalog(c, 7),
    future = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, c, {
      catalogSemantics: 7,
    });
  for (const text of [
    'You might treat it as a target to beat, a ceiling to stay under, or simply a note of what you can set aside.',
    'Use the figure as what you can afford.',
  ])
    expect(readerCopyQualityIssues(text, future).some((s) => s.includes('spending ceiling'))).toBe(
      true,
    );
  for (const text of [
    'The figure is not a spending ceiling.',
    'Could you treat the figure as a ceiling?',
    'You can record the purpose of your own saving goal beside its result.',
  ])
    expect(readerCopyQualityIssues(text, future).some((s) => s.includes('spending ceiling'))).toBe(
      false,
    );
  expect(
    readerCopyQualityIssues('You might treat it as a ceiling to stay under.', plan).some((s) =>
      s.includes('spending ceiling'),
    ),
  ).toBe(false);
});
