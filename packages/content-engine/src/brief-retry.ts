import { prepareFreshSourceBrief } from './reader-task-outline';
import { sourceDecisionQualityIssues } from './source-decision-quality';
import { usesSourcePlanning, assembleSourceBrief } from './source-planning';
import { reviewFreshSourceUtility, SourceUtilityReviewReceiptError } from './source-utility-review';
import { packageContractIssues, certifyPackageRepresentations } from './content-package';
/**
 * ONE exceptional Brief utility retry.
 *
 * Fires only when the complete normal path — Brief → plan → readiness →
 * deterministic augmentation → one AI-assisted augmentation — has honestly
 * concluded PINTEREST_ORIENTED + UTILITY_INSUFFICIENT. The retry is a NEW
 * brief candidate generated from a semantically targeted prompt carrying the
 * first attempt's diagnosis; it then re-enters the normal pipeline
 * (schema → catalog → sealed plan → readiness). Never patches, never merges,
 * never fires for transient provider errors, article QA, render/visual QA,
 * history or provenance failures, and never for ARTIFACT_OPTIONAL content.
 */
import { z } from 'zod';
import {
  ProviderResponseError,
  isTransientProviderError,
  type TextGenerationProvider,
  type TextGenerationResult,
} from '@budgettrellis/ai';
import { buildBriefPrompt, type BriefVariables } from './prompts';
import { briefOutputSchema } from './contracts';
import { constrainGeneratedLinks } from './internal-links';
import type { ProjectConfig } from '@budgettrellis/config';

/** Matches the persisted brief shape (schema-validated by briefOutputSchema). */
export interface RetryBrief {
  contentPackage?: import('./content-package').ContentPackage;
  utilityPlan?: import('./reader-promise').ReaderUtilityPlan;
  angle: string;
  outline: { heading: string; points: string[]; blockTypes?: string[] }[];
  keywords: string[];
  wordTarget: number;
  claims?: unknown[];
  calculationRequests?: unknown[];
}
import type { PlanContext, ContentPlan } from './content-plan';
import { compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import {
  augmentUtility,
  readinessWithAugmentation,
  type AugmentationResult,
} from './utility-augmentation';
import { creativeReadiness, contentIntent, type CreativeReadiness } from './utility-readiness';

export interface UtilityRetryInput {
  provider: TextGenerationProvider;
  project: ProjectConfig;
  vars: BriefVariables;
  /** The original brief that led to insufficiency (diagnostic context). */
  originalBrief: RetryBrief;
  readiness: CreativeReadiness;
  /** Retry sampling temperature (bounded experiment decides; default 0.3). */
  temperature?: number;
}

export interface UtilityRetryResult {
  failureType?: 'PROVIDER_FAILURE' | 'SCHEMA_FAILURE' | 'SEMANTIC_FAILURE' | 'PIPELINE_FAILURE';
  providerStatus?: number;
  retried: boolean;
  brief?: RetryBrief;
  meta?: TextGenerationResult<unknown>['meta'];
  readinessAfter?: CreativeReadiness;
  reason: string;
}

const TOPIC_DRIFT = /^(?:a|an|the)\s+(?:different|new|another)\b/i;

function cleanText(text: string, vars: BriefVariables) {
  return (
    constrainGeneratedLinks([{ type: 'paragraph', text }], vars.internalLinks ?? [])[0] as {
      text: string;
    }
  ).text;
}

/** Topic meaning must remain aligned: the title appears substantively in angle+outline. */
function topicAligned(brief: RetryBrief, topicTitle: string): boolean {
  if (TOPIC_DRIFT.test(brief.angle)) return false;
  const significant = topicTitle
    .split(/[\s:?,]+/)
    .filter((w) => w.length >= 4 && !/^(with|without|your|when|that|from)$/i.test(w))
    .map((w) => w.toLowerCase());
  if (significant.length === 0) return true;
  const corpus =
    `${brief.angle} ${brief.outline.map((s) => `${s.heading} ${s.points.join(' ')}`).join(' ')}`.toLowerCase();
  const hits = significant.filter((w) => corpus.includes(w)).length;
  return hits >= Math.ceil(significant.length * 0.5);
}

/**
 * Targeted retry prompt: the first brief was editorially valid but retained no
 * useful reader utility. The model receives the diagnosis and the supported
 * utility families, and must stay faithful to the SAME topic. Utility is
 * requested ONLY if the topic naturally supports one.
 */
export function buildUtilityRetryPrompt(
  project: ProjectConfig,
  vars: BriefVariables,
  input: {
    originalBrief: RetryBrief;
    readiness: CreativeReadiness;
  },
): ReturnType<typeof buildBriefPrompt> {
  const base = buildBriefPrompt(project, vars);
  const diagnosis = input.readiness.reasons.join(' ');
  const originalOutline = input.originalBrief.outline
    .slice(0, 3)
    .map((s) => `${s.heading}: ${s.points.slice(0, 2).join(' / ').slice(0, 120)}`)
    .join('\n');
  const retryPrompt = `You previously created this content brief for the topic "${vars.topicTitle}".

FIRST BRIEF (editorially valid, but it retained NO sufficiently useful reader utility for this Pinterest-oriented topic):
${originalOutline}

WHY IT WAS INSUFFICIENT:
${diagnosis}

TASK: Produce a COMPLETE REPLACEMENT brief for the SAME topic — same subject, same audience intent, same search intent. The first brief is not patched; write a fresh one.

CRITICAL: this replacement must preserve at least one genuinely useful reader utility the reader can SAVE, DO, DECIDE, FILL IN, TRACK, CALCULATE, COMPARE, FOLLOW or REFERENCE — as outline points written AS the reader's actions in imperative verb form ("List every bill due...", "Day 1: Set up your rules..."), as an explicit choice rule ("If <condition>, choose <option>." with at least two mutually exclusive branches), as a comparison lead ("Option A vs Option B: the explicit difference"), as a copyable table template ("Provide a table template with columns for X, Y, and Z"), or as an explicit calculation request. Only the utility shapes the topic NATURALLY supports — do NOT invent utility the topic cannot honestly carry, and do NOT pad with rhetorical tips or generic advice.

Same topic. Same truth rules: never invent statistics, studies, rates, laws or financial facts; numerical inputs for illustrative calculations are labeled assumptions using the exact supported input key names. ${base.prompt.includes('Available formulas') ? base.prompt.slice(base.prompt.indexOf('Available formulas')) : ''}`;
  if (vars.readerPromise)
    return {
      ...base,
      promptVersion: 'brief-promise-retry@1',
      prompt: `${base.prompt}\n\nONE bounded replacement attempt. Original promise is unchanged. Previous fulfillment diagnosis: ${diagnosis}. Return a complete new source brief; do not merge or invent missing source claims.`,
    };
  return { ...base, promptVersion: 'brief-utility-retry@1', prompt: retryPrompt };
}

/** The single retry attempt. Validates schema + topic alignment; re-enters the
 * normal catalog/plan/readiness pipeline. Returns retried=false on any failure
 * with the honest reason — callers must surface, never re-invoke. */
export async function retryBriefForUtility(input: UtilityRetryInput): Promise<UtilityRetryResult> {
  const req = buildUtilityRetryPrompt(input.project, input.vars, input);
  let result: TextGenerationResult<unknown>;
  try {
    result = await input.provider.generateStructured<unknown>({
      ...req,
      temperature: input.temperature ?? 0.3,
      variables: input.vars as unknown as Record<string, unknown>,
    });
  } catch (error) {
    return {
      retried: false,
      failureType: error instanceof ProviderResponseError ? 'PROVIDER_FAILURE' : 'PIPELINE_FAILURE',
      providerStatus: error instanceof ProviderResponseError ? error.status : undefined,
      reason: isTransientProviderError(error)
        ? 'Utility retry call failed (provider transient); no second attempt.'
        : 'Utility retry call failed (permanent provider or pipeline failure); no second attempt.',
    };
  }
  let data = result.data;
  if (usesSourcePlanning(input.vars)) {
    try {
      data = assembleSourceBrief(data, input.vars);
    } catch (error) {
      return {
        retried: false,
        meta: result.meta,
        failureType: 'SCHEMA_FAILURE',
        reason:
          error instanceof Error ? error.message : 'Replacement source response failed schema.',
      };
    }
  }
  const parsed = briefOutputSchema.safeParse(data);
  if (!parsed.success)
    return {
      retried: false,
      meta: result.meta,
      failureType: 'SCHEMA_FAILURE',
      reason: 'Utility retry brief failed schema; no second attempt.',
    };
  const brief = parsed.data;
  if (brief.contentPackage) {
    delete brief.contentPackage.authoringVersion;
    if (input.vars.authoringVersion)
      brief.contentPackage.authoringVersion = input.vars.authoringVersion;
  }
  if (
    input.vars.readerPromise?.version === 'reader-promise@7' &&
    input.vars.authoringVersion === 'article-skeleton@3'
  ) {
    try {
      Object.assign(brief, prepareFreshSourceBrief(brief, input.vars.readerPromise));
    } catch (error) {
      return {
        retried: false,
        meta: result.meta,
        failureType: 'SEMANTIC_FAILURE',
        reason: error instanceof Error ? error.message : 'Replacement source failed planning.',
      };
    }
  }
  if (input.vars.readerPromise) certifyPackageRepresentations(brief, input.vars.readerPromise);
  if (
    input.vars.readerPromise &&
    (!brief.utilityPlan || brief.utilityPlan.promiseId !== input.vars.readerPromise.id)
  )
    return {
      retried: false,
      meta: result.meta,
      failureType: 'SEMANTIC_FAILURE',
      reason: 'Replacement brief omitted or changed the original reader promise.',
    };
  if (
    input.vars.readerPromise &&
    (packageContractIssues(brief, input.vars.readerPromise).length ||
      sourceDecisionQualityIssues(brief, input.vars.readerPromise).length ||
      (input.vars.requireContentPackage && !brief.contentPackage))
  )
    return {
      retried: false,
      meta: result.meta,
      failureType: 'SEMANTIC_FAILURE',
      reason: 'Replacement brief failed the article-package contract; no second attempt.',
    };
  if (
    input.vars.requireContentPackage &&
    input.vars.readerPromise &&
    !['CALCULATION', 'ARTIFACT_OPTIONAL'].includes(input.vars.readerPromise.kind) &&
    brief.utilityPlan?.sourceSections.length &&
    !brief.contentPackage?.centralSource
  )
    return {
      retried: false,
      meta: result.meta,
      failureType: 'SEMANTIC_FAILURE',
      reason: 'Replacement brief omitted its explicit central source.',
    };
  if (!topicAligned(brief, input.vars.topicTitle))
    return {
      retried: false,
      meta: result.meta,
      failureType: 'SEMANTIC_FAILURE',
      reason: 'Utility retry drifted from the original topic; rejected.',
    };
  let review;
  try {
    review = await reviewFreshSourceUtility(input.provider, brief, input.vars);
  } catch (error) {
    return {
      retried: false,
      meta:
        error instanceof SourceUtilityReviewReceiptError
          ? { ...result.meta, sourceUtilityReview: error.output.meta }
          : result.meta,
      failureType: error instanceof ProviderResponseError ? 'PROVIDER_FAILURE' : 'SCHEMA_FAILURE',
      reason: `Replacement source review failed; no second attempt: ${error instanceof Error ? error.message : 'Invalid review'}`,
    };
  }
  const reviewedMeta = review.meta
    ? { ...result.meta, sourceUtilityReview: review.meta }
    : result.meta;
  if (review.issues.length)
    return {
      retried: false,
      meta: reviewedMeta,
      failureType: 'SEMANTIC_FAILURE',
      reason: review.issues.join(' '),
    };
  return {
    retried: true,
    brief: {
      ...brief,
      angle: cleanText(brief.angle, input.vars),
      outline: brief.outline.map((section) => ({
        ...section,
        heading: cleanText(section.heading, input.vars),
        points: section.points.map((p) => cleanText(p, input.vars)),
      })),
    },
    meta: reviewedMeta,
    reason: 'Replacement brief generated and validated.',
  };
}

/** Full readiness evaluation of a (possibly replacement) brief through the
 * normal pipeline: catalog v2 → sealed plan → creativeReadiness, including the
 * bounded augmentation path. Used for both initial and retry evaluation so the
 * retry faces exactly the contracts a first brief faces. */
export async function evaluateBriefUtility(
  brief: RetryBrief,
  context: {
    provider?: TextGenerationProvider;
    articleId: string;
    projectId: string;
    topicId: string;
    briefId: string;
    topicTitle: string;
    internalLinks: never[];
    pinterestIntent: string;
  },
): Promise<{
  readiness: CreativeReadiness;
  plan: ContentPlan;
  augmentation: AugmentationResult;
}> {
  const planContext: PlanContext = {
    articleId: context.articleId,
    projectId: context.projectId,
    topicId: context.topicId,
    briefId: context.briefId,
    topicTitle: context.topicTitle,
    internalLinks: context.internalLinks,
    brief: brief as unknown as PlanContext['brief'],
  };
  const catalog = buildPlanningCatalog(planContext, 2);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, planContext, {
    catalogSemantics: 2,
  });
  const intent = contentIntent(context.pinterestIntent);
  const initial = creativeReadiness(plan, intent);
  if (initial.state !== 'UTILITY_INSUFFICIENT' || intent !== 'PINTEREST_ORIENTED')
    return {
      readiness: initial,
      plan,
      augmentation: { kind: 'NONE', objects: [], reason: 'No augmentation needed.' },
    };
  const articleBlocks = (brief.outline as { points?: string[] }[]).flatMap((s) =>
    (s.points ?? []).map((p) => ({ type: 'paragraph', text: p })),
  );
  const augmentation = await augmentUtility({
    plan,
    intent,
    readiness: initial,
    articleBlocks: articleBlocks as never[],
    provider: context.provider,
  });
  if (!augmentation.objects.length) return { readiness: initial, plan, augmentation };
  // Deterministic recovery objects re-enter via the outline (mirrors production).
  const augOutline = (brief.outline as { heading: string; points: string[] }[]).map((x) => ({
    ...x,
  }));
  for (const o of augmentation.objects) {
    const b = o.block as { type?: string; items?: string[]; columns?: string[] };
    if (b.type === 'list' && Array.isArray(b.items))
      augOutline.push({ heading: o.name, points: b.items });
    else if (b.type === 'table' && Array.isArray(b.columns) && b.columns.length > 1)
      augOutline.push({
        heading: o.name,
        points: [
          'Provide a table template with columns for ' +
            b.columns.slice(1).join(', ').toLowerCase() +
            '.',
        ],
      });
  }
  const augContext = {
    ...planContext,
    brief: { ...brief, outline: augOutline } as unknown as PlanContext['brief'],
  };
  try {
    const resealed = compilePlanSelection(
      { objectIds: buildPlanningCatalog(augContext, 2).entries.map((e) => e.id) },
      augContext,
      { catalogSemantics: 2 },
    );
    return { readiness: creativeReadiness(resealed, intent), plan: resealed, augmentation };
  } catch {
    return {
      readiness: readinessWithAugmentation(plan, augmentation.objects, intent),
      plan,
      augmentation,
    };
  }
}

/** Usage accounting contract for the retry — recorded separately, never double-counted. */
export const utilityRetryUsageSchema = z.object({
  attempt: z.enum(['BRIEF_INITIAL', 'BRIEF_UTILITY_RETRY']),
  provider: z.string(),
  model: z.string(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  estimatedCostUsd: z.number().nonnegative().nullable().optional(),
  reason: z.string().max(280),
  readinessBefore: z.string(),
  readinessAfter: z.string(),
});
export type UtilityRetryUsage = z.infer<typeof utilityRetryUsageSchema>;
