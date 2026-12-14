/** Verified official transport/model capability allowlist; unknown models fail closed.
 * https://api-docs.deepseek.com/guides/vision/ (2026-09-20)
 * https://docs.z.ai/guides/vlm/glm-4.6v (2026-09-20)
 * Account availability still requires a separately authorized live proof.
 */
export const VISION_MODELS: Readonly<Record<string, readonly string[]>> = {
  deepseek: ['deepseek-flash'],
  zai: ['glm-4.6v', 'glm-4.6v-flash', 'glm-4.6v-flashx'],
};
export function modelSupportsImages(provider: string, model: string): boolean {
  return VISION_MODELS[provider]?.includes(model) ?? false;
}
