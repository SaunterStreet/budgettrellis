import { afterEach, expect, it, vi } from 'vitest';
import type { GenerationJob } from '@budgettrellis/database';
const { updateMany } = vi.hoisted(() => ({
  updateMany: vi.fn<(input: unknown) => Promise<{ count: number }>>(async () => ({ count: 1 })),
}));
vi.mock('@budgettrellis/database', () => ({ getDb: () => ({ generationJob: { updateMany } }) }));
import { complete, fail } from './index';
function job(attempts: number): GenerationJob {
  return {
    id: 'job',
    status: 'RUNNING',
    lockedBy: 'worker',
    attempts,
    maxAttempts: 3,
    runAt: new Date(0),
  } as GenerationJob;
}
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});
it('retries the same leased job twice, then leaves a reviewable terminal failure', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-09-19T00:00:00Z'));
  for (const [attempts, seconds, status] of [
    [1, 60, 'RETRYING'],
    [2, 120, 'RETRYING'],
    [3, 0, 'FAILED'],
  ] as const) {
    expect(await fail(job(attempts), new Error('Provider HTTP 429 RESOURCE_EXHAUSTED'))).toBe(
      status,
    );
    const update = updateMany.mock.calls.at(-1) as unknown as [
      {
        where: Record<string, unknown>;
        data: { status: string; runAt: Date; error: string; completedAt: Date | null };
      },
    ];
    expect(update[0].where).toEqual({ id: 'job', status: 'RUNNING', lockedBy: 'worker', attempts });
    expect(update[0].data.status).toBe(status === 'FAILED' ? 'FAILED' : 'PENDING');
    expect(update[0].data.runAt.getTime()).toBe(seconds ? Date.now() + seconds * 1000 : 0);
    expect(update[0].data.error).toContain('429');
    expect(Boolean(update[0].data.completedAt)).toBe(status === 'FAILED');
  }
  expect(updateMany).toHaveBeenCalledTimes(3);
});
it('rejects completion after another worker takes the lease', async () => {
  updateMany.mockResolvedValueOnce({ count: 0 });
  await expect(complete(job(1))).rejects.toThrow(/lease lost/);
});

import { ProviderResponseError } from '@budgettrellis/ai';
import { ContentPlanError } from '../../content-engine/src/plan-contract';
it.each([
  new Error('Generated article failed validation: note'),
  new ContentPlanError('Model-authored factual claims need evidence'),
  Object.assign(new Error('schema invalid'), { name: 'GenerationContractError', retryable: false }),
  new ProviderResponseError('zai', 'returned invalid JSON for a structured request'),
  new ProviderResponseError('zai', 'authentication rejected', 401),
])('fails article contract/permanent errors on attempt 1: %s', async (error) => {
  expect(await fail({ ...job(1), type: 'GENERATE_ARTICLE' }, error)).toBe('FAILED');
  expect(updateMany.mock.calls.at(-1)?.[0]).toMatchObject({
    data: { status: 'FAILED', runAt: new Date(0) },
  });
});
it.each([
  new ProviderResponseError('zai', 'rate limited', 429),
  new ProviderResponseError('zai', 'unavailable', 503),
  new ProviderResponseError('zai', 'network failure or timeout'),
])('allows bounded article retries for transient failures: %s', async (error) => {
  expect(await fail({ ...job(1), type: 'GENERATE_ARTICLE' }, error)).toBe('RETRYING');
  expect(await fail({ ...job(3), type: 'GENERATE_ARTICLE' }, error)).toBe('FAILED');
});

import { GenerationContractError } from '../../content-engine/src/validation-error';
import quantitativeCanary from '../../content-engine/src/fixtures/production-quantitative-canary.json';
it('the exact quantitative canary is terminal after its first writer response', async () => {
  const evidence = quantitativeCanary.job.payload.articleValidationFailure;
  const error = new GenerationContractError(
    'Planned article',
    evidence.issues.map((issue) => ({ ...issue, code: 'custom' as const })),
    { ...evidence.output, meta: { ...evidence.output.meta, tokenUsageSource: 'provider' } },
  );
  expect(await fail({ ...job(1), type: 'GENERATE_ARTICLE' }, error)).toBe('FAILED');
  expect(updateMany.mock.calls.at(-1)?.[0]).toMatchObject({
    data: { status: 'FAILED', runAt: new Date(0) },
  });
});
