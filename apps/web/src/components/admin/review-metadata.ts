import { z } from 'zod';

const text = z.string().optional().catch(undefined);
const number = z.number().finite().optional().catch(undefined);
const strings = z.array(z.string()).optional().catch(undefined);
const optional = <T extends z.ZodTypeAny>(schema: T) => schema.optional().catch(undefined);
const schema = z
  .object({
    mathGuard: optional(
      z.object({
        status: text,
        repaired: strings,
        issues: optional(z.array(z.object({ reason: text }))),
      }),
    ),
    renderQa: optional(
      z.object({
        passed: optional(z.boolean()),
        issues: optional(z.array(z.object({ kind: z.string(), detail: z.string() }))),
        metrics: optional(
          z.object({
            headlineFontPx: number,
            minFontPx: number,
            contentCoveragePct: number,
            hierarchyRatio: number,
          }),
        ),
      }),
    ),
    similarity: optional(
      z.object({
        state: text,
        score: number,
        reason: text,
        nearestId: text,
        layers: optional(
          z.object({
            semantic: z.number().finite(),
            structural: z.number().finite(),
            perceptual: z.number().finite().nullable().optional(),
            layoutGrid: number,
          }),
        ),
      }),
    ),
    board: optional(z.object({ boardName: text, confidence: number, reason: text })),
    visualCritic: optional(
      z.object({
        state: text,
        reason: text,
        note: text,
        result: optional(
          z.object({
            scrollStop: text,
            saveWorthiness: text,
            clickWorthiness: text,
            oneSecondMessage: text,
            focalPoint: text,
            problems: strings,
            evidence: optional(
              z.array(z.object({ dimension: z.string(), observation: z.string() })),
            ),
          }),
        ),
      }),
    ),
    direction: optional(
      z.object({ creativeIntent: text, hookType: text, supportingFactIds: strings }),
    ),
    candidate: optional(z.object({ angle: text })),
    concept: optional(
      z.object({
        conceptId: text,
        communicationMode: text,
        source: text,
        fingerprint: optional(z.record(z.string())),
      }),
    ),
    reworkPlan: optional(
      z.object({
        attempts: optional(
          z.array(z.object({ template: z.string(), reasons: z.array(z.string()) })),
        ),
      }),
    ),
    aiRepair: optional(z.object({ reason: text })),
    structuralSignature: optional(z.object({ compositionArchetype: text })),
    density: text,
    scrollStopMechanism: text,
    visualMode: text,
    source: text,
    mediaTreatment: text,
    recipeId: text,
    grammarVersion: text,
    reworkMode: text,
    directorFallbackReason: text,
    repairCount: number,
  })
  .passthrough();

/** Historical audit fields are display-only. Invalid evidence is unavailable, never a pass. */
export function readReviewMetadata(value: unknown): Record<string, unknown> {
  return schema.catch({}).parse(value);
}
