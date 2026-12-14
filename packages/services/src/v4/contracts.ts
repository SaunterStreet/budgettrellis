/** V4 editorial contracts. No I/O; AI output is never an authority for facts or state. */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { tokenSimilarity } from '@budgettrellis/shared';
import {
  semanticPromiseSchema,
  validateSemanticPromise,
  type RecipeSemanticContract,
  type CreativeFactSheet,
} from '@budgettrellis/creative-engine';
import type { ReworkMode } from '../creative-lifecycle';

export const DIRECTOR_VERSION = 'creative-director@v3.2';
export const CRITIC_VERSION = 'visual-critic@v3';
export const directionSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/),
    hookType: z.enum([
      'NUMBER',
      'QUESTION',
      'CURIOSITY',
      'BENEFIT',
      'PROBLEM',
      'HOW_TO',
      'LIST',
      'WARNING',
      'COMPARISON',
      'CHALLENGE',
    ]),
    promise: semanticPromiseSchema.optional(),
    creativeIntent: z.string().min(10).max(100),
    headlineTemplate: z.string().min(10).max(100),
    supportingFactIds: z.array(z.string().max(40)).min(1).max(4),
    informationPattern: z.enum([
      'editorial',
      'breakdown',
      'number',
      'question',
      'sequence',
      'checklist',
      'comparison',
      'reference',
      'timeline',
      'progress',
      'equation',
      'decision',
    ]),
    preferredArchetypes: z.array(z.string().max(40)).min(1).max(3),
    density: z.enum(['LOW', 'MEDIUM', 'HIGH']),
    backgroundMode: z.enum(['CODE', 'PHOTO']),
    cta: z.string().min(5).max(34),
  })
  .strict();
export type CreativeDirection = z.infer<typeof directionSchema>;
export const poolSchema = z
  .object({ directions: z.array(directionSchema).min(10).max(16) })
  .strict();
export type FactDictionary = Record<string, { display: string; meaning: string }>;
export function factDictionary(facts: CreativeFactSheet | null): FactDictionary {
  if (!facts) return {};
  const money = (n: number) =>
    `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return {
    annual_goal: { display: money(facts.goalDollars), meaning: 'savings goal over one year' },
    ...Object.fromEntries(
      facts.targets.map((t) => [
        t.cadence.toLowerCase() + '_target',
        {
          display: money(t.amount),
          meaning:
            t.cadence === 'BIWEEKLY'
              ? 'per paycheck, every two weeks'
              : t.cadence.toLowerCase() + ' savings transfer',
        },
      ]),
    ),
  };
}
const unsupported =
  /\b(guaranteed|risk.free|instant wealth|millionaire|I saved|my balance|last chance|best ever|double your|triple your|million|billion|thousand|percent|dollars)\b/i;
export function resolveFactCopy(template: string, facts: FactDictionary): string {
  const remainder = template.replace(/\{fact:([a-z_]+)\}/g, '');
  if (/[\d$€£{}]/.test(remainder) || unsupported.test(template))
    throw new Error('DIRECTOR_INVALID_OUTPUT: unsupported financial claim/value');
  return template.replace(/\{fact:([a-z_]+)\}/g, (_, id: string) => {
    if (!facts[id]) throw new Error('DIRECTOR_INVALID_OUTPUT: unknown fact id');
    return facts[id]!.display;
  });
}
export const DIRECTOR_PATTERN_HOOKS: Record<
  CreativeDirection['informationPattern'],
  CreativeDirection['hookType'][]
> = {
  editorial: ['BENEFIT'],
  breakdown: ['LIST'],
  number: ['NUMBER'],
  question: ['QUESTION', 'CURIOSITY'],
  sequence: ['HOW_TO'],
  checklist: ['LIST'],
  comparison: ['COMPARISON'],
  reference: ['NUMBER', 'LIST', 'BENEFIT'],
  timeline: ['CHALLENGE'],
  progress: ['BENEFIT', 'CHALLENGE'],
  equation: ['NUMBER'],
  decision: ['PROBLEM', 'QUESTION'],
};
export const DIRECTOR_PATTERN_PROMISES: Record<CreativeDirection['informationPattern'], string[]> =
  {
    editorial: ['EDITORIAL'],
    breakdown: ['BREAKDOWN'],
    number: ['EDITORIAL', 'REFERENCE'],
    question: ['EDITORIAL', 'DECISION'],
    sequence: ['PROCESS'],
    checklist: ['CHECKLIST'],
    comparison: ['COMPARISON'],
    reference: ['REFERENCE'],
    timeline: ['PROGRESS'],
    progress: ['PROGRESS'],
    equation: ['EQUATION'],
    decision: ['DECISION'],
  };
export interface DirectorRecipeCapability {
  semantics?: RecipeSemanticContract;
  /** From actual composed nodes, not recipe inputs or model assertions. */
  visible?: {
    canonicalFacts: string[];
    derived: { role: string; value: number }[];
  };
  recipeId: string;
  archetype: string;
  hook: string;
  density: string;
  headlineChars: readonly [number, number];
}
export interface DirectionValidationContext {
  facts: FactDictionary;
  archetypes: readonly string[];
  photoAllowed: boolean;
  recipes?: readonly DirectorRecipeCapability[];
}
/** Shared single-direction checks also support honest diagnostics of rejected pools. */
export function validateCreativeDirection(
  value: unknown,
  context: DirectionValidationContext,
): CreativeDirection {
  const d = directionSchema.parse(value);
  if (d.supportingFactIds.some((id) => !context.facts[id]))
    throw new Error('DIRECTOR_INVALID_OUTPUT: unknown fact id');
  if (d.preferredArchetypes.some((a) => !context.archetypes.includes(a)))
    throw new Error('DIRECTOR_INVALID_OUTPUT: unsupported archetype');
  if (d.backgroundMode === 'PHOTO' && !context.photoAllowed)
    throw new Error('DIRECTOR_INVALID_OUTPUT: photo capability unavailable');
  if (!DIRECTOR_PATTERN_HOOKS[d.informationPattern].includes(d.hookType))
    throw new Error('DIRECTOR_INVALID_OUTPUT: hook mechanism mismatch');
  resolveFactCopy(d.headlineTemplate, context.facts);
  for (const [, id] of d.headlineTemplate.matchAll(/\{fact:([a-z_]+)\}/g))
    if (!d.supportingFactIds.includes(id!))
      throw new Error('DIRECTOR_INVALID_OUTPUT: undeclared fact binding');
  if (/[\d$€£]/.test(d.creativeIntent + d.cta) || unsupported.test(d.creativeIntent + d.cta))
    throw new Error('DIRECTOR_INVALID_OUTPUT: unbound claim');
  if (context.recipes) {
    const headline = resolveFactCopy(d.headlineTemplate, context.facts);
    if (
      !context.recipes.some(
        (r) =>
          d.preferredArchetypes.includes(r.archetype) &&
          r.hook === d.hookType &&
          r.density === d.density &&
          headline.length >= r.headlineChars[0] &&
          headline.length <= r.headlineChars[1],
      )
    )
      throw new Error('DIRECTOR_INVALID_OUTPUT: no compatible certified recipe');
  }
  if (context.recipes?.some((r) => r.semantics)) {
    if (!d.promise) throw new Error('DIRECTOR_INVALID_OUTPUT: typed semantic promise required');
    if (!DIRECTOR_PATTERN_PROMISES[d.informationPattern].includes(d.promise.kind))
      throw new Error(
        'DIRECTOR_INVALID_OUTPUT: INTENT_RECIPE_MISMATCH: pattern contradicts promise',
      );
    for (const [, id] of d.headlineTemplate.matchAll(/\{fact:([a-z_]+)\}/g))
      if (!d.promise.factIds.includes(id!))
        throw new Error('DIRECTOR_INVALID_OUTPUT: undeclared promised headline fact');
    const compatible = context.recipes.filter(
      (r) =>
        d.preferredArchetypes.includes(r.archetype) &&
        r.hook === d.hookType &&
        r.density === d.density &&
        r.semantics,
    );
    const checks = compatible.map((r) => [
      ...validateSemanticPromise(
        d.promise!,
        r.semantics!,
        context.facts,
        resolveFactCopy(d.headlineTemplate, context.facts),
      ),
      ...(r.visible
        ? d
            .promise!.factIds.filter((id) => !r.visible!.canonicalFacts.includes(id))
            .map((id) => ({
              code: 'CLAIM_NOT_RENDERED',
              message: `Promised fact ${id} is not visibly rendered by ${r.recipeId}. Recipe inputs and derived totals are not canonical visible facts.`,
            }))
        : []),
    ]);
    if (!checks.some((issues) => issues.length === 0))
      throw new Error(
        'DIRECTOR_INVALID_OUTPUT: ' +
          checks
            .flat()
            .map((i) => i.code + ': ' + i.message)
            .join('; '),
      );
  }
  return d;
}
export function validateDirectionPool(
  value: unknown,
  context: DirectionValidationContext,
): CreativeDirection[] {
  const { directions } = poolSchema.parse(value);
  const ids = new Set<string>();
  const hooks: Record<string, number> = {};
  for (const d of directions) {
    if (ids.has(d.id)) throw new Error('DIRECTOR_INVALID_OUTPUT: duplicate direction id');
    ids.add(d.id);
    validateCreativeDirection(d, context);
    hooks[d.hookType] = (hooks[d.hookType] ?? 0) + 1;
  }
  validateDirectionDiversity(directions, hooks);
  return directions;
}
/** Pool diversity is shared by strict full pools and filtered candidate pools. */
function validateDirectionDiversity(
  directions: CreativeDirection[],
  hooks: Record<string, number>,
) {
  if (new Set(directions.flatMap((d) => d.preferredArchetypes)).size < 5)
    throw new Error('DIRECTOR_INVALID_OUTPUT: insufficient composition diversity');
  if (
    Object.keys(hooks).length < 5 ||
    Math.max(...Object.values(hooks)) > Math.ceil(directions.length / 3)
  )
    throw new Error('DIRECTOR_INVALID_OUTPUT: insufficient mechanism diversity');
  for (let i = 0; i < directions.length; i++)
    for (let j = i + 1; j < directions.length; j++) {
      const a = directions[i]!,
        b = directions[j]!;
      if (
        a.informationPattern === b.informationPattern &&
        tokenSimilarity(a.creativeIntent.toLowerCase(), b.creativeIntent.toLowerCase()) > 0.8
      )
        throw new Error('DIRECTOR_INVALID_OUTPUT: repeated intent');
    }
}
export const DIRECTOR_VALIDATION_VERSION = 'director-semantic-pool@v3';
/** Candidate proposals may fail, but accepted directions retain every hard rule.
 * Envelope size and duplicate identities remain strict; rejection is observable.
 */
export function validateDirectorCandidatePool(value: unknown, context: DirectionValidationContext) {
  const raw = z
    .object({ directions: z.array(z.unknown()).min(10).max(16) })
    .strict()
    .parse(value);
  const directions: CreativeDirection[] = [];
  const rejected: { index: number; id: string | null; reason: string }[] = [];
  const ids = new Set<string>();
  for (const [index, candidate] of raw.directions.entries()) {
    const rawId =
      candidate && typeof candidate === 'object' && 'id' in candidate ? candidate.id : null;
    const id = typeof rawId === 'string' && /^[a-z][a-z0-9_-]{0,31}$/.test(rawId) ? rawId : null;
    if (id && ids.has(id)) throw new Error('DIRECTOR_INVALID_OUTPUT: duplicate direction id');
    if (id) ids.add(id);
    try {
      directions.push(validateCreativeDirection(candidate, context));
    } catch (error) {
      const reason =
        error instanceof Error && error.message.startsWith('DIRECTOR_INVALID_OUTPUT:')
          ? error.message
          : 'DIRECTOR_INVALID_OUTPUT: direction schema';
      rejected.push({ index, id, reason });
    }
  }
  if (directions.length < 6)
    throw new Error('DIRECTOR_INVALID_OUTPUT: insufficient valid candidates');
  // Candidate multiplicities are not final-batch caps. The production caller
  // must run authoritative assignment on these survivors before accepting/cache.
  return { directions, rejected };
}
export const CRITIC_REASONS = [
  'WEAK_FOCAL_POINT',
  'WEAK_HIERARCHY',
  'TOO_SPARSE',
  'TOO_DENSE',
  'HEADLINE_TOO_SMALL',
  'SUPPORT_TEXT_TOO_SMALL',
  'CTA_TOO_DOMINANT',
  'CTA_TOO_WEAK',
  'COLD_CONTEXT_FAIL',
  'GENERIC_LAYOUT',
  'LOW_INFORMATION_VALUE',
  'PHOTO_IRRELEVANT',
  'PHOTO_TEXT_ARTIFACT',
  'PHOTO_LOGO_ARTIFACT',
  'PHOTO_POOR_NEGATIVE_SPACE',
  'VISUAL_IMBALANCE',
  'LOW_CONTRAST',
  'UNCLEAR_PROMISE',
  'FAMILY_SEMANTIC_MISMATCH',
] as const;
export const criticSchema = z
  .object({
    scrollStop: z.enum(['STRONG', 'ADEQUATE', 'WEAK']),
    saveWorthiness: z.enum(['HIGH', 'MEDIUM', 'LOW']),
    clickWorthiness: z.enum(['HIGH', 'MEDIUM', 'LOW']),
    oneSecondMessage: z.string().max(100),
    focalPoint: z.enum(['CLEAR', 'AMBIGUOUS']),
    feedReadability: z.enum(['PASS', 'FAIL']),
    hierarchy: z.enum(['PASS', 'WEAK']),
    coldViewerContext: z.enum(['PASS', 'WEAK']),
    informationDensity: z.enum(['GOOD', 'TOO_SPARSE', 'TOO_DENSE']),
    visualPolish: z.enum(['GOOD', 'WEAK']),
    trustworthiness: z.enum(['PASS', 'QUESTIONABLE']),
    problems: z.array(z.enum(CRITIC_REASONS)).max(6),
  })
  .strict();
/** Historical v1 results remain readable; new calls require every v2 dimension. */
export const CRITIC_EVIDENCE_DIMENSIONS = [
  'SCROLL_STOP',
  'ONE_SECOND_CLARITY',
  'FOCAL_POINT',
  'VISUAL_HIERARCHY',
  'SAVE_WORTHINESS',
  'CLICK_WORTHINESS',
  'COLD_VIEWER_CONTEXT',
  'INFORMATION_VALUE',
  'POLISH',
  'GENERICNESS',
  'TRUSTWORTHINESS',
  'FAMILY_SEMANTIC_FIDELITY',
] as const;
export const criticSchemaV2 = criticSchema
  .extend({
    // Some JSON-mode providers echo their format annotation. This fixed literal
    // carries no verdict or permission; unknown keys and all judgments remain strict.
    type: z.literal('json_object').optional(),
    oneSecondClarity: z.enum(['CLEAR', 'UNCLEAR']),
    informationValue: z.enum(['HIGH', 'MEDIUM', 'LOW']),
    genericness: z.enum(['LOW', 'MEDIUM', 'HIGH']),
    familySemanticFidelity: z.enum(['PASS', 'WEAK', 'FAIL']),
    evidence: z
      .array(
        z
          .object({
            // Evidence may identify a measured dimension or a specific known issue.
            // This preserves the provider judgment; unknown labels still fail closed.
            dimension: z.enum([...CRITIC_EVIDENCE_DIMENSIONS, ...CRITIC_REASONS]),
            observation: z.string().min(8).max(160),
          })
          .strict(),
      )
      .min(1)
      .max(6),
  })
  .strict();
export type CriticResult = z.infer<typeof criticSchema> | z.infer<typeof criticSchemaV2>;
export const REPAIR_MAPPING: Record<(typeof CRITIC_REASONS)[number], ReworkMode> = {
  WEAK_FOCAL_POINT: 'LAYOUT',
  WEAK_HIERARCHY: 'LAYOUT',
  TOO_SPARSE: 'LAYOUT',
  TOO_DENSE: 'LAYOUT',
  HEADLINE_TOO_SMALL: 'LAYOUT',
  SUPPORT_TEXT_TOO_SMALL: 'LAYOUT',
  CTA_TOO_DOMINANT: 'LAYOUT',
  CTA_TOO_WEAK: 'LAYOUT',
  COLD_CONTEXT_FAIL: 'COPY',
  GENERIC_LAYOUT: 'LAYOUT',
  LOW_INFORMATION_VALUE: 'COPY',
  PHOTO_IRRELEVANT: 'VISUAL',
  PHOTO_TEXT_ARTIFACT: 'VISUAL',
  PHOTO_LOGO_ARTIFACT: 'VISUAL',
  PHOTO_POOR_NEGATIVE_SPACE: 'VISUAL',
  VISUAL_IMBALANCE: 'LAYOUT',
  LOW_CONTRAST: 'LAYOUT',
  UNCLEAR_PROMISE: 'HOOK',
  FAMILY_SEMANTIC_MISMATCH: 'LAYOUT',
};
export function criticVerdict(
  result: CriticResult,
): 'PASS' | 'REPAIR_RECOMMENDED' | 'HUMAN_REVIEW' {
  if (result.problems.length) return 'REPAIR_RECOMMENDED';
  if (
    result.scrollStop === 'WEAK' ||
    result.feedReadability === 'FAIL' ||
    result.focalPoint === 'AMBIGUOUS' ||
    result.trustworthiness === 'QUESTIONABLE' ||
    result.hierarchy === 'WEAK' ||
    result.coldViewerContext === 'WEAK' ||
    result.visualPolish === 'WEAK' ||
    ('oneSecondClarity' in result &&
      (result.oneSecondClarity === 'UNCLEAR' ||
        result.informationValue === 'LOW' ||
        result.genericness === 'HIGH' ||
        result.familySemanticFidelity !== 'PASS'))
  )
    return 'HUMAN_REVIEW';
  return 'PASS';
}
export function creativeQuality(input: {
  semantic?: boolean;
  math: boolean;
  render: boolean;
  fresh: boolean;
  distinct: boolean;
  humanApproved: boolean;
  critic?: CriticResult;
}) {
  if (!input.math || !input.render || !input.fresh) return 'TECHNICALLY_BLOCKED';
  if (!input.distinct) return 'DISTINCTNESS_BLOCKED';
  if (input.semantic === false) return 'SEMANTIC_FIDELITY_BLOCKED';
  if (input.humanApproved) return 'HUMAN_APPROVED';
  if (input.critic && criticVerdict(input.critic) === 'REPAIR_RECOMMENDED')
    return 'AI_REPAIR_RECOMMENDED';
  return 'READY_FOR_HUMAN_REVIEW';
}
/** Stable canonical identity; images enter as bytes hash, never base64 text. */
export function fingerprint(value: unknown): string {
  const canonical = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(canonical)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.entries(v)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, x]) => [k, canonical(x)]),
          )
        : v;
  return createHash('sha256')
    .update(JSON.stringify(canonical(value)))
    .digest('hex');
}
/**
 * V4.1 mixed-media PHOTO settings, stored under creativeV4.photo.
 * Defaults keep pre-V4.1 persisted settings parsing safely.
 */
export const photoSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  maxPhotoPerBatch: z.number().int().min(0).max(2).default(2),
  maxRunwayPurchasesPerBatch: z.number().int().min(0).max(2).default(2),
  runwayBudgetCapUsd: z.number().min(0.01).max(5).default(0.5),
});

export const paletteSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  certifiedPool: z.array(z.string()).default([]),
});

export const v4PolicySchema = z
  .object({
    photo: photoSettingsSchema.default({
      enabled: false,
      maxPhotoPerBatch: 2,
      maxRunwayPurchasesPerBatch: 2,
      runwayBudgetCapUsd: 0.5,
    }),
    palettes: paletteSettingsSchema.default({ enabled: false, certifiedPool: [] }),
    grammar: z.boolean().default(false),
    director: z.boolean().default(false),
    conceptDirector: z.object({ enabled: z.boolean().default(false) }).default({ enabled: false }),
    critic: z.boolean().default(false),
    directionsPerBatch: z.number().int().min(10).max(16).default(12),
    maxDirectorCallsPerBatch: z.literal(1).default(1),
    maxCriticPasses: z.number().int().min(1).max(2).default(2),
    maxRepairPasses: z.number().int().min(0).max(1).default(1),
    dailyUsd: z.number().nonnegative().default(0),
    monthlyUsd: z.number().nonnegative().default(0),
    perRequestUsd: z.number().positive().max(1).default(0.05),
    explorationShare: z.number().min(0.2).max(1).default(0.3),
  })
  .strict();
export type V4Policy = z.infer<typeof v4PolicySchema>;
