/**
 * Runway Developer API image provider — verified against current official
 * docs (docs.dev.runwayml.com):
 * - base https://api.dev.runwayml.com, Bearer auth, X-Runway-Version header
 * - POST /v1/text_to_image { model, promptText (1..1000 chars), ratio, seed?, contentModeration? }
 *   models on this endpoint: gen4_image_turbo (2 credits = $0.02/img, default),
 *   gen4_image, gemini_2.5_flash. ratio includes vertical 1080:1440 (3:4,
 *   closest to 2:3; final crop happens in our composer, never stretching).
 * - async tasks: GET /v1/tasks/{id} -> status PENDING|THROTTLED|RUNNING|
 *   SUCCEEDED|FAILED, output: string[] URLs (temporary — must be ingested)
 * - GET /v1/organization -> credit balance for admin display
 */
import { ProviderNotConfiguredError, ProviderResponseError } from './types';

const API_BASE = 'https://api.dev.runwayml.com';
const RUNWAY_VERSION = '2024-11-06';

export type RunwayTaskStatus = 'PENDING' | 'THROTTLED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED';

export interface RunwayImageRequest {
  prompt: string;
  /** e.g. '1080:1440' (vertical). */
  ratio?: string;
  /** Default muse_image: cheapest referenceless still-image model (1 credit). */
  model?: string;
  seed?: number;
}

export interface RunwayImageResult {
  taskId: string;
  status: RunwayTaskStatus;
  /** Temporary provider URL(s) present when SUCCEEDED. */
  output?: string[];
  failure?: string;
  /** Credits charged per image at list price ($0.01/credit). */
  creditsCharged: number;
}

/** Per-image list-price credits ($0.01/credit) from the official pricing page. */
export const RUNWAY_MODEL_CREDITS: Record<string, number> = {
  muse_image: 1,
  gen4_image_turbo: 2,
  seedream5_lite: 4,
  gen4_image: 5,
  'gemini_2.5_flash': 5,
  seedream5_pro: 5,
  grok_imagine_image_2: 4,
  gemini_image3_pro: 20,
};

/**
 * Models on /v1/text_to_image whose schema REQUIRES referenceImages
 * (1-3 images) per the official OpenAPI spec — they are reference-
 * conditional and cannot serve referenceless text-to-image.
 */
export const RUNWAY_MODELS_REQUIRING_REFERENCES = new Set(['gen4_image_turbo']);

/**
 * Per-model ratio enums from the official OpenAPI spec. Not every model
 * supports every ratio (muse_image has no 1080:1440 but DOES have 1280:1920
 * — an exact 2:3). Requests are mapped to the model's closest supported
 * vertical ratio instead of failing with a generic 400.
 */
export const RUNWAY_RATIO_ENUMS: Record<string, readonly string[]> = {
  muse_image: [
    '2352:1008',
    '2016:1152',
    '1920:1280',
    '1792:1344',
    '1600:1600',
    '1344:1792',
    '1280:1920',
    '1152:2016',
    'auto',
  ],
  gen4_image: [
    '1024:1024',
    '1080:1080',
    '1168:880',
    '1360:768',
    '1440:1080',
    '1080:1440',
    '1808:768',
    '1920:1080',
    '1080:1920',
    '2112:912',
    '1280:720',
    '720:1280',
    '720:720',
    '960:720',
    '720:960',
    '1680:720',
  ],
};

/** Exact ratio when supported; otherwise the closest vertical (portrait) ratio. */
export function resolveRunwayRatio(model: string, requested: string): string {
  // The composer targets an exact 2:3 (1000x1500) canvas; a request phrased
  // as the canvas aspect maps every model to its closest vertical option.
  const allowed = RUNWAY_RATIO_ENUMS[model];
  if (!allowed) return requested; // unknown model: trust the caller
  if (allowed.includes(requested)) return requested;
  const target = aspect(requested);
  let best = allowed[0]!;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const r of allowed) {
    if (r === 'auto') continue;
    const diff = Math.abs(Math.log(aspect(r) / target));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = r;
    }
  }
  return best;
}

function aspect(ratio: string): number {
  const [w, h] = ratio.split(':').map(Number);
  return w! / h!;
}

export class RunwayImageProvider {
  readonly name = 'runway';
  readonly configured: boolean;

  constructor(private readonly apiKey: string | undefined) {
    this.configured = Boolean(apiKey);
  }

  private headers(): Record<string, string> {
    return {
      authorization: `Bearer ${this.optsKey()}`,
      'content-type': 'application/json',
      'x-runway-version': RUNWAY_VERSION,
    };
  }
  private optsKey(): string {
    if (!this.apiKey) throw new ProviderNotConfiguredError(this.name, 'image generation');
    return this.apiKey;
  }

  /** Create a generation task; returns its id WITHOUT waiting. */
  async createTask(req: RunwayImageRequest): Promise<{ id: string; creditsCharged: number }> {
    this.optsKey();
    const model = req.model ?? 'muse_image';
    if (req.prompt.length < 1 || req.prompt.length > 1000) {
      throw new ProviderResponseError(this.name, 'prompt must be 1-1000 characters');
    }
    if (RUNWAY_MODELS_REQUIRING_REFERENCES.has(model)) {
      throw new ProviderResponseError(
        this.name,
        `${model} requires 1-3 referenceImages per the official API and cannot be used for referenceless text-to-image; pick a non-reference model (e.g. muse_image, gen4_image)`,
      );
    }
    let res: Response;
    try {
      res = await fetch(`${API_BASE}/v1/text_to_image`, {
        method: 'POST',
        headers: this.headers(),
        // contentModeration is an OBJECT in the current schema; omit it to
        // use provider defaults rather than send an invalid string.
        body: JSON.stringify({
          model,
          promptText: req.prompt,
          ratio: resolveRunwayRatio(model, req.ratio ?? '1000:1500'),
          ...(req.seed !== undefined ? { seed: req.seed } : {}),
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new ProviderResponseError(this.name, 'network failure or timeout', 504);
    }
    if (res.status === 429)
      throw new ProviderResponseError(this.name, 'HTTP 429 (rate limit reached)', 429);
    if (!res.ok) {
      // Body may echo content; only map the code.
      throw new ProviderResponseError(
        this.name,
        `HTTP ${res.status} (image task rejected)`,
        res.status >= 500 || res.status === 429 ? res.status : undefined,
      );
    }
    const json = (await res.json().catch(() => ({}))) as { id?: string };
    if (!json.id) throw new ProviderResponseError(this.name, 'task id missing in response');
    return { id: json.id, creditsCharged: RUNWAY_MODEL_CREDITS[model] ?? 2 };
  }

  async getTask(taskId: string): Promise<RunwayImageResult> {
    let res: Response;
    try {
      res = await fetch(`${API_BASE}/v1/tasks/${encodeURIComponent(taskId)}`, {
        headers: this.headers(),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new ProviderResponseError(this.name, 'network failure or timeout', 504);
    }
    if (!res.ok)
      throw new ProviderResponseError(
        this.name,
        `HTTP ${res.status} (task poll failed)`,
        res.status >= 500 ? res.status : undefined,
      );
    const json = (await res.json().catch(() => ({}))) as {
      id?: string;
      status?: RunwayTaskStatus;
      output?: string[];
      failure?: string;
    };
    return {
      taskId,
      status: json.status ?? 'PENDING',
      output: json.output,
      failure: json.failure,
      creditsCharged: 0, // charged at creation
    };
  }

  /** Poll until terminal state or deadline. Interval respects docs guidance. */
  async waitForTask(
    taskId: string,
    opts: {
      pollMs?: number;
      timeoutMs?: number;
      onPoll?: (r: RunwayImageResult) => Promise<void> | void;
    } = {},
  ): Promise<RunwayImageResult> {
    const pollMs = opts.pollMs ?? 5_000;
    const deadline = Date.now() + (opts.timeoutMs ?? 180_000);
    for (;;) {
      const task = await this.getTask(taskId);
      await opts.onPoll?.(task);
      if (task.status === 'SUCCEEDED') return task;
      if (task.status === 'FAILED') {
        throw new ProviderResponseError(
          this.name,
          `image task failed${task.failure ? `: ${String(task.failure).slice(0, 80)}` : ''}`,
        );
      }
      if (Date.now() + pollMs > deadline) {
        throw new ProviderResponseError(this.name, 'image task poll timeout', 504);
      }
      await new Promise((r) => setTimeout(r, pollMs));
    }
  }

  /** Organization credit balance for admin display (never a secret). */
  async creditBalance(): Promise<number | null> {
    try {
      this.optsKey();
      const res = await fetch(`${API_BASE}/v1/organization`, {
        headers: this.headers(),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return null;
      const json = (await res.json().catch(() => ({}))) as { creditBalance?: number };
      return typeof json.creditBalance === 'number' ? json.creditBalance : null;
    } catch {
      return null;
    }
  }
}
