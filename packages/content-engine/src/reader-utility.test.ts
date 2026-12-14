import { describe, expect, it } from 'vitest';
import { buildPlanningCatalog, periodLedPoints, tableTemplateColumns } from './plan-catalog';
import {
  articlePlanIssues,
  compilePlanSelection,
  readContentPlan,
  type PlanContext,
} from './content-plan';
import nospend from '../../creative-engine/src/artifact/fixtures/production-nospend-plan.json';
import { extractVisualArtifacts, validateArtifact } from '../../creative-engine/src/artifact/model';
import { renderArtifact } from '../../creative-engine/src/artifact/presentation';

const nospendContext = (outline: unknown[], calculationRequests: unknown[] = []) =>
  ({
    articleId: 'reader-utility-test',
    projectId: 'p',
    topicId: 't',
    briefId: 'b',
    topicTitle: '7-Day No-Spend Reset',
    internalLinks: [],
    brief: { angle: 'T', wordTarget: 1500, keywords: [], outline, calculationRequests },
  }) as unknown as PlanContext;

const DAY_PLAN = [
  'Day 1: Set up your rules. Write down what is allowed and paused.',
  'Day 2: Pause and name the trigger for each urge.',
  'Day 3: Find one free substitute for a common impulse.',
  'Day 4: Check that essentials stay on track.',
  'Day 5: Notice the hardest moment of the day.',
  'Day 6: Review the log without judging.',
  'Day 7: Keep what worked and plan next week.',
];

describe('reader-utility planning recognizers', () => {
  it('a day-by-day brief section becomes one canonical tracker object under v2 semantics', () => {
    const context = nospendContext([
      { heading: 'Why', points: ['Consider why impulse purchases feel urgent.'] },
      { heading: 'The plan', points: DAY_PLAN },
    ]);
    const catalog = buildPlanningCatalog(context, 2);
    const tracker = catalog.entries.find((e) => e.name === 'Day-by-day plan 2');
    expect(tracker).toBeDefined();
    expect(tracker!.block).toMatchObject({ type: 'list', ordered: true });
    expect((tracker!.block as { items: string[] }).items).toHaveLength(7);
    // v1 semantics (legacy seals) never saw this object.
    expect(
      buildPlanningCatalog(context, 1).entries.some((e) => e.name === 'Day-by-day plan 2'),
    ).toBe(false);
  });

  it('a copyable table-template point becomes a worksheet-shaped table object', () => {
    const context = nospendContext([
      {
        heading: 'Tracking',
        points: [
          'Provide a table template with columns for day, urge, trigger, and amount not spent.',
        ],
      },
    ]);
    const entry = buildPlanningCatalog(context, 2).entries.find((e) =>
      e.name.startsWith('Tracking table'),
    );
    expect(entry).toBeDefined();
    const block = entry!.block as { columns: string[]; rows: string[][] };
    expect(block.columns).toEqual(['Field', 'Day', 'Urge', 'Trigger', 'Amount not spent']);
    expect(block.rows.every((row) => row.length === 2 && row[1] === '')).toBe(true);
    expect(
      buildPlanningCatalog(context, 1).entries.some((e) => e.name.startsWith('Tracking table')),
    ).toBe(false);
  });

  it('period recognition rejects mixed, sparse or duplicate-period sections', () => {
    expect(periodLedPoints(['Day 1: a', 'Day 2: b'])).toBeNull(); // < 3
    expect(periodLedPoints(['Day 1: a', 'Day 1: b', 'Day 2: c'])).toBeNull(); // duplicate period
    expect(periodLedPoints(['Day 1: a', 'Plain point', 'Plain point 2', 'Day 2: b'])).toBeNull(); // mixed
    expect(tableTemplateColumns('Suggest writing a short note about spending.')).toBeNull();
    expect(
      tableTemplateColumns(
        'Provide a table template with columns for one giant column name that goes on far too long to fit',
      ),
    ).toBeNull();
  });

  it('catalog versioning keeps v1-sealed plans verifiable while new plans compile under v2', () => {
    const context = nospendContext([{ heading: 'The plan', points: DAY_PLAN }]);
    const v1 = compilePlanSelection(
      {
        objectIds: buildPlanningCatalog(context, 1).entries.map((e) => e.id),
      },
      context,
    );
    // v1 compilation produced no selection version; verification replays it byte-identically.
    expect(readContentPlan(v1)).toEqual(v1);
    const v2 = compilePlanSelection(
      { objectIds: buildPlanningCatalog(context, 2).entries.map((e) => e.id) },
      context,
      { catalogSemantics: 2 },
    );
    expect(v2.selection).toMatchObject({ catalogVersion: 2 });
    expect(readContentPlan(v2)).toEqual(v2);
  });
});

describe('retained no-spend regression (production article 995ee7f9)', () => {
  it('yields the certified challenge-total calculation the plan always contained', () => {
    expect(articlePlanIssues(nospend as never)).toEqual([]);
    const artifacts = extractVisualArtifacts(nospend as never);
    expect(artifacts).toHaveLength(1);
    const challenge = artifacts[0]!;
    expect(challenge.kind).toBe('CALCULATION');
    expect(challenge.payload.challenge).toEqual({ days: 7, dailyDollars: 10, totalDollars: 70 });
    expect(validateArtifact(challenge, nospend as never)).toEqual([]);
    const html = renderArtifact(challenge, nospend as never).html;
    expect(html).toContain('$70');
    expect(html).toContain('7');
    expect(html).toContain('$10');
  });

  it('future no-spend briefs keep tracker + worksheet + calculation opportunities', () => {
    const context = nospendContext(
      [
        { heading: 'Why', points: ['Consider why impulse purchases feel urgent.'] },
        { heading: 'The plan', points: DAY_PLAN },
        {
          heading: 'Tracking',
          points: [
            'Provide a table template with columns for day, urge, trigger, and amount not spent.',
          ],
        },
      ],
      [
        {
          kind: 'challenge-total',
          inputs: { days: 7, dailyDollars: 10 },
          purpose: 'ILLUSTRATIVE_ASSUMPTION',
          sourceSection: 0,
        },
      ],
    );
    const plan = compilePlanSelection(
      { objectIds: buildPlanningCatalog(context, 2).entries.map((e) => e.id) },
      context,
      { catalogSemantics: 2 },
    );
    const article = {
      id: context.articleId,
      title: context.topicTitle,
      content: {
        contentPlan: plan,
        blocks: plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })),
      },
    };
    expect(articlePlanIssues(article as never)).toEqual([]);
    const kinds = extractVisualArtifacts(article as never)
      .map((a) => a.kind)
      .sort();
    expect(kinds).toEqual(['ACTION_CHECKLIST', 'CALCULATION', 'TRACKER', 'WORKSHEET']);
  });

  it('artifact-poor content stays an honest zero', () => {
    const context = nospendContext([
      {
        heading: 'Reflections',
        points: ['Consider why impulse purchases feel urgent in the moment.'],
      },
    ]);
    const plan = compilePlanSelection(
      { objectIds: buildPlanningCatalog(context, 2).entries.map((e) => e.id) },
      context,
      { catalogSemantics: 2 },
    );
    const article = {
      id: context.articleId,
      title: context.topicTitle,
      content: {
        contentPlan: plan,
        blocks: [
          ...plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })),
          { type: 'paragraph', text: 'Reflect on your habits.' },
        ],
      },
    };
    expect(articlePlanIssues(article as never)).toEqual([]);
    // Whatever prose-only objects survive, none is a visual opportunity.
    expect(extractVisualArtifacts(article as never)).toEqual([]);
  });
});
