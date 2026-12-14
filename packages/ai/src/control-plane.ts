import {
  ProviderNotConfiguredError,
  ProviderResponseError,
  StructuredOutputError,
  ProviderAccountingError,
  physicalAttemptAccountingKey,
  type ProviderAttemptReceipt,
  type ProviderAttemptUsage,
  type TextGenerationProvider,
  type TextGenerationRequest,
  type TextGenerationResult,
} from './types';

/**
 * AI Control Plane core: routed generation with transient-only fallback,
 * bounded attempts, and a persistent circuit breaker.
 *
 * The circuit store and cost recorder are injected so this module stays
 * pure and testable; production implementations live in services/ai-settings.
 */

export type AiTask =
  | 'BRIEF_GENERATION'
  | 'ARTICLE_GENERATION'
  | 'CREATIVE_CONCEPT_GENERATION'
  | 'CREATIVE_COPY'
  | 'CREATIVE_DIRECTION'
  | 'CREATIVE_VISUAL_QA'
  | 'CONTENT_QA'
  | 'QA_REPAIR'
  | 'EXPERIMENT_ANALYSIS'
  | 'SEO_METADATA'
  | 'PIN_TITLE_DESCRIPTION';

export const AI_TASKS: AiTask[] = [
  'BRIEF_GENERATION',
  'ARTICLE_GENERATION',
  'CREATIVE_CONCEPT_GENERATION',
  'CREATIVE_COPY',
  'CREATIVE_DIRECTION',
  'CREATIVE_VISUAL_QA',
  'CONTENT_QA',
  'QA_REPAIR',
  'EXPERIMENT_ANALYSIS',
];

export interface CircuitSnapshot {
  state: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  consecutiveFailures: number;
  openedAt?: Date | null;
}

export interface CircuitStore {
  /** Called before a provider attempt; may return a snapshot that bars the call. */
  check(provider: string, model: string): Promise<CircuitSnapshot | null>;
  /** Record a transient provider failure. */
  recordFailure(provider: string, model: string, reason: string): Promise<void>;
  /** Record success (closes the circuit). */
  recordSuccess(provider: string, model: string): Promise<void>;
}

export interface CostRecorder {
  /** Persist usage/cost for one provider attempt (success or failure). */
  record(input: {
    provider: string;
    model: string;
    task: string;
    meta?: TextGenerationResult<unknown>['meta'];
    success: boolean;
    fallbackReason?: string;
    latencyMs?: number;
    accountingKey?: string;
    attemptOrdinal?: number;
  }): Promise<void | { id: string }>;
}

/** Fallback ONLY for provider-side transient conditions (A5). */
export function isTransientProviderError(error: unknown): boolean {
  if (error instanceof ProviderNotConfiguredError) return false;
  if (!(error instanceof ProviderResponseError)) return false; // zod/validation/programming bugs stay put
  if (error.retryable === false) return false;
  const status = error.status;
  if (typeof status !== 'number') return false; // empty completion / parse issues are content problems
  return (
    status === 408 ||
    status === 429 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status >= 500
  );
}

const CIRCUIT_THRESHOLD = 4; // consecutive transient failures -> OPEN
const CIRCUIT_COOLDOWN_MS = 10 * 60_000; // OPEN -> HALF_OPEN after 10 minutes

export function circuitDecision(
  snapshot: { state: string; consecutiveFailures: number; openedAt?: Date | null } | null,
  now = new Date(),
): { allow: boolean; state: 'CLOSED' | 'OPEN' | 'HALF_OPEN' } {
  if (!snapshot || snapshot.state === 'CLOSED') return { allow: true, state: 'CLOSED' };
  if (snapshot.state === 'OPEN') {
    const openedAt = snapshot.openedAt?.getTime() ?? 0;
    if (now.getTime() - openedAt >= CIRCUIT_COOLDOWN_MS) return { allow: true, state: 'HALF_OPEN' };
    return { allow: false, state: 'OPEN' };
  }
  return { allow: true, state: 'HALF_OPEN' }; // HALF_OPEN: one probe attempt allowed
}

export function circuitAfterFailure(consecutiveFailures: number, now = new Date()) {
  const failures = consecutiveFailures + 1;
  return failures >= CIRCUIT_THRESHOLD
    ? { state: 'OPEN' as const, consecutiveFailures: failures, openedAt: now }
    : { state: 'CLOSED' as const, consecutiveFailures: failures, openedAt: null };
}

/**
 * A TextGenerationProvider that routes across an ordered provider list.
 * Implements the same interface as real providers, so content-engine's
 * generateBrief/generateArticle work unchanged.
 */
export class RoutedTextProvider implements TextGenerationProvider {
  readonly name = 'routed';
  readonly configured: boolean;

  constructor(
    private readonly task: AiTask,
    private readonly candidates: {
      label: string;
      provider: TextGenerationProvider;
      model: string;
    }[],
    private readonly circuit: CircuitStore,
    private readonly cost: CostRecorder,
  ) {
    this.configured = candidates.some((c) => c.provider.configured);
  }

  async generateText(req: TextGenerationRequest): Promise<TextGenerationResult<string>> {
    const { result } = await this.attempt(req, 'text');
    return result as TextGenerationResult<string>;
  }

  async generateStructured<T>(req: TextGenerationRequest): Promise<TextGenerationResult<T>> {
    const { result } = await this.attempt(req, 'structured');
    return result as TextGenerationResult<T>;
  }

  private async attempt(
    req: TextGenerationRequest,
    mode: 'text' | 'structured',
  ): Promise<{ result: TextGenerationResult<unknown> }> {
    if (req.accountingKey !== undefined) return this.accountedAttempt(req, mode);
    if (this.candidates.length === 0)
      throw new ProviderNotConfiguredError('routed', `no providers configured for ${this.task}`);
    let lastError: unknown;
    let attempts = 0;

    for (const candidate of this.candidates) {
      if (!candidate.provider.configured) continue; // unconfigured providers are skipped, not errors
      if (attempts >= 3) break; // bound total attempts across the route
      const snap = await this.circuit.check(candidate.label, candidate.model);
      const decision = circuitDecision(snap);
      if (!decision.allow) {
        await this.cost.record({
          provider: candidate.label,
          model: candidate.model,
          task: this.task,
          success: false,
          fallbackReason: `circuit ${decision.state}`,
        });
        continue;
      }
      attempts += 1;
      try {
        const result =
          mode === 'text'
            ? await candidate.provider.generateText(req)
            : await candidate.provider.generateStructured(req);
        await this.circuit.recordSuccess(candidate.label, candidate.model);
        await this.cost.record({
          provider: candidate.label,
          model: candidate.model,
          task: this.task,
          meta: result.meta,
          success: true,
          latencyMs: result.meta.latencyMs,
        });
        return { result: result as TextGenerationResult<unknown> };
      } catch (error) {
        lastError = error;
        const transient = isTransientProviderError(error);
        const paidMeta =
          error instanceof StructuredOutputError
            ? error.output.meta
            : error instanceof ProviderResponseError
              ? error.metadata
              : undefined;
        await this.cost.record({
          provider: candidate.label,
          model: candidate.model,
          task: this.task,
          success: false,
          ...(paidMeta ? { meta: paidMeta } : {}),
          fallbackReason: transient ? reasonOf(error) : undefined,
          latencyMs: paidMeta?.latencyMs,
        });
        if (transient) {
          await this.circuit.recordFailure(candidate.label, candidate.model, reasonOf(error));
          continue; // fall back to the next provider
        }
        throw error; // permanent/content error: do NOT fall back (A5)
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new ProviderResponseError('routed', 'all providers failed');
  }

  /** The provider call alone is inside its error boundary. Durable receipt
   * failures happen afterwards, so they cannot accidentally open fallback. */
  private async accountedAttempt(
    req: TextGenerationRequest,
    mode: 'text' | 'structured',
  ): Promise<{ result: TextGenerationResult<unknown> }> {
    physicalAttemptAccountingKey(req.accountingKey!, 1);
    if (this.candidates.length === 0)
      throw new ProviderNotConfiguredError('routed', `no providers configured for ${this.task}`);
    const receipts: ProviderAttemptReceipt[] = [];
    let lastError: unknown;
    for (const candidate of this.candidates) {
      if (!candidate.provider.configured) continue;
      if (receipts.length >= 3) break;
      const decision = circuitDecision(await this.circuit.check(candidate.label, candidate.model));
      if (!decision.allow) {
        await this.cost.record({
          provider: candidate.label,
          model: candidate.model,
          task: this.task,
          success: false,
          fallbackReason: `circuit ${decision.state}`,
        });
        continue;
      }
      let result: TextGenerationResult<unknown> | undefined, error: unknown;
      try {
        result =
          mode === 'text'
            ? await candidate.provider.generateText(req)
            : await candidate.provider.generateStructured(req);
      } catch (caught) {
        error = caught;
      }
      const meta = result?.meta ?? providerErrorMetadata(error),
        transient = error !== undefined && isTransientProviderError(error),
        ordinal = receipts.length + 1,
        receipt: ProviderAttemptReceipt = {
          accountingKey: req.accountingKey!,
          attemptOrdinal: ordinal,
          idempotencyKey: physicalAttemptAccountingKey(req.accountingKey!, ordinal),
          provider: candidate.label,
          model: candidate.model,
          task: this.task,
          success: result !== undefined,
          ...(meta ? { usage: attemptUsage(meta) } : {}),
          ...(transient ? { fallbackReason: reasonOf(error) } : {}),
          ...(meta?.latencyMs !== undefined ? { latencyMs: meta.latencyMs } : {}),
        };
      receipts.push(receipt);
      try {
        const cost = await this.cost.record({
          provider: candidate.label,
          model: candidate.model,
          task: this.task,
          success: receipt.success,
          ...(meta ? { meta } : {}),
          fallbackReason: receipt.fallbackReason,
          latencyMs: receipt.latencyMs,
          accountingKey: receipt.accountingKey,
          attemptOrdinal: ordinal,
        });
        if (cost) receipt.costId = cost.id;
        if (result) await this.circuit.recordSuccess(candidate.label, candidate.model);
        else if (transient)
          await this.circuit.recordFailure(candidate.label, candidate.model, reasonOf(error));
      } catch {
        throw new ProviderAccountingError(structuredClone(receipts), meta);
      }
      if (result)
        return {
          result: {
            ...result,
            meta: { ...result.meta, physicalAttempts: structuredClone(receipts) },
          },
        };
      lastError = attachAttemptReceipts(error, receipts);
      if (!transient) throw lastError;
    }
    throw lastError instanceof Error
      ? lastError
      : new ProviderResponseError('routed', 'all providers failed');
  }
}

function providerErrorMetadata(error: unknown) {
  return error instanceof StructuredOutputError
    ? error.output.meta
    : error instanceof ProviderResponseError
      ? error.metadata
      : undefined;
}

function attemptUsage(meta: TextGenerationResult<unknown>['meta']): ProviderAttemptUsage {
  const usage: ProviderAttemptUsage = {
    provider: meta.provider,
    model: meta.model,
    promptVersion: meta.promptVersion,
    timestamp: meta.timestamp,
  };
  for (const key of [
    'inputTokens',
    'outputTokens',
    'totalTokens',
    'thinkingTokens',
    'tokenUsageSource',
    'pricingTier',
    'estimatedCostUsd',
    'latencyMs',
  ] as const)
    if (meta[key] !== undefined) Object.assign(usage, { [key]: meta[key] });
  return usage;
}

function attachAttemptReceipts(error: unknown, receipts: ProviderAttemptReceipt[]) {
  if (error instanceof ProviderResponseError) {
    error.physicalAttempts = structuredClone(receipts);
    const meta = providerErrorMetadata(error);
    if (meta) meta.physicalAttempts = structuredClone(receipts);
  }
  return error;
}

function reasonOf(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 200);
  return 'unknown provider error';
}
