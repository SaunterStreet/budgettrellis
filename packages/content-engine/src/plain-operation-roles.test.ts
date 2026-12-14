import { expect, it } from 'vitest';
import incidents from './fixtures/development-plain8-operation-roles.json';
import { designCases } from './fixtures/designed-package';
import { readContentPlan, compilePlanSelection, type ContentPlan } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { readerTaskOutline } from './reader-task-outline';
import { compileArticleSkeleton } from './article-skeleton';
import { narrativeTruthIssues } from './narrative-truth';
import { packageOperationIssues, packageContractIssues } from './content-package';
import { freshSourceOperationIssues } from './source-operation-adequacy';
import { sourceUseContext } from './narrative-use-context';
import { editorialTaskDesignIssues } from './editorial-task-design';

function retained(id: string) {
  return incidents.cases.find((c) => c.id === id || c.id.endsWith('-' + id))!;
}
function fresh(raw: unknown, useTaskHeadings = true): ContentPlan {
  const old = readContentPlan(raw),
    before = JSON.stringify(old),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@9';
  brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  const normalized = useTaskHeadings
    ? readerTaskOutline({ ...brief, claims: brief.claims ?? [] }, old.readerPromise!)
    : brief;
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    brief: normalized,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
  };
  const c = buildPlanningCatalog(context, 7),
    plan = compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, context, {
      catalogSemantics: 7,
    });
  expect(plan.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
  expect(readContentPlan(raw)).toEqual(old);
  expect(JSON.stringify(readContentPlan(raw))).toBe(before);
  return plan;
}
function slot(plan: ContentPlan, id: string) {
  return compileArticleSkeleton(plan).slots.find((s) => s.id === id)!;
}
it('new tasks use completed-result headings while retained version eight keeps its exact older outline and seal', () => {
  const raw = retained('16').plan,
    old = readContentPlan(raw),
    plan = fresh(raw);
  expect(old.briefSnapshot.outline[2]!.heading).toBe('Record your choice and unresolved inputs');
  expect(plan.briefSnapshot.outline[2]!.heading).toBe('Keep your confirmed input context');
  expect(compileArticleSkeleton(plan).reviewContract).toMatchObject({
    promptVersion: 'article-source-review@12',
    representationVersion: 'narrative-representation@11',
  });
  expect(readContentPlan(raw)).toEqual(old);
});
it('exact inactive-unknown prose cannot author another decision rule; describing actual used input context stays allowed', () => {
  const c = retained('16'),
    p = fresh(c.plan);
  expect(
    narrativeTruthIssues(c.narrative!['section-2']!, p, slot(p, 'section-2')).join(' '),
  ).toContain('Code owns unknown-input');
  expect(
    narrativeTruthIssues(
      [
        'Once you have a recorded choice, you can note which input context you actually used and the date you checked it.',
      ],
      p,
      slot(p, 'section-2'),
    ),
  ).toEqual([]);
});
it('personal count questions and record lookups are distinct from empirical assertions, without rewriting the paid paragraph', () => {
  const p = fresh(designCases.comparison().plan),
    c = retained('21').rejected!['section-2']![0]!;
  const before = c;
  expect(packageOperationIssues(c, p)).toEqual([]);
  expect(c).toBe(before);
  const legacy = readContentPlan(retained('21').plan);
  expect(packageOperationIssues(c, legacy).join(' ')).toContain('population claim');
  const picnic = fresh(retained('27').plan),
    copy = retained('27').rejected!['section-0']!;
  expect(narrativeTruthIssues(copy, picnic, slot(picnic, 'section-0'))).toEqual([]);
  for (const copy of [
    'Most people do not keep their receipts.',
    'Many people would need to update entries.',
    'Check how many people are involved; most people forget receipts.',
  ])
    expect(packageOperationIssues(copy, p)).not.toEqual([]);
  for (const copy of [
    'Families typically spend on gifts.',
    'You typically spend more than your family expects.',
    'Costs rarely match the plan.',
  ])
    expect(narrativeTruthIssues([copy], picnic)).not.toEqual([]);
});
it('blank record and field roles cannot become a cost allocation or a payer amount', () => {
  const p = fresh(retained('30').plan);
  expect(
    narrativeTruthIssues(retained('30').narrative!.opening!, p, slot(p, 'opening')).join(' '),
  ).toContain('cost-division');
  const handoff = fresh(retained('31').plan),
    context = sourceUseContext(handoff);
  if (!('fieldRoles' in context)) throw Error('New role context missing');
  expect(context.fieldRoles!.find((f) => f.label === 'Payer')!.role).toBe('PERSON_OR_ROLE');
  expect(context.fieldRoles!.find((f) => f.label === 'Expected cost')!.role).toBe('MONEY_ENTRY');
  expect(
    narrativeTruthIssues(['Record the payer figure beside the expected cost.'], handoff),
  ).not.toEqual([]);
  expect(
    narrativeTruthIssues(
      ['Record the named payer beside the expected cost and clarify what the amount covers.'],
      handoff,
    ),
  ).toEqual([]);
});
it('after-action context cannot perform the exact same source action again or promise automatic recall', () => {
  const check = fresh(retained('09').plan);
  expect(
    narrativeTruthIssues(
      retained('09').narrative!['section-2']!,
      check,
      slot(check, 'section-2'),
    ).join(' '),
  ).toContain('same action again');
  const tracker = fresh(retained('24').plan);
  expect(
    narrativeTruthIssues(
      retained('24').narrative!['section-2']!,
      tracker,
      slot(tracker, 'section-2'),
    ).join(' '),
  ).toContain('recall');
  const pottery = fresh(retained('25').plan);
  expect(
    narrativeTruthIssues(
      retained('25').narrative!['section-2']!,
      pottery,
      slot(pottery, 'section-2'),
    ).join(' '),
  ).toContain('personal entries unchanged');
  expect(
    narrativeTruthIssues(
      [
        'You can record the date you selected and the question you want to revisit alongside the completed check.',
      ],
      check,
      slot(check, 'section-2'),
    ),
  ).toEqual([]);
});
it('documents cannot narrow the all-items instruction to what happens to have been recorded', () => {
  const p = fresh(retained('38').plan);
  expect(
    narrativeTruthIssues(retained('38').narrative!['section-0']!, p, slot(p, 'section-0')).join(
      ' ',
    ),
  ).toContain('new prerequisite');
  expect(
    narrativeTruthIssues(
      [
        'You can identify the hobbies you know you spend on and consult any records you have for their details.',
      ],
      p,
      slot(p, 'section-0'),
    ),
  ).toEqual([]);
});
it('the exact missing budget operand is rejected before source review and cannot be acquired after its use', () => {
  const c = retained('28'),
    brief = { ...readContentPlan(retained('27').plan).briefSnapshot };
  brief.contentPackage = structuredClone(brief.contentPackage!);
  brief.contentPackage.narrativeOutput = 'plain-slot@9';
  brief.contentPackage.centralSource = {
    sectionIndex: 1,
    block: c.failedOutput!.centralSource as never,
  };
  expect(freshSourceOperationIssues(brief, 'SCHEDULE').join(' ')).toContain(
    'input established before',
  );
  const b = brief.contentPackage.centralSource.block;
  if (b.type !== 'list') throw Error('list');
  b.items[2] += ' and set your planned spending';
  expect(freshSourceOperationIssues(brief, 'SCHEDULE')).not.toEqual([]);
  b.items[0] = 'Week 1: Set your planned spending and list uniform prices';
  expect(freshSourceOperationIssues(brief, 'SCHEDULE')).toEqual([]);
});
it('editorial task headings grant no causal evidence and cannot smuggle an unplanned worksheet', () => {
  const c = retained('aq-holdout-editorial-1'),
    old = readContentPlan(c.plan),
    brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@9';
  expect(editorialTaskDesignIssues(brief, old.readerPromise!).length).toBeGreaterThan(0);
  expect(packageContractIssues(brief, old.readerPromise!).join(' ')).toContain(
    'reader-controlled task',
  );
  brief.outline = brief.outline.slice(0, 3).map((s, i) => ({
    ...s,
    heading: [
      'Describe the question you want to discuss',
      'Ask about the other person’s perspective',
      'Revisit the unanswered question',
    ][i]!,
  }));
  expect(editorialTaskDesignIssues(brief, old.readerPromise!)).toEqual([]);
  // Isolated grammar checks do not claim the invalid old outline is a new seal.
  const probe = { ...old, briefSnapshot: brief };
  expect(narrativeTruthIssues(c.narrative!['section-0']!, probe).join(' ')).toContain(
    'psychological causal',
  );
  const journal = retained('feq-holdout-artifact_optional-2');
  expect(narrativeTruthIssues(journal.narrative!['section-3']!, probe).join(' ')).toContain(
    'universal storage',
  );
  const event = retained('44');
  expect(narrativeTruthIssues(event.narrative!['section-1']!, probe).join(' ')).toContain(
    'unplanned structured',
  );
  const gift = retained('aq-holdout-editorial-2');
  expect(narrativeTruthIssues(gift.narrative!['section-0']!, probe).join(' ')).toContain('Newness');
  expect(
    narrativeTruthIssues(
      ['You can ask what the other person understood and invite them to correct your own summary.'],
      probe,
    ),
  ).toEqual([]);
  expect(readContentPlan(c.plan)).toEqual(old);
});

it('fresh default comparison capacity is explicit before sealing; old four-dimension plans and explicit requirements stay complete', async () => {
  const { derivePackageReaderPromise } = await import('./reader-promise');
  const old = readContentPlan(retained('21').plan),
    before = JSON.stringify(old);
  const ordinary = structuredClone(old.briefSnapshot);
  ordinary.contentPackage!.narrativeOutput = 'plain-slot@9';
  expect(packageContractIssues(ordinary, old.readerPromise!).join(' ')).toContain('three complete');
  const f = designCases.comparison(),
    brief = structuredClone(f.context.brief);
  brief.contentPackage!.authoringVersion = 'article-skeleton@3';
  brief.contentPackage!.narrativeOutput = 'plain-slot@9';
  const source = brief.contentPackage!.centralSource!.block;
  if (source.type !== 'table') throw Error('table');
  source.rows.push(['Storage', 'Your chosen folder', 'Your chosen storage location']);
  const promise = derivePackageReaderPromise({
    ...f.promise.topicSnapshot,
    notes: 'Include all dimensions: Entry, Correction, Review, Storage.',
  });
  brief.contentPackage!.promiseId = promise.id;
  brief.contentPackage!.topicInputHash = promise.inputHash;
  brief.utilityPlan!.promiseId = promise.id;
  expect(packageContractIssues(brief, promise)).toEqual([]);
  expect(source.rows).toHaveLength(4);
  expect(JSON.stringify(readContentPlan(retained('21').plan))).toBe(before);
});

it('normal writing/review sees the correct versioned task, complete checked evidence and literal role labels without a paid second attempt', async () => {
  const { generateSkeletonNarrative, readNarrativeCheckpoint } = await import('./narrative-writer');
  const { blocksToPlainText } = await import('./blocks');
  const { assembleArticleSkeleton } = await import('./article-skeleton');
  const raw = retained('31'),
    p = fresh(raw.plan),
    writes: Record<string, unknown>[] = [],
    reviews: Record<string, unknown>[] = [];
  const meta = (r: { promptVersion: string }) => ({
    provider: 'offline',
    model: 'offline',
    promptVersion: r.promptVersion,
    timestamp: 'now',
  });
  const provider = {
    name: 'offline',
    configured: true,
    generateText: async (r: { prompt: string; promptVersion: string }) => {
      const view = JSON.parse(r.prompt);
      writes.push(view);
      const id = view.requestedParagraph.id;
      const copy = (raw.narrative as Record<string, string[]>)[id]![0]!.replace(
        'the payer figure',
        'the named payer',
      );
      return { data: copy, meta: meta(r) };
    },
    generateStructured: async (r: { prompt: string; promptVersion: string }) => {
      reviews.push(JSON.parse(r.prompt));
      return { data: { issues: [null] }, meta: meta(r) };
    },
  };
  const result = await generateSkeletonNarrative(provider as never, p);
  expect(writes).toHaveLength(3);
  expect(reviews).toHaveLength(3);
  const opening = writes[0] as {
    codeWrittenParagraphs: unknown;
    requestedParagraph: { sourceUseContext: { fieldRoles: { label: string; role: string }[] } };
  };
  expect(JSON.stringify(opening.codeWrittenParagraphs)).not.toMatch(/\d/);
  expect(
    opening.requestedParagraph.sourceUseContext.fieldRoles.find((f) => f.label === 'Payer')!.role,
  ).toBe('PERSON_OR_ROLE');
  expect(
    (reviews[0] as { candidates: { sourceUseContext: unknown }[] }).candidates[0]!.sourceUseContext,
  ).toEqual(compileArticleSkeleton(p).slots[0]!.sourceUseContext);
  expect(readNarrativeCheckpoint(result.checkpoint, p)).toEqual(result.checkpoint);
  expect(
    blocksToPlainText(assembleArticleSkeleton(result.skeleton, p, result.narrative))
      .split(/\s+/)
      .filter(Boolean).length,
  ).toBeGreaterThanOrEqual(300);
  await generateSkeletonNarrative(
    {
      generateText: async () => {
        throw Error('duplicate paid call');
      },
    } as never,
    p,
    { checkpoint: result.checkpoint },
  );
  const forged = structuredClone(result.checkpoint);
  forged.calls.find((c) => c.kind)!.meta!.promptVersion = 'article-source-review@11';
  expect(() => readNarrativeCheckpoint(forged, p)).toThrow('inconsistent');
});

it('the assembled/imported opening keeps the same worksheet operation and editorial timing boundaries', async () => {
  const { narrativeQualityIssues } = await import('./narrative-quality');
  const p = fresh(retained('30').plan);
  const blocks = [
    { type: 'paragraph' as const, text: retained('30').narrative!.opening![0]! },
    { type: 'heading' as const, level: 2 as const, text: p.briefSnapshot.outline[0]!.heading },
  ];
  expect(narrativeQualityIssues(blocks, p).join(' ')).toContain('cost-division');
  expect(
    narrativeTruthIssues(['Use fieldRoles and MONEY_ENTRY to describe the payer.'], p),
  ).not.toEqual([]);
  expect(
    narrativeTruthIssues(
      ['Choose prompts you can answer in a few seconds each time you spend.'],
      p,
    ).join(' '),
  ).toContain('completion-time');
  expect(
    narrativeTruthIssues(['You can record the context whenever you choose to revisit it.'], p),
  ).toEqual([]);
});

it('assembled application prose cannot repeat a canonical action by dropping the transient writer focus', async () => {
  const { narrativeQualityIssues } = await import('./narrative-quality');
  const p = fresh(retained('09').plan);
  expect(
    narrativeQualityIssues(
      [
        { type: 'heading', level: 2, text: p.briefSnapshot.outline[2]!.heading },
        { type: 'paragraph', text: retained('09').narrative!['section-2']![0]! },
      ],
      p,
    ).join(' '),
  ).toContain('same action again');
});

it('the personal-knowledge distinction does not waive explicitly required documentary payment evidence', () => {
  const p = fresh(retained('38').plan),
    s = slot(p, 'section-0');
  const declaredDocumentTask = {
    ...s,
    sourceFocus: { objectId: p.objects[0]!.id, entry: 'List every verified payment receipt' },
  };
  expect(
    narrativeTruthIssues(
      [
        'If you cannot find any receipt for that payment, record the entry as unconfirmed rather than claiming it was verified.',
      ],
      p,
      declaredDocumentTask,
    ),
  ).toEqual([]);
});
