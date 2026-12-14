import { expect, it } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import incident from './fixtures/development-plain7-task-types.json';
import { readContentPlan, compilePlanSelection, type ContentPlan } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { compileArticleSkeleton } from './article-skeleton';
import { generateSkeletonNarrative } from './narrative-writer';
import { freshSourceOperationIssues } from './source-operation-adequacy';
import { narrativeTruthIssues } from './narrative-truth';
import { compileDecisionMap, decisionMapSchema, decisionMapSourceIssues } from './decision-map';
import { reviewFreshSourceUtility } from './source-utility-review';
import type { BriefVariables } from './prompts';

function fresh(
  id: string,
  output: 'plain-slot@7' | 'plain-slot@8' = 'plain-slot@8',
  configureTestSource = false,
) {
  const row = incident.cases.find((c) => c.id.endsWith(id))!;
  const old = readContentPlan(row.plan);
  const brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = output;
  // Explicit hypothetical reader-controlled configurations for writing-view tests only.
  // The exact bad retained source is separately required to fail fresh sealing.
  if (configureTestSource) {
    const b = brief.contentPackage!.centralSource!.block;
    if (id === '21' && b.type === 'table') b.columns[1] = 'Single shared wallet: total-only view';
    if (id === '13' && b.type === 'list')
      b.items[1] = 'List every costume piece with its purchase price';
  }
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
  if (!configureTestSource)
    expect(plan.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
  expect(readContentPlan(row.plan)).toEqual(old);
  return plan;
}
async function capture(plan: ContentPlan, slotId: string) {
  let request: TextGenerationRequest | undefined;
  const meta = (r: TextGenerationRequest) => ({
    provider: 'offline',
    model: 'offline',
    promptVersion: r.promptVersion,
    timestamp: 'now',
  });
  const provider = {
    name: 'offline',
    configured: true,
    generateStructured: async (r: TextGenerationRequest) => ({
      data: { issues: [null] },
      meta: meta(r),
    }),
    generateText: async (r: TextGenerationRequest) => {
      const view = JSON.parse(r.prompt);
      if (view.requestedParagraph.id === slotId) {
        request = r;
        throw Error('captured without provider');
      }
      const row = incident.cases.find((c) => c.id.endsWith('21'))!;
      return { data: row.narrative!.opening![0]!, meta: meta(r) };
    },
  } as unknown as TextGenerationProvider;
  await expect(generateSkeletonNarrative(provider, plan)).rejects.toThrow(
    'captured without provider',
  );
  return JSON.parse(request!.prompt);
}
it('the exact numbered code-heading leak is absent from all new writing views; the old request is unchanged', async () => {
  const old = await capture(fresh('24', 'plain-slot@7'), 'opening');
  expect(old.codeWrittenParagraphs[0].heading).toContain('6-Day');
  const plan = fresh('24');
  const view = await capture(plan, 'opening');
  expect(JSON.stringify(view.codeWrittenParagraphs)).not.toMatch(/\d/);
  expect(view.requestedParagraph.readerPhase).toBe('OPENING');
  expect(compileArticleSkeleton(plan).reviewContract).toMatchObject({
    writerPromptVersion: 'article-narrative-plain-slot@8',
    promptVersion: 'article-source-review@11',
    representationVersion: 'narrative-representation@10',
  });
  expect(readContentPlan(plan)).toEqual(plan);
});
it('preparation gets a single retained comparison dimension and worksheet application gets the complete field roles', async () => {
  const p = fresh('21', 'plain-slot@8', true);
  const view = await capture(p, 'section-0');
  expect(view.requestedParagraph.readerPhase).toBe('BEFORE_OBJECT');
  expect(view.canonicalSources[0].block.rows).toHaveLength(1);
  expect(p.objects[0]!.block.type === 'table' && p.objects[0]!.block.rows).toHaveLength(4);
  const w = compileArticleSkeleton(fresh('31')).slots.find((s) => s.sectionIndex === 2)!;
  expect(w.sourceFocus).toBeUndefined();
  expect(w.readerPhase).toBe('AFTER_OBJECT');
  expect(w.sourceUseContext).toBeDefined();
});
it('exact missing price and unconfigured visibility incidents fail before a paid source review without changing retained seals', async () => {
  for (const [id, expected] of [
    ['13', 'price/cost operand'],
    ['21', 'sharing configuration'],
  ] as const) {
    const plan = fresh(id, 'plain-slot@7'),
      before = JSON.stringify(plan);
    const vars = {
      topicTitle: plan.topicTitle,
      readerPromise: plan.readerPromise,
    } as BriefVariables;
    const provider = {
      generateStructured: async () => {
        throw Error('unnecessary paid review');
      },
    } as unknown as TextGenerationProvider;
    const bad = structuredClone(plan.briefSnapshot);
    bad.contentPackage!.narrativeOutput = 'plain-slot@8';
    expect((await reviewFreshSourceUtility(provider, bad, vars)).issues.join(' ')).toContain(
      expected,
    );
    expect(() => fresh(id)).toThrow(expected);
    expect(JSON.stringify(plan)).toBe(before);
    expect(
      freshSourceOperationIssues(fresh(id, 'plain-slot@7').briefSnapshot, plan.readerPromise!.kind),
    ).toEqual([]);
  }
  const p = fresh('13', 'plain-slot@7'),
    b = structuredClone(p.briefSnapshot);
  b.contentPackage!.narrativeOutput = 'plain-slot@8';
  const block = b.contentPackage!.centralSource!.block;
  if (block.type !== 'list') throw Error('list');
  block.items[1] = 'List every costume piece with its purchase price';
  expect(freshSourceOperationIssues(b, p.readerPromise!.kind)).toEqual([]);
  const c = fresh('21', 'plain-slot@7'),
    configured = structuredClone(c.briefSnapshot);
  configured.contentPackage!.narrativeOutput = 'plain-slot@8';
  const table = configured.contentPackage!.centralSource!.block;
  if (table.type !== 'table') throw Error('table');
  table.columns[1] = 'Single shared wallet: total-only view';
  expect(freshSourceOperationIssues(configured, c.readerPromise!.kind)).toEqual([]);
});
it('record, contract and numeric-list roles reject the exact human incident paragraphs while allowing scoped negative explanations', () => {
  for (const [id, slotId] of [
    ['10', 'section-0'],
    ['13', 'section-2'],
    ['21', 'section-0'],
    ['16', 'section-0'],
  ] as const) {
    const p = fresh(id, 'plain-slot@8', ['13', '21'].includes(id)),
      raw = incident.cases.find((c) => c.id.endsWith(id))!.narrative![slotId]!;
    const slot = compileArticleSkeleton(p).slots.find((s) => s.id === slotId)!;
    expect(narrativeTruthIssues(raw, p, slot).length).toBeGreaterThan(0);
  }
  const p = fresh('10');
  expect(
    narrativeTruthIssues(
      [
        'A bank statement does not confirm current rent or what your payment covers. Check the actual rental terms for that scope.',
      ],
      p,
    ),
  ).toEqual([]);
  expect(
    narrativeTruthIssues(
      [
        'You can keep the purchase list beside your spending limit without calling the list a numerical amount.',
      ],
      fresh('13', 'plain-slot@8', true),
    ),
  ).toEqual([]);
});
it('complete retained long decision criteria compile exactly under a new contract, preserving old bounds and truth checks', () => {
  const old = structuredClone(incident.completeDecision.decisionMap);
  expect(() => decisionMapSchema.parse(old)).toThrow();
  const map = decisionMapSchema.parse({ ...old, version: 'decision-map@2' });
  const source = compileDecisionMap(map);
  expect(source.rows.flat().join(' ')).toContain(old.inputs[0]);
  expect(source.rows.flat().join(' ')).toContain(old.inputs[1]);
  expect(decisionMapSourceIssues(map, source)).toEqual([]);
  const changed = structuredClone(source);
  changed.rows[0]![0] = 'Unsupported condition';
  expect(decisionMapSourceIssues(map, changed)).not.toEqual([]);
  for (const version of ['decision-map@1', 'decision-map@2'] as const) {
    const malformed = {
      version,
      inputs: ['Funds fit or promised'],
      cases: [
        { answers: [true], choice: 'Book' },
        { answers: [false], choice: 'Skip' },
      ],
    };
    expect(() => compileDecisionMap(malformed)).toThrow('positive criteria');
  }
});

it('the retained complete long decision goes through the normal brief, readiness and sealed rebuild lifecycle', async () => {
  const { generateBrief, generateContentPlan, assessPlanPromise, creativeReadiness } =
    await import('./index');
  const { project } = await import('@budgettrellis/config');
  const { designCases } = await import('./fixtures/designed-package');
  const { readerPromiseSchema } = await import('./reader-promise');
  const promise = readerPromiseSchema.parse(incident.decisionPromise);
  const data = {
    ...structuredClone(incident.completeDecision),
    decisionMap: { ...incident.completeDecision.decisionMap, version: 'decision-map@2' },
  };
  const requests: TextGenerationRequest[] = [];
  const provider = {
    name: 'offline',
    configured: true,
    generateStructured: async (r: TextGenerationRequest) => {
      requests.push(r);
      return {
        data: r.task === 'brief.source-review' ? { issue: null } : data,
        meta: {
          provider: 'offline',
          model: 'offline',
          promptVersion: r.promptVersion,
          timestamp: 'now',
        },
      };
    },
  } as unknown as TextGenerationProvider;
  const vars = {
    ...incident.decisionTopic,
    topicTitle: incident.decisionTopic.title,
    readerPromise: promise,
    requireContentPackage: true,
    authoringVersion: 'article-skeleton@3',
    categoryName: 'Household',
    internalLinks: [],
  } as BriefVariables;
  const { brief } = await generateBrief(provider, project, vars);
  const f = designCases.decision();
  const { plan } = await generateContentPlan(provider, {
    ...f.context,
    topicTitle: incident.decisionTopic.title,
    brief,
    readerPromise: promise,
  });
  expect(assessPlanPromise(plan).state).toBe('FULFILLED');
  expect(creativeReadiness(plan, 'PINTEREST_ORIENTED').state).toBe('READY');
  expect(readContentPlan(plan)).toEqual(plan);
  expect(JSON.stringify(plan.objects[0]!.block)).toContain(
    incident.completeDecision.decisionMap.inputs[1],
  );
  expect(JSON.stringify(requests[0]!.schemaHint)).toContain('decision-map@2');
  for (const mutate of [
    (p: ContentPlan) => {
      p.owner.articleId = 'different-article';
    },
    (p: ContentPlan) => {
      p.briefSnapshot.contentPackage!.decisionMap!.inputs[0] = 'Changed unsupported input';
    },
    (p: ContentPlan) => {
      p.objects[0]!.sourceSections = [0];
    },
  ]) {
    const forged = structuredClone(plan);
    mutate(forged);
    expect(() => readContentPlan(forged)).toThrow();
  }
});
