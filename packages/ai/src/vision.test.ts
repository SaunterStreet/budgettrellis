import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  createDeepSeekProvider,
  createZaiProvider,
  modelSupportsImages,
  OpenAiCompatTextProvider,
} from './index';
afterEach(() => vi.unstubAllGlobals());
describe('bounded vision transport', () => {
  it('allows only explicitly verified image-capable models', () => {
    expect(modelSupportsImages('deepseek', 'deepseek-flash')).toBe(true);
    expect(modelSupportsImages('zai', 'glm-4.6v')).toBe(true);
    expect(modelSupportsImages('zai', 'glm-5.3')).toBe(false);
    expect(modelSupportsImages('unknown', 'vision')).toBe(false);
  });
  it('refuses image input before fetch for a text-only route', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(
      createZaiProvider('test-key', 'glm-5.3').generateStructured({
        task: 'qa',
        promptVersion: 'v1',
        prompt: 'json',
        images: [{ mimeType: 'image/png', bytes: Buffer.from('owned') }],
      }),
    ).rejects.toThrow(/capability/);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('sends one separate image content block; records reported image usage', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }],
        usage: {
          prompt_tokens: 200,
          completion_tokens: 20,
          prompt_tokens_details: { image_tokens: 120 },
        },
      }),
    });
    vi.stubGlobal('fetch', fetch);
    const r = await createDeepSeekProvider('test-key').generateStructured({
      task: 'qa',
      promptVersion: 'v1',
      prompt: 'compact json',
      images: [{ mimeType: 'image/jpeg', bytes: Buffer.from('owned') }],
      maxOutputTokens: 100,
    });
    const body = JSON.parse(fetch.mock.calls[0]![1].body);
    expect(body.messages[0].content[0]).toEqual({ type: 'text', text: 'compact json' });
    expect(body.messages[0].content[1].type).toBe('image_url');
    expect(r.meta).toMatchObject({
      inputTokens: 200,
      outputTokens: 20,
      imageTokens: 120,
      imageEvaluations: 1,
    });
  });
  it('rejects oversized/multiple payloads without calls', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const provider = new OpenAiCompatTextProvider({
      providerName: 'test',
      baseUrl: 'https://invalid',
      apiKey: 'test',
      model: 'vision',
      supportsImages: true,
    });
    await expect(
      provider.generateStructured({
        task: 'qa',
        promptVersion: 'v1',
        prompt: 'json',
        images: [{ mimeType: 'image/png', bytes: Buffer.alloc(1_000_001) }],
      }),
    ).rejects.toThrow(/bounded/);
    expect(fetch).not.toHaveBeenCalled();
  });
});
