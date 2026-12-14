/**
 * AI provider abstraction.
 *
 * The platform must never be tightly coupled to one vendor. Providers are
 * selected by environment (`AI_TEXT_PROVIDER`, presence of API keys) and
 * always degrade gracefully: a missing credential surfaces as
 * `ProviderNotConfiguredError`, never as a crash.
 */

export interface GenerationMetadata {
  provider: string;
  model: string;
  promptVersion: string;
  timestamp: string;
  inputTokens?: number;
  outputTokens?: number;
  /** Provider-reported total, including thinking; absent if not supplied. */
  totalTokens?: number;
  thinkingTokens?: number;
  imageTokens?: number;
  imageEvaluations?: number;
  tokenUsageSource?: 'provider' | 'estimated';
  /** Operator-declared pricing tier, not a billing receipt from Google. */
  pricingTier?: 'free' | 'paid';
  /** Always an estimate; labeled as such everywhere it is displayed. */
  estimatedCostUsd?: number;
  /** Round-trip request latency when measured. */
  latencyMs?: number;
  /** Additional bounded fresh-source review, never a provenance override. */
  sourceUtilityReview?: GenerationMetadata;
  /** One malformed receipt repaired on the same unchanged source candidate. */
  sourceUtilityReviewReceiptRecovery?: {
    used: true;
    reason: 'SCHEMA' | 'QUOTE';
    firstMeta: GenerationMetadata;
  };
  /** Bounded replacement of a new package brief rejected by the contract. */
  /** Completed length-truncated planning response recovered once without thinking. */
  /** Checkpoint marker for a paid critic completion that returned no verdict. */
  criticCompletionFailure?: 'LENGTH_TRUNCATED';
  completionRecovery?: { used: true; reason: 'LENGTH_TRUNCATED'; firstMeta: GenerationMetadata };
  packagePlanningRetry?: { used: true; reasons: string[]; firstMeta: GenerationMetadata };
  /** Opt-in accounting receipts for every physical route call, including
   * intermediate failures. Never prompt, response content or configuration. */
  physicalAttempts?: ProviderAttemptReceipt[];
}

export type ProviderAttemptUsage = Pick<
  GenerationMetadata,
  | 'provider'
  | 'model'
  | 'promptVersion'
  | 'timestamp'
  | 'inputTokens'
  | 'outputTokens'
  | 'totalTokens'
  | 'thinkingTokens'
  | 'tokenUsageSource'
  | 'pricingTier'
  | 'estimatedCostUsd'
  | 'latencyMs'
>;
export interface ProviderAttemptReceipt {
  accountingKey: string;
  attemptOrdinal: number;
  idempotencyKey: string;
  costId?: string;
  provider: string;
  model: string;
  task: string;
  success: boolean;
  usage?: ProviderAttemptUsage;
  fallbackReason?: string;
  latencyMs?: number;
}

/** Logical keys are code-owned and persisted before any paid request. */
export function physicalAttemptAccountingKey(accountingKey: string, attemptOrdinal: number) {
  if (
    !/^[A-Za-z0-9:._-]{1,512}$/.test(accountingKey) ||
    !Number.isInteger(attemptOrdinal) ||
    attemptOrdinal < 1 ||
    attemptOrdinal > 3
  )
    throw new Error('Invalid logical provider accounting key or physical attempt ordinal.');
  return `${accountingKey}:attempt:${attemptOrdinal}`;
}

export interface ReviewImage {
  /** Owned final creative; in-memory only, never queue/metadata/prompt text. */
  mimeType: 'image/png' | 'image/jpeg';
  bytes: Buffer;
}

export interface TextGenerationRequest {
  /** Optional stable logical call key; only new durable stages opt in. */
  accountingKey?: string;
  images?: readonly ReviewImage[];
  /** Prompt template key, e.g. "article.generate". */
  task: string;
  promptVersion: string;
  /** Fully-rendered user instruction (templates resolved before this call). */
  prompt: string;
  /** Structured inputs — used by deterministic mock builders and metadata. */
  variables?: Record<string, unknown>;
  system?: string;
  /** Expected top-level JSON keys — used for provider-side schema hints. */
  schemaHint?: Record<string, unknown>;
  temperature?: number;
  maxOutputTokens?: number;
  /** Optional Gemini 2.5 budget; zero avoids reasoning spend for connectivity probes. */
  thinkingBudget?: number;
  /** Optional effort for backends supporting it; thinking still requires an
   * explicit positive budget. Output-token limits include reasoning tokens. */
  thinkingEffort?: 'low' | 'high' | 'max';
}

export interface TextGenerationResult<T> {
  data: T;
  meta: GenerationMetadata;
}

export interface TextGenerationProvider {
  readonly name: string;
  readonly configured: boolean;
  generateText(req: TextGenerationRequest): Promise<TextGenerationResult<string>>;
  generateStructured<T>(req: TextGenerationRequest): Promise<TextGenerationResult<T>>;
}

export interface ImageGenerationRequest {
  prompt: string;
  width: number;
  height: number;
}

export interface ImageGenerationResult {
  /** PNG bytes when the provider returns raster output. */
  png: Buffer | null;
  /** SVG source when the provider (or mock) produces vector output. */
  svg: string | null;
  meta: GenerationMetadata;
}

export interface ImageGenerationProvider {
  readonly name: string;
  readonly configured: boolean;
  generateImage(req: ImageGenerationRequest): Promise<ImageGenerationResult>;
}

export interface VideoGenerationRequest {
  prompt: string;
  durationSeconds: number;
}

export interface VideoGenerationResult {
  /** Storage-ready bytes if synchronous; null when the provider is async. */
  bytes: Buffer | null;
  /** Remote asset URL for async providers to poll later. */
  remoteUrl: string | null;
  meta: GenerationMetadata;
}

export interface VideoGenerationProvider {
  readonly name: string;
  readonly configured: boolean;
  generateVideo(req: VideoGenerationRequest): Promise<VideoGenerationResult>;
}

export class ProviderNotConfiguredError extends Error {
  constructor(provider: string, operation: string) {
    super(
      `AI provider "${provider}" is not configured — set its environment credentials to use ${operation}.`,
    );
    this.name = 'ProviderNotConfiguredError';
  }
}

export class ProviderResponseError extends Error {
  physicalAttempts?: ProviderAttemptReceipt[];
  constructor(
    provider: string,
    message: string,
    readonly status?: number,
    readonly detail?: string,
    /** Paid usage only; never a response body, request or reasoning text. */
    readonly metadata?: GenerationMetadata,
    /** Allowlisted provider business code only; never raw provider error copy. */
    readonly businessCode?: number,
    /** Provider-specific permanent quota/access failures can override HTTP retry semantics. */
    readonly retryable?: boolean,
  ) {
    super(`Provider "${provider}" failed: ${message}`);
    this.name = 'ProviderResponseError';
  }
}

/** A provider call completed, but its accounting/circuit checkpoint could not
 * be confirmed. This is not a provider failure and must never trigger another
 * paid route attempt or automatic replay of the logical call. */
export class ProviderAccountingError extends Error {
  constructor(
    readonly physicalAttempts: ProviderAttemptReceipt[],
    readonly metadata?: GenerationMetadata,
  ) {
    super('Provider outcome accounting could not be confirmed; refuse duplicate spend.');
    this.name = 'ProviderAccountingError';
  }
}

/** A completed, paid response whose final content is not parseable JSON.
 * Retain final content and usage for bounded authoring diagnostics, never
 * request headers, credentials, prompts or provider configuration. */
export class StructuredOutputError extends ProviderResponseError {
  constructor(
    provider: string,
    readonly output: TextGenerationResult<string>,
  ) {
    super(provider, 'returned invalid JSON for a structured request');
    this.name = 'ProviderResponseError';
  }
}
