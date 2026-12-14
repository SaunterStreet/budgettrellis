import { modelSupportsImages } from './capabilities';
import { OpenAiCompatTextProvider } from './openai-compatible';

/** Round to 6 decimals to avoid float noise in stored estimates. */
const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

/**
 * DeepSeek — verified against current official docs (api-docs.deepseek.com):
 * - base https://api.deepseek.com (OpenAI-compatible /chat/completions)
 * - models: deepseek-flash (cheap+fast, default) and deepseek-v4-pro;
 *   legacy deepseek-chat/deepseek-reasoner names are retired
 * - JSON mode: response_format {"type":"json_object"}; prompt must contain
 *   "json" (all our versioned prompts do)
 * - pricing is peak/off-peak split; we use the conservative PEAK rates for
 *   estimates: flash $0.30/M in, $1.20/M out (labeled estimates, never bills)
 */
export function createDeepSeekProvider(
  apiKey: string | undefined,
  model = process.env['DEEPSEEK_MODEL'] ?? 'deepseek-flash',
) {
  return new OpenAiCompatTextProvider({
    providerName: 'deepseek',
    baseUrl: 'https://api.deepseek.com',
    apiKey,
    supportsImages: modelSupportsImages('deepseek', model),
    model,
    estimateCostUsd:
      model === 'deepseek-flash' ? (i, o) => round6((i / 1e6) * 0.3 + (o / 1e6) * 1.2) : undefined, // v4-pro pricing not verifiable from official docs; show Unavailable
    // Production incident root cause: deepseek-flash thinking defaults to
    // ENABLED (effort high) and reasoning tokens COUNT toward max_tokens
    // (verified live: finish_reason=length with 360/384 tokens reasoning and
    // content truncated to 71 chars). Article-length requests exhausted the
    // 8192 budget on reasoning and returned empty content. The content
    // pipeline does not need thinking — deterministic financial math lives
    // in code and is recomputed by QA — so disable it unless a request
    // explicitly passes thinkingBudget > 0.
    extraBody: (req) =>
      req.thinkingBudget && req.thinkingBudget > 0
        ? {
            thinking: { type: 'enabled' },
            ...(req.thinkingEffort ? { reasoning_effort: req.thinkingEffort } : {}),
          }
        : { thinking: { type: 'disabled' } },
  });
}
