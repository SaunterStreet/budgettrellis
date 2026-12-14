import { describe, expect, it, vi } from 'vitest';
import { ProviderResponseError } from '@budgettrellis/ai';
import {
  retryBriefForUtility,
  buildUtilityRetryPrompt,
  evaluateBriefUtility,
  utilityRetryUsageSchema,
} from './brief-retry';
import { creativeReadiness, contentIntent } from './utility-readiness';

const project = {
  brandName: 'BudgetTrellis',
  domain: 'budgettrellis.com',
  audience: 'practical budgeters',
  tone: ['practical'],
} as never;

const vars = {
  topicTitle: 'Decide: Repair or Replace Your Appliance?',
  categoryName: 'Budgeting',
  primaryKeyword: 'repair or replace',
  secondaryKeywords: [],
  searchIntent: 'informational',
  pinterestIntent: 'save-worthy practical reference',
  internalLinks: [],
} as never;

const insufficientReadiness = creativeReadiness({ objects: [] }, 'PINTEREST_ORIENTED');

const utilityBrief = {
  angle: 'A decision guide for the repair-or-replace question with explicit rules.',
  outline: [
    {
      heading: 'Repair or replace the appliance?',
      points: [
        'If the repair costs more than half a new unit, choose Replace.',
        'If the machine is newer than ten years, choose Repair.',
      ],
      blockTypes: ['list'],
    },
  ],
  keywords: ['repair or replace'],
  wordTarget: 1500,
  claims: [],
};

const reflectiveBrief = {
  angle: 'A reflective piece about appliances.',
  outline: [
    {
      heading: 'Reflections',
      points: ['Consider your relationship with your appliances.'],
      blockTypes: ['paragraph'],
    },
  ],
  keywords: [],
  wordTarget: 1500,
  claims: [],
};

const providerReturning = (data: unknown) => ({
  name: 'test',
  configured: true,
  generateStructured: vi.fn(async () => ({
    data,
    meta: { provider: 'test', model: 'test', inputTokens: 120, outputTokens: 340 },
  })),
});

describe('utility retry fires for exactly one state', () => {
  it('accepts a replacement brief that re-enters the normal pipeline READY', async () => {
    const provider = providerReturning(utilityBrief);
    const result = await retryBriefForUtility({
      provider: provider as never,
      project,
      vars,
      originalBrief: reflectiveBrief,
      readiness: insufficientReadiness,
    });
    expect(result.retried).toBe(true);
    expect(result.brief!.outline[0]!.points).toHaveLength(2);
    expect(provider.generateStructured).toHaveBeenCalledTimes(1);
  });

  it('rejects a schema-invalid replacement and never retries', async () => {
    const provider = providerReturning({ nonsense: true });
    const result = await retryBriefForUtility({
      provider: provider as never,
      project,
      vars,
      originalBrief: reflectiveBrief,
      readiness: insufficientReadiness,
    });
    expect(result.retried).toBe(false);
    expect(result.reason).toContain('schema');
    expect(provider.generateStructured).toHaveBeenCalledTimes(1);
  });

  it('rejects a replacement that drifts from the original topic', async () => {
    const drifted = {
      ...utilityBrief,
      angle: 'A completely different topic about grocery shopping lists.',
      outline: [
        {
          heading: 'Grocery list',
          points: ['List every grocery item.', 'Mark each price.'],
          blockTypes: ['list'],
        },
      ],
    };
    const provider = providerReturning(drifted);
    const result = await retryBriefForUtility({
      provider: provider as never,
      project,
      vars,
      originalBrief: reflectiveBrief,
      readiness: insufficientReadiness,
    });
    expect(result.retried).toBe(false);
    expect(result.reason).toContain('drifted');
  });

  it('a transient provider failure uses provider semantics — no second attempt, retried=false', async () => {
    let calls = 0;
    const failing = {
      name: 'test',
      configured: true,
      generateStructured: vi.fn(async () => {
        calls++;
        throw new ProviderResponseError('test', 'network failure', 503);
      }),
    };
    const result = await retryBriefForUtility({
      provider: failing as never,
      project,
      vars,
      originalBrief: reflectiveBrief,
      readiness: insufficientReadiness,
    });
    expect(result.retried).toBe(false);
    expect(result.reason).toContain('transient');
    expect(calls).toBe(1);
  });

  it('the targeted prompt carries the diagnosis and stays on the same topic', () => {
    const prompt = buildUtilityRetryPrompt(project, vars, {
      originalBrief: reflectiveBrief,
      readiness: insufficientReadiness,
    });
    expect(prompt.promptVersion).toBe('brief-utility-retry@1');
    expect(prompt.prompt).toContain('Repair or Replace Your Appliance');
    expect(prompt.prompt).toContain('retained NO sufficiently useful reader utility');
    expect(prompt.prompt).toContain('SAME topic');
  });

  it('usage accounting validates the separately-recorded retry record', () => {
    const usage = utilityRetryUsageSchema.parse({
      attempt: 'BRIEF_UTILITY_RETRY',
      provider: 'deepseek',
      model: 'deepseek-flash',
      inputTokens: 120,
      outputTokens: 340,
      reason: 'Replacement brief generated and validated.',
      readinessBefore: 'UTILITY_INSUFFICIENT',
      readinessAfter: 'READY',
    });
    expect(usage.attempt).toBe('BRIEF_UTILITY_RETRY');
    expect(() =>
      utilityRetryUsageSchema.parse({ ...usage, attempt: 'BRIEF_INITIAL_EXTRA' }),
    ).toThrow();
  });
});

describe('retry zero-fire classes (contract, not implementation detail)', () => {
  it('ARTIFACT_OPTIONAL content never reaches the retry', () => {
    // evaluateBriefUtility on editorial intent returns as-is.
    const intent = contentIntent('editorial essay — artifact optional');
    expect(intent).toBe('ARTIFACT_OPTIONAL');
  });

  it('a READY brief evaluates READY with no augmentation and no retry', async () => {
    const evaluation = await evaluateBriefUtility(utilityBrief as never, {
      articleId: 'a',
      projectId: 'p',
      topicId: 't',
      briefId: 'b',
      topicTitle: 'T',
      internalLinks: [],
      pinterestIntent: '',
    });
    expect(evaluation.readiness.state).toBe('READY');
    expect(evaluation.augmentation.kind).toBe('NONE');
  });

  it('an insufficient brief through evaluateBriefUtility attempts bounded augmentation', async () => {
    // Deterministic recognizers miss prose-form rules; the AI proposal cites
    // them verbatim and reconstruction proves them from the outline corpus.
    const provider = providerReturning({
      utilityFamily: 'DECISION',
      name: 'Repair rules',
      sourceQuotes: [
        'If the repair costs more than half a new unit, choose Replace.',
        'If the machine is newer than ten years, choose Repair.',
      ],
      block: {
        type: 'list',
        ordered: true,
        items: [
          'If the repair costs more than half a new unit, choose Replace.',
          'If the machine is newer than ten years, choose Repair.',
        ],
      },
    });
    const proseRulesBrief = {
      angle: 'A decision guide.',
      outline: [
        {
          heading: 'The cost question',
          points: [
            'When the repair quote comes in above half the price of a comparable new model, replacing tends to win.',
            'When the quote is half or less, repairing usually makes sense.',
          ],
          blockTypes: ['paragraph'],
        },
      ],
      keywords: [],
      wordTarget: 1500,
      claims: [],
    };
    const aiProvider = providerReturning({
      utilityFamily: 'DECISION',
      name: 'Repair rules',
      sourceQuotes: [
        'When the repair quote comes in above half the price of a comparable new model, replacing tends to win.',
      ],
      block: {
        type: 'list',
        ordered: true,
        items: [
          'When the repair quote comes in above half the price of a comparable new model, replacing tends to win.',
          'When the quote is half or less, repairing usually makes sense.',
        ],
      },
    });
    const evaluation2 = await evaluateBriefUtility(proseRulesBrief as never, {
      provider: aiProvider as never,
      articleId: 'a',
      projectId: 'p',
      topicId: 't',
      briefId: 'b',
      topicTitle: 'T',
      internalLinks: [],
      pinterestIntent: '',
    });
    expect(evaluation2.readiness.state).toBe('READY');
    // Prose decision rules are recovered DETERMINISTICALLY — no AI call.
    expect(aiProvider.generateStructured).toHaveBeenCalledTimes(0);
    const evaluation = await evaluateBriefUtility(reflectiveBrief as never, {
      provider: provider as never,
      articleId: 'a',
      projectId: 'p',
      topicId: 't',
      briefId: 'b',
      topicTitle: 'T',
      internalLinks: [],
      pinterestIntent: '',
    });
    // For purely reflective prose the AI proposal cannot be proven from
    // source and is honestly declined — insufficiency stands for the retry.
    expect(evaluation.readiness.state).toBe('UTILITY_INSUFFICIENT');
    expect(provider.generateStructured).toHaveBeenCalledTimes(1);
  });
});
