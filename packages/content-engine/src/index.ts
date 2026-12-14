import { ProviderResponseError, StructuredOutputError } from '@budgettrellis/ai';
import { compileSemanticClaims } from './semantic-claims';
export * from './semantic-claims';
import { readerTaskOutline, prepareFreshSourceBrief } from './reader-task-outline';
import { usesSourcePlanning, assembleSourceBrief } from './source-planning';
import { reviewFreshSourceUtility, SourceUtilityReviewReceiptError } from './source-utility-review';
export { readerTaskOutline } from './reader-task-outline';
import { buildPlanningCatalog } from './plan-catalog';
import { compilePlanSelection } from './content-plan';
import { ContentPlanError } from './plan-contract';
import { isDesignedReaderPromise, assessPlanPromise } from './reader-promise';
import { sourceDecisionQualityIssues } from './source-decision-quality';
export * from './content-package';
import { packageContractIssues, certifyPackageRepresentations } from './content-package';
export * from './reader-promise';
export * from './brief-retry';
export * from './utility-readiness';
export * from './utility-augmentation';
export * from './content-plan';
export * from './article-skeleton';
export * from './narrative-writer';
export * from './plan-catalog';
import { constrainGeneratedLinks, allArticleLinks, type LinkableArticle } from './internal-links';
export * from './internal-links';
export * from './evidence';
export * from './evidence-authoring';
export * from './safe-claim-repair';
import {
  MockTextProvider,
  createTextProvider,
  type TextGenerationProvider,
  type TextGenerationResult,
} from '@budgettrellis/ai';
import type { ProjectConfig } from '@budgettrellis/config';
import { briefOutputSchema, generatedArticleSchema } from './contracts';
import { GenerationContractError } from './validation-error';
import { CALCULATORS } from '@budgettrellis/finance';
export { GenerationContractError } from './validation-error';
import { slugify } from '@budgettrellis/shared';
import { registerMockBuilders } from './mock-builders';
import { verifyFactLedger } from './evidence';
import {
  buildArticlePrompt,
  buildBriefPrompt,
  type ArticleVariables,
  type BriefVariables,
} from './prompts';
import { type ArticleClaim, type Block } from './blocks';
import { normalizeGeneratedBlocks } from './blocks';

export * from './blocks';
export * from './qa';
export * from './archetypes';
export * from './repair';
export { PROMPT_VERSIONS, buildQaRepairPrompt, type QaRepairVariables } from './prompts';

/**
 * Provider with deterministic mock builders wired in when running without
 * AI credentials. The rest of the platform only ever sees the interface.
 */
export function createContentTextProvider(): TextGenerationProvider {
  const provider = createTextProvider();
  if (provider instanceof MockTextProvider) {
    registerMockBuilders(provider);
  }
  return provider;
}

// ---------------------------------------------------------------------------
// Briefs
// ---------------------------------------------------------------------------

export interface BriefOutput {
  contentPackage?: import('./content-package').ContentPackage;
  angle: string;
  outline: { heading: string; points: string[]; blockTypes: string[] }[];
  keywords: string[];
  wordTarget: number;
  claims: ArticleClaim[];
  calculationRequests?: import('./plan-catalog').CalculationRequest[];
  utilityPlan?: import('./reader-promise').ReaderUtilityPlan;
}

export async function generateBrief(
  provider: TextGenerationProvider,
  project: ProjectConfig,
  vars: BriefVariables,
  onRejectedAttempt?: (meta: TextGenerationResult<unknown>['meta']) => Promise<void>,
): Promise<{ brief: BriefOutput; meta: TextGenerationResult<unknown>['meta'] }> {
  if (vars.evidencePacket || vars.factLedger) {
    if (!vars.evidencePacket || !vars.factLedger || !vars.readerPromise)
      throw new ContentPlanError('Incomplete evidence-first planning input.');
    verifyFactLedger(
      vars.factLedger,
      vars.evidencePacket,
      {
        promiseId: vars.readerPromise.id,
        topicInputHash: vars.readerPromise.inputHash,
      },
      { freshAt: new Date().toISOString() },
    );
  }
  const req = buildBriefPrompt(project, vars);
  const request = {
    ...req,
    ...(vars.requireContentPackage ? { temperature: 0.3 } : {}),
    ...([
      'brief-source-design@15',
      'brief-narrative-design@8',
      'brief-source-design@16',
      'brief-narrative-design@9',
      'brief-source-design@17',
      'brief-narrative-design@10',
      'brief-source-design@18',
      'brief-source-design@19',
      'brief-source-design@20',
      'brief-source-design@21',
      'brief-source-design@22',
      'brief-source-design@23',
      'brief-source-design@24',
      'brief-semantic-source-design@1',
      'brief-narrative-design@11',
      'brief-practical-source@1',
    ].includes(req.promptVersion)
      ? {
          thinkingBudget: 1024,
          thinkingEffort: 'low' as const,
          maxOutputTokens: [
            'brief-source-design@16',
            'brief-narrative-design@9',
            'brief-source-design@17',
            'brief-narrative-design@10',
            'brief-source-design@18',
            'brief-source-design@19',
            'brief-source-design@20',
            'brief-source-design@21',
            'brief-source-design@22',
            'brief-source-design@23',
            'brief-source-design@24',
            'brief-semantic-source-design@1',
            'brief-narrative-design@11',
            'brief-practical-source@1',
          ].includes(req.promptVersion)
            ? 8192
            : 4096,
        }
      : {}),
    variables: vars as unknown as Record<string, unknown>,
  };
  let first: TextGenerationResult<unknown>;
  try {
    first = await provider.generateStructured<unknown>(request);
  } catch (error) {
    // One replacement for a completed malformed practical source response.
    // The route has already accounted the failed physical call. Keep the
    // exact Topic, promise and schema; do not edit or salvage partial JSON.
    // This consumes the same replacement budget as a schema-contract retry.
    if (vars.practicalAuthoring && error instanceof StructuredOutputError) {
      const second = await provider.generateStructured<unknown>({
        ...request,
        promptVersion: 'brief-package-design-retry@3',
        prompt: `${request.prompt}\nONE COMPLETE REPLACEMENT. Same original Topic and promise. Previous completed response was malformed JSON. Return one valid JSON object matching the authoritative schema, without trailing commas or extra tokens. Preserve every original requirement; no reduced members or invented claims.`,
      });
      const valid = await validateAndReviewBrief(provider, second, vars, onRejectedAttempt);
      return {
        ...valid,
        meta: {
          ...valid.meta,
          packagePlanningRetry: {
            used: true,
            reasons: ['STRUCTURED_JSON'],
            firstMeta: error.output.meta,
          },
        },
      };
    }
    // A completed length-truncated response has known paid usage and no usable
    // source. One fresh request on the same route removes thinking contention;
    // all original Topic/schema/source gates run on its complete replacement.
    // Timeouts, empty responses, historical requests and unaccounted outcomes
    // never enter this recovery.
    if (
      !(error instanceof ProviderResponseError) ||
      !error.metadata ||
      !error.message.includes('incomplete completion (finish_reason=length;') ||
      ![
        'brief-source-design@18',
        'brief-source-design@19',
        'brief-source-design@20',
        'brief-source-design@21',
        'brief-source-design@22',
        'brief-source-design@23',
        'brief-source-design@24',
        'brief-semantic-source-design@1',
        'brief-narrative-design@11',
      ].includes(req.promptVersion)
    )
      throw error;
    // Routing records failed provider attempts already. The callback belongs
    // only to successfully returned responses rejected by the brief contract.
    const replacement = await provider.generateStructured<unknown>({
      ...request,
      promptVersion: 'brief-completion-recovery@1',
      thinkingBudget: 0,
      thinkingEffort: undefined,
    });
    first = {
      ...replacement,
      meta: {
        ...replacement.meta,
        completionRecovery: { used: true, firstMeta: error.metadata, reason: 'LENGTH_TRUNCATED' },
      },
    };
  }
  try {
    return await validateAndReviewBrief(provider, first, vars, onRejectedAttempt);
  } catch (error) {
    if (
      error instanceof SourceUtilityReviewReceiptError ||
      !isDesignedReaderPromise(vars.readerPromise) ||
      !(error instanceof GenerationContractError)
    )
      throw error;
    // One complete replacement; never merge source, repair a seal, retry a
    // provider fault, or hide the cost of the unsuccessful contract attempt.
    await onRejectedAttempt?.(error.output.meta);
    const reasons = error.issues.map((i) => i.message);
    const second = await provider.generateStructured<unknown>({
      ...request,
      promptVersion: 'brief-package-design-retry@3',
      prompt: `${request.prompt}\nONE COMPLETE REPLACEMENT. Same original Topic and promise. Previous candidate failed: ${JSON.stringify(reasons)}. Return a new valid brief, not a patch. No invented claims or reduced members.`,
    });
    const valid = await validateAndReviewBrief(provider, second, vars, onRejectedAttempt);
    return {
      ...valid,
      meta: {
        ...valid.meta,
        packagePlanningRetry: { used: true, reasons, firstMeta: error.output.meta },
      },
    };
  }
}
async function validateAndReviewBrief(
  provider: TextGenerationProvider,
  result: TextGenerationResult<unknown>,
  vars: BriefVariables,
  onUnavailableAttempt?: (meta: TextGenerationResult<unknown>['meta']) => Promise<void>,
) {
  const valid = validateGeneratedBrief(result, vars);
  // The practical writer has one independent whole-article editorial review.
  // Canonical correctness, promise, and source contracts were checked above.
  if (vars.practicalAuthoring) return valid;
  let review;
  try {
    review = await reviewFreshSourceUtility(provider, valid.brief, vars);
  } catch (error) {
    if (error instanceof SourceUtilityReviewReceiptError)
      throw new SourceUtilityReviewReceiptError('Brief source review receipt', error.issues, {
        ...result,
        meta: { ...result.meta, sourceUtilityReview: error.output.meta },
      });
    // The source request was paid even if its additional review provider failed.
    // Record that unavailable source once while preserving the provider fault.
    await onUnavailableAttempt?.(result.meta);
    throw error;
  }
  const meta = review.meta ? { ...valid.meta, sourceUtilityReview: review.meta } : valid.meta;
  if (review.issues.length)
    throw new GenerationContractError(
      'Brief source usefulness',
      review.issues.map((message) => ({ code: 'custom', path: ['contentPackage'], message })),
      { ...result, meta },
    );
  return { ...valid, meta };
}
function validateGeneratedBrief(
  result: TextGenerationResult<unknown>,
  vars: BriefVariables,
): { brief: BriefOutput; meta: TextGenerationResult<unknown>['meta'] } {
  let data = result.data;
  if (usesSourcePlanning(vars)) {
    try {
      data = assembleSourceBrief(data, vars);
    } catch (error) {
      throw new GenerationContractError(
        'Brief source response',
        [
          {
            code: 'custom',
            path: ['centralSource'],
            message: error instanceof Error ? error.message : 'Invalid source response.',
          },
        ],
        result,
      );
    }
  }
  const parsed = briefOutputSchema.safeParse(data);
  if (
    parsed.success &&
    vars.readerPromise &&
    (!parsed.data.utilityPlan || parsed.data.utilityPlan.promiseId !== vars.readerPromise.id)
  ) {
    throw new GenerationContractError(
      'Brief',
      [
        {
          code: 'custom',
          path: ['utilityPlan'],
          message: 'Brief must explicitly bind the original reader promise.',
        },
      ],
      result,
    );
  }
  if (!parsed.success) {
    throw new GenerationContractError('Brief', parsed.error.issues, result);
  }
  // The worker selects the authoring version before sealing. A provider may
  // not opt a historical/default request into a different writer lifecycle.
  if (parsed.data.contentPackage) {
    delete parsed.data.contentPackage.articleWriting;
    delete parsed.data.contentPackage.authoringVersion;
    delete parsed.data.contentPackage.narrativeComposition;
    delete parsed.data.contentPackage.semanticClaims;
    if (vars.practicalAuthoring) {
      parsed.data.contentPackage.articleWriting = 'WHOLE_ARTICLE';
      delete parsed.data.contentPackage.narrativeOutput;
      delete parsed.data.contentPackage.semanticContext;
    }
    if (vars.authoringVersion) parsed.data.contentPackage.authoringVersion = vars.authoringVersion;
    if (
      !vars.practicalAuthoring &&
      vars.authoringVersion === 'article-skeleton@3' &&
      vars.readerPromise?.version === 'reader-promise@7' &&
      vars.readerPromise.kind === 'ARTIFACT_OPTIONAL'
    ) {
      parsed.data.contentPackage.narrativeOutput = 'plain-slot@35';
    }
    if (
      vars.authoringVersion === 'article-skeleton@3' &&
      parsed.data.contentPackage.narrativeOutput === 'plain-slot@35'
    )
      parsed.data.contentPackage.narrativeComposition = 'coherent-draft@1';
    if (!vars.practicalAuthoring && vars.evidencePacket && vars.factLedger) {
      parsed.data.contentPackage.evidencePacket = vars.evidencePacket;
      parsed.data.contentPackage.factLedger = vars.factLedger;
      parsed.data.contentPackage.narrativeComposition = 'evidence-first@1';
      delete parsed.data.contentPackage.narrativeOutput;
    } else {
      delete parsed.data.contentPackage.evidencePacket;
      delete parsed.data.contentPackage.factLedger;
    }
  }
  if (
    vars.requireContentPackage &&
    isDesignedReaderPromise(vars.readerPromise) &&
    parsed.data.calculationRequests?.some(
      (r) => r.labels && Object.values(r.labels).some((label) => label.length > 24),
    )
  )
    throw new GenerationContractError(
      'Brief calculation labels',
      [
        {
          code: 'custom',
          path: ['calculationRequests'],
          message:
            'Use complete semantic calculation labels of at most 24 characters. Keep the operation, numerator and denominator meanings; leave repeated article context in the utility name.',
        },
      ],
      result,
    );
  if (
    vars.readerPromise &&
    ['reader-promise@6', 'reader-promise@7'].includes(vars.readerPromise.version) &&
    vars.authoringVersion === 'article-skeleton@3'
  ) {
    try {
      Object.assign(parsed.data, prepareFreshSourceBrief(parsed.data, vars.readerPromise));
    } catch (error) {
      throw new GenerationContractError(
        'Brief source planning',
        [
          {
            code: 'custom',
            path: ['contentPackage'],
            message: error instanceof Error ? error.message : 'Invalid fresh source planning.',
          },
        ],
        result,
      );
    }
  }
  if (
    !vars.practicalAuthoring &&
    vars.evidencePacket &&
    vars.factLedger &&
    parsed.data.contentPackage
  ) {
    parsed.data.contentPackage.semanticClaims = compileSemanticClaims(parsed.data);
  } else if (
    !vars.practicalAuthoring &&
    vars.semanticClaims === 'semantic-claims@1' &&
    vars.authoringVersion === 'article-skeleton@3' &&
    vars.readerPromise?.version === 'reader-promise@7' &&
    parsed.data.contentPackage?.narrativeOutput === 'plain-slot@35' &&
    !['ARTIFACT_OPTIONAL', 'AMBIGUOUS'].includes(vars.readerPromise.kind)
  ) {
    parsed.data.contentPackage.narrativeComposition = 'semantic-claims@1';
    parsed.data.contentPackage.semanticClaims = compileSemanticClaims(parsed.data);
  }
  const representationCertification = vars.readerPromise
    ? certifyPackageRepresentations(parsed.data, vars.readerPromise)
    : null;
  if (vars.readerPromise) {
    const issues = [
      ...packageContractIssues(parsed.data, vars.readerPromise),
      ...sourceDecisionQualityIssues(parsed.data, vars.readerPromise),
    ];
    if (
      vars.requireContentPackage &&
      !['CALCULATION', 'ARTIFACT_OPTIONAL'].includes(vars.readerPromise.kind) &&
      parsed.data.utilityPlan?.sourceSections.length &&
      !parsed.data.contentPackage?.centralSource
    )
      issues.push(
        'The brief must own an explicit typed central source before prose; outline instructions are not source members.',
      );
    if (vars.requireContentPackage && !parsed.data.contentPackage)
      issues.push('Brief must explicitly design the article and central utility together.');
    if (
      isDesignedReaderPromise(vars.readerPromise) &&
      parsed.data.contentPackage?.version !== 'content-package@2'
    )
      issues.push('New source-designed promises require content-package@2.');
    if (issues.length)
      throw new GenerationContractError(
        'Brief',
        issues.map((message) => ({ code: 'custom', path: ['contentPackage'], message })),
        result,
      );
  }
  if (
    vars.readerPromise &&
    !['reader-promise@6', 'reader-promise@7'].includes(vars.readerPromise.version) &&
    vars.authoringVersion === 'article-skeleton@3'
  )
    Object.assign(parsed.data, readerTaskOutline(parsed.data, vars.readerPromise));
  if (
    isDesignedReaderPromise(vars.readerPromise) &&
    parsed.data.contentPackage?.version === 'content-package@2'
  ) {
    const context = {
      articleId: 'brief-preview-' + vars.readerPromise.id,
      projectId: 'ephemeral-source-preview',
      topicId: 'ephemeral-topic',
      briefId: 'ephemeral-brief',
      topicTitle: vars.topicTitle,
      brief: parsed.data,
      readerPromise: vars.readerPromise,
      internalLinks: vars.internalLinks ?? [],
    };
    try {
      const catalog = buildPlanningCatalog(context, 7);
      const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
        catalogSemantics: 7,
      });
      const fulfillment = assessPlanPromise(plan);
      if (fulfillment.state !== 'FULFILLED' && vars.readerPromise.kind !== 'ARTIFACT_OPTIONAL')
        throw new ContentPlanError(
          [...fulfillment.reasons, ...catalog.excluded.map((e) => e.reason)].join(' '),
        );
    } catch (error) {
      if (!(error instanceof ContentPlanError)) throw error;
      throw new GenerationContractError(
        'Brief source',
        [
          {
            code: 'custom',
            path: ['contentPackage', 'centralSource'],
            message: error instanceof Error ? error.message : 'Invalid source',
          },
        ],
        result,
      );
    }
  }
  const cleanText = (text: string) =>
    (
      constrainGeneratedLinks([{ type: 'paragraph', text }], vars.internalLinks ?? [])[0] as {
        text: string;
      }
    ).text;
  return {
    brief: {
      ...parsed.data,
      angle: cleanText(parsed.data.angle),
      outline: parsed.data.outline.map((section) => ({
        ...section,
        heading: cleanText(section.heading),
        points: section.points.map(cleanText),
      })),
    },
    meta: {
      ...result.meta,
      ...(representationCertification
        ? { packageRepresentationCertification: representationCertification }
        : {}),
    },
  };
}

// ---------------------------------------------------------------------------
// Articles
// ---------------------------------------------------------------------------

export interface GeneratedArticle {
  title: string;
  slug: string;
  excerpt: string;
  seoTitle: string;
  seoDescription: string;
  blocks: Block[];
  claims: ArticleClaim[];
}

export interface GenerateArticleInput {
  topic: BriefVariables;
  brief: BriefOutput;
  /** Existing slugs for uniqueness suffixing (pass all known slugs). */
  existingSlugs: Set<string>;
  internalLinks?: LinkableArticle[];
}

export async function generateArticle(
  provider: TextGenerationProvider,
  project: ProjectConfig,
  input: GenerateArticleInput,
): Promise<{ article: GeneratedArticle; meta: TextGenerationResult<unknown>['meta'] }> {
  const vars: ArticleVariables = {
    internalLinks: input.internalLinks ?? [],
    topicTitle: input.topic.topicTitle,
    categoryName: input.topic.categoryName,
    angle: input.brief.angle,
    outlineJson: JSON.stringify(input.brief.outline),
    keywordsJson: JSON.stringify([...input.brief.keywords, ...input.topic.secondaryKeywords]),
    wordTarget: input.brief.wordTarget,
    calculatorsAvailable: CALCULATORS.map((calculator) => calculator.id),
  };
  const req = buildArticlePrompt(project, vars);
  const result = await provider.generateStructured<unknown>({
    ...req,
    variables: {
      topicTitle: input.topic.topicTitle,
      categoryName: input.topic.categoryName,
      angle: input.brief.angle,
      wordTarget: input.brief.wordTarget,
      keywords: input.brief.keywords,
      secondaryKeywords: input.topic.secondaryKeywords,
      primaryKeyword: input.topic.primaryKeyword,
    },
  });

  const raw =
    result.data && typeof result.data === 'object' && !Array.isArray(result.data)
      ? (result.data as Record<string, unknown>)
      : {};
  const normalized = { ...raw, blocks: normalizeGeneratedBlocks(raw['blocks']) };
  const slug = uniqueSlug(
    typeof raw['slug'] === 'string' && raw['slug'].length > 0
      ? slugify(raw['slug'])
      : slugify(input.topic.topicTitle),
    input.existingSlugs,
  );
  const candidate = { ...normalized, slug };
  const parsed = generatedArticleSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new GenerationContractError('Generated article', parsed.error.issues, result);
  }
  const safeBlocks = constrainGeneratedLinks(parsed.data.blocks, input.internalLinks ?? []);
  const kept = new Set(allArticleLinks(safeBlocks));
  const meta = {
    ...result.meta,
    articleLinkPolicy: {
      version: 'canonical-links@1',
      removedTargets: allArticleLinks(parsed.data.blocks).filter((path) => !kept.has(path)),
    },
  };
  return { article: { ...parsed.data, blocks: safeBlocks }, meta };
}

export function uniqueSlug(base: string, existing: Set<string>): string {
  if (!existing.has(base)) return base;
  for (let i = 2; i < 100; i++) {
    const candidate = `${base}-${i}`;
    if (!existing.has(candidate)) return candidate;
  }
  throw new Error('Could not derive a unique slug (99 collisions)');
}

export {
  generatePracticalArticle,
  readPracticalCheckpoint,
  PracticalArticleError,
  PRACTICAL_DRAFT_PROMPT,
  PRACTICAL_REVIEW_PROMPT,
  type PracticalArticleCheckpoint,
  type PracticalArticleCall,
  type PracticalArticleOptions,
} from './practical-article';
