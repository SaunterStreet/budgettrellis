import { expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  generate: vi.fn(),
  execute: vi.fn(async (_sql: TemplateStringsArray, ..._values: unknown[]) => 1),
}));
vi.mock('./articles', () => ({
  generateArticleForTopic: mocks.generate,
  generateBriefForTopic: vi.fn(),
  runArticleQa: vi.fn(),
}));
vi.mock('./creatives', () => ({
  generateConceptsForArticle: vi.fn(),
  renderCreativeById: vi.fn(),
}));
vi.mock('./visuals', () => ({ composeConceptCreativeJob: vi.fn() }));
vi.mock('./analytics', () => ({ commitImport: vi.fn() }));
vi.mock('@budgettrellis/database', () => ({ getDb: () => ({ $executeRaw: mocks.execute }) }));
import { GenerationContractError, ContentPlanError } from '@budgettrellis/content-engine';
import { JOB_HANDLERS } from './jobs';
it('retains rejected provider content on the same running job, then propagates terminal classification', async () => {
  const output = {
    data: { blocks: [{ type: 'callout', variant: 'encouragement', text: 'Useful text' }] },
    meta: {
      provider: 'zai',
      model: 'test',
      promptVersion: 'article@v2',
      timestamp: '2026-09-28',
      inputTokens: 10,
      outputTokens: 20,
    },
  };
  const error = new GenerationContractError('Generated article', [], output);
  mocks.generate.mockRejectedValueOnce(error);
  await expect(JOB_HANDLERS.GENERATE_ARTICLE({ topicId: 'topic', __jobId: 'job' })).rejects.toBe(
    error,
  );
  expect(mocks.generate).toHaveBeenCalledTimes(1);
  const [sql, evidence, jobId] = mocks.execute.mock.calls.at(-1)!;
  expect((sql as TemplateStringsArray).join('')).toContain(
    "payload=jsonb_set(payload,'{articleValidationFailure}'",
  );
  expect(JSON.parse(evidence as string)).toEqual({ version: 1, issues: [], output });
  expect(jobId).toBe('job');
});

it('retains preflight input separately when no provider response exists', async () => {
  const error = new ContentPlanError('Insufficient certifiable source material');
  error.evidence = {
    briefId: 'brief',
    brief: { claims: [{ claimType: 'SOURCE_REQUIRED_FACT', claim: 'Unverified' }] },
  };
  mocks.generate.mockRejectedValueOnce(error);
  await expect(JOB_HANDLERS.GENERATE_ARTICLE({ topicId: 'topic', __jobId: 'job' })).rejects.toBe(
    error,
  );
  const [, evidence, jobId] = mocks.execute.mock.calls.at(-1)!;
  expect(JSON.parse(evidence as string)).toEqual({
    version: 1,
    stage: 'content-plan-preflight',
    issues: [{ message: error.message }],
    input: error.evidence,
  });
  expect(jobId).toBe('job');
});
