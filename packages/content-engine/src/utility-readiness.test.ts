import { describe, expect, it } from 'vitest';
import { contentIntent, creativeReadiness, utilityOfObject } from './utility-readiness';
import {
  augmentUtility,
  readinessWithAugmentation,
  type AugmentedObject,
} from './utility-augmentation';
import { compilePlanSelection, type PlanContext } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import type { Block } from './blocks';

const planWith = (
  outline: { heading: string; points: string[]; blockTypes?: string[] }[],
  calc: unknown[] = [],
) => {
  const context: PlanContext = {
    articleId: 'readiness-test',
    projectId: 'p',
    topicId: 't',
    briefId: 'b',
    topicTitle: 'Test Topic',
    internalLinks: [],
    brief: {
      angle: 'a',
      wordTarget: 1500,
      keywords: [],
      outline: outline as never,
      calculationRequests: calc as never,
    },
  };
  return compilePlanSelection(
    { objectIds: buildPlanningCatalog(context, 2).entries.map((e) => e.id) },
    context,
    { catalogSemantics: 2 },
  );
};

describe('content intent derives from the existing topic field', () => {
  it('explicit editorial markers mean ARTIFACT_OPTIONAL', () => {
    expect(contentIntent('editorial essay - no pins expected')).toBe('ARTIFACT_OPTIONAL');
    expect(contentIntent('artifact-optional narrative')).toBe('ARTIFACT_OPTIONAL');
  });
  it('everything else — including empty legacy topics — is Pinterest-oriented', () => {
    expect(contentIntent('')).toBe('PINTEREST_ORIENTED');
    expect(contentIntent('save-worthy practical reference')).toBe('PINTEREST_ORIENTED');
    expect(contentIntent(null)).toBe('PINTEREST_ORIENTED');
  });
});

describe('creative readiness contract', () => {
  it('READY: canonical utility with a certified presentation family', () => {
    const plan = planWith([
      {
        heading: 'Steps',
        points: ['List every bill due this month.', 'Mark the due date next to each bill.'],
      },
    ]);
    const r = creativeReadiness(plan, 'PINTEREST_ORIENTED');
    expect(r.state).toBe('READY');
    expect(r.canonicalUtilities[0]).toMatchObject({ family: 'ACTION_CHECKLIST' });
    expect(r.supportedUtilities).toHaveLength(r.canonicalUtilities.length);
  });

  it('UTILITY_INSUFFICIENT: a plan with no reader utility', () => {
    const plan = planWith([
      { heading: 'Thoughts', points: ['Consider your relationship with money.'] },
    ]);
    const r = creativeReadiness(plan, 'PINTEREST_ORIENTED');
    expect(r.state).toBe('UTILITY_INSUFFICIENT');
    expect(r.reasons[0]).toContain('No canonical reader utility');
  });

  it('ARTIFACT_OPTIONAL: editorial intent never requires utility', () => {
    const plan = planWith([
      { heading: 'Thoughts', points: ['Consider your relationship with money.'] },
    ]);
    const r = creativeReadiness(plan, 'ARTIFACT_OPTIONAL');
    expect(r.state).toBe('ARTIFACT_OPTIONAL');
    expect(r.reasons[0]).toContain('no reader utility is required');
  });

  it('weak evidence is not promoted to utility', () => {
    const weak = utilityOfObject({
      id: 'x',
      block: {
        type: 'list',
        ordered: false,
        items: ['Be mindful of spending.', 'Think about your goals.', 'Stay positive.'],
      } as Block,
    });
    expect(weak).toBeNull();
  });
});

describe('deterministic augmentation (no provider)', () => {
  it('recovers a TRACKER from prose day blocks', async () => {
    const plan = planWith([
      { heading: 'Why', points: ['Consider why impulse purchases feel urgent.'] },
    ]);
    const readiness = creativeReadiness(plan, 'PINTEREST_ORIENTED');
    const result = await augmentUtility({
      plan,
      intent: 'PINTEREST_ORIENTED',
      readiness,
      articleBlocks: [
        { type: 'heading', level: 2, text: 'Day 1: Set up your rules' },
        { type: 'paragraph', text: 'Day 2: Pause and name the trigger for each urge.' },
        { type: 'paragraph', text: 'Day 3: Find one free substitute.' },
      ] as Block[],
    });
    expect(result.kind).toBe('DETERMINISTIC');
    expect(result.objects[0]!.block).toMatchObject({ type: 'list', ordered: true });
    const after = readinessWithAugmentation(plan, result.objects, 'PINTEREST_ORIENTED');
    expect(after.state).toBe('READY');
    expect(after.canonicalUtilities.some((u) => u.family === 'TRACKER')).toBe(true);
  });

  it('recovers a WORKSHEET from an explicit table-template paragraph', async () => {
    const plan = planWith([{ heading: 'Why', points: ['Consider your habits.'] }]);
    const result = await augmentUtility({
      plan,
      intent: 'PINTEREST_ORIENTED',
      readiness: creativeReadiness(plan, 'PINTEREST_ORIENTED'),
      articleBlocks: [
        {
          type: 'paragraph',
          text: 'Copy this worksheet template with columns for bill, amount, and due date.',
        },
      ] as Block[],
    });
    expect(result.kind).toBe('DETERMINISTIC');
    const after = readinessWithAugmentation(plan, result.objects, 'PINTEREST_ORIENTED');
    expect(after.state).toBe('READY');
  });

  it('never augments generic advice prose', async () => {
    const plan = planWith([{ heading: 'Why', points: ['Consider your habits.'] }]);
    const result = await augmentUtility({
      plan,
      intent: 'PINTEREST_ORIENTED',
      readiness: creativeReadiness(plan, 'PINTEREST_ORIENTED'),
      articleBlocks: [
        {
          type: 'paragraph',
          text: 'Saving money is important for everyone. Try to spend less each month.',
        },
        { type: 'paragraph', text: 'A budget can help you feel more in control of your finances.' },
      ] as Block[],
    });
    expect(result.kind).toBe('NONE');
    expect(result.objects).toEqual([]);
  });

  it('editorial intent is never augmented', async () => {
    const plan = planWith([{ heading: 'Why', points: ['Consider your habits.'] }]);
    const result = await augmentUtility({
      plan,
      intent: 'ARTIFACT_OPTIONAL',
      readiness: creativeReadiness(plan, 'ARTIFACT_OPTIONAL'),
      articleBlocks: [
        { type: 'paragraph', text: 'Day 1: notice something.' },
        { type: 'paragraph', text: 'Day 2: notice more.' },
        { type: 'paragraph', text: 'Day 3: reflect.' },
      ] as Block[],
    });
    expect(result.kind).toBe('NONE');
    expect(result.reason).toContain('Editorial intent');
  });

  it('READY plans are not augmented at all', async () => {
    const plan = planWith([
      { heading: 'Steps', points: ['List every bill.', 'Mark each due date.'] },
    ]);
    const result = await augmentUtility({
      plan,
      intent: 'PINTEREST_ORIENTED',
      readiness: creativeReadiness(plan, 'PINTEREST_ORIENTED'),
      articleBlocks: [],
    });
    expect(result.kind).toBe('NONE');
    expect(result.reason).toContain('no augmentation needed');
  });
});

describe('AI-assisted augmentation is bounded and source-verified', () => {
  const providerOk = (data: unknown) => ({
    name: 'test',
    configured: true,
    generateStructured: async () => ({
      data,
      meta: { provider: 'test', model: 'test', inputTokens: 10, outputTokens: 10 },
    }),
  });

  it('accepts a proposal fully reconstructable from source', async () => {
    const plan = planWith([{ heading: 'Why', points: ['Consider your habits.'] }]);
    const blocks: Block[] = [
      { type: 'paragraph', text: 'Deposit the starter amount from your buffer in the first week.' },
      { type: 'paragraph', text: 'Deposit the same amount again on payday in the second week.' },
      { type: 'paragraph', text: 'Add any spare cash to the deposit in the third week.' },
    ];
    const result = await augmentUtility({
      plan,
      intent: 'PINTEREST_ORIENTED',
      readiness: creativeReadiness(plan, 'PINTEREST_ORIENTED'),
      articleBlocks: blocks,
      provider: providerOk({
        utilityFamily: 'TRACKER',
        name: 'Weekly deposits',
        sourceQuotes: ['Deposit the starter amount from your buffer'],
        block: {
          type: 'list',
          ordered: true,
          items: [
            'Deposit the starter amount from your buffer.',
            'Deposit the same amount again on payday.',
            'Add any spare cash to the deposit.',
          ],
        },
      }) as never,
    });
    expect(result.kind).toBe('AI_ASSISTED');
    expect(readinessWithAugmentation(plan, result.objects, 'PINTEREST_ORIENTED').state).toBe(
      'READY',
    );
  });

  it('rejects hallucinated content not present in the source', async () => {
    const plan = planWith([{ heading: 'Why', points: ['Consider your habits.'] }]);
    const result = await augmentUtility({
      plan,
      intent: 'PINTEREST_ORIENTED',
      readiness: creativeReadiness(plan, 'PINTEREST_ORIENTED'),
      articleBlocks: [
        { type: 'paragraph', text: 'Think about why you spend money when you feel stressed.' },
      ] as Block[],
      provider: providerOk({
        utilityFamily: 'ACTION_CHECKLIST',
        name: 'Invented steps',
        sourceQuotes: ['Think about why you spend money when you feel stressed.'],
        block: {
          type: 'list',
          ordered: true,
          items: [
            'Step 1: Meditate for ten minutes every morning.',
            'Step 2: Call your bank and cancel all cards.',
          ],
        },
      }) as never,
    });
    expect(result.kind).toBe('NONE');
    expect(result.reason).toContain('rejected');
  });

  it('a failing or malformed proposal never retries', async () => {
    const plan = planWith([{ heading: 'Why', points: ['Consider your habits.'] }]);
    let calls = 0;
    const failing = {
      name: 'test',
      configured: true,
      generateStructured: async () => {
        calls++;
        throw new Error('provider down');
      },
    };
    const result = await augmentUtility({
      plan,
      intent: 'PINTEREST_ORIENTED',
      readiness: creativeReadiness(plan, 'PINTEREST_ORIENTED'),
      articleBlocks: [] as Block[],
      provider: failing as never,
    });
    expect(result.kind).toBe('NONE');
    expect(calls).toBe(1);
    expect(result.reason).toContain('no retry');
  });
});

describe('augmented objects integrate with existing V8 extraction', () => {
  it('a deterministically augmented tracker becomes a TRACKER candidate', async () => {
    const augmented: AugmentedObject[] = [
      {
        name: 'Day-by-day plan (augmented)',
        block: {
          type: 'list',
          ordered: true,
          items: [
            'Day 1: Set up your rules.',
            'Day 2: Pause and name the trigger.',
            'Day 3: Find a free substitute.',
          ],
        },
        sourceExcerpt: 'test',
      },
    ];
    const after = readinessWithAugmentation({ objects: [] }, augmented, 'PINTEREST_ORIENTED');
    expect(after.state).toBe('READY');
    expect(after.canonicalUtilities[0]).toMatchObject({ family: 'TRACKER' });
  });
});
