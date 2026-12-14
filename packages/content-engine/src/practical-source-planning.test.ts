/** Generic planning contracts; these are not evaluation-corpus topics. */
import { describe, expect, it } from 'vitest';
import type { TextGenerationProvider } from '@budgettrellis/ai';
import { project } from '@budgettrellis/config';
import { generateBrief } from './index';
import {
  articlePlanIssues,
  compilePlanSelection,
  generateContentPlan,
  readContentPlan,
  type PlanContext,
} from './content-plan';
import { assemblePlanArticle } from './article-assembly';
import { buildPlanningCatalog } from './plan-catalog';
import { planHash } from './plan-contract';
import {
  assessPlanPromise,
  derivePracticalReaderPromise,
  deriveReaderPromise,
  readReaderPromise,
  type TopicPromiseInput,
} from './reader-promise';
import { assembleSourceBrief, practicalSourcePlanningOutputSchema } from './source-planning';
import type { BriefVariables } from './prompts';
import type { Block } from './blocks';

it('fresh decisions seal every promised outcome including the unknown action; historical seals keep their original rows', async () => {
  const topic: TopicPromiseInput = {
    title: 'Pass or Per-Visit Admission? A Cost Decision',
    primaryKeyword: 'pass cost decision',
    pinterestIntent: 'PINTEREST_ORIENTED',
    notes:
      'Decision guide: choose pass if coverage and a lower confirmed comparable cost are both verified; otherwise pay per visit. If either input is unknown, confirm coverage and prices before deciding.',
  };
  const decisionMap = {
    version: 'decision-map@2',
    inputs: ['Pass covers every planned visit', 'Pass has the lower confirmed cost'],
    cases: [
      { answers: [true, true], choice: 'Choose the pass' },
      { answers: [true, false], choice: 'Choose per-visit admission' },
      { answers: [false, true], choice: 'Choose per-visit admission' },
      { answers: [false, false], choice: 'Choose per-visit admission' },
    ],
    unknownOutcome: 'Confirm coverage and prices before deciding',
  };
  const { plan, context } = await normallySeal(
    topic,
    source({ centralUtilityName: 'Pass cost decision', decisionMap }),
  );
  expect(readContentPlan(plan)).toEqual(plan);
  expect(rebuild(context)).toEqual(plan);
  const central = plan.objects[0]!.block as Extract<Block, { type: 'table' }>;
  expect(new Set(central.rows.map((r) => r[1])).size).toBe(3);
  const { unknownOutcome: _, ...incomplete } = decisionMap;
  expect(() =>
    assembleSourceBrief(
      source({ centralUtilityName: 'Pass cost decision', decisionMap: incomplete }),
      variables(topic),
    ),
  ).toThrow(/explicit complete source-owned outcome/);
  for (const change of [
    (p: typeof plan) => {
      (p.objects[0]!.block as Extract<Block, { type: 'table' }>).rows.shift();
    },
    (p: typeof plan) => {
      p.briefSnapshot.contentPackage!.decisionMap = {
        ...p.briefSnapshot.contentPackage!.decisionMap!,
        unknownOutcome: 'Choose the pass',
      } as NonNullable<typeof p.briefSnapshot.contentPackage>['decisionMap'];
    },
  ]) {
    const changed = structuredClone(plan);
    change(changed);
    expect(() => readContentPlan(changed)).toThrow();
  }
});

const checklistTopic: TopicPromiseInput = {
  title: '3 Gathering Booking Checks',
  primaryKeyword: 'gathering booking checks',
  pinterestIntent: 'PINTEREST_ORIENTED',
  notes:
    'Central utility is the exact checklist. Exact checks: Confirm the event date; Read the cancellation terms; Mark details still unknown.',
};
const checklistItems = [
  'Confirm the event date',
  'Read the cancellation terms',
  'Mark details still unknown',
];
const cardTopic: TopicPromiseInput = {
  title: 'Gathering Planning Card',
  primaryKeyword: 'gathering planning card',
  pinterestIntent: 'PINTEREST_ORIENTED',
  notes:
    'Central utility is a blank personal card with exact fields: Gathering name; Place to confirm; Person to contact.',
};

function variables(topic: TopicPromiseInput): BriefVariables {
  return {
    practicalAuthoring: true,
    authoringVersion: 'article-skeleton@3',
    requireContentPackage: true,
    readerPromise: derivePracticalReaderPromise(topic),
    topicTitle: topic.title,
    notes: topic.notes,
    primaryKeyword: topic.primaryKeyword ?? 'gathering',
    secondaryKeywords: [],
    categoryName: 'Household',
    searchIntent: 'informational',
    pinterestIntent: topic.pinterestIntent ?? 'PINTEREST_ORIENTED',
  };
}

function source(extra: Record<string, unknown> = {}) {
  return { centralUtilityName: 'Gathering booking checks', ...extra };
}

function fixtureProvider(data: unknown) {
  const calls: string[] = [];
  const provider = {
    generateStructured: async (request: { task: string; promptVersion: string }) => {
      calls.push(request.task);
      return {
        data: structuredClone(data),
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: request.promptVersion,
          timestamp: '2026-10-08T00:00:00.000Z',
          inputTokens: 0,
          outputTokens: 0,
          estimatedCostUsd: 0,
        },
      };
    },
  } as unknown as TextGenerationProvider;
  return { provider, calls };
}

async function normallySeal(topic: TopicPromiseInput, data: unknown = source()) {
  const vars = variables(topic),
    { provider, calls } = fixtureProvider(data),
    { brief } = await generateBrief(provider, project, vars);
  const context: PlanContext = {
    articleId: 'generic-practical-article',
    projectId: 'generic-practical-project',
    topicId: 'generic-practical-topic',
    briefId: 'generic-practical-brief',
    topicTitle: topic.title,
    readerPromise: vars.readerPromise,
    internalLinks: [],
    brief,
  };
  const { plan } = await generateContentPlan(provider, context);
  return { plan, context, vars, calls };
}

function rebuild(context: PlanContext) {
  const catalog = buildPlanningCatalog(context, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((entry) => entry.id) }, context, {
    catalogSemantics: 7,
  });
}

describe('practical exact source ownership', () => {
  it('copies every literal checklist seed before sealing instead of trusting a model replacement', async () => {
    const replacement = { type: 'list', ordered: true, items: ['An unrelated replacement'] };
    const proposed = source({ centralSource: replacement });
    const { plan, context, calls } = await normallySeal(checklistTopic, proposed);
    const expected = { type: 'list', ordered: false, items: checklistItems };
    expect(plan.readerPromise!.origin).toBe('TOPIC_PACKAGE');
    expect(plan.briefSnapshot.contentPackage!.centralSource!.block).toEqual(expected);
    expect(plan.objects[0]!.block).toEqual(expected);
    expect(assessPlanPromise(plan).state).toBe('FULFILLED');
    expect(calls).toEqual(['brief.generate']);
    expect(readContentPlan(plan)).toEqual(plan);
    expect(rebuild(context)).toEqual(plan);
    expect(replacement.items).toEqual(['An unrelated replacement']);
  });

  it('binds the same exact source to its promise count and rejects conflicting title cardinality', async () => {
    const topic: TopicPromiseInput = {
      title: '3 Costs for a Small Gathering',
      primaryKeyword: 'gathering costs',
      pinterestIntent: 'PINTEREST_ORIENTED',
      notes: 'Central utility is the exact three-member cost list: Food; Travel; Room hire.',
    };
    const { plan } = await normallySeal(topic, source({ centralUtilityName: 'Gathering costs' }));
    expect(plan.readerPromise!.kind).toBe('COUNTED_LIST');
    expect(plan.readerPromise!.cardinality).toBe(3);
    expect(plan.objects[0]!.block).toEqual({
      type: 'list',
      ordered: false,
      items: ['Food', 'Travel', 'Room hire'],
    });
    const conflict = derivePracticalReaderPromise({
      ...topic,
      title: '4 Costs for a Small Gathering',
    });
    expect(conflict.kind).toBe('AMBIGUOUS');
    expect(conflict.reasons.join(' ')).toMatch(/conflict.*(?:count|cardinalit)/i);
    expect(readReaderPromise(conflict)).toEqual(conflict);
    const { provider } = fixtureProvider(source());
    await expect(
      generateBrief(
        provider,
        project,
        variables({ ...topic, title: '4 Costs for a Small Gathering' }),
      ),
    ).rejects.toThrow();
  });

  it('classifies a blank card with exact fields as a worksheet and preserves blank values', async () => {
    const { plan, context } = await normallySeal(
      cardTopic,
      source({ centralUtilityName: 'Gathering planning card' }),
    );
    expect(plan.readerPromise!.kind).toBe('WORKSHEET');
    expect(plan.readerPromise!.cardinality).toBe(3);
    expect(plan.objects[0]!.block).toEqual({
      type: 'table',
      columns: ['Field', 'Your entry'],
      rows: [
        ['Gathering name', ''],
        ['Place to confirm', ''],
        ['Person to contact', ''],
      ],
    });
    expect(readContentPlan(plan)).toEqual(plan);
    expect(rebuild(context)).toEqual(plan);
  });

  it('cannot validate changed Notes, another topic, or changed canonical source through a retained seal', async () => {
    const { plan } = await normallySeal(checklistTopic);
    for (const mutate of [
      (p: typeof plan) => {
        p.readerPromise!.topicSnapshot.notes += ' Changed source.';
      },
      (p: typeof plan) => {
        p.topicTitle = 'A different gathering task';
      },
      (p: typeof plan) => {
        const block = p.briefSnapshot.contentPackage!.centralSource!.block;
        if (block.type === 'list') block.items[0] = 'Changed operator source';
      },
    ]) {
      const changed = structuredClone(plan);
      mutate(changed);
      expect(() => readContentPlan(changed)).toThrow();
    }
  });
});

describe('practical outline guidance', () => {
  it.each([3, 4, 5, 6])(
    'preserves %i optional sections with five useful guidance points',
    async (count) => {
      const outline = Array.from({ length: count }, (_, index) => ({
        heading: index === 1 ? checklistTopic.title : `Gathering application section ${index + 1}`,
        points: ['Context', 'Reader inputs', 'Using the object', 'Uncertainty', 'Next action'],
      }));
      const { plan } = await normallySeal(checklistTopic, source({ outline }));
      expect(
        plan.briefSnapshot.outline.map(({ heading, points }) => ({ heading, points })),
      ).toEqual(outline);
      expect(plan.briefSnapshot.contentPackage!.articleSections).toHaveLength(count);
      expect(plan.briefSnapshot.contentPackage!.centralSource!.sectionIndex).toBe(1);
    },
  );

  it('defaults omitted point guidance without forcing a source rewrite', async () => {
    const outline = [
      { heading: 'Prepare the gathering records' },
      { heading: checklistTopic.title },
      { heading: 'Use the results for your gathering' },
    ];
    const { plan, calls } = await normallySeal(checklistTopic, source({ outline }));
    expect(plan.briefSnapshot.outline.map((section) => section.points)).toEqual([[], [], []]);
    expect(calls).toHaveLength(1);
  });

  it.each([
    [['Malformed array']],
    [{ h: 'An unsupported heading alias', points: [] }],
    [{ heading: 'Only one section', points: [] }],
    [{ heading: 'Invalid points', points: 42 }],
  ])(
    'uses code-owned fallback for malformed editorial guidance without altering source',
    async (outline) => {
      const { plan, calls } = await normallySeal(checklistTopic, source({ outline }));
      expect(plan.briefSnapshot.outline.map((section) => section.heading)).toEqual([
        'Prepare your information',
        checklistTopic.title,
        'Apply it to your own records',
      ]);
      expect(plan.objects[0]!.block).toEqual({
        type: 'list',
        ordered: false,
        items: checklistItems,
      });
      expect(calls).toEqual(['brief.generate']);
      expect(readContentPlan(plan)).toEqual(plan);
    },
  );
});

describe('practical supporting objects', () => {
  const secondaries = [
    {
      name: 'Gathering contact card',
      block: {
        type: 'table',
        columns: ['Field', 'Your entry'],
        rows: [
          ['Contact name', ''],
          ['Question to confirm', ''],
        ],
      },
    },
    {
      name: 'Unresolved gathering details',
      block: {
        type: 'list',
        ordered: false,
        items: [
          'Record the open question',
          'Name the person to ask',
          'Keep the answer with your booking',
        ],
      },
    },
  ];

  it('assigns secondary roles and source indices in code and inserts every immutable object in its own section', async () => {
    const { plan, context } = await normallySeal(
      checklistTopic,
      source({ secondarySources: secondaries }),
    );
    const pkg = plan.briefSnapshot.contentPackage!;
    expect(pkg.secondarySources).toEqual(
      secondaries.map((s, index) => ({ sectionIndex: 3 + index, block: s.block })),
    );
    expect(
      pkg.articleSections
        .filter((section) => section.role === 'SECONDARY')
        .map((section) => section.sectionIndex),
    ).toEqual([3, 4]);
    expect(plan.objects).toHaveLength(3);
    const narrative: Block[] = [
      {
        type: 'paragraph',
        text: 'Keep the records for your gathering together before making a booking.',
      },
      ...plan.briefSnapshot.outline.flatMap((section): Block[] => [
        { type: 'heading', level: 2, text: section.heading },
        {
          type: 'paragraph',
          text: 'Use your own records here and leave unanswered information open for confirmation.',
        },
      ]),
    ];
    const blocks = assemblePlanArticle(narrative, plan);
    for (const object of plan.objects) {
      const copies = blocks.filter((b) => b.sourceObjectId === object.id);
      expect(copies).toEqual([{ ...object.block, sourceObjectId: object.id }]);
      const index = blocks.findIndex((b) => b.sourceObjectId === object.id);
      const previousHeading = blocks
        .slice(0, index)
        .filter((b) => b.type === 'heading')
        .at(-1);
      expect(previousHeading).toMatchObject({
        text: plan.briefSnapshot.outline[object.sourceSections[0]!]!.heading,
      });
    }
    expect(
      articlePlanIssues({ id: plan.owner.articleId, content: { blocks, contentPlan: plan } }),
    ).toEqual([]);
    expect(rebuild(context)).toEqual(plan);
    expect(readContentPlan(plan)).toEqual(plan);
  });

  it('rejects model-supplied source IDs, section placement, roles, and unowned secondary money', async () => {
    for (const secondarySources of [
      [{ ...secondaries[0], sourceObjectId: 'f'.repeat(64) }],
      [{ ...secondaries[0], sectionIndex: 0 }],
      [{ ...secondaries[0], role: 'CENTRAL' }],
      [{ ...secondaries[0], block: { ...secondaries[0]!.block, sourceObjectId: 'f'.repeat(64) } }],
      [
        {
          name: 'Unsupported gathering fund',
          block: {
            type: 'list',
            ordered: false,
            items: ['Set aside $75 for the gathering', 'Record the booking date'],
          },
        },
      ],
    ]) {
      const data = source({ secondarySources }),
        { provider } = fixtureProvider(data);
      await expect(generateBrief(provider, project, variables(checklistTopic))).rejects.toThrow();
    }
    expect(
      practicalSourcePlanningOutputSchema.safeParse(source({ secondarySources: secondaries }))
        .success,
    ).toBe(true);
  });
});

it('preserves the TOPIC_CENTRAL_ROLE interpretation and seal rather than retroactively copying a new Notes seed', async () => {
  const promise = deriveReaderPromise(checklistTopic, 'TOPIC_CENTRAL_ROLE', 'reader-promise@7');
  expect(readReaderPromise(promise)).toEqual(promise);
  const vars = {
    ...variables(checklistTopic),
    practicalAuthoring: false,
    readerPromise: promise,
  };
  const legacySource = {
    type: 'list',
    ordered: false,
    items: [
      'Confirm the booking date',
      'Check your cancellation record',
      'Keep uncertain details open',
    ],
  };
  const data = source({ centralSource: legacySource });
  const assembled = assembleSourceBrief(data, vars) as PlanContext['brief'];
  // The normal brief lifecycle copies this code-owned request metadata before sealing.
  assembled.contentPackage!.authoringVersion = 'article-skeleton@3';
  expect(assembled.contentPackage!.centralSource!.block).toEqual(legacySource);
  const context: PlanContext = {
    articleId: 'old-role-article',
    projectId: 'old-role-project',
    topicId: 'old-role-topic',
    briefId: 'old-role-brief',
    topicTitle: checklistTopic.title,
    internalLinks: [],
    readerPromise: promise,
    brief: assembled,
  };
  const plan = rebuild(context),
    before = planHash(plan);
  expect(readContentPlan(plan)).toEqual(plan);
  expect(rebuild(context)).toEqual(plan);
  expect(planHash(readContentPlan(plan))).toBe(before);
  expect(plan.readerPromise!.origin).toBe('TOPIC_CENTRAL_ROLE');
  expect(plan.briefSnapshot.contentPackage!.articleWriting).toBeUndefined();
  expect(plan.briefSnapshot.contentPackage!.narrativeOutput).toBe('plain-slot@35');
  expect(plan.briefSnapshot.contentPackage!.centralSource!.block).toEqual(legacySource);
});

it('accepts complete infinitive-relative phrases ending in a stranded preposition, while rejecting incomplete tails', async () => {
  const { plan, context } = await normallySeal(
    checklistTopic,
    source({ centralUtilityName: 'Gathering checks to plan for' }),
  );
  expect(readContentPlan(plan)).toEqual(plan);
  expect(rebuild(context)).toEqual(plan);
  for (const name of [
    'Gathering checks for',
    'Gathering checks to',
    'Gathering checks and',
    'Gathering checks with',
  ]) {
    const { provider } = fixtureProvider(source({ centralUtilityName: name }));
    await expect(generateBrief(provider, project, variables(checklistTopic))).rejects.toThrow(
      /complete reader-facing phrase/,
    );
  }
});

it('bounds an open-ended design before sealing without trimming an explicitly required set', () => {
  const open: TopicPromiseInput = {
    title: 'Event Planning Worksheet',
    primaryKeyword: 'event worksheet',
    pinterestIntent: 'PINTEREST_ORIENTED',
    notes: 'Central utility is a blank planning worksheet with useful reader-owned fields.',
  };
  const rows = Array.from({ length: 7 }, (_, i) => [
    `Planning field ${String.fromCharCode(65 + i)}`,
    '',
  ]);
  expect(() =>
    assembleSourceBrief(
      source({
        centralUtilityName: 'Event planning worksheet',
        centralSource: { type: 'table', columns: ['Field', 'Your entry'], rows },
      }),
      variables(open),
    ),
  ).toThrow(/at most 6/);
  const exact = {
    ...open,
    notes: `Central utility is a blank worksheet with exact fields: ${rows.map((r) => r[0]).join('; ')}.`,
  };
  const brief = assembleSourceBrief(
    source({ centralUtilityName: 'Event planning worksheet' }),
    variables(exact),
  ) as PlanContext['brief'];
  expect(brief.contentPackage!.centralSource!.block).toEqual({
    type: 'table',
    columns: ['Field', 'Your entry'],
    rows,
  });
});
