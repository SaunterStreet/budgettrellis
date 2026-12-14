import {
  ProviderNotConfiguredError,
  ProviderResponseError,
  StructuredOutputError,
  type GenerationMetadata,
  type TextGenerationProvider,
  type TextGenerationRequest,
  type TextGenerationResult,
} from './types';

/**
 * Shared OpenAI-compatible chat-completions adapter.
 *
 * Used by DeepSeek (api.deepseek.com) and Z.AI (api.z.ai/api/paas/v4),
 * both verified against their current official API docs:
 * - POST {base}/chat/completions, Authorization: Bearer <key>
 * - response_format {"type":"json_object"} for JSON mode (prompt must
 *   contain the word "json"; our versioned prompts always do)
 * - usage: { prompt_tokens, completion_tokens } (+ optional reasoning detail)
 */

export interface OpenAiCompatOptions {
  providerName: string;
  baseUrl: string;
  apiKey: string | undefined;
  model: string;
  /** Estimate in USD; absent pricing stays undefined ("Unavailable" in admin). */
  estimateCostUsd?: (inputTokens: number, outputTokens: number) => number | undefined;
  /** Provider-specific extra body merged into the request. */
  extraBody?: (req: TextGenerationRequest) => Record<string, unknown>;
  timeoutMs?: number;
  supportsImages?: boolean;
}

interface ChatUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number; image_tokens?: number };
  completion_tokens_details?: { reasoning_tokens?: number };
}

interface ChatResponse {
  choices?: {
    message?: { content?: string | null; reasoning_content?: string | null };
    finish_reason?: string | null;
  }[];
  usage?: ChatUsage;
  error?: { message?: string; type?: string; code?: string };
}

const STATUS_HINTS: Record<number, string> = {
  400: 'invalid request',
  401: 'authentication rejected',
  402: 'insufficient balance',
  403: 'permission denied',
  404: 'model not available',
  422: 'invalid request parameters',
  429: 'rate limit reached',
  500: 'internal provider error',
  502: 'provider gateway error',
  503: 'provider overloaded — usually temporary',
  504: 'provider timeout',
};

/** Errors safe to retry/fall back on: provider-side and transient only. */
export function isTransientStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

// Z.AI uses HTTP 429 for both transient load and permanent account blocks.
// https://docs.z.ai/api-reference/api-code. Only documented numeric codes may
// leave this bounded parser; messages, bodies, headers and tokens never do.
const ZAI_BLOCKED_CODES = new Set([
  1113, 1308, 1309, 1310, 1311, 1313, 1314, 1315, 1316, 1317, 1318, 1319, 1320, 1321,
]);
const ZAI_TRANSIENT_CODES = new Set([1302, 1305]);
const ZAI_ERROR_BODY_BYTES = 2048;
const ZAI_ERROR_BODY_TIMEOUT_MS = 750;

async function zaiBusinessCode(response: Response): Promise<number | undefined> {
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    reader = response.body?.getReader();
  } catch {
    return undefined;
  }
  if (!reader) return undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const deadline = Date.now() + ZAI_ERROR_BODY_TIMEOUT_MS;
  const read = async () => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (Date.now() < deadline) {
      const chunk = await reader.read();
      if (Date.now() >= deadline) return undefined;
      if (chunk.done) {
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const value of chunks) {
          bytes.set(value, offset);
          offset += value.byteLength;
        }
        const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
        if (!data || typeof data !== 'object' || !('error' in data)) return undefined;
        const error = data.error;
        if (!error || typeof error !== 'object' || !('code' in error)) return undefined;
        const value = error.code;
        const code =
          typeof value === 'number' && Number.isInteger(value)
            ? value
            : typeof value === 'string' && /^\d{4}$/.test(value)
              ? Number(value)
              : undefined;
        return code !== undefined && (ZAI_BLOCKED_CODES.has(code) || ZAI_TRANSIENT_CODES.has(code))
          ? code
          : undefined;
      }
      size += chunk.value.byteLength;
      if (!chunk.value.byteLength || size > ZAI_ERROR_BODY_BYTES) return undefined;
      chunks.push(chunk.value);
    }
    return undefined;
  };
  try {
    return await Promise.race([
      read().catch(() => undefined),
      new Promise<undefined>((resolve) => {
        timeout = setTimeout(() => resolve(undefined), ZAI_ERROR_BODY_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
    // Do not await cancellation: a hostile or stalled error body must not
    // hold up the safe status-only fallback after the parsing deadline.
    try {
      void reader.cancel().catch(() => {});
    } catch {
      // Failed cleanup cannot replace the original safe HTTP classification.
    }
  }
}

export class OpenAiCompatTextProvider implements TextGenerationProvider {
  readonly name: string;
  readonly configured: boolean;

  constructor(private readonly opts: OpenAiCompatOptions) {
    this.name = opts.providerName;
    this.configured = Boolean(opts.apiKey);
  }

  async generateText(req: TextGenerationRequest): Promise<TextGenerationResult<string>> {
    const { content, usage, latencyMs } = await this.call(req);
    return { data: content, meta: this.meta(req, content, usage, latencyMs) };
  }

  async generateStructured<T>(req: TextGenerationRequest): Promise<TextGenerationResult<T>> {
    const { content, usage, latencyMs } = await this.call(req, true);
    let data: T;
    try {
      data = JSON.parse(extractJson(content)) as T;
    } catch {
      throw new StructuredOutputError(this.name, {
        data: content,
        meta: this.meta(req, content, usage, latencyMs),
      });
    }
    return { data, meta: this.meta(req, content, usage, latencyMs) };
  }

  private async call(
    req: TextGenerationRequest & { forceJson?: boolean },
    forceJson = false,
  ): Promise<{ content: string; usage?: ChatUsage; latencyMs: number }> {
    if (!this.opts.apiKey) throw new ProviderNotConfiguredError(this.name, 'text generation');
    if (req.images?.length && !this.opts.supportsImages)
      throw new ProviderResponseError(this.name, 'model image capability is not verified');
    if (
      req.images &&
      (req.images.length !== 1 ||
        req.images.some(
          (i) => i.bytes.length > 1_000_000 || !['image/png', 'image/jpeg'].includes(i.mimeType),
        ))
    )
      throw new ProviderResponseError(this.name, 'review image payload exceeds bounded policy');
    const messages: { role: string; content: string | unknown[] }[] = [];
    // JSON mode is a wire contract as well as a model instruction. Preserve
    // the source prompt and ensure the provider-required format directive is
    // present even when a new caller only supplies an example object.
    const system =
      forceJson && !/\bjson\b/i.test(`${req.system ?? ''} ${req.prompt}`)
        ? `${req.system ? req.system + '\n' : ''}Return one valid JSON object.`
        : req.system;
    if (system) messages.push({ role: 'system', content: system });
    messages.push({
      role: 'user',
      content: req.images?.length
        ? [
            { type: 'text', text: req.prompt },
            ...req.images.map((i) => ({
              type: 'image_url',
              image_url: { url: `data:${i.mimeType};base64,${i.bytes.toString('base64')}` },
            })),
          ]
        : req.prompt,
    });

    const body: Record<string, unknown> = {
      model: this.opts.model,
      messages,
      temperature: req.temperature ?? 0.7,
      max_tokens: req.maxOutputTokens ?? 8192,
      ...(forceJson ? { response_format: { type: 'json_object' } } : {}),
      ...(this.opts.extraBody ? this.opts.extraBody(req) : {}),
    };

    const started = Date.now();
    let res: Response;
    try {
      res = await fetch(`${this.opts.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.opts.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 180_000),
      });
    } catch (error) {
      // A real timeout must reach the existing bounded transient fallback.
      // Never retain raw fetch errors: they can contain request details.
      const timeout = error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name);
      const code =
        error && typeof error === 'object' && 'cause' in error
          ? (error.cause as { code?: unknown } | undefined)?.code
          : undefined;
      const transientNetwork =
        typeof code === 'string' &&
        [
          'ECONNRESET',
          'ECONNREFUSED',
          'ETIMEDOUT',
          'EAI_AGAIN',
          'UND_ERR_CONNECT_TIMEOUT',
          'UND_ERR_SOCKET',
        ].includes(code);
      throw new ProviderResponseError(
        this.name,
        'network failure or timeout',
        timeout ? 504 : transientNetwork ? 503 : undefined,
      );
    }
    // All other failures remain immediate status-only errors. A bounded Z.AI
    // 429 read distinguishes account blocks without retaining provider copy.
    if (!res.ok) {
      const businessCode =
        this.name === 'zai' && res.status === 429 ? await zaiBusinessCode(res) : undefined;
      const blocked = businessCode !== undefined && ZAI_BLOCKED_CODES.has(businessCode);
      const hint = blocked
        ? businessCode === 1113
          ? 'insufficient balance or resource package unavailable for this request'
          : 'account quota, subscription or model access unavailable'
        : STATUS_HINTS[res.status];
      throw new ProviderResponseError(
        this.name,
        `HTTP ${res.status}${hint ? ` (${hint})` : ''}${businessCode !== undefined ? `; business code ${businessCode}` : ''}`,
        res.status,
        undefined,
        undefined,
        businessCode,
        this.name === 'zai' && res.status === 429 ? !blocked : undefined,
      );
    }
    let json: ChatResponse;
    try {
      json = (await res.json()) as ChatResponse;
    } catch (error) {
      // HTTP headers can arrive long before the completion body. Aborting
      // that body must not be swallowed and mislabeled an empty completion.
      const timeout = error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name);
      const code =
        error && typeof error === 'object' && 'cause' in error
          ? (error.cause as { code?: unknown } | undefined)?.code
          : undefined;
      const transientNetwork =
        typeof code === 'string' &&
        [
          'ECONNRESET',
          'ECONNREFUSED',
          'ETIMEDOUT',
          'EAI_AGAIN',
          'UND_ERR_CONNECT_TIMEOUT',
          'UND_ERR_SOCKET',
        ].includes(code);
      if (timeout || transientNetwork)
        throw new ProviderResponseError(
          this.name,
          'completion body unavailable or timed out',
          timeout ? 504 : 503,
        );
      // Invalid JSON remains a permanent provider/schema failure; preserve
      // the original HTTP-status handling for non-JSON error responses.
      json = {};
    }

    // Headers can arrive before the provider finishes generation. Completion
    // latency includes consuming the body, matching the actual paid request.
    const latencyMs = Date.now() - started;
    const choice = json.choices?.[0];
    // Truncation is reported FIRST: with budget exhausted by reasoning
    // (DeepSeek thinking counts toward max_tokens), content can be empty or
    // cut off and the bare empty-check below would mask the real cause.
    if (choice?.finish_reason && choice.finish_reason !== 'stop') {
      throw new ProviderResponseError(
        this.name,
        `incomplete completion (finish_reason=${choice.finish_reason}; check max_tokens vs thinking budget)`,
        undefined,
        undefined,
        this.meta(req, choice.message?.content ?? '', json.usage, latencyMs),
      );
    }
    const content = choice?.message?.content ?? '';
    if (!content.trim()) {
      // Explicitly classified malformed output: no status -> NOT transient,
      // never silently falls back. reasoning_content is NEVER substituted:
      // per DeepSeek docs it precedes the final answer and is not it.
      throw new ProviderResponseError(
        this.name,
        'empty completion (provider returned no final content)',
        undefined,
        undefined,
        this.meta(req, content, json.usage, latencyMs),
      );
    }
    return { content, usage: json.usage, latencyMs };
  }

  private meta(
    req: TextGenerationRequest,
    output: string,
    usage: ChatUsage | undefined,
    latencyMs: number,
  ): GenerationMetadata {
    const inputTokens =
      usage?.prompt_tokens ?? Math.ceil((req.prompt.length + (req.system?.length ?? 0)) / 4);
    const reasoningTokens = usage?.completion_tokens_details?.reasoning_tokens;
    const outputTokens = usage?.completion_tokens ?? Math.ceil(output.length / 4);
    return {
      provider: this.name,
      model: this.opts.model,
      promptVersion: req.promptVersion,
      timestamp: new Date().toISOString(),
      inputTokens,
      outputTokens,
      totalTokens: usage?.total_tokens,
      thinkingTokens: reasoningTokens,
      imageTokens: usage?.prompt_tokens_details?.image_tokens,
      imageEvaluations: req.images?.length ?? 0,
      tokenUsageSource:
        usage?.prompt_tokens !== undefined && usage?.completion_tokens !== undefined
          ? 'provider'
          : 'estimated',
      // completion_tokens already includes its reasoning-token subset. Only
      // a character-based fallback estimate needs the separately reported thought count.
      estimatedCostUsd: this.opts.estimateCostUsd?.(
        inputTokens,
        usage?.completion_tokens === undefined
          ? outputTokens + (reasoningTokens ?? 0)
          : outputTokens,
      ),
      latencyMs,
    };
  }
}

/** Extract the first JSON object from a response that may include prose/fences. */
export function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1]! : text;
  const start = candidate.indexOf('{');
  if (start < 0) throw new Error('no JSON object found');
  let depth = 0,
    quoted = false,
    escaped = false;
  for (let i = start; i < candidate.length; i++) {
    const ch = candidate[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quoted = false;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) {
      const object = candidate.slice(start, i + 1);
      // Do not select one of several competing response objects.
      if (candidate.slice(i + 1).includes('{')) throw new Error('ambiguous JSON objects');
      return object;
    }
  }
  throw new Error('incomplete JSON object');
}
