import { seededRandom } from '@budgettrellis/shared';
import {
  ProviderNotConfiguredError,
  type GenerationMetadata,
  type TextGenerationProvider,
  type TextGenerationRequest,
  type TextGenerationResult,
} from './types';

/**
 * Deterministic mock text provider.
 *
 * Real pipelines (metadata capture, cost rows, QA) run identically to
 * production; only the "model" output is replaced by registered template
 * builders so the platform is fully usable without any API credentials.
 *
 * Builders are registered per task by the content engine, keeping this
 * package generic.
 */
export type MockStructuredBuilder = (vars: Record<string, unknown>, rng: () => number) => unknown;

export class MockTextProvider implements TextGenerationProvider {
  readonly name = 'mock';
  readonly configured = true;
  private readonly builders = new Map<string, MockStructuredBuilder>();

  registerStructuredBuilder(task: string, builder: MockStructuredBuilder): void {
    this.builders.set(task, builder);
  }

  async generateText(req: TextGenerationRequest): Promise<TextGenerationResult<string>> {
    const builder = this.builders.get(req.task);
    const text = builder
      ? JSON.stringify(builder({}, seededRandom(req.task)))
      : `MOCK[${req.task}] ${req.prompt}`;
    return { data: text, meta: this.meta(req, text.length) };
  }

  async generateStructured<T>(req: TextGenerationRequest): Promise<TextGenerationResult<T>> {
    const builder = this.builders.get(req.task);
    if (!builder) {
      throw new ProviderNotConfiguredError(
        'mock',
        `structured task "${req.task}" (no mock builder registered)`,
      );
    }
    const rng = seededRandom(`${req.task}:${req.prompt}`);
    const data = builder(req.variables ?? {}, rng) as T;
    return { data, meta: this.meta(req, JSON.stringify(data).length) };
  }

  private meta(req: TextGenerationRequest, chars: number): GenerationMetadata {
    const inputTokens = Math.ceil(req.prompt.length / 4);
    const outputTokens = Math.ceil(chars / 4);
    return {
      provider: this.name,
      model: 'mock-template-v1',
      promptVersion: req.promptVersion,
      timestamp: new Date().toISOString(),
      inputTokens,
      outputTokens,
      estimatedCostUsd: 0,
    };
  }
}
