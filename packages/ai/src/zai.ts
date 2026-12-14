import { modelSupportsImages } from './capabilities';
import { OpenAiCompatTextProvider } from './openai-compatible';

/**
 * Z.AI — verified against current official docs (docs.z.ai):
 * - base https://api.z.ai/api/paas/v4 (OpenAI-compatible /chat/completions)
 * - glm-5.3: reasoning ALWAYS enabled (thinking.type "disabled" is rejected);
 *   steer with reasoning_effort low|high|max. We pin "low" for cost.
 * - structured output: response_format {"type":"json_object"} with the JSON
 *   shape described in the system prompt (our prompts already do this)
 * - 1M context / 128K output on glm-5.3
 */
export function createZaiProvider(
  apiKey: string | undefined,
  model = process.env['ZAI_MODEL'] ?? 'glm-5.3',
) {
  return new OpenAiCompatTextProvider({
    providerName: 'zai',
    baseUrl: 'https://api.z.ai/api/paas/v4',
    apiKey,
    supportsImages: modelSupportsImages('zai', model),
    model,
    // Official API list rates verified 2026-10-03. Conservative uncached
    // token estimate; account discounts/cache rates are not invented.
    estimateCostUsd: ['glm-5.3', 'glm-5.3-flash', 'glm-5.3-flashx'].includes(model)
      ? (i, o) =>
          Math.round(
            ((i / 1e6) * (model === 'glm-5.3' ? 1.4 : model === 'glm-5.3-flash' ? 0.15 : 0.37) +
              (o / 1e6) * (model === 'glm-5.3' ? 4.4 : model === 'glm-5.3-flash' ? 0.5 : 1.25)) *
              1e6,
          ) / 1e6
      : undefined,
    extraBody: (req) => {
      if (model.startsWith('glm-5.3')) {
        // glm-5.3 rejects thinking.type:"disabled"; low effort keeps tokens down.
        return { reasoning_effort: 'low', thinking: { type: 'enabled' } };
      }
      return req.thinkingBudget === 0 ? { thinking: { type: 'disabled' } } : {};
    },
  });
}
