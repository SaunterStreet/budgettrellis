import {
  ProviderNotConfiguredError,
  ProviderResponseError,
  type GenerationMetadata,
  type TextGenerationProvider,
  type TextGenerationRequest,
  type TextGenerationResult,
} from './types';

interface GeminiUsage {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
}

interface GeminiResponse {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    finishReason?: string;
  }[];
  usageMetadata?: GeminiUsage;
  error?: { message?: string; status?: string };
}

/**
 * Google Gemini text provider over the public REST API (no SDK dependency).
 * Requires `GEMINI_API_KEY`; every method fails fast with
 * `ProviderNotConfiguredError` when the key is absent.
 */
/** Documented, non-sensitive reason hints for common Gemini HTTP statuses. */
const HTTP_REASON_HINTS: Record<number, string> = {
  400: 'invalid request',
  401: 'authentication rejected',
  403: 'permission denied or quota project missing',
  404: 'model not available for this key',
  429: 'rate or resource limit reached',
  500: 'internal provider error',
  503: 'model overloaded — usually temporary, retry later',
  504: 'provider timeout',
};

export class GeminiTextProvider implements TextGenerationProvider {
  readonly name = 'gemini';
  readonly configured: boolean;

  constructor(
    private readonly apiKey: string | undefined = process.env['GEMINI_API_KEY'],
    // Model choice is env-driven (GEMINI_MODEL). The default tracks the model
    // verified live for this key: 2.5-flash 404s for newer keys; 3.6-flash
    // served repeated 503 "high demand" during a production incident, while
    // 3.5-flash (same limits, stable) passed a structured-output smoke.
    private readonly model: string = process.env['GEMINI_MODEL'] ?? 'gemini-3.5-flash',
    private readonly pricingTier: string = process.env['GEMINI_PRICING_TIER'] ?? 'paid',
  ) {
    if (!['free', 'paid'].includes(pricingTier))
      throw new Error('GEMINI_PRICING_TIER must be free or paid');
    this.configured = Boolean(apiKey);
  }

  async generateText(req: TextGenerationRequest): Promise<TextGenerationResult<string>> {
    const { text, usage } = await this.call(req);
    return { data: text, meta: this.meta(req, text, usage) };
  }

  async generateStructured<T>(req: TextGenerationRequest): Promise<TextGenerationResult<T>> {
    const { text, usage } = await this.call({ ...req, forceJson: true });
    let data: T;
    try {
      data = JSON.parse(text) as T;
    } catch {
      throw new ProviderResponseError(this.name, 'returned invalid JSON for a structured request');
    }
    return { data, meta: this.meta(req, text, usage) };
  }

  /** Gemini 3 removed thinkingBudget in favor of discrete levels and cannot fully disable thinking. */
  private thinkingConfig(budget: number | undefined): Record<string, unknown> | undefined {
    if (budget === undefined) return undefined;
    if (this.model.startsWith('gemini-3')) {
      return { thinkingLevel: budget === 0 ? 'low' : 'high' };
    }
    return { thinkingBudget: budget };
  }

  private async call(
    req: TextGenerationRequest & { forceJson?: boolean },
  ): Promise<{ text: string; usage?: GeminiUsage }> {
    if (req.images?.length)
      throw new ProviderResponseError(this.name, 'image transport not enabled for this adapter');
    if (!this.apiKey) throw new ProviderNotConfiguredError(this.name, 'text generation');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`;
    const thinking = this.thinkingConfig(req.thinkingBudget);
    const body: Record<string, unknown> = {
      contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
      generationConfig: {
        temperature: req.temperature ?? 0.7,
        maxOutputTokens: req.maxOutputTokens ?? 8192,
        ...(thinking ? { thinkingConfig: thinking } : {}),
        ...(req.forceJson ? { responseMimeType: 'application/json' } : {}),
      },
    };
    if (req.system) {
      body['systemInstruction'] = { parts: [{ text: req.system }] };
    }

    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(120_000),
      });
    } catch {
      // Do not retain raw request errors, URLs, headers or provider response bodies.
      throw new ProviderResponseError(this.name, 'network failure or timeout');
    }

    const json = (await res.json().catch(() => ({}))) as GeminiResponse;

    if (!res.ok) {
      // Static reason hints only — raw provider bodies are never retained
      // (they may echo request content). Hints come from Google's documented
      // status semantics, e.g. 503 UNAVAILABLE = model capacity/demand.
      const hint = HTTP_REASON_HINTS[res.status];
      throw new ProviderResponseError(
        this.name,
        `HTTP ${res.status}${hint ? ` (${hint})` : ''}`,
        res.status,
      );
    }
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    if (!text.trim()) {
      throw new ProviderResponseError(this.name, 'empty completion', res.status);
    }
    if (json.candidates?.[0]?.finishReason && json.candidates[0].finishReason !== 'STOP')
      throw new ProviderResponseError(this.name, 'Incomplete or blocked completion');
    return { text, usage: json.usageMetadata };
  }

  private meta(
    req: TextGenerationRequest,
    output: string,
    usage?: GeminiUsage,
  ): GenerationMetadata {
    const inputTokens = usage?.promptTokenCount ?? Math.ceil(req.prompt.length / 4);
    const outputTokens =
      (usage?.candidatesTokenCount ?? Math.ceil(output.length / 4)) +
      (usage?.thoughtsTokenCount ?? 0);
    return {
      provider: this.name,
      model: this.model,
      promptVersion: req.promptVersion,
      timestamp: new Date().toISOString(),
      inputTokens,
      outputTokens,
      totalTokens: usage?.totalTokenCount,
      thinkingTokens: usage?.thoughtsTokenCount,
      tokenUsageSource:
        usage?.promptTokenCount !== undefined && usage?.candidatesTokenCount !== undefined
          ? 'provider'
          : 'estimated',
      pricingTier: this.pricingTier as 'free' | 'paid',
      estimatedCostUsd:
        this.pricingTier === 'free'
          ? 0
          : this.model === 'gemini-2.5-flash'
            ? estimateGeminiCostUsd(inputTokens, outputTokens)
            : undefined,
    };
  }
}

/** Rough list-price estimate; actual billing happens in Google Cloud. */
function estimateGeminiCostUsd(inputTokens: number, outputTokens: number): number {
  const inPer1M = 0.3;
  const outPer1M = 2.5;
  return (
    Math.round(
      (inputTokens / 1_000_000) * inPer1M * 1e6 + (outputTokens / 1_000_000) * outPer1M * 1e6,
    ) / 1e6
  );
}
