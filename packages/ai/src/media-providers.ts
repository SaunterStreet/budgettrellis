import { createHash } from 'node:crypto';
import {
  ProviderNotConfiguredError,
  type GenerationMetadata,
  type ImageGenerationProvider,
  type ImageGenerationRequest,
  type ImageGenerationResult,
  type VideoGenerationProvider,
  type VideoGenerationRequest,
  type VideoGenerationResult,
} from './types';

/**
 * Local placeholder image provider. Produces a deterministic, on-brand SVG
 * derived from the prompt hash — useful for demos and tests with zero cost
 * and zero credentials.
 */
export class MockImageProvider implements ImageGenerationProvider {
  readonly name = 'mock-image';
  readonly configured = true;

  async generateImage(req: ImageGenerationRequest): Promise<ImageGenerationResult> {
    const seed = createHash('sha256').update(req.prompt).digest('hex');
    const hue = parseInt(seed.slice(0, 4), 16) % 360;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${req.width}" height="${req.height}" viewBox="0 0 ${req.width} ${req.height}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="hsl(${hue}, 32%, 88%)"/>
      <stop offset="100%" stop-color="hsl(${(hue + 40) % 360}, 28%, 72%)"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  <g fill="none" stroke="hsl(${hue}, 25%, 38%)" stroke-width="3" opacity="0.5">
    ${Array.from({ length: 6 }, (_, i) => `<line x1="${(req.width / 6) * i}" y1="0" x2="${(req.width / 6) * i}" y2="${req.height}"/>`).join('')}
    ${Array.from({ length: 8 }, (_, i) => `<line x1="0" y1="${(req.height / 8) * i}" x2="${req.width}" y2="${(req.height / 8) * i}"/>`).join('')}
  </g>
  <text x="50%" y="50%" text-anchor="middle" font-family="Georgia, serif" font-size="${Math.round(req.width / 18)}" fill="hsl(${hue}, 30%, 25%)">placeholder image</text>
</svg>`;
    return {
      png: null,
      svg,
      meta: this.meta(req.prompt.length),
    };
  }

  private meta(promptChars: number): GenerationMetadata {
    return {
      provider: this.name,
      model: 'svg-placeholder-v1',
      promptVersion: '-',
      timestamp: new Date().toISOString(),
      inputTokens: Math.ceil(promptChars / 4),
      outputTokens: 0,
      estimatedCostUsd: 0,
    };
  }
}

/**
 * Video generation stub.
 *
 * Interface is complete and persisted end-to-end; the Runway adapter is the
 * documented next step (see docs/STATUS.md). Calling it without credentials
 * fails with a clear, typed error instead of crashing anything.
 */
export class UnconfiguredVideoProvider implements VideoGenerationProvider {
  readonly name = 'unconfigured';
  readonly configured = false;

  async generateVideo(_req: VideoGenerationRequest): Promise<VideoGenerationResult> {
    throw new ProviderNotConfiguredError('video', 'video generation');
  }
}
