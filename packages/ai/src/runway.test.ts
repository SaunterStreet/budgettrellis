import { afterEach, expect, it, vi } from 'vitest';
import {
  RunwayImageProvider,
  RUNWAY_MODEL_CREDITS,
  RUNWAY_MODELS_REQUIRING_REFERENCES,
} from './runway';

afterEach(() => vi.unstubAllGlobals());

it('sends the schema-valid request: model, promptText, ratio, seed — no string contentModeration', async () => {
  const mock = vi.fn(async () => Response.json({ id: 'task_123' }));
  vi.stubGlobal('fetch', mock);
  const provider = new RunwayImageProvider('rw-test');
  const { id, creditsCharged } = await provider.createTask({
    prompt: 'calm kitchen table budgeting scene, no text',
    ratio: '1000:1500',
    model: 'muse_image',
    seed: 7,
  });
  expect(id).toBe('task_123');
  expect(creditsCharged).toBe(1); // muse_image = 1 credit
  const [url, init] = mock.mock.calls[0] as unknown as [string, RequestInit];
  expect(String(url)).toBe('https://api.dev.runwayml.com/v1/text_to_image');
  const body = JSON.parse(String(init.body));
  expect(body).toEqual({
    model: 'muse_image',
    promptText: 'calm kitchen table budgeting scene, no text',
    ratio: '1280:1920',
    seed: 7,
  });
  expect(body.contentModeration).toBeUndefined(); // schema expects an object; omitted
});

it('rejects reference-conditional models (gen4_image_turbo) before any request', async () => {
  const mock = vi.fn();
  vi.stubGlobal('fetch', mock);
  const provider = new RunwayImageProvider('rw-test');
  await expect(provider.createTask({ prompt: 'x', model: 'gen4_image_turbo' })).rejects.toThrow(
    /referenceImages/,
  );
  expect(mock).not.toHaveBeenCalled(); // no paid request, no wasted call
});

it('surfaces HTTP 429 as transient-capable status', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 429 })),
  );
  const provider = new RunwayImageProvider('rw-test');
  const err = await provider.createTask({ prompt: 'x' }).catch((e: unknown) => e);
  expect((err as { status?: number }).status).toBe(429);
});

it('polls tasks to SUCCEEDED and exposes temporary output URLs', async () => {
  const states = ['PENDING', 'RUNNING', 'SUCCEEDED'];
  let call = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      const status = states[Math.min(call++, 2)]!;
      return Response.json({
        id: 't1',
        status,
        output: status === 'SUCCEEDED' ? ['https://tmp.example/img.jpg'] : undefined,
      });
    }),
  );
  const provider = new RunwayImageProvider('rw-test');
  const result = await provider.waitForTask('t1', { pollMs: 1, timeoutMs: 1000 });
  expect(result.status).toBe('SUCCEEDED');
  expect(result.output?.[0]).toContain('https://');
});

it('task failure is a terminal error (never retried by the provider)', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ id: 't1', status: 'FAILED', failure: 'moderation' })),
  );
  const provider = new RunwayImageProvider('rw-test');
  await expect(provider.waitForTask('t1', { pollMs: 1 })).rejects.toThrow(/image task failed/);
});

it('credit table matches official pricing (per-image, $0.01/credit)', () => {
  expect(RUNWAY_MODEL_CREDITS['muse_image']).toBe(1);
  expect(RUNWAY_MODEL_CREDITS['gen4_image_turbo']).toBe(2);
  expect(RUNWAY_MODEL_CREDITS['gen4_image']).toBe(5);
  expect(RUNWAY_MODELS_REQUIRING_REFERENCES.has('gen4_image_turbo')).toBe(true);
  expect(RUNWAY_MODELS_REQUIRING_REFERENCES.has('muse_image')).toBe(false);
});

it('maps the 2:3 canvas request to each model closest supported vertical', async () => {
  const mock = vi.fn(async () => Response.json({ id: 't2' }));
  vi.stubGlobal('fetch', mock);
  const provider = new RunwayImageProvider('rw-test');
  await provider.createTask({ prompt: 'scene', model: 'muse_image' });
  const museBody = JSON.parse(
    String((mock.mock.calls[0] as unknown as [string, RequestInit])[1]!.body),
  );
  expect(museBody.ratio).toBe('1280:1920'); // muse's exact 2:3
  await provider.createTask({ prompt: 'scene', model: 'gen4_image' });
  const gen4Body = JSON.parse(
    String((mock.mock.calls[1] as unknown as [string, RequestInit])[1]!.body),
  );
  expect(gen4Body.ratio).toBe('1080:1440'); // natively supported
});
