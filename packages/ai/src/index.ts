import { GeminiTextProvider } from './gemini';
import { MockTextProvider } from './mock';
import { MockImageProvider, UnconfiguredVideoProvider } from './media-providers';
import type {
  ImageGenerationProvider,
  TextGenerationProvider,
  VideoGenerationProvider,
} from './types';

export * from './types';
export { MockTextProvider, GeminiTextProvider, MockImageProvider, UnconfiguredVideoProvider };
export { OpenAiCompatTextProvider, extractJson, isTransientStatus } from './openai-compatible';
export { createDeepSeekProvider } from './deepseek';
export { createZaiProvider } from './zai';
export { RunwayImageProvider, RUNWAY_MODEL_CREDITS } from './runway';
export type { RunwayTaskStatus } from './runway';
export * from './crypto';
export {
  AI_TASKS,
  RoutedTextProvider,
  circuitDecision,
  circuitAfterFailure,
  isTransientProviderError,
  type AiTask,
  type CircuitStore,
  type CircuitSnapshot,
  type CostRecorder,
} from './control-plane';

/**
 * Provider selection by environment.
 *
 * - `AI_TEXT_PROVIDER=gemini` -> Gemini (requires GEMINI_API_KEY; if the key
 *   is missing the returned provider reports `configured:false` and every
 *   call throws ProviderNotConfiguredError so UI can say exactly that).
 * - `AI_TEXT_PROVIDER=mock` -> deterministic mock.
 * - unset -> Gemini when a key exists, otherwise the mock.
 */
export function createTextProvider(): TextGenerationProvider {
  const selection = process.env['AI_TEXT_PROVIDER'];
  if (selection === 'gemini') return new GeminiTextProvider();
  if (selection === 'mock') return new MockTextProvider();
  return process.env['GEMINI_API_KEY'] ? new GeminiTextProvider() : new MockTextProvider();
}

export function createImageProvider(): ImageGenerationProvider {
  return new MockImageProvider();
}

export function createVideoProvider(): VideoGenerationProvider {
  return new UnconfiguredVideoProvider();
}
export * from './capabilities';
