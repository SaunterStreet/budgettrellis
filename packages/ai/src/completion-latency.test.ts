import { afterEach, expect, it, vi } from 'vitest';
import { createDeepSeekProvider } from './deepseek';
import { ProviderResponseError } from './types';
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
// Characterized development requests lasted 30–38 seconds while their
// metadata reported 308–331ms: response headers are not completion latency.
it.each(['stop', 'length'] as const)(
  'accounts for the complete %s response body, including paid truncation',
  async (finish) => {
    let clock = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        clock += 308; // Headers have arrived; final generation is still pending.
        return {
          ok: true,
          json: async () => {
            clock += 37355;
            return {
              choices: [
                { finish_reason: finish, message: { content: '{"title":"Completed source"}' } },
              ],
              usage: { prompt_tokens: 120, completion_tokens: 800 },
            };
          },
        } as Response;
      }),
    );
    const request = {
      task: 'brief.generate',
      promptVersion: 'latency-proof',
      prompt: 'Return JSON.',
    };
    const provider = createDeepSeekProvider('offline-test', 'deepseek-flash');
    if (finish === 'stop') {
      const result = await provider.generateStructured(request);
      expect(result.meta.latencyMs).toBe(37663);
      expect(result.meta).toMatchObject({ inputTokens: 120, outputTokens: 800 });
    } else {
      const error = await provider.generateStructured(request).catch((e) => e);
      expect(error).toBeInstanceOf(ProviderResponseError);
      expect(error.metadata).toMatchObject({
        latencyMs: 37663,
        inputTokens: 120,
        outputTokens: 800,
      });
    }
  },
);
