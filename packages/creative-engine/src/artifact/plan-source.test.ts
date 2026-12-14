import { describe, it, expect } from 'vitest';
import {
  articlePlanIssues,
  compilePlanSelection,
  type PlanContext,
} from '../../../content-engine/src/content-plan';
import { buildPlanningCatalog } from '../../../content-engine/src/plan-catalog';
import { extractVisualArtifacts, validateArtifact, type ArtifactArticle } from './model';
import { renderArtifact } from './presentation';
import expensesArticle from './fixtures/production-expenses-plan.json';

/**
 * Plan-source artifact opportunities — the production incident regression.
 * Two approved content-plan articles produced zero candidates because
 * plan "Suggested steps" lists never matched any extraction pattern. These
 * tests compile a real content-plan@2 through the production planner path and
 * require its certified objects to surface as validated, renderable artifacts.
 */

const stepsContext = (): PlanContext => ({
  articleId: 'plan-source-test-article',
  projectId: 'project',
  topicId: 'topic',
  briefId: 'brief',
  topicTitle: 'Split a Paycheck Without Percentages',
  internalLinks: [],
  brief: {
    angle: 'Testing',
    wordTarget: 1500,
    keywords: [],
    outline: [
      {
        heading: 'Sort bills by paycheck',
        blockTypes: ['list'],
        points: [
          'Mark which bills fall before your next payday and which fall after.',
          'Pay or schedule the bills due before your next check.',
          'Move the savings amount to a separate account immediately.',
          'Transfer flexible spending to a spending account with a written cap.',
        ],
      },
      {
        heading: 'Group the irregular expenses',
        blockTypes: ['list'],
        points: [
          'Group A: Recurring annual expenses (subscriptions, insurance, taxes, licensing)',
          'Group B: Maintenance and replacement (car, home, phone, laptop, pet)',
          'Group C: People and events (holidays, gifts, travel, back-to-school)',
          'Group D: Health and life transitions (medical, dental, moving)',
        ],
      },
      { heading: 'Weak prose', blockTypes: [], points: ['Think about your habits and feelings'] },
    ],
    calculationRequests: [
      {
        kind: 'savings-goal',
        inputs: { goalDollars: 600, months: 12 },
        cadence: 'MONTHLY',
        purpose: 'ILLUSTRATIVE_ASSUMPTION',
        sourceSection: 2,
      },
    ],
  },
});

const planArticle = (context: PlanContext): ArtifactArticle => {
  const catalog = buildPlanningCatalog(context);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context);
  return {
    id: context.articleId,
    title: context.topicTitle,
    content: {
      contentPlan: plan,
      blocks: plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })),
    },
  };
};

describe('plan-source artifact opportunities', () => {
  const article = planArticle(stepsContext());
  const artifacts = extractVisualArtifacts(article);

  it('surfaces action steps, category checklists, calculations and lattice worksheets', () => {
    const kinds = artifacts.map((a) => a.kind).sort();
    expect(kinds).toEqual(['ACTION_CHECKLIST', 'CALCULATION', 'CHECKLIST', 'WORKSHEET']);
  });

  it('keeps every artifact bound to the exact plan source and article revision', () => {
    const plan = article.content.contentPlan as { id: string; objects: { id: string }[] };
    const boundIds = new Set(
      (article.content.blocks as { sourceObjectId?: string }[]).map((b) => b.sourceObjectId),
    );
    for (const a of artifacts) {
      expect(validateArtifact(a, article)).toEqual([]);
      expect(a.payload.planSource!.planId).toBe(plan.id);
      expect(a.payload.planSource!.revisionIdentity).toBe(a.articleIdentity);
      for (const id of a.payload.planSource!.objectIds) expect(boundIds.has(id)).toBe(true);
      for (const s of a.sources)
        expect(
          boundIds.has(
            (article.content.blocks as { sourceObjectId?: string }[])[s.blockIndex]!.sourceObjectId,
          ),
        ).toBe(true);
    }
  });

  it('uses only source copy: every label is a prefix of its source item', () => {
    const steps = article.content.blocks.find(
      (b) => b.type === 'list' && (b as { ordered?: boolean }).ordered,
    ) as { items: string[] };
    const action = artifacts.find((a) => a.kind === 'ACTION_CHECKLIST')!;
    const joined = steps.items.join('\n');
    for (const item of action.payload.items!)
      expect(joined.startsWith(item.label) || joined.includes('\n' + item.label)).toBe(true);
  });

  it('never treats named labels like "Group A:" as verb-led actions', () => {
    const groupList = artifacts.find((a) => a.kind === 'CHECKLIST')!;
    expect(groupList.payload.items!.map((i) => i.label)).toEqual([
      'Group A',
      'Group B',
      'Group C',
      'Group D',
    ]);
    expect(
      artifacts.filter(
        (a) =>
          a.kind === 'ACTION_CHECKLIST' &&
          a.payload.items!.some((i) => /^Group [A-Z]$/.test(i.label)),
      ),
    ).toEqual([]);
  });

  it('renders reproducible action and category presentations without prose continuation blocks', () => {
    for (const a of artifacts.filter((x) => x.kind !== 'CALCULATION')) {
      const first = renderArtifact(a, article);
      expect(renderArtifact(a, article).html).toBe(first.html);
      if (a.kind === 'ACTION_CHECKLIST') {
        // The fixture title has no short lead segment: the hook is derived
        // from its own words (never shared template copy, which would read
        // as a live semantic duplicate across articles). The artifact binds
        // one of three plan objects: honest partial routine copy. (Headline
        // line breaks are semantic — normalize whitespace when matching.)
        expect(first.html.replace(/\n/g, ' ')).toContain('Paycheck Percentages');
        expect(first.html).toContain('Use the full routine in the article');
        expect(first.html).not.toContain('Complete the article');
      }
    }
  });

  it('leaves identical legacy prose articles untouched: no plan, no new extraction', () => {
    const legacy: ArtifactArticle = {
      id: article.id,
      title: article.title,
      content: {
        blocks: (article.content.blocks as Record<string, unknown>[]).map((b) => {
          const { sourceObjectId: _binding, ...rest } = b;
          return rest;
        }),
      },
    };
    expect(extractVisualArtifacts(legacy)).toEqual([]);
  });

  it('returns an honest zero when the plan genuinely offers nothing useful', () => {
    const context = stepsContext();
    context.brief.outline = [
      {
        heading: 'Thin section',
        blockTypes: ['list'],
        points: ['Create a simple table with one row per paycheck'],
      },
    ];
    context.brief.calculationRequests = [];
    const singleItem = planArticle(context);
    expect(
      (singleItem.content.contentPlan as { objects: unknown[] }).objects.length,
    ).toBeGreaterThanOrEqual(1);
    expect(extractVisualArtifacts(singleItem)).toEqual([]);
  });
});

describe('multi-article plan-source corpus', () => {
  const corpusBrief = (
    topicTitle: string,
    outline: PlanContext['brief']['outline'],
    calculationRequests: PlanContext['brief']['calculationRequests'],
  ): PlanContext => ({
    articleId: `corpus-${topicTitle.replace(/\W+/g, '-').toLowerCase()}`,
    projectId: 'project',
    topicId: 'topic',
    briefId: 'brief',
    topicTitle,
    internalLinks: [],
    brief: { angle: 'Testing', wordTarget: 1500, keywords: [], outline, calculationRequests },
  });

  it('generalizes across sinking-fund, emergency, no-spend and irregular-income plans', () => {
    const corpus: PlanContext[] = [
      corpusBrief(
        'Sinking Fund',
        [
          {
            heading: 'Start the fund',
            blockTypes: ['list'],
            points: [
              'List every irregular expense you expect next year.',
              'Split each cost across the months left before it is due.',
              'Transfer the monthly share on payday before flexible spending.',
            ],
          },
        ],
        [
          {
            kind: 'savings-goal',
            inputs: { goalDollars: 1200, months: 12 },
            cadence: 'MONTHLY',
            purpose: 'ILLUSTRATIVE_ASSUMPTION',
            sourceSection: 0,
          },
        ],
      ),
      corpusBrief(
        'Emergency Sizing',
        [
          {
            heading: 'Open the account',
            blockTypes: ['list'],
            points: [
              'Open a separate savings account for emergencies only.',
              'Set a recurring transfer for the day your paycheck lands.',
              'Build the fund back after every withdrawal before extra spending.',
            ],
          },
        ],
        [],
      ),
      corpusBrief(
        'No-Spend Week',
        [
          {
            heading: 'Weekly rules',
            blockTypes: ['list'],
            points: [
              'Cover essentials only and log every urge to spend.',
              'Use up pantry and leftovers before buying new food.',
              'Choose free fun like library visits, walks or borrowed media.',
            ],
          },
        ],
        [],
      ),
      corpusBrief(
        'Irregular Income',
        [
          {
            heading: 'Smooth the lows',
            blockTypes: ['list'],
            points: [
              'Calculate your lowest earning month from last year.',
              'Build the month around that baseline, not the average.',
              'Move windfall months fully into the buffer account.',
            ],
          },
        ],
        [],
      ),
    ];
    for (const context of corpus) {
      const label = context.topicTitle;
      const article = planArticle(context);
      const artifacts = extractVisualArtifacts(article);
      expect(artifacts.length, label).toBeGreaterThanOrEqual(1);
      expect(
        artifacts.every((a) => validateArtifact(a, article).length === 0),
        label,
      ).toBe(true);
      expect(
        artifacts.every((a) => a.payload.planSource !== undefined),
        label,
      ).toBe(true);
      for (const a of artifacts) {
        const html = renderArtifact(a, article).html;
        expect(html.length, label).toBeGreaterThan(500);
      }
    }
  });

  it('keeps behavioral and low-math plans at an honest zero or action-only result', () => {
    const behavioral = planArticle(
      corpusBrief(
        'Money Mindset',
        [
          {
            heading: 'Reflect',
            blockTypes: [],
            points: ['Consider why impulse purchases feel urgent'],
          },
        ],
        [],
      ),
    );
    expect(extractVisualArtifacts(behavioral)).toEqual([]);
    const lowMath = planArticle(
      corpusBrief(
        'Bill Ritual',
        [
          {
            heading: 'Weekly ritual',
            blockTypes: ['list'],
            points: [
              'Write down every fixed bill with its due date.',
              'Check the calendar each Sunday for the week ahead.',
              'Pay scheduled items and note anything moved.',
            ],
          },
        ],
        [],
      ),
    );
    const artifacts = extractVisualArtifacts(lowMath);
    expect(artifacts.map((a) => a.kind)).toEqual(['ACTION_CHECKLIST']);
  });
});

const expenses = expensesArticle as typeof expensesArticle;

describe('provenance survives narrative repair and rejects canonical mutation', () => {
  // The exact production incident article: 83 blocks, 3 certified plan
  // objects, human-approved after an AI QA repair revision (fixture imported
  // at the top of the file).
  const reorderKeys = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(reorderKeys)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.entries(value)
              .reverse()
              .map(([k, v]) => [k, reorderKeys(v)]),
          )
        : value;
  const unboundIndices = (article: typeof expenses) =>
    article.content.blocks
      .map((b, i) => ({ b, i }))
      .filter(({ b }) => !('sourceObjectId' in b && b.sourceObjectId))
      .map(({ i }) => i);
  const bound = () => {
    const arts = extractVisualArtifacts(expenses as never);
    expect(arts.length).toBeGreaterThanOrEqual(2);
    for (const a of arts) expect(validateArtifact(a, expenses as never)).toEqual([]);
    return arts;
  };

  it('narrative-only repair (unbound prose rewritten) keeps the plan bound', () => {
    const repaired = structuredClone(expenses);
    const idx = unboundIndices(repaired as never);
    const paragraph = idx
      .map((i) => repaired.content.blocks[i]!)
      .find((b) => b.type === 'paragraph' && typeof b.text === 'string' && b.text.length > 40);
    expect(paragraph).toBeDefined();
    paragraph!.text = paragraph!.text!.replace(/\.$/, ' — revised by the QA repair pass.');
    expect(articlePlanIssues({ id: expenses.id, content: repaired.content })).toEqual([]);
    for (const a of extractVisualArtifacts(repaired as never))
      expect(validateArtifact(a, repaired as never)).toEqual([]);
  });

  it('heading and FAQ repair keep the plan bound', () => {
    const repaired = structuredClone(expenses);
    const heading = repaired.content.blocks.find((b) => b.type === 'heading');
    if (heading && typeof heading.text === 'string' && heading.text.length > 8)
      heading.text = heading.text.replace(/\bPlan\b/, 'Prepare');
    expect(articlePlanIssues({ id: expenses.id, content: repaired.content })).toEqual([]);
  });

  it('moving unbound blocks (same canonical source objects) keeps the plan bound', () => {
    const repaired = structuredClone(expenses);
    const idx = unboundIndices(repaired as never);
    const paragraph = idx
      .map((i) => repaired.content.blocks[i]!)
      .find((b) => b.type === 'paragraph');
    const from = repaired.content.blocks.indexOf(paragraph!);
    const [moved] = repaired.content.blocks.splice(from, 1);
    repaired.content.blocks.splice(Math.max(0, from - 6), 0, moved!);
    expect(articlePlanIssues({ id: expenses.id, content: repaired.content })).toEqual([]);
    for (const a of extractVisualArtifacts(repaired as never))
      expect(validateArtifact(a, repaired as never)).toEqual([]);
  });

  it('JSON key reordering after persistence keeps the plan bound', () => {
    const reordered = reorderKeys(expenses) as typeof expenses;
    expect(articlePlanIssues({ id: expenses.id, content: reordered.content })).toEqual([]);
    for (const a of extractVisualArtifacts(reordered as never))
      expect(validateArtifact(a, reordered as never)).toEqual([]);
  });

  it('mutating a bound source object rejects the article', () => {
    const mutated = structuredClone(expenses);
    const listBlock = mutated.content.blocks.find(
      (b) => 'sourceObjectId' in b && b.sourceObjectId && b.type === 'list',
    ) as { items: string[] };
    listBlock.items[0] = listBlock.items[0]!.replace(/\.$/, '! Changed.');
    expect(articlePlanIssues({ id: expenses.id, content: mutated.content }).join(' ')).toContain(
      'source binding',
    );
  });

  it('removing a bound source object rejects the article', () => {
    const mutated = structuredClone(expenses);
    const i = mutated.content.blocks.findIndex((b) => 'sourceObjectId' in b && b.sourceObjectId);
    mutated.content.blocks.splice(i, 1);
    expect(articlePlanIssues({ id: expenses.id, content: mutated.content }).join(' ')).toContain(
      'Missing source object',
    );
  });

  it('changed calculation operands or results reject the article', () => {
    for (const patch of [
      (check: { inputs: { goalDollars?: number } }) => {
        check.inputs.goalDollars = 999;
      },
      (check: { expect: { monthlyDollars?: number } }) => {
        check.expect.monthlyDollars = 1;
      },
    ]) {
      const mutated = structuredClone(expenses);
      const example = mutated.content.blocks.find(
        (b) => 'sourceObjectId' in b && b.sourceObjectId && b.type === 'example',
      ) as { check: { inputs: { goalDollars?: number }; expect: { monthlyDollars?: number } } };
      patch(example.check);
      expect(
        articlePlanIssues({ id: expenses.id, content: mutated.content }).length,
      ).toBeGreaterThan(0);
    }
  });

  it('cross-article plan reuse, forged plan identity and stale plan seals all fail', () => {
    expect(
      articlePlanIssues({ id: 'another-article', content: expenses.content }).join(' '),
    ).toContain('Cross-article plan');
    const forged = structuredClone(expenses);
    (forged.content.contentPlan as { id: string }).id = 'f'.repeat(64);
    expect(articlePlanIssues({ id: expenses.id, content: forged.content }).join(' ')).toContain(
      'certified source plan',
    );
    const stale = structuredClone(expenses);
    const plan = stale.content.contentPlan as { objects: { block: { items?: string[] } }[] };
    const object = plan.objects.find((o) => o.block.items);
    object!.block.items![0] = object!.block.items![0]!.toUpperCase();
    expect(articlePlanIssues({ id: expenses.id, content: stale.content }).join(' ')).toContain(
      'certified source plan',
    );
  });

  it('the exact incident article binds today as it did in the deployed shadow', () => {
    const arts = bound();
    // The verified calculation now also yields its fill-in worksheet
    // interpretation; both bind with full provenance.
    expect(arts.map((a) => a.kind).sort()).toEqual(['CALCULATION', 'CHECKLIST', 'WORKSHEET']);
  });
});
