import { afterEach, describe, expect, it, vi } from 'vitest';
import { createZaiProvider } from './zai';
import { createDeepSeekProvider } from './deepseek';
import { isTransientProviderError, RoutedTextProvider, type CostRecorder } from './control-plane';
import { ProviderResponseError } from './types';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const request = {
  task: 'brief.generate',
  promptVersion: 'offline-error-regression',
  prompt: 'JSON.',
};
const sentinel = 'untrusted-body-sentinel-never-retain';
function errorResponse(code: unknown, status = 429) {
  return Response.json({ error: { code, message: sentinel, token: sentinel } }, { status });
}
async function zaiError(response: Response): Promise<ProviderResponseError> {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response),
  );
  const error: unknown = await createZaiProvider('offline-fixture-key')
    .generateStructured(request)
    .catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ProviderResponseError);
  return error as ProviderResponseError;
}
function expectNoRawBody(error: ProviderResponseError) {
  expect(`${error.message}${error.stack}${JSON.stringify(error)}`).not.toContain(sentinel);
  expect(JSON.stringify(error)).not.toContain('offline-fixture-key');
  expect(error.detail).toBeUndefined();
  expect(error.metadata).toBeUndefined();
}

describe('ZAI business codes under HTTP 429', () => {
  it('the exact code1113 no-completion incident is a request access block, with no invented usage', async () => {
    const error = await zaiError(errorResponse('1113'));
    expect(error).toMatchObject({ status: 429, businessCode: 1113, retryable: false });
    expect(error.message).toContain(
      'insufficient balance or resource package unavailable for this request',
    );
    expect(error.message).not.toContain('rate limit');
    expect(isTransientProviderError(error)).toBe(false);
    expectNoRawBody(error);
  });

  it.each([1308, 1309, 1310, 1311, 1313, 1314, 1315, 1316, 1317, 1318, 1319, 1320, 1321])(
    'documented quota/access code%i is nontransient',
    async (code) => {
      const error = await zaiError(errorResponse(code));
      expect(error).toMatchObject({ status: 429, businessCode: code, retryable: false });
      expect(isTransientProviderError(error)).toBe(false);
      expectNoRawBody(error);
    },
  );

  it.each([1302, 1305])('documented temporary code%i preserves transient routing', async (code) => {
    const error = await zaiError(errorResponse(String(code)));
    expect(error).toMatchObject({ status: 429, businessCode: code, retryable: true });
    expect(isTransientProviderError(error)).toBe(true);
    expectNoRawBody(error);
  });

  it.each(['9999', '1312', `1113${sentinel}`, ' 1113', '001113', 1113.5, null, { code: 1113 }])(
    'unknown or malformed business code%j never leaves the parser',
    async (code) => {
      const error = await zaiError(errorResponse(code));
      expect(error.businessCode).toBeUndefined();
      expect(error.retryable).toBe(true);
      expect(isTransientProviderError(error)).toBe(true);
      expectNoRawBody(error);
    },
  );

  it('does not take a code from provider messages or alternate nesting', async () => {
    for (const body of [
      { code: '1113', message: sentinel },
      { error: { message: `1113 ${sentinel}` } },
      { error: { code: { toString: '1113' }, message: sentinel } },
    ]) {
      const error = await zaiError(Response.json(body, { status: 429 }));
      expect(error.businessCode).toBeUndefined();
      expect(isTransientProviderError(error)).toBe(true);
      expectNoRawBody(error);
    }
  });

  it.each([false, true])(
    'blocked request cannot fall back or count as a transient circuit failure (accounted=%s)',
    async (accounted) => {
      const fetch = vi.fn(async () => errorResponse('1113'));
      vi.stubGlobal('fetch', fetch);
      const fallback = createDeepSeekProvider('offline-fallback-key');
      const fallbackCall = vi.spyOn(fallback, 'generateStructured');
      const recordFailure = vi.fn(async () => {});
      const recordCost = vi.fn<CostRecorder['record']>(async () => ({
        id: 'unknown-usage-cost-row',
      }));
      const routed = new RoutedTextProvider(
        'BRIEF_GENERATION',
        [
          { label: 'zai', provider: createZaiProvider('offline-fixture-key'), model: 'glm-5.3' },
          { label: 'deepseek', provider: fallback, model: 'deepseek-flash' },
        ],
        {
          check: async () => null,
          recordSuccess: async () => {},
          recordFailure,
        },
        { record: recordCost },
      );
      const error = await routed
        .generateStructured({
          ...request,
          ...(accounted ? { accountingKey: 'offline-logical-attempt' } : {}),
        })
        .catch((e: unknown) => e);
      expect(error).toMatchObject({ businessCode: 1113, retryable: false });
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(fallbackCall).not.toHaveBeenCalled();
      expect(recordFailure).not.toHaveBeenCalled();
      expect(recordCost).toHaveBeenCalledTimes(1);
      expect(recordCost.mock.calls[0]?.[0]).not.toHaveProperty('meta');
      if (error instanceof ProviderResponseError) {
        expectNoRawBody(error);
        if (accounted) expect(error.physicalAttempts?.[0]?.usage).toBeUndefined();
      }
    },
  );
});

describe('bounded HTTP error parsing', () => {
  it('accepts at most2KiB of complete JSON and refuses an oversized body even if its prefix has a valid code', async () => {
    const raw = JSON.stringify({ error: { code: '1113', message: sentinel } });
    const within = await zaiError(new Response(raw.padEnd(2048), { status: 429 }));
    expect(within.businessCode).toBe(1113);
    const tooLarge = await zaiError(new Response(raw.padEnd(2049), { status: 429 }));
    expect(tooLarge.businessCode).toBeUndefined();
    expect(isTransientProviderError(tooLarge)).toBe(true);
    expectNoRawBody(tooLarge);
  });

  it('counts cumulative streamed bytes and cancels oversized error bodies', async () => {
    const cancel = vi.fn();
    const raw = new TextEncoder().encode(
      JSON.stringify({ error: { code: '1113', message: sentinel } }).padEnd(2049),
    );
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(raw.subarray(0, 1024));
        controller.enqueue(raw.subarray(1024));
      },
      cancel,
    });
    const error = await zaiError(new Response(stream, { status: 429 }));
    expect(error.businessCode).toBeUndefined();
    expect(cancel).toHaveBeenCalledTimes(1);
    expectNoRawBody(error);
  });

  it('stalled body and stalled cancellation cannot delay the safe HTTP failure beyond one second', async () => {
    vi.useFakeTimers();
    const cancel = vi.fn(() => new Promise<void>(() => {}));
    const stream = new ReadableStream<Uint8Array>({ cancel });
    const started = Date.now();
    const pending = zaiError(new Response(stream, { status: 429 }));
    await vi.advanceTimersByTimeAsync(999);
    const error = await pending;
    expect(Date.now() - started).toBeLessThanOrEqual(1000);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(error).toMatchObject({ status: 429, retryable: true });
    expect(error.businessCode).toBeUndefined();
    expectNoRawBody(error);
  });

  it('malformed JSON, broken stream, locked stream and malformed UTF8 preserve safe status-only handling', async () => {
    const locked = new Response(errorResponse('1113').body, { status: 429 });
    locked.body!.getReader();
    const responses = [
      new Response(`not-json ${sentinel}`, { status: 429 }),
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new Error(sentinel));
          },
        }),
        { status: 429 },
      ),
      locked,
      new Response(new Uint8Array([0xff, 0xfe]), { status: 429 }),
    ];
    for (const response of responses) {
      const error = await zaiError(response);
      expect(error).toMatchObject({ status: 429, retryable: true });
      expect(error.businessCode).toBeUndefined();
      expectNoRawBody(error);
    }
  });

  it.each([400, 401, 402, 403, 500, 503])(
    'ZAI HTTP%i never consumes an error body',
    async (status) => {
      const readBody = vi.fn(() => {
        throw new Error(sentinel);
      });
      const response = {
        ok: false,
        status,
        get body() {
          return readBody();
        },
      } as unknown as Response;
      const error = await zaiError(response);
      expect(readBody).not.toHaveBeenCalled();
      expect(error.status).toBe(status);
      expect(error.businessCode).toBeUndefined();
      expect(error.retryable).toBeUndefined();
      expectNoRawBody(error);
    },
  );

  it('another OpenAI-compatible provider preserves immediate429 handling without consuming its body', async () => {
    const readBody = vi.fn(() => {
      throw new Error(sentinel);
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 429,
        get body() {
          return readBody();
        },
      })),
    );
    const error = await createDeepSeekProvider('offline-fixture-key')
      .generateText(request)
      .catch((e: unknown) => e);
    expect(readBody).not.toHaveBeenCalled();
    expect(error).toBeInstanceOf(ProviderResponseError);
    if (!(error instanceof ProviderResponseError)) throw new Error('Expected safe provider error');
    expect(error.status).toBe(429);
    expect(error.businessCode).toBeUndefined();
    expect(error.retryable).toBeUndefined();
    expect(isTransientProviderError(error)).toBe(true);
    expectNoRawBody(error);
  });
});
