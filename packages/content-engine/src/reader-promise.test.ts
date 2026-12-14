import { describe, expect, it, vi } from 'vitest';
import type { TextGenerationProvider } from '@budgettrellis/ai';
import {
  assessArticlePromise,
  assessPlanPromise,
  deriveReaderPromise,
  derivePackageReaderPromise,
  readReaderPromise,
} from './reader-promise';
import {
  articlePlanIssues,
  compilePlanSelection,
  planHash,
  readContentPlan,
  writeArticleFromPlan,
  verifyContentPlan,
} from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { creativeReadiness } from './utility-readiness';
import { promisedSource } from './fixtures/reader-promise/helpers';

const meta = { provider: 'mock', model: 'contract-test', promptVersion: 'test', timestamp: 'now' };
describe('original reader promise is a typed, source-bound pipeline contract', () => {
  it('uses Notes and intent, refuses unresolved roles, and records reproducible evidence', () => {
    const p = deriveReaderPromise({
      title: 'A calmer household',
      primaryKeyword: 'household records',
      notes: 'The central utility is a tracker, not a worksheet.',
    });
    expect(p.kind).toBe('TRACKER');
    expect(p.evidence.some((e) => e.field === 'notes' && e.quote === 'tracker')).toBe(true);
    expect(readReaderPromise(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(
      deriveReaderPromise({
        title: 'A calmer household',
        notes: 'Either a worksheet or a checklist; not yet chosen.',
      }).kind,
    ).toBe('AMBIGUOUS');
    expect(
      deriveReaderPromise({
        title: 'A personal household story',
        pinterestIntent: 'editorial essay; artifact optional',
      }).kind,
    ).toBe('ARTIFACT_OPTIONAL');
    const changed = structuredClone(p);
    changed.topicSnapshot.notes = 'A checklist.';
    expect(() => readReaderPromise(changed)).toThrow();
  });
  for (let n = 2; n <= 30; n++) {
    it(`retains exactly ${n} source members and never completes a lost member with a worksheet`, () => {
      const points = Array.from(
        { length: n },
        (_, i) =>
          `Household record ${String.fromCharCode(65 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`,
      );
      const f = promisedSource(
        { title: `${n} household members to retain`, primaryKeyword: 'household records' },
        points,
        [
          {
            heading: 'Household notes',
            points: ['Provide a table template with columns for name, review note, and due date.'],
            blockTypes: ['table'],
          },
        ],
      );
      expect(f.promise.kind).toBe('COUNTED_LIST');
      expect(f.promise.cardinality).toBe(n);
      expect(assessPlanPromise(f.plan).state).toBe('FULFILLED');
      expect(readContentPlan(f.plan)).toEqual(f.plan);
      expect(assessArticlePromise(f.plan, f.article.content.blocks).state).toBe('FULFILLED');
      expect(articlePlanIssues(f.article)).toEqual([]);
      const wrong = {
        ...f.context,
        brief: {
          ...f.context.brief,
          outline: [
            { ...f.context.brief.outline[0]!, points: points.slice(1) },
            f.context.brief.outline[1]!,
          ],
        },
      };
      const plan = compilePlanSelection(
        { objectIds: buildPlanningCatalog(wrong, 5).entries.map((e) => e.id) },
        wrong,
        { catalogSemantics: 5 },
      );
      expect(assessPlanPromise(plan).state).not.toBe('FULFILLED');
      expect(creativeReadiness(plan).state).toBe('UTILITY_INSUFFICIENT');
    });
  }
  it('rejects missing/changed/duplicated article members, changed source, forged seal and cross-article reuse', () => {
    const f = promisedSource(
      { title: '3 household checks', primaryKeyword: 'household checklist' },
      [
        'Check the household deposit.',
        'List the household bills.',
        'Record the household balance.',
      ],
    );
    const object = f.plan.objects[0]!;
    for (const blocks of [
      [],
      [{ ...object.block, sourceObjectId: object.id, items: ['Check a different balance.'] }],
      [...f.article.content.blocks, ...f.article.content.blocks],
    ])
      expect(assessArticlePromise(f.plan, blocks).state).not.toBe('FULFILLED');
    expect(articlePlanIssues({ ...f.article, id: 'other-article' }).length).toBeGreaterThan(0);
    const changed = structuredClone(f.plan);
    changed.briefSnapshot.outline[0]!.points[0] = 'Check another household deposit.';
    const { id: _id, ...core } = changed;
    changed.id = planHash(core);
    expect(() => readContentPlan(changed)).toThrow();
    const forged = structuredClone(f.plan);
    forged.readerPromise!.kind = 'WORKSHEET';
    expect(() => readContentPlan(forged)).toThrow();
    expect(() =>
      compilePlanSelection(
        { objectIds: [] },
        { ...f.context, topicTitle: 'Another topic' },
        { catalogSemantics: 5 },
      ),
    ).toThrow('another topic');
  });
  it('a brief cannot point to a peripheral section while claiming another canonical object', () => {
    const f = promisedSource(
      { title: '3 household checks', primaryKeyword: 'household checklist' },
      [
        'Check the household deposit.',
        'List the household bills.',
        'Record the household balance.',
      ],
    );
    const stale = {
      ...f.context,
      brief: { ...f.context.brief, utilityPlan: { promiseId: f.promise.id, sourceSections: [] } },
    };
    const plan = compilePlanSelection(
      { objectIds: buildPlanningCatalog(stale, 5).entries.map((e) => e.id) },
      stale,
      { catalogSemantics: 5 },
    );
    expect(assessPlanPromise(plan).state).not.toBe('FULFILLED');
    const forged = {
      ...f.context,
      brief: {
        ...f.context.brief,
        utilityPlan: { promiseId: '0'.repeat(64), sourceSections: [0] },
      },
    };
    expect(() => buildPlanningCatalog(forged, 5)).toThrow('source plan');
  });
  it('retains all distinct decision outcomes; never drops an unparsed branch', () => {
    const f = promisedSource(
      {
        title: 'A household decision rule',
        primaryKeyword: 'household choices',
        notes: 'Distinct outcomes: retain | delay | remove.',
      },
      [
        'If the household purchase is planned, choose retain.',
        'If the household purchase is unresolved, choose delay.',
        'If the household purchase is unnecessary, choose remove.',
      ],
    );
    expect(f.promise.minimumOutcomes).toBe(3);
    expect(assessPlanPromise(f.plan).state).toBe('FULFILLED');
    expect(f.plan.objects.find((o) => o.block.type === 'table')?.block).toMatchObject({
      rows: expect.arrayContaining([['the household purchase is unresolved', 'delay']]),
    });
    const bad = promisedSource(f.promise.topicSnapshot, [
      'If the household purchase is planned, choose retain.',
      'If the household purchase is unnecessary, choose remove.',
      'Describe a third branch later.',
    ]);
    expect(assessPlanPromise(bad.plan).state).not.toBe('FULFILLED');
  });
  it('fulfills every source-defined category group together, never a partial group', () => {
    const f = promisedSource(
      { title: '6 household categories', primaryKeyword: 'household categories' },
      [
        'Household rent — shelter.',
        'Household heating — warmth.',
        'Household lighting — visibility.',
      ],
      [
        {
          heading: 'Household maintenance categories',
          points: [
            'Household repairs — upkeep.',
            'Household cleaning — supplies.',
            'Household renewal — replacement.',
          ],
          blockTypes: ['list'],
        },
      ],
    );
    f.context.brief.utilityPlan!.sourceSections = [0, 1];
    const context = { ...f.context, readerPromise: undefined };
    // Legacy source certification retains separate grouped objects; the new
    // contract must assess the complete group without modifying its seal.
    const plan = verifyContentPlan(
      {
        objects: context.brief.outline.map((section, i) => ({
          name: section.heading,
          sourceSections: [i],
          block: { type: 'list', ordered: false, items: section.points },
        })),
        claims: [],
      },
      context,
    );
    const result = assessPlanPromise(plan, f.promise);
    expect(result.state).toBe('FULFILLED');
    expect(result.objectSets).toEqual([plan.objects.map((o) => o.id)]);
    const blocks = plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id }));
    expect(assessArticlePromise(plan, blocks, f.promise).state).toBe('FULFILLED');
    expect(assessArticlePromise(plan, blocks.slice(1), f.promise).state).not.toBe('FULFILLED');
  });
  it.each([
    [
      'WORKSHEET',
      'Household worksheet',
      'household worksheet',
      [
        'Provide a table template with columns for household account, planned entry, and actual entry.',
      ],
    ],
    [
      'TRACKER',
      'Household tracker',
      'household tracker',
      [
        'Week 1: Record household balance.',
        'Week 2: Record household balance.',
        'Week 3: Record household balance.',
      ],
    ],
    [
      'SCHEDULE',
      'Household schedule',
      'household schedule',
      [
        'Week 1: Review household bills.',
        'Week 2: Plan household payments.',
        'Week 3: Check household balances.',
      ],
    ],
    [
      'CHALLENGE',
      'Household challenge',
      'household challenge',
      [
        'Day 1: List household supplies.',
        'Day 2: Review household supplies.',
        'Day 3: Record household supplies.',
      ],
    ],
    [
      'COMPARISON',
      'Household comparison',
      'household comparison',
      [
        'Household retain vs Household delay: household item is available now; household item can be reviewed later.',
      ],
    ],
    [
      'REFERENCE',
      'Household reference list',
      'household reference',
      [
        'Household rent — shelter.',
        'Household repairs — upkeep.',
        'Household renewal — replacement.',
      ],
    ],
    [
      'STEP_PROCESS',
      'Household step process',
      'household routine',
      ['Open household records.', 'Review household records.', 'Save household records.'],
    ],
  ] as const)('certifies the general %s source shape', (kind, title, primaryKeyword, points) => {
    const f = promisedSource({ title, primaryKeyword }, [...points]);
    expect(f.promise.kind).toBe(kind);
    expect(assessPlanPromise(f.plan).state).toBe('FULFILLED');
    expect(readContentPlan(f.plan)).toEqual(f.plan);
    expect(assessArticlePromise(f.plan, f.article.content.blocks).state).toBe('FULFILLED');
  });
  it('only a certified calculation in the planned source section fulfills calculation intent', () => {
    const f = promisedSource(
      { title: 'Household calculation', primaryKeyword: 'household calculation' },
      ['Use a household share calculation.'],
    );
    f.context.brief.calculationRequests = [
      {
        kind: 'percent',
        purpose: 'ILLUSTRATIVE_ASSUMPTION',
        sourceSection: 0,
        inputs: { value: 25, total: 100 },
      },
    ];
    const plan = compilePlanSelection(
      { objectIds: buildPlanningCatalog(f.context, 5).entries.map((e) => e.id) },
      f.context,
      { catalogSemantics: 5 },
    );
    expect(assessPlanPromise(plan).state).toBe('FULFILLED');
    expect(readContentPlan(plan)).toEqual(plan);
    const forged = structuredClone(plan);
    const block = forged.objects.find((o) => o.block.type === 'example')!.block;
    if (block.type === 'example') block.check!.expect.percent = 99;
    expect(() => readContentPlan(forged)).toThrow();
  });
  it('the real writer assembly preserves the central source and verifies the original promise', async () => {
    const f = promisedSource(
      { title: '3 household checks', primaryKeyword: 'household checklist' },
      [
        'Check the household deposit.',
        'List the household bills.',
        'Record the household balance.',
      ],
    );
    const generateStructured = vi.fn(async () => ({
      data: {
        title: f.plan.topicTitle,
        slug: 'household-checks',
        excerpt: 'A practical household check routine.',
        seoTitle: f.plan.topicTitle,
        seoDescription: 'Follow a practical household check routine with source-bound steps.',
        blocks: [
          {
            type: 'paragraph',
            text: 'Use this household routine before planning the next period.',
          },
        ],
        claims: [],
      },
      meta,
    }));
    const written = await writeArticleFromPlan(
      { generateStructured } as unknown as TextGenerationProvider,
      f.plan,
    );
    expect(assessArticlePromise(f.plan, written.article.blocks).state).toBe('FULFILLED');
    expect(
      articlePlanIssues({
        id: f.article.id,
        content: { contentPlan: f.plan, blocks: written.article.blocks },
      }),
    ).toEqual([]);
    const insufficient = promisedSource(
      { title: '4 household checks', primaryKeyword: 'household checklist' },
      ['Check the household deposit.', 'List the household bills.'],
    );
    await expect(
      writeArticleFromPlan(
        { generateStructured } as unknown as TextGenerationProvider,
        insufficient.plan,
      ),
    ).rejects.toThrow('READER_PROMISE');
    expect(generateStructured).toHaveBeenCalledTimes(1);
  });
  it.each(['TRACKER', 'SCHEDULE', 'CHALLENGE'] as const)(
    '%s duration is a complete period contract, not a few sample entries',
    (kind) => {
      for (let n = 3; n <= 9; n++) {
        const topic = {
          title: `${n}-day household ${kind.toLowerCase()}`,
          primaryKeyword: `household ${kind.toLowerCase()}`,
        };
        const points = Array.from(
          { length: n },
          (_, i) => `Day ${i + 1}: Record household balance.`,
        );
        const f = promisedSource(topic, points);
        expect(f.promise.periodRequirement).toEqual({ unit: 'DAY', count: n });
        expect(assessPlanPromise(f.plan).state).toBe('FULFILLED');
        for (const bad of [
          points.slice(1),
          points.map((p) => p.replace('Day', 'Week')),
          [...points.slice(0, -1), points[0]!],
        ]) {
          const b = promisedSource(topic, bad);
          expect(assessPlanPromise(b.plan).state).not.toBe('FULFILLED');
        }
      }
    },
  );
  it('a promised question count cannot be satisfied by an equally sized outcome table', () => {
    const f = promisedSource(
      {
        title: '2 household questions',
        primaryKeyword: 'household decision rule',
        notes: 'The central utility is a decision rule.',
      },
      [
        'If the household purchase is planned, choose retain.',
        'If the household purchase is unnecessary, choose remove.',
      ],
    );
    expect(f.promise.kind).toBe('DECISION_RULE');
    expect(f.promise.cardinality).toBe(2);
    expect(f.promise.memberUnit).toBe('questions');
    expect(assessPlanPromise(f.plan).state).not.toBe('FULFILLED');
  });
  it('explicit worksheet field cardinality is complete, rather than any usable table', () => {
    const f = promisedSource(
      { title: 'Household worksheet with 4 fields', primaryKeyword: 'household worksheet' },
      [
        'Provide a table template with columns for household account, planned entry, and actual entry.',
      ],
    );
    expect(f.promise.kind).toBe('WORKSHEET');
    expect(f.promise.cardinality).toBe(4);
    expect(assessPlanPromise(f.plan).state).not.toBe('FULFILLED');
  });
  it('canonical calculation precedes an equivalent illustrative calculation regardless of model ordering', () => {
    const f = promisedSource(
      { title: 'Household calculation', primaryKeyword: 'household calculation' },
      ['Use a household share calculation.'],
      [
        {
          heading: 'Household example',
          points: ['Use an illustrative share calculation.'],
          blockTypes: ['example'],
        },
      ],
    );
    f.context.brief.calculationRequests = [
      {
        kind: 'percent',
        purpose: 'ILLUSTRATIVE_ASSUMPTION',
        sourceSection: 1,
        inputs: { value: 25, total: 100 },
      },
      {
        kind: 'percent',
        purpose: 'ILLUSTRATIVE_ASSUMPTION',
        sourceSection: 0,
        inputs: { value: 25, total: 100 },
      },
    ];
    const catalog = buildPlanningCatalog(f.context, 5);
    const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, f.context, {
      catalogSemantics: 5,
    });
    expect(plan.objects[0]!.sourceSections).toEqual([0]);
    expect(assessPlanPromise(plan).objectIds).toContain(plan.objects[0]!.id);
    expect(readContentPlan(plan)).toEqual(plan);
  });
  it('Notes-defined terminal decision outcomes are required, while presentation alternatives are not', () => {
    for (const labels of [
      ['retain', 'delay'],
      ['retain', 'delay', 'remove'],
    ]) {
      const p = deriveReaderPromise({
        title: 'Household decision rule',
        primaryKeyword: 'household decision',
        notes: `The central standalone decision card/flow is: pause → ask → ${labels.join('/')}.`,
      });
      expect(p.requiredNamedMembers).toEqual(labels);
      expect(p.minimumOutcomes).toBe(labels.length);
    }
  });
  it('decision alternatives named by the title must occur in distinct outcomes, not only the conditions', () => {
    for (const [left, right] of [
      ['Household retain', 'Household delay'],
      ['Household repair', 'Household replace'],
    ]) {
      const topic = { title: `${left} or ${right}?`, primaryKeyword: 'household decision rule' };
      const good = promisedSource(topic, [
        `If the household item is planned, choose ${left}.`,
        `If the household item is unnecessary, choose ${right}.`,
      ]);
      expect(good.promise.requiredOutcomeSubjects).toHaveLength(2);
      expect(assessPlanPromise(good.plan).state).toBe('FULFILLED');
      const bad = promisedSource(topic, [
        `If ${right} is available now, choose ${left} first.`,
        `If ${right} is available later, choose ${left} later.`,
      ]);
      expect(assessPlanPromise(bad.plan).state).not.toBe('FULFILLED');
    }
  });
});

it('package @2 recognizes enum editorial intent and counted reference terms while preserving @1 seals', async () => {
  const { derivePackageReaderPromise, readReaderPromise } = await import('./reader-promise');
  const editorial = {
    title: 'A Reflection on Household Spending',
    pinterestIntent: 'ARTIFACT_OPTIONAL',
  };
  expect(deriveReaderPromise(editorial).kind).toBe('AMBIGUOUS');
  const optional = derivePackageReaderPromise(editorial);
  expect(optional.kind).toBe('ARTIFACT_OPTIONAL');
  expect(readReaderPromise(optional)).toEqual(optional);
  const reference = {
    title: 'A 9-Term Reference Guide to Household Bill Labels',
    primaryKeyword: 'household bill labels reference',
    notes: 'The central reference contains exactly 9 terms.',
  };
  const old = deriveReaderPromise(reference);
  expect(old.cardinality).toBe(null);
  expect(readReaderPromise(old)).toEqual(old);
  const next = derivePackageReaderPromise(reference);
  expect(next).toMatchObject({ version: 'reader-promise@7', kind: 'REFERENCE', cardinality: 9 });
  expect(readReaderPromise(next)).toEqual(next);
  expect(() => readReaderPromise({ ...old, version: 'reader-promise@2' })).toThrow('forged');
});

it('package procedural review checks cannot become maintenance-only central substitutes', async () => {
  const { derivePackageReaderPromise, assessPromiseObject } = await import('./reader-promise');
  const input = { title: 'A 6-Item Household Checklist', primaryKeyword: 'household checklist' };
  const p = derivePackageReaderPromise(input);
  const block = {
    type: 'list' as const,
    ordered: true,
    items: [
      'List the shared household bills.',
      'Confirm the account owner.',
      'Choose the payment responsibilities.',
      'Compare each household bill due date.',
      'Mark the expenses assigned to each person.',
      'Set a review date for the household plan.',
    ],
  };
  const o = { id: 'a', sourceSections: [0], block };
  expect(assessPromiseObject(p, o, ['Household checklist']).state).toBe('FULFILLED');
  expect(assessPromiseObject(deriveReaderPromise(input), o, ['Household checklist']).state).toBe(
    'PARTIAL',
  );
  block.items = Array.from(
    { length: 6 },
    (_, i) => `Set a review date for record ${String.fromCharCode(65 + i)}.`,
  );
  expect(assessPromiseObject(p, o, ['Household checklist']).state).toBe('PARTIAL');
});
it('new binary packages reject unowned outcome variants and implicit rule grouping', async () => {
  const { derivePackageReaderPromise, assessPromiseObject } = await import('./reader-promise');
  const p = derivePackageReaderPromise({
    title: 'Repair or Replace? A Household Decision Rule',
    primaryKeyword: 'household decision',
  });
  const block = {
    type: 'table' as const,
    columns: ['If', 'Choose'],
    rows: [
      ['A suitable repair is available.', 'Repair'],
      ['A suitable repair is not available.', 'Replace'],
    ],
  };
  const o = { id: 'a', sourceSections: [0], block };
  expect(assessPromiseObject(p, o, ['Household decision']).state).toBe('FULFILLED');
  block.rows.push(['Another repair condition applies.', 'Repair']);
  expect(assessPromiseObject(p, o, ['Household decision']).reasons.join(' ')).toContain(
    'never infer AND/OR',
  );
  block.rows[2]![1] = 'Replace today and repair tomorrow';
  expect(assessPromiseObject(p, o, ['Household decision']).state).toBe('PARTIAL');
});

it('future counted alternatives preserve the complete count without changing historical derivation', () => {
  const input = { title: '6 Everyday Alternatives to Disposable Kitchen Items' };
  expect(derivePackageReaderPromise(input)).toMatchObject({ kind: 'COUNTED_LIST', cardinality: 6 });
  expect(deriveReaderPromise(input, 'TOPIC', 'reader-promise@3').kind).toBe('AMBIGUOUS');
});
it('future comparison subjects may themselves be trackers without creating a second operation', () => {
  const input = {
    title: 'A Spending Log vs an Expense Diary: A Comparison',
    primaryKeyword: 'spending log vs expense diary comparison',
  };
  expect(derivePackageReaderPromise(input).kind).toBe('COMPARISON');
  expect(deriveReaderPromise(input, 'TOPIC', 'reader-promise@3').kind).toBe('AMBIGUOUS');
  expect(
    derivePackageReaderPromise({
      ...input,
      notes: 'Either a tracker or a comparison; the central utility is not chosen.',
    }).kind,
  ).toBe('AMBIGUOUS');
});

it('fresh counted-record promises bind exact cardinality without changing old seals', async () => {
  const { derivePackageReaderPromise, readReaderPromise } = await import('./reader-promise');
  for (const noun of ['Records', 'Receipts']) {
    const input = {
      title: `3 ${noun} for a Household Purchase Conversation`,
      pinterestIntent: 'COUNTED_LIST',
    };
    const old = deriveReaderPromise(input, 'TOPIC', 'reader-promise@4');
    const fresh = derivePackageReaderPromise(input);
    expect(old.cardinality).toBe(null);
    expect(fresh.cardinality).toBe(3);
    expect(readReaderPromise(old)).toEqual(old);
    expect(readReaderPromise(fresh)).toEqual(fresh);
    expect(() => readReaderPromise({ ...old, version: 'reader-promise@5' })).toThrow();
  }
  expect(
    derivePackageReaderPromise({
      title: 'A 3-Day Receipt Review Schedule',
      pinterestIntent: 'SCHEDULE',
    }).cardinality,
  ).toBe(null);
});

it('fresh member counts bind before later temporal modifiers and never bind a currency amount', () => {
  const topic = { title: 'A 14-Item Moving-Day Cost Record List' };
  const old = deriveReaderPromise(topic, 'TOPIC', 'reader-promise@5');
  expect(old).toMatchObject({ kind: 'REFERENCE', cardinality: null });
  expect(readReaderPromise(old)).toEqual(old);
  const fresh = derivePackageReaderPromise(topic);
  expect(fresh).toMatchObject({
    version: 'reader-promise@7',
    kind: 'COUNTED_LIST',
    cardinality: 14,
  });
  expect(readReaderPromise(fresh)).toEqual(fresh);
  expect(() => readReaderPromise({ ...old, version: 'reader-promise@6' })).toThrow();
  for (const title of ['A 4-Day Receipt Review Schedule', '$20 Household Items to Review']) {
    expect(derivePackageReaderPromise({ title }).cardinality).toBe(null);
  }
  expect(
    derivePackageReaderPromise({ title: '$20 Budget: 3 Household Items to Review' }).cardinality,
  ).toBe(3);
});

it('fresh count binding keeps complete modifiers and a counted reference operation ahead of its subject', () => {
  for (const title of [
    '9 Community Garden Project Spending Categories',
    '4 Used Instrument Purchase Budget Categories',
    '12 Guest Room Setup Expense Categories',
  ]) {
    const count = Number(title.split(' ')[0]);
    expect(derivePackageReaderPromise({ title })).toMatchObject({
      kind: 'CATEGORY_SET',
      cardinality: count,
    });
    expect(deriveReaderPromise({ title }, 'TOPIC', 'reader-promise@5').cardinality).toBeNull();
  }
  expect(
    derivePackageReaderPromise({ title: '14 Reference Terms for Household Records' }),
  ).toMatchObject({ kind: 'REFERENCE', cardinality: 14 });
  for (const title of [
    'A 5-Term Reference Guide to Bill Payment Tracking',
    'A 4-Term Reference Guide to Refund Tracking',
  ]) {
    const old = deriveReaderPromise({ title }, 'TOPIC', 'reader-promise@5');
    expect(old.kind).toBe('TRACKER');
    expect(readReaderPromise(old)).toEqual(old);
    expect(derivePackageReaderPromise({ title })).toMatchObject({
      kind: 'REFERENCE',
      cardinality: Number(title.match(/\d+/)![0]),
    });
    expect(
      derivePackageReaderPromise({
        title,
        notes: 'Either a reference or a tracker; the central utility is not yet chosen.',
      }).kind,
    ).toBe('AMBIGUOUS');
  }
});
it('hyphenated subject adjectives do not turn a leading member count into a duration', () => {
  for (const [title, count] of [
    ['14 Moving-Day Cost Record Items', 14],
    ['6 Pay-Day Bill Checks', 6],
    ['12 School-Year Supply Categories', 12],
  ] as const) {
    const historical = deriveReaderPromise({ title }, 'TOPIC', 'reader-promise@5');
    expect(historical.cardinality).toBeNull();
    expect(readReaderPromise(historical)).toEqual(historical);
    const fresh = derivePackageReaderPromise({ title });
    expect(fresh.cardinality).toBe(count);
    expect(readReaderPromise(fresh)).toEqual(fresh);
  }
  for (const title of ['14-Day Cost Review Schedule', '6 Month Cost Review Routine'])
    expect(derivePackageReaderPromise({ title }).cardinality).toBeNull();
});

it('a reference-guide head owns its operation before the tracking subject it describes, while earlier seals and explicit conflicts remain intact', () => {
  for (const input of [
    {
      title: 'A 5-Term Reference Guide to Bill Payment Tracking',
      primaryKeyword: 'bill payment tracking reference',
      secondaryKeywords: ['bill payment tracking reference practical guide'],
    },
    {
      title: 'A 4-Term Reference Guide to Refund Tracking',
      primaryKeyword: 'refund tracking reference',
      secondaryKeywords: ['refund tracking reference practical guide'],
    },
    {
      title: 'A 6-Term Reference Guide for Parcel Tracking',
      primaryKeyword: 'parcel tracking reference',
      secondaryKeywords: ['parcel tracking reference guide'],
    },
  ]) {
    const old = deriveReaderPromise(input, 'TOPIC', 'reader-promise@6');
    expect(old.kind).toBe('TRACKER');
    expect(readReaderPromise(old)).toEqual(old);
    const fresh = derivePackageReaderPromise(input);
    expect(fresh.kind).toBe('REFERENCE');
    expect(readReaderPromise(fresh)).toEqual(fresh);
    expect(
      derivePackageReaderPromise({
        ...input,
        notes: 'Either a reference or a tracker; the central utility is not yet chosen.',
      }).kind,
    ).toBe('AMBIGUOUS');
  }
});
