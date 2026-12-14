import {
  assertContentPackage,
  articlePackageInstructions,
  packageNarrativeIssues,
  packageArticleIssues,
  packageTitleIssues,
} from './content-package';
import {
  readReaderPromise,
  assertPromiseFulfilled,
  assessArticlePromise,
  assessPromiseObject,
  type ReaderPromise,
  type ReaderUtilityPlan,
} from './reader-promise';
import { assemblePlanArticle } from './article-assembly';
import { financialPercentageContext, onlyNegatedZeroMentions } from './financial-language';
import { assembleArticleSkeleton } from './article-skeleton';
import { attachNarrativeLinks } from './narrative-links';
import { generateSkeletonNarrative, type NarrativeWriterOptions } from './narrative-writer';
import { slugify } from '@budgettrellis/shared';
import {
  allowedQuantitativeFacts,
  classifyQuantitativeOwnership,
  qualitativeIllustrativeRepair,
  quantitativeBindingIssue,
} from './plan-quantities';
import { scanPropositions } from './proposition-scanner';
import { project as contentBrand } from '@budgettrellis/config';
/** Content plans retain authoritative source blocks; prose is a replaceable representation. */
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import type { TextGenerationProvider, TextGenerationResult } from '@budgettrellis/ai';
import { articleClaimSchema, blockSchema, type Block, normalizeGeneratedBlocks } from './blocks';
import { generatedArticleSchema } from './contracts';
import { canonicalOperationJson, sourceOperationCheck } from './source-operations';
import { verifyArticleCalculation } from './qa';
import {
  constrainGeneratedLinks,
  linkCanonicalTitleReferences,
  type LinkableArticle,
} from './internal-links';
import { GenerationContractError } from './validation-error';
import {
  buildPlanningCatalog,
  planningSelectionSchema,
  type CalculationRequest,
} from './plan-catalog';

import { planHash, ContentPlanError } from './plan-contract';
export { planHash, ContentPlanError } from './plan-contract';
const proposalSchema = z.object({
  objects: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        sourceSections: z.array(z.number().int().nonnegative()).min(1).max(8),
        block: blockSchema,
      }),
    )
    .max(24),
  claims: articleClaimSchema.array().max(16),
});
export interface PlanBrief {
  contentPackage?: import('./content-package').ContentPackage;
  utilityPlan?: ReaderUtilityPlan;
  /** Operator-authorized, byte-exact retained article sources; catalog v3 only. */
  retainedSources?: {
    articleId: string;
    blockIndex: number;
    blockHash: string;
    sectionIndex: number;
    block: Block;
  }[];
  angle: string;
  outline: { heading: string; points: string[]; blockTypes: string[] }[];
  keywords: string[];
  wordTarget: number;
  claims?: z.infer<typeof articleClaimSchema>[];
  calculationRequests?: CalculationRequest[];
}
export interface PlanContext {
  readerPromise?: ReaderPromise;
  articleId: string;
  projectId: string;
  topicId: string;
  briefId: string;
  topicTitle: string;
  brief: PlanBrief;
  internalLinks: LinkableArticle[];
}
export interface ContentPlan {
  readerPromise?: ReaderPromise;
  version: 'content-plan@1' | 'content-plan@2';
  selection?: z.infer<typeof planningSelectionSchema>;
  excludedSources?: { path: string; reason: string }[];
  id: string;
  owner: {
    articleId: string;
    projectId: string;
    topicId: string;
    briefId: string;
    briefIdentity: string;
  };
  topicTitle: string;
  briefSnapshot: PlanBrief;
  wordTarget: number;
  internalLinks: LinkableArticle[];
  objects: {
    id: string;
    name: string;
    sourceSections: number[];
    verification: 'MATH_VERIFIED' | 'SOURCE_AUTHORED';
    block: Block;
  }[];
  claims: z.infer<typeof articleClaimSchema>[];
}
const cleanBlock = (block: Block): Block => {
  const { sourceObjectId: _binding, ...value } = block;
  return value as Block;
};
const meaning = (block: Block): unknown =>
  block.type === 'example' && block.check
    ? { type: block.type, check: block.check, result: block.result }
    : cleanBlock(block);
function identityMeaning(block: Block): unknown {
  if (block.type === 'example' && block.check) {
    const operation = sourceOperationCheck(block).operation;
    if (operation) {
      const { name: _name, ...math } = operation;
      return { type: 'calculation', ...math };
    }
    const { operation: declared, ...check } = block.check;
    if (declared) {
      const { name: _name, ...definition } = declared;
      return { type: block.type, check: { ...check, operation: definition } };
    }
    return { type: block.type, check };
  }
  return meaning(block);
}
const objectId = (articleId: string, block: Block) =>
  planHash({ articleId, meaning: identityMeaning(block) });
const seal = (plan: Omit<ContentPlan, 'id'>) => ({ ...plan, id: planHash(plan) });
const strings = (v: unknown): string[] =>
  typeof v === 'string'
    ? [v]
    : Array.isArray(v)
      ? v.flatMap(strings)
      : v && typeof v === 'object'
        ? Object.entries(v)
            .filter(([key]) => !['type', 'variant', 'calculatorId', 'sourceObjectId'].includes(key))
            .flatMap(([, value]) => strings(value))
        : [];
const normalized = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
/**
 * A table restating verified calculations is bound by construction when every
 * numeric cell maps to a checked formula under certified relations: operands
 * exact, results exact or whole-dollar rounded. Row labels stay verbatim —
 * they carry no quantitative claim. Any unmapped cell keeps the QA blocker.
 */
function canonicalCalculationTableIssue(plan: ContentPlan, block: Block): string | undefined {
  if (block.type !== 'table' || !Array.isArray(block.rows) || !Array.isArray(block.columns))
    return undefined;
  // Only quantitative tables need calculation provenance; digit-free layout
  // tables fall through to the ordinary prose scan (which passes them).
  // Match the prose scanner's own triggers (currency/percent tokens), not
  // any bare digit: layout tables with structural numbers stay prose-scanned.
  const quantitative = block.rows.some((row) =>
    Array.isArray(row) ? row.some((cell) => /\$\d|\d+(?:\.\d+)?\s*%/.test(String(cell))) : false,
  );
  if (!quantitative) return undefined;
  type CheckedExample = Extract<Block, { type: 'example' }> & {
    check: { kind: string; inputs: Record<string, number>; expect: Record<string, number> };
  };
  const calcs = plan.objects
    .filter((o) => {
      const b = o.block as Block;
      return b.type === 'example' && b.check && verifyArticleCalculation(b.check, []);
    })
    .map((o) => o.block as CheckedExample);
  if (!calcs.length)
    return 'Table contains quantities but the plan certifies no calculation to restate';
  const used = new Set<number>();
  for (const row of block.rows) {
    if (!Array.isArray(row) || row.length < 4) return 'Malformed or non-canonical table row';
    const cells = row.map(String);
    const label = cells[0] ?? '';
    if (/\d/.test(label)) return `Table row label carries a quantity: "${label.slice(0, 30)}"`;
    const nums = cells.slice(1).map((c) => Number(c.replace(/[$,]/g, '')));
    if (nums.length < 3 || nums.some((n) => !Number.isFinite(n)))
      return `Non-canonical table cell in row "${label.slice(0, 30)}"`;
    const match = calcs.findIndex((c, idx) => {
      if (used.has(idx)) return false;
      const i = c.check.inputs as Record<string, number | undefined>,
        e = c.check.expect as Record<string, number | undefined>;
      const monthly = e['monthlyDollars'],
        total = e['totalDollars'];
      if (c.check.kind === 'savings-goal' && monthly !== undefined)
        return (
          nums[0] === i['goalDollars'] &&
          nums[1] === i['months'] &&
          (nums[2] === monthly || nums[2] === Math.round(monthly))
        );
      if (c.check.kind === 'challenge-total' && total !== undefined)
        return (
          nums[0] === i['days'] &&
          nums[1] === i['dailyDollars'] &&
          (nums[2] === total || nums[2] === Math.round(total))
        );
      return false;
    });
    if (match < 0)
      return `Table row "${label.slice(0, 30)}" does not restate a verified calculation`;
    used.add(match);
  }
  return undefined;
}

/** The planner may select/restructure brief information, not introduce empirical evidence. */
export function verifyContentPlan(raw: unknown, context: PlanContext): ContentPlan {
  if (JSON.stringify(context.brief).length > 16000 || context.brief.outline.length > 16)
    throw new ContentPlanError('Brief exceeds bounded plan context');
  const parsed = proposalSchema.safeParse(raw);
  if (!parsed.success)
    throw new ContentPlanError(
      parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    );
  if (JSON.stringify(parsed.data).length > 28000)
    throw new ContentPlanError('Plan exceeds bounded source capacity');
  const sourceSections = context.brief.outline.map((s) =>
    normalized([s.heading, ...s.points].join(' ')),
  );
  const objects = parsed.data.objects.map((o) => {
    const block = cleanBlock(o.block);
    if (o.sourceSections.some((i) => !sourceSections[i]))
      throw new ContentPlanError('Unknown brief source section');
    const source = normalized(
      [context.topicTitle, ...o.sourceSections.map((i) => sourceSections[i])].join(' '),
    );
    let verification: ContentPlan['objects'][number]['verification'] = 'SOURCE_AUTHORED';
    if (block.type === 'example') {
      if (!block.check) throw new ContentPlanError('An example requires a checked calculation');
      if (!verifyArticleCalculation(block.check, []))
        throw new ContentPlanError('Wrong or unsupported calculation');
      const operation = sourceOperationCheck(block);
      if (operation.error) throw new ContentPlanError(operation.error);
      // Numerical inputs are brief-authored assumptions, never silently invented by the planner.
      const numericSource = source.replace(/,/g, '');
      for (const n of Object.values(block.check.inputs))
        if (
          !new RegExp(`(^|[^\\d.])${String(n).replace('.', '\\.')}([^\\d.]|$)`).test(numericSource)
        )
          throw new ContentPlanError(`Operand ${n} is not present in the brief`);
      const amounts = new Set([
        ...Object.values(block.check.inputs),
        ...Object.values(block.check.expect),
        ...(operation.operation ? [operation.operation.result] : []),
      ]);
      for (const n of [...amounts]) amounts.add(Math.round(n));
      for (const match of strings(block)
        .join(' ')
        .matchAll(/\$([\d,]+(?:\.\d+)?)/g)) {
        const amount = Number(match[1]!.replace(/,/g, ''));
        if (
          !amounts.has(amount) &&
          !new RegExp('(^|[^\\d.])' + String(amount).replace('.', '\\.') + '([^\\d.]|$)').test(
            numericSource,
          )
        )
          throw new ContentPlanError('Calculation prose introduces an unsourced amount');
      }
      verification = 'MATH_VERIFIED';
    } else {
      // Every source-authored instruction/table cell must be traceable to the brief.
      for (const value of strings(block))
        if (value.trim() && !source.includes(normalized(value)))
          throw new ContentPlanError(
            'Source object contains wording absent from its brief sections',
          );
    }
    if (
      canonicalOperationJson(constrainGeneratedLinks([block], context.internalLinks)) !==
      canonicalOperationJson([block])
    )
      throw new ContentPlanError('Noncanonical source link');
    return {
      id: objectId(context.articleId, block),
      name: o.name,
      sourceSections: [...new Set(o.sourceSections)].sort((a, b) => a - b),
      verification,
      block,
    };
  });
  // DETERMINISTIC DEDUPE: identical objects (same ID) are collapsed, not failed
  const seenIds = new Set<string>();
  const deduped = objects.filter((o) => {
    if (seenIds.has(o.id)) return false;
    seenIds.add(o.id);
    return true;
  });
  const suppliedClaims = [...(context.brief.claims ?? []), ...parsed.data.claims];
  if (
    suppliedClaims.some(
      (c) => c.claimType === 'SOURCE_REQUIRED_FACT' || c.claimType === 'CALCULATED_FACT',
    )
  )
    throw new ContentPlanError(
      'Model-authored factual claims need evidence; calculated ledger entries are emitted by code',
    );
  // A model-authored CALCULATED_FACT label is not proof. Only code emits calculated ledger entries.
  const claims: suppliedClaim[] = [];
  for (const o of deduped)
    if (o.block.type === 'example' && o.block.check)
      claims.push({
        claimType: 'CALCULATED_FACT',
        claim: calculationClaim(o.block),
        title: 'Checked calculation',
      });
  claims.push(
    ...suppliedClaims.filter(
      (c) => c.claimType === 'EDITORIAL_ADVICE' || c.claimType === 'EXAMPLE',
    ),
  );
  return seal({
    version: 'content-plan@1',
    owner: {
      articleId: context.articleId,
      projectId: context.projectId,
      topicId: context.topicId,
      briefId: context.briefId,
      briefIdentity: planHash(context.brief),
    },
    topicTitle: context.topicTitle,
    briefSnapshot: context.brief,
    wordTarget:
      context.brief.contentPackage?.version === 'content-package@2'
        ? Math.min(1500, Math.max(500, context.brief.wordTarget))
        : Math.min(2500, Math.max(1500, context.brief.wordTarget)),
    internalLinks: context.internalLinks,
    objects: deduped,
    claims: [...new Map(claims.map((c) => [canonicalOperationJson(c), c])).values()],
  });
}
function calculationClaim(block: Extract<Block, { type: 'example' }>): string {
  // Human-readable model labels are not evidence and never enter verified ledger text.
  const name = {
    'savings-goal': 'Savings calculation',
    'fifty-thirty-twenty': 'Budget allocation',
    'emergency-fund': 'Emergency fund calculation',
    'challenge-total': 'Contribution total',
    percent: 'Percentage calculation',
  }[block.check!.kind];
  const operation = sourceOperationCheck(block).operation;
  if (operation)
    return (
      name +
      ': $' +
      operation.operands.goalDollars +
      ' ÷ ' +
      operation.operands.periods +
      ' = $' +
      operation.result.toFixed(2) +
      ' ' +
      { MONTHLY: 'per month', BIWEEKLY: 'per biweekly deposit', WEEKLY: 'per week' }[
        operation.cadence
      ] +
      ' (rounded to cents).'
    );
  const labels: Record<string, string> = {
    monthlyDollars: 'monthly contribution',
    weeklyDollars: 'weekly contribution',
    dailyDollars: 'daily contribution',
    biweeklyDollars: 'biweekly contribution',
    paycheckDollars: 'contribution per paycheck',
    needsDollars: 'needs',
    wantsDollars: 'wants',
    savingsDollars: 'savings',
    targetDollars: 'target',
    starterDollars: 'starter target',
    totalDollars: 'total',
    percent: 'percentage',
  };
  return (
    name +
    ': ' +
    Object.entries(block.check!.expect)
      .map(
        ([key, value]) =>
          (labels[key] ?? key) + ' ' + (key === 'percent' ? value + '%' : '$' + value.toFixed(2)),
      )
      .join('; ') +
    '.'
  );
}
type suppliedClaim = z.infer<typeof articleClaimSchema>;

/** Validate persisted plans defensively. The plan is immutable; editing prose never edits this seal. */
export function readContentPlan(value: unknown): ContentPlan {
  if (!value || typeof value !== 'object') throw new ContentPlanError('Missing plan');
  const plan = value as ContentPlan;
  if (plan.version === 'content-plan@2') {
    const rebuilt = compilePlanSelection(plan.selection, {
      articleId: plan.owner.articleId,
      projectId: plan.owner.projectId,
      topicId: plan.owner.topicId,
      briefId: plan.owner.briefId,
      topicTitle: plan.topicTitle,
      brief: plan.briefSnapshot,
      ...(plan.readerPromise ? { readerPromise: plan.readerPromise } : {}),
      internalLinks: plan.internalLinks,
    });
    if (planHash(rebuilt) !== planHash(plan))
      throw new ContentPlanError('Changed certified source plan');
    return plan;
  }
  const { id, ...core } = plan;
  if (
    plan.version !== 'content-plan@1' ||
    !plan.owner?.articleId ||
    !Array.isArray(plan.objects) ||
    plan.objects.length > 24 ||
    id !== planHash(core)
  )
    throw new ContentPlanError('Invalid plan seal');
  for (const o of plan.objects) {
    const block = blockSchema.parse(o.block);
    if (o.id !== objectId(plan.owner.articleId, block))
      throw new ContentPlanError('Changed source object');
    if (block.type === 'example' && block.check) {
      if (!verifyArticleCalculation(block.check, []) || sourceOperationCheck(block).error)
        throw new ContentPlanError('Changed calculation');
    }
  }
  const verified = verifyContentPlan(
    {
      objects: plan.objects.map((o) => ({
        name: o.name,
        sourceSections: o.sourceSections,
        block: o.block,
      })),
      claims: plan.claims.filter((c) => c.claimType !== 'CALCULATED_FACT'),
    },
    {
      articleId: plan.owner.articleId,
      projectId: plan.owner.projectId,
      topicId: plan.owner.topicId,
      briefId: plan.owner.briefId,
      topicTitle: plan.topicTitle,
      brief: plan.briefSnapshot,
      ...(plan.readerPromise ? { readerPromise: plan.readerPromise } : {}),
      internalLinks: plan.internalLinks,
    },
  );
  if (verified.id !== plan.id)
    throw new ContentPlanError('Plan differs from verified brief provenance');
  return plan;
}
/** Explanatory prose cannot introduce money/percentage facts or change a checked cadence. */
export function planNarrativeIssues(plan: ContentPlan, texts: string[]): string[] {
  if (plan.version === 'content-plan@2') {
    return texts.flatMap((text, index) => {
      const props = scanPropositions(
        text,
        plan.internalLinks.map((link) => link.title),
        plan.topicTitle,
      ).filter(
        (p) =>
          p.confidence === 'hard' &&
          !(
            plan.briefSnapshot.contentPackage?.articleWriting === 'WHOLE_ARTICLE' &&
            ((p.category === 'percentage' &&
              !financialPercentageContext(
                p.sentence,
                p.sentence.indexOf(p.token),
                p.token.length,
              )) ||
              (p.category === 'financial-amount' && onlyNegatedZeroMentions(p.sentence, p.token)))
          ),
      );
      return props.map(
        (p) =>
          `Prose asserts ${p.category}: "${p.token}" — ${p.explanation} [text ${index}: ${JSON.stringify(text.slice(0, 80))}]`,
      );
    });
  }
  const money = new Set<number>(),
    percentages = new Set<number>();
  for (const o of plan.objects)
    if (o.block.type === 'example' && o.block.check) {
      for (const [key, n] of Object.entries({ ...o.block.check.inputs, ...o.block.check.expect })) {
        if (key === 'percent') percentages.add(n);
        else if (o.block.check.kind !== 'percent' && !/months|days|periods/i.test(key)) {
          money.add(n);
          money.add(Math.round(n));
        }
      }
      if (o.block.check.operation) {
        money.add(o.block.check.operation.amountDollars);
        money.add(Math.round(o.block.check.operation.amountDollars));
      }
    }
  for (const match of [plan.topicTitle, ...plan.objects.flatMap((o) => strings(o.block))]
    .join(' ')
    .matchAll(/\$([\d,]+(?:\.\d+)?)/g))
    money.add(Number(match[1]!.replace(/,/g, '')));
  for (const match of plan.objects
    .flatMap((o) => strings(o.block))
    .join(' ')
    .matchAll(/(\d+(?:\.\d+)?)%/g))
    percentages.add(Number(match[1]));
  for (const text of texts) {
    for (const m of text.matchAll(/\$([\d,]+(?:\.\d+)?)/g))
      if (!money.has(Number(m[1]!.replace(/,/g, ''))))
        return ['Prose introduces an unplanned money value'];
    for (const m of text.matchAll(/(\d+(?:\.\d+)?)%/g))
      if (!percentages.has(Number(m[1]))) return ['Prose introduces an unverified percentage'];
    for (const m of text.matchAll(
      /\$([\d,]+(?:\.\d+)?)\s+(?:per|each|a)\s+(month|week|biweekly paycheck)\b/gi,
    )) {
      const cadence =
        m[2]!.toLowerCase() === 'month'
          ? 'MONTHLY'
          : m[2]!.toLowerCase() === 'week'
            ? 'WEEKLY'
            : 'BIWEEKLY';
      const operations = plan.objects
        .flatMap((o) => {
          const check = sourceOperationCheck(o.block);
          return check.operation ? [check.operation] : [];
        })
        .filter((o) => o.cadence === cadence);
      const value = Number(m[1]!.replace(/,/g, ''));
      if (
        operations.length &&
        !operations.some((o) => o.result === value || Math.round(o.result) === value)
      )
        return ['Prose changes a verified cadence result'];
    }
  }
  return [];
}

export function articlePlanIssues(article: {
  id: string;
  title?: string;
  content: unknown;
}): string[] {
  const content = article.content as { blocks?: Block[]; contentPlan?: unknown } | null;
  if (!content || content.contentPlan === undefined) return [];
  try {
    const plan = readContentPlan(content.contentPlan);
    if (plan.owner.articleId !== article.id) throw new ContentPlanError('Cross-article plan');
    if (!Array.isArray(content.blocks)) throw new ContentPlanError('Missing blocks');
    if (article.title) {
      const titleIssues = packageTitleIssues(article.title, plan);
      if (titleIssues.length) throw new ContentPlanError(titleIssues.join('; '));
    }
    if (plan.selection?.catalogVersion === 3) {
      for (const r of plan.briefSnapshot.retainedSources ?? []) {
        const block = content.blocks[r.blockIndex];
        if (r.articleId !== article.id || !block || planHash(cleanBlock(block)) !== r.blockHash)
          throw new ContentPlanError('Changed retained source binding');
      }
    }
    const objects = new Map(plan.objects.map((o) => [o.id, o]));
    const seen = new Set<string>();
    for (const b of content.blocks) {
      const quantitativeIssue = quantitativeBindingIssue(plan, b);
      if (quantitativeIssue) throw new ContentPlanError(quantitativeIssue);
      if (b.sourceObjectId) {
        const o = objects.get(b.sourceObjectId);
        if (
          !o ||
          seen.has(o.id) ||
          canonicalOperationJson(plan.version === 'content-plan@2' ? cleanBlock(b) : meaning(b)) !==
            canonicalOperationJson(
              plan.version === 'content-plan@2' ? cleanBlock(o.block) : meaning(o.block),
            )
        )
          throw new ContentPlanError('Changed, duplicated or unknown source binding');
        seen.add(o.id);
      } else if (['example', 'calculator', 'image'].includes(b.type))
        throw new ContentPlanError('Unbound structured information');
    }
    if (seen.size !== objects.size) throw new ContentPlanError('Missing source object');
    if (plan.readerPromise) {
      const fulfillment = assessArticlePromise(plan, content.blocks);
      if (fulfillment.state !== 'FULFILLED')
        throw new ContentPlanError(
          `READER_PROMISE_${fulfillment.state}: ${fulfillment.reasons.join('; ')}`,
        );
    }
    const packageIssues = packageArticleIssues(content.blocks, plan);
    if (packageIssues.length) throw new ContentPlanError(packageIssues.join('; '));
    const proseIssues = content.blocks
      .flatMap((b, index) => {
        const bound =
          plan.version === 'content-plan@2'
            ? b.sourceObjectId || (b.type === 'paragraph' && b.quantitativeFactId)
            : b.sourceObjectId && b.type !== 'example';
        if (!bound && b.type === 'table') {
          const tableIssue = canonicalCalculationTableIssue(plan, b);
          return tableIssue ? [`blocks.${index}: ${tableIssue}`] : [];
        }
        // A paragraph that is byte-for-byte a code-owned fact sentence is
        // bound by its own text: exact equality with a certified template is
        // the strongest possible provenance, with or without a stored id.
        if (
          !bound &&
          b.type === 'paragraph' &&
          typeof b.text === 'string' &&
          allowedQuantitativeFacts(plan).some((f) => f.text === b.text)
        )
          return [];
        if (bound) return [];
        const scannerIssues = planNarrativeIssues(plan, strings(b)).map(
          (issue) => `blocks.${index}: ${issue}`,
        );
        if (!scannerIssues.length) return scannerIssues;
        // V1 plans keep the original scanner verdicts (terminal contract
        // failures). The ownership classifier applies to content-plan@2 only.
        if (plan.version !== 'content-plan@2') return scannerIssues;
        // Code-owned canonical math is validated as code-owned canonical math:
        // when the scanner flags a block, classify the whole block's
        // quantitative ownership — a provable compound representation of a
        // verified calculation passes whole; quantitative blocks otherwise get
        // the specific ownership error instead of lexical noise.
        const ownership = classifyQuantitativeOwnership(plan, strings(b).join(' '), {
          navigationalTitles: plan.internalLinks.map((l) => l.title),
        });
        if (ownership.kind === 'CANONICAL_COMPOUND' || ownership.kind === 'NAVIGATIONAL_ONLY')
          return [];
        if (ownership.kind === 'CANONICAL_CALCULATION_CONFLICT')
          return [
            `blocks.${index}: CANONICAL_CALCULATION_CONFLICT — article states ${ownership.token} where the verified calculation says ${ownership.expected}; repair the prose, never the plan`,
          ];
        if (ownership.kind === 'UNBOUND_QUANTITATIVE_PROPOSITION')
          return [
            `blocks.${index}: UNBOUND_QUANTITATIVE_PROPOSITION — "${ownership.token}" is unplanned money or percentage not owned by any verified plan calculation`,
          ];
        return scannerIssues;
      })
      .flat(); // ensure flat regardless of nesting depth
    if (proseIssues.length) throw new ContentPlanError(proseIssues.join('; '));
    return [];
  } catch (error) {
    return [error instanceof Error ? error.message : 'Invalid content plan'];
  }
}
export function preserveArticlePlan(articleId: string, content: unknown, blocks: Block[]) {
  const prior = content && typeof content === 'object' ? (content as Record<string, unknown>) : {};
  const next: Record<string, unknown> & { blocks: Block[] } = { ...prior, blocks };
  const issues = articlePlanIssues({ id: articleId, content: next });
  if (issues.length) throw new ContentPlanError(issues.join('; '));
  return next;
}

/* ---------------------------------------------------------------------------
 * Deterministic qualitative repair of RETAINED articles (the normal Repair
 * workflow). Generation-time writing already repairs illustrative unbound
 * amounts (writeArticleFromPlan); a retained article carrying the same class
 * of blocker — a writer-invented "$50" inside a quotation or hypothetical
 * frame — must be repairable through the same deterministic rewrite instead
 * of being stuck HUMAN_ONLY. The rewrite only ever replaces the flagged
 * token in narrative prose when doing so leaves the block scanner-clean;
 * asserted (non-illustrative) amounts keep their blockers, and the Content
 * Plan, canonical facts and all owned quantities are untouched.
 * ------------------------------------------------------------------------- */

export interface QualitativePlanChange {
  blockIndex: number;
  /** Narrative field that carried the illustrative token. */
  field: string;
  token: string;
  before: string;
  after: string;
}

export interface QualitativePlanRepair {
  /** Rewritten blocks (a deep copy; input is never mutated). */
  blocks: Block[];
  changes: QualitativePlanChange[];
  /** True when applying `blocks` leaves articlePlanIssues empty — the only
   * condition under which the normal Repair workflow may proceed. */
  complete: boolean;
}

/**
 * Repair every qualitatively-repairable prose blocker in a retained article.
 * Mirrors the generation-time rewrite exactly (same classifier, same
 * qualitativeIllustrativeRepair, same scanner-clean re-check) but over the
 * stored blocks. Returns complete=false when any plan issue would REMAIN
 * after the rewrite (asserted amounts, conflicts, binding damage) — callers
 * must then keep the blocker instead of applying a partial repair.
 */
export function qualitativePlanRepair(article: {
  id: string;
  content: unknown;
}): QualitativePlanRepair | null {
  const content = article.content as { blocks?: Block[]; contentPlan?: unknown } | null;
  if (!content || content.contentPlan === undefined || !Array.isArray(content.blocks)) return null;
  let plan;
  try {
    plan = readContentPlan(content.contentPlan);
  } catch {
    return null;
  }
  const blocks = JSON.parse(JSON.stringify(content.blocks)) as Block[];
  const changes: QualitativePlanChange[] = [];
  for (const [index, b] of blocks.entries()) {
    // Bound blocks are canonical by construction; the rewrite targets only
    // replaceable narrative prose, exactly like articlePlanIssues does.
    if (b.sourceObjectId || (b.type === 'paragraph' && b.quantitativeFactId)) continue;
    const rewrite = (text: string, field: string): string => {
      if (!planNarrativeIssues(plan, [text]).length) return text;
      const ownership = classifyQuantitativeOwnership(plan, text, {
        navigationalTitles: plan.internalLinks.map((l) => l.title),
      });
      if (ownership.kind !== 'UNBOUND_QUANTITATIVE_PROPOSITION') return text;
      const fixed = qualitativeIllustrativeRepair(text, ownership.token);
      if (fixed == null || fixed === text) return text;
      if (planNarrativeIssues(plan, [fixed]).length) return text;
      changes.push({
        blockIndex: index,
        field,
        token: ownership.token,
        before: text,
        after: fixed,
      });
      return fixed;
    };
    if (b.type === 'list') b.items = b.items.map((t, i) => rewrite(t, `items[${i}]`));
    else if (b.type === 'faq')
      b.items = b.items.map((item, i) => ({ q: item.q, a: rewrite(item.a, `items[${i}].a`) }));
    else if (b.type === 'callout' && typeof b.text === 'string') b.text = rewrite(b.text, 'text');
    else if (b.type === 'paragraph' && typeof b.text === 'string') b.text = rewrite(b.text, 'text');
  }
  if (!changes.length) return null;
  // The rewrite is only usable through the normal Repair workflow when the
  // sealed plan re-validates clean afterwards — preserveArticlePlan would
  // reject anything less, so surface that verdict honestly up front.
  const remaining = articlePlanIssues({ id: article.id, content: { ...content, blocks } });
  return { blocks, changes, complete: remaining.length === 0 };
}

/** Version 2 selects from server-certifiable sources; the model cannot author truth objects. */
export function compilePlanSelection(
  raw: unknown,
  context: PlanContext,
  options: { catalogSemantics?: 1 | 2 | 3 | 4 | 5 | 6 | 7 } = {},
): ContentPlan {
  if (context.readerPromise) {
    readReaderPromise(context.readerPromise);
    if (context.readerPromise.topicSnapshot.title !== context.topicTitle)
      throw new ContentPlanError('Reader promise belongs to another topic');
  }
  const parsed = planningSelectionSchema.parse(raw);
  // Sealed plans verify under the semantics they were compiled with (the
  // stored selection is rebuilt byte-identically). New compilations request
  // current semantics explicitly and stamp the version into the selection.
  const semantics = options.catalogSemantics ?? parsed.catalogVersion ?? 1;
  if (context.readerPromise && ![5, 6, 7].includes(semantics))
    throw new ContentPlanError('Typed reader promise requires certified catalog version 5, 6 or 7');
  const catalog = buildPlanningCatalog(context, semantics);
  const selection =
    options.catalogSemantics && options.catalogSemantics !== 1
      ? { ...parsed, catalogVersion: options.catalogSemantics }
      : parsed;
  if (new Set(selection.objectIds).size !== selection.objectIds.length)
    throw new ContentPlanError('Duplicate source selections');
  const selected = selection.objectIds.map((id) => {
    const entry = catalog.entries.find((e) => e.id === id);
    if (!entry) throw new ContentPlanError('Unknown or uncertified source selection');
    return entry;
  });
  if (context.readerPromise) {
    const promise = context.readerPromise;
    const central = (entry: (typeof selected)[number]) =>
      (!context.brief.utilityPlan ||
        (context.brief.utilityPlan.sourceSections.length > 0 &&
          entry.sourceSections.every((i) =>
            context.brief.utilityPlan!.sourceSections.includes(i),
          ))) &&
      assessPromiseObject(
        promise,
        { id: entry.id, block: entry.block },
        entry.sourceSections.map((i) => context.brief.outline[i]?.heading ?? ''),
        context.brief.contentPackage?.narrativeOutput,
      ).state === 'FULFILLED';
    // Extraction may collapse equivalent calculations. Keep the original
    // promised object ahead of illustrative/maintenance selections before
    // that interpretation step, rather than discovering its loss afterward.
    selected.sort((a, b) => Number(central(b)) - Number(central(a)));
  }
  const projection = {
    angle: 'Certified source projection',
    outline: context.brief.outline.map((_, i) => ({
      heading: 'Certified section',
      points: selected
        .filter((e) => e.sourceSections.includes(i))
        .flatMap((e) => [...strings(e.block), JSON.stringify(e.block)]),
      blockTypes: [],
    })),
    keywords: [],
    wordTarget: context.brief.wordTarget,
    claims: [],
  };
  // Reuse authoritative block/math/link validation on code-materialized source blocks.
  const verified = verifyContentPlan(
    {
      objects: selected.map((e) => ({
        name: e.name,
        sourceSections: e.sourceSections,
        block: e.block,
      })),
      claims: [],
    },
    { ...context, brief: projection },
  );
  const { id: _id, ...core } = verified;
  return seal({
    ...core,
    version: 'content-plan@2',
    ...(context.readerPromise ? { readerPromise: context.readerPromise } : {}),
    owner: { ...core.owner, briefIdentity: planHash(context.brief) },
    briefSnapshot: context.brief,
    // The validation projection deliberately omits package metadata. Its
    // historical prose floor must not replace a new package's source target
    // when the checkpoint is persisted, or an unchanged brief becomes stale.
    ...(context.brief.contentPackage?.version === 'content-package@2'
      ? { wordTarget: context.brief.wordTarget }
      : {}),
    objects: core.objects.map((o, i) => ({ ...o, sourceSections: selected[i]!.sourceSections })),
    selection,
    excludedSources: catalog.excluded,
  });
}
export async function generateContentPlan(provider: TextGenerationProvider, context: PlanContext) {
  let catalog;
  try {
    catalog = buildPlanningCatalog(
      context,
      context.brief.contentPackage ? 7 : context.readerPromise ? 5 : 4,
    );
  } catch (error) {
    throw error instanceof ContentPlanError
      ? error
      : new ContentPlanError(`Invalid source inputs: ${String(error)}`);
  }
  if (context.brief.contentPackage?.version === 'content-package@2') {
    const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
      catalogSemantics: 7,
    });
    return {
      plan,
      meta: {
        provider: 'certified-catalog',
        model: 'source-plan@7',
        promptVersion: 'sealed-package-plan@2',
        timestamp: new Date().toISOString(),
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        catalogExclusions: catalog.excluded,
      },
    };
  }
  if (!catalog.entries.length && !context.readerPromise)
    throw new ContentPlanError(
      'Insufficient certifiable source material; revise the brief before writing',
    );
  const contract = zodToJsonSchema(planningSelectionSchema, { $refStrategy: 'none' });
  const result = await provider.generateStructured<unknown>({
    task: 'content.plan',
    promptVersion: 'content-plan@2',
    temperature: 0.2,
    maxOutputTokens: 1800,
    schemaHint: contract,
    variables: {
      catalog: catalog.entries,
      ...(context.readerPromise ? { readerPromise: context.readerPromise } : {}),
    },
    system:
      'Select only useful source IDs from the supplied certified catalog. These are suggested editorial instructions or code-checked illustrative calculations, not empirical evidence. Do not author facts, citations, claims, math results, or new objects. Omit irrelevant objects; not every possible fact belongs in an article. Zero selections is allowed when nothing fits. The original unverified brief is not a source of truth.',
    prompt: `Topic: ${context.topicTitle}\nReader promise (must be fulfilled by selected canonical source IDs): ${JSON.stringify(context.readerPromise ?? null)}\nCatalog: ${JSON.stringify(catalog.entries)}\nReturn only objectIds using this schema: ${JSON.stringify(contract)}`,
  });
  try {
    const selection = result.data as { objectIds?: string[] };
    const selected =
      context.readerPromise && Array.isArray(selection?.objectIds)
        ? {
            ...selection,
            objectIds: [
              ...new Set([
                ...selection.objectIds,
                ...catalog.entries
                  .filter(
                    (e) =>
                      e.sourcePath.startsWith('readerUtility.') ||
                      (context.readerPromise &&
                        assessPromiseObject(
                          context.readerPromise,
                          { id: e.id, block: e.block },
                          e.sourceSections.map((i) => context.brief.outline[i]?.heading ?? ''),
                          context.brief.contentPackage?.narrativeOutput,
                        ).state === 'FULFILLED'),
                  )
                  .map((e) => e.id),
              ]),
            ],
          }
        : result.data;
    const plan = compilePlanSelection(selected, context, {
      catalogSemantics: context.brief.contentPackage ? 7 : context.readerPromise ? 5 : 4,
    });
    // DETERMINISTIC DEGRADATION: allow zero-object plans
    return { plan, meta: { ...result.meta, catalogExclusions: catalog.excluded } };
  } catch (error) {
    throw new GenerationContractError(
      'Content plan',
      [{ code: 'custom', path: ['contentPlan'], message: String(error) }],
      result,
    );
  }
}

// Writer-authorable presentation blocks: text-bearing structures the writer
// may compose freely. Provenance blocks (example, calculator, image) arrive
// ONLY through source-object references — the writer cannot author them.
const WRITER_BLOCK_TYPES = ['paragraph', 'heading', 'list', 'callout', 'table', 'faq'] as const;
const narrativeSchemas = blockSchema.options
  .filter((o) => (WRITER_BLOCK_TYPES as readonly string[]).includes(o.shape.type.value))
  .map((o) =>
    z
      .object(
        Object.fromEntries(
          Object.entries(o.shape).filter(
            ([key]) => !['sourceObjectId', 'quantitativeFactId'].includes(key),
          ),
        ),
      )
      .strict(),
  );
/**
 * V7 writer schema: NARRATIVE BLOCKS ONLY. The writer authors prose,
 * headings, lists, callouts, tables, and FAQs. Code inserts all source
 * objects and quantitative facts automatically after the writer returns —
 * the writer never handles provenance IDs or reference DSL.
 */
const writerSchema = generatedArticleSchema.extend({
  blocks: z
    .array(z.union(narrativeSchemas as unknown as [z.ZodTypeAny, z.ZodTypeAny, ...z.ZodTypeAny[]]))
    .min(1)
    .max(100),
});
export async function writeArticleFromPlan(
  provider: TextGenerationProvider,
  plan: ContentPlan,
  options: NarrativeWriterOptions & {
    /** New whole-article receipts are separate from historical narrative slots. */
    practicalOptions?: import('./practical-article').PracticalArticleOptions;
  } = {},
) {
  if (plan.briefSnapshot.contentPackage?.articleWriting === 'WHOLE_ARTICLE') {
    const { generatePracticalArticle } = await import('./practical-article');
    return generatePracticalArticle(provider, plan, options.practicalOptions);
  }
  readContentPlan(plan);
  assertPromiseFulfilled(plan);
  const allowedFacts = allowedQuantitativeFacts(plan);
  const effectiveWriterSchema = plan.briefSnapshot.contentPackage
    ? writerSchema.extend({
        blocks: z
          .array(
            z.union(
              narrativeSchemas.filter(
                (s) => !['list', 'table'].includes(String(s.shape.type.value)),
              ) as unknown as [z.ZodTypeAny, z.ZodTypeAny, ...z.ZodTypeAny[]],
            ),
          )
          .min(1)
          .max(100),
      })
    : writerSchema;
  const contract = zodToJsonSchema(effectiveWriterSchema, { $refStrategy: 'none' });
  const writerPlan =
    plan.version === 'content-plan@2'
      ? {
          version: plan.version,
          topicTitle: plan.topicTitle,
          ...(plan.readerPromise ? { readerPromise: plan.readerPromise } : {}),
          wordTarget: plan.wordTarget,
          internalLinks: plan.internalLinks,
          objects: plan.objects,
          sections: plan.briefSnapshot.outline
            .filter(
              (_, i) => !plan.briefSnapshot.retainedSources?.some((s) => s.sectionIndex === i),
            )
            .map((s, index) => ({
              heading: s.heading,
              ...(plan.briefSnapshot.contentPackage
                ? {
                    explanation: plan.briefSnapshot.contentPackage.articleSections.find(
                      (role) => role.sectionIndex === index,
                    ),
                    supportingPoints: plan.briefSnapshot.contentPackage.articleSections.some(
                      (role) => role.sectionIndex === index && role.role === 'CENTRAL',
                    )
                      ? []
                      : s.points,
                  }
                : {}),
            })),
          claims: plan.claims,
        }
      : plan;
  const writerRequest = {
    task: 'article.from-plan',
    promptVersion:
      plan.version === 'content-plan@2'
        ? plan.briefSnapshot.contentPackage
          ? plan.briefSnapshot.contentPackage.version === 'content-package@2'
            ? 'article-package-writer@2'
            : 'article-package-writer@1'
          : 'article-from-plan@8'
        : 'article-from-plan@1',
    temperature: 0.5,
    maxOutputTokens: 8500,
    schemaHint: contract,
    variables: { plan: writerPlan, allowedQuantitativeFacts: allowedFacts },
    system: `${articlePackageInstructions(plan)}\n\nWrite for ${contentBrand.brandName}, for ${contentBrand.audience}, in a ${contentBrand.tone.join(', ')} tone. Write an educational budgeting article from the content plan.

${plan.briefSnapshot.contentPackage ? 'Use narrative paragraphs, headings (level 2 or 3), callouts and optional FAQ only. Canonical lists, tables and worked examples are code-owned.' : 'YOU MAY use these block types: paragraph, heading (level 2 or 3), list (ordered/unordered), callout (tip/warning/info/disclaimer), table, and FAQ.'} Organize and explain with natural prose. Use the supplied section headings exactly when covering their subjects. Code inserts each canonical source object in its own section; do not repeat a canonical table, list, or worked example in your narrative.

DO NOT include dollar amounts ($50, $1,200), percentages (30%), ratios, or population statistics in your prose, titles, or headings. The system automatically inserts all verified calculations and structured data from the content plan. Write qualitative explanations, guidance, and context around them.

The ONLY exception is the ALLOWED QUANTITATIVE FACTS list supplied in the prompt: you may restate one of those exact statements (verbatim or lightly reworded with every number kept EXACTLY as given). Never round, recompute, combine, or extrapolate any of those numbers — a restatement with an altered figure is a hard failure, not a style issue.

Internal links: use only the supplied canonical targets with qualitative labels. When a published guide is genuinely relevant, use an explicit Markdown link with its exact supplied path, not a plain-text paraphrase of its title. Never invent a path or imply a guide exists outside this list.
${plan.briefSnapshot.contentPackage?.version === 'content-package@2' ? 'Open with a short paragraph that answers the reader need before any heading. Code places each canonical source AFTER the first explanatory paragraph in its section, so an introduction saying below comes before the table/list. The object itself owns complete members and executable conditions. Explain how to use it, limitations and an application; do not write a second conditional rule, duplicate every member, add a threshold or put checked figures in prose. Keep all narrative quantitative explanations qualitative; verified figures appear in the inserted calculation. Prefer short concrete sentences and a focused article over recaps and filler. Do not mention central utility, canonical source, sealed plan or internal machinery. Avoid generic most-people claims, guaranteed benefits and unsafe advice.' : ''}

Answer the title’s main question in the opening paragraph. Keep the introduction brief; explain the central reader utility before secondary implementation and maintenance. Each section must add a distinct useful point. Avoid repeating the same routine in an intro, quick start, recap and conclusion. Finish with one specific next action rather than restating the article. Use internal links only where they help the current reader decision. The ${plan.wordTarget}-word target is a guide, not a quota: write less when the topic is fully answered; never pad prose to meet it. No approval or publishing.`,
    prompt: `Write a focused, useful article; ${plan.wordTarget} words is a guide rather than a minimum. Topic: ${plan.topicTitle}\nALLOWED QUANTITATIVE FACTS (only these bound statements): ${JSON.stringify(allowedFacts)}\nPlan: ${JSON.stringify(writerPlan)}\nUse this JSON contract: ${JSON.stringify(contract)}`,
  };
  if (plan.briefSnapshot.contentPackage?.version === 'content-package@2') {
    // The legacy writer allows prose restatements of owned numbers. Future
    // package QA intentionally reserves all numbers to code insertion; do
    // not give the provider contradictory exceptions in the same request.
    writerRequest.promptVersion = 'article-package-writer@3';
    writerRequest.temperature = 0.3;
    writerRequest.system = `${articlePackageInstructions(plan)}
Write for ${contentBrand.brandName}, for ${contentBrand.audience}, in a ${contentBrand.tone.join(', ')} tone.
Return only narrative paragraphs, exact planned headings (level 2 or 3), useful callouts and optional FAQ. No lists, tables or worked examples: code inserts the complete source exactly once after its first explanatory paragraph. Open with a short paragraph naming the reader task and information to bring.
Write practical explanation, application and limitations. Each section must answer its distinct explanation goal. Do not repeat the member sequence in an intro, application or conclusion. A short concrete article is better than quota padding; the word target is a guide. No generic encouragement, common-mistake claims, claims about what most people do, measured advantages or guaranteed outcomes. Describe reader-controlled actions, not unsupported general facts.
Keep ALL quantitative narrative qualitative, including numbers written as words. Code inserts checked calculations and facts; there is no numerical-restatement exception in this narrative. Structural counts/periods in the exact supplied title/headings are allowed. Do not invent financial inputs, thresholds, app/bank/card features, legal or safety rules.
Internal links: use only supplied canonical paths, with qualitative Markdown labels, where they help the reader. No invented links, sources or citations. Never expose planning machinery to the reader.`;
    writerRequest.prompt = `Write the article narrative explaining the exact supplied source objects. Preserve the title's utility and all planned headings. Never author or reproduce source objects; code inserts them. Topic: ${plan.topicTitle}\nPlan: ${JSON.stringify(writerPlan)}\nJSON contract: ${JSON.stringify(contract)}`;
  }
  const skeletonWriting = plan.briefSnapshot.contentPackage?.authoringVersion
    ? await generateSkeletonNarrative(provider, plan, options)
    : null;
  const skeletonAssembly = skeletonWriting
    ? attachNarrativeLinks(
        assembleArticleSkeleton(skeletonWriting.skeleton, plan, skeletonWriting.narrative),
        plan.internalLinks,
        slugify(plan.topicTitle).slice(0, 80).replace(/-+$/, ''),
      )
    : null;
  const skeletonBlocks = skeletonAssembly?.blocks;
  // Metadata is bound to the exact title and accepted opening. Keep complete
  // sentences; never truncate a phrase just to meet a recommended length.
  const opening =
    skeletonWriting?.skeleton.opening ?? skeletonWriting?.narrative.opening?.[0] ?? '';
  const sentences = opening.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g)?.map((s) => s.trim()) ?? [
    opening,
  ];
  let description = sentences[0] ?? opening;
  for (const sentence of sentences.slice(1)) {
    if (description.length >= 50) break;
    description += ' ' + sentence;
  }
  if (description.length < 50) description = opening;
  let result: TextGenerationResult<unknown> = skeletonWriting
    ? {
        data: {
          title: plan.topicTitle,
          slug: slugify(plan.topicTitle).slice(0, 80).replace(/-+$/, ''),
          excerpt: description,
          seoTitle: plan.topicTitle,
          seoDescription: description,
          blocks: skeletonBlocks!.filter((b) => !b.sourceObjectId),
          claims: [],
        },
        meta: skeletonWriting.checkpoint.calls.at(-1)!.meta!,
      }
    : await provider.generateStructured<unknown>(writerRequest);
  let packageRetry: { used: boolean; reasons: string[]; firstMeta?: typeof result.meta } = {
    used: false,
    reasons: [],
  };
  if (plan.briefSnapshot.contentPackage && !skeletonWriting) {
    assertContentPackage(plan.briefSnapshot, plan.readerPromise);
    const first = effectiveWriterSchema.safeParse(result.data);
    {
      const reasons = first.success
        ? [
            ...packageNarrativeIssues(first.data.blocks, plan),
            ...packageTitleIssues(first.data.title, plan),
          ]
        : first.error.issues.map((i) => `Narrative schema: ${i.path.join('.')} ${i.message}`);
      if (reasons.length) {
        packageRetry = { used: true, reasons, firstMeta: result.meta };
        result = await provider.generateStructured<unknown>({
          ...writerRequest,
          promptVersion:
            plan.briefSnapshot.contentPackage?.version === 'content-package@2'
              ? 'article-package-writer-retry@3'
              : 'article-package-writer-retry@1',
          temperature: 0.3,
          prompt: `${writerRequest.prompt}\nONE bounded narrative replacement. Keep the SAME sealed plan and source utility. Previous narrative contract failures: ${JSON.stringify(reasons)}. Return a complete natural article narrative; do not modify the plan or invent utility.`,
        });
      }
    }
  }
  try {
    const raw = result.data as Record<string, unknown>;
    const parsed = effectiveWriterSchema.parse({
      ...raw,
      blocks: normalizeGeneratedBlocks(raw?.blocks),
    });
    // Writer produces narrative blocks only. Code assembles the full article
    // by interleaving plan source objects at natural section boundaries.
    const narrativePackageFailures = [
      ...packageNarrativeIssues(parsed.blocks, plan),
      ...packageTitleIssues(parsed.title, plan),
    ];
    if (narrativePackageFailures.length)
      throw new ContentPlanError(narrativePackageFailures.join(' '));
    const narrativeBlocks: Block[] = linkCanonicalTitleReferences(
      parsed.blocks.map((b) => blockSchema.parse(b)),
      plan.internalLinks,
    );
    const blocks = skeletonBlocks ?? assemblePlanArticle(narrativeBlocks, plan);
    // CANONICAL NUMERIC FACT RESOLVER — deterministically binds writer prose
    // hard propositions to verified canonical facts by semantic compatibility.
    // No equation vocabulary required. Resolution criteria: numeric value
    // (with certified rounding tolerance), currency/unit, cadence, uniqueness.
    // Zero matches → block. Multiple matches → block (ambiguous).
    const CERTIFIED_ROUNDING = { exactCents: 0.01, wholeDollar: 0.5, wholePercent: 0.5 };
    const extractNumbers = (text: string) => {
      const amounts = [...text.matchAll(/\$([\d,.]+)/g)]
        .map((m) => {
          const raw = m[1]!.replace(/,/g, '').replace(/[.]+$/, '');
          return {
            value: Number(raw),
            isApproximate: /about|approximately|~|roughly/i.test(
              text.slice(Math.max(0, m.index - 15), m.index),
            ),
          };
        })
        .filter((a) => Number.isFinite(a.value));
      const percentages = [...text.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => ({
        value: Number(m[1]),
        isApproximate: false,
      }));
      const counts = [
        ...text.matchAll(
          /\b(\d+)\s+(?:contributions?|deposits?|transfers?|paychecks?|months?|days?|weeks?|periods?)\b/gi,
        ),
      ].map((m) => ({ value: Number(m[1]), isApproximate: false }));
      return { amounts, percentages, counts };
    };
    const extractCadence = (text: string) => {
      if (/biweekly|per paycheck|each paycheck/i.test(text)) return 'paycheck';
      if (/per month|monthly|each month/i.test(text)) return 'month';
      if (/per week|weekly|each week/i.test(text)) return 'week';
      if (/per year|annually|each year/i.test(text)) return 'year';
      return null;
    };
    const numbersMatch = (proseVal: number, factVal: number, isApproximate: boolean): boolean => {
      if (Math.abs(proseVal - factVal) < CERTIFIED_ROUNDING.exactCents) return true;
      // "about $417" matches $416.67 (whole-dollar rounding, only when prose signals approximation)
      if (
        isApproximate &&
        Math.abs(Math.round(factVal) - proseVal) === 0 &&
        Math.abs(factVal - proseVal) <= CERTIFIED_ROUNDING.wholeDollar + 0.5
      )
        return true;
      return false;
    };
    const repairText = (text: string): { repaired: boolean; text: string; factId?: string } => {
      if (!planNarrativeIssues(plan, [text]).length) return { repaired: false, text };
      const {
        amounts: proseAmounts,
        percentages: prosePcts,
        counts: proseCounts,
      } = extractNumbers(text);
      if (!proseAmounts.length && !prosePcts.length && !proseCounts.length)
        return { repaired: false, text };
      const proseCadence = extractCadence(text);
      // Find ALL compatible facts (must be exactly one for unambiguous bind)
      const compatible = allowedFacts.filter((f) => {
        const {
          amounts: factAmounts,
          percentages: factPcts,
          counts: factCounts,
        } = extractNumbers(f.text);
        const factCadence = extractCadence(f.text);
        // Cadence: if prose specifies a cadence, fact must match; if prose has no cadence, any fact cadence is acceptable
        if (proseCadence && factCadence && proseCadence !== factCadence) return false;
        // Amounts: every prose amount must match a fact amount. When cadence is
        // specified, the amount must match the RESULT (near the cadence keyword
        // in the fact text), not just any operand anywhere in the fact.
        const amountsOk = proseAmounts.every((pa) => {
          // Proximity check only when there's ONE prose amount and a cadence —
          // distinguishing result from operand. Multi-amount prose that matches
          // all fact amounts (both operand and result) doesn't need proximity.
          if (proseCadence && factCadence && proseAmounts.length === 1) {
            // Find amounts near the cadence keyword in the fact text (within 40 chars before)
            const cadenceIdx = f.text
              .toLowerCase()
              .lastIndexOf(
                factCadence === 'month'
                  ? 'per month'
                  : factCadence === 'week'
                    ? 'per week'
                    : factCadence === 'paycheck'
                      ? 'paycheck'
                      : 'per year',
              );
            if (cadenceIdx >= 0) {
              const nearCadence = f.text.slice(Math.max(0, cadenceIdx - 40), cadenceIdx);
              const nearAmounts = [...nearCadence.matchAll(/\$([\d,.]+)/g)].map((m) =>
                Number(m[1]!.replace(/,/g, '').replace(/\.$/, '')),
              );
              if (nearAmounts.length > 0) {
                return nearAmounts.some((fa) => numbersMatch(pa.value, fa, pa.isApproximate));
              }
            }
          }
          // No cadence context or no amounts near cadence: fall back to any fact amount
          return factAmounts.some((fa) => numbersMatch(pa.value, fa.value, pa.isApproximate));
        });
        // Percentages: every prose pct must match at least one fact pct
        const pctsOk = prosePcts.every((pp) =>
          factPcts.some((fp) => Math.abs(fp.value - pp.value) < CERTIFIED_ROUNDING.exactCents),
        );
        // Counts: every prose count must match at least one fact count
        const countsOk = proseCounts.every((pc) => factCounts.some((fc) => fc.value === pc.value));
        // If prose has amounts, fact must have amounts too (currency compatibility)
        if (proseAmounts.length > 0 && factAmounts.length === 0) return false;
        if (prosePcts.length > 0 && factPcts.length === 0) return false;
        return amountsOk && pctsOk && countsOk;
      });
      // Deduplicate by sourceObjectId — multiple fact texts from the SAME
      // verified calculation (e.g., exact + rounded + ratio) are ONE canonical
      // fact, not ambiguity. Only truly different calculations block.
      const uniqueSources = new Set(compatible.map((f) => f.sourceObjectId));
      if (uniqueSources.size === 1) {
        const best = compatible.find((f) => f.text.includes('divided')) ?? compatible[0]!;
        return { repaired: true, text: best.text, factId: best.id };
      }
      return { repaired: false, text };
    };

    const repaired = blocks.map((b): typeof b => {
      if (b.sourceObjectId || (b.type === 'paragraph' && b.quantitativeFactId)) return b;
      if (b.type === 'paragraph') {
        const r = repairText(b.text);
        return r.repaired && r.factId
          ? { type: 'paragraph', text: r.text, quantitativeFactId: r.factId }
          : b;
      }
      if (b.type === 'list') {
        const kept = b.items.filter((item) => !planNarrativeIssues(plan, [item]).length);
        return kept.length > 0 ? { ...b, items: kept } : b;
      }
      return b;
    });
    // Claims are optional metadata. Drop any claim that triggers hard
    // propositions (digit-bearing quantities) — the writer should not author
    // quantitative claims; verified facts enter via source objects and
    // quantitative-fact references. A dropped claim never loses content the
    // reader needs.
    const repairedClaims = parsed.claims.filter(
      (c) => !planNarrativeIssues(plan, [c.claim]).length,
    );

    // V8 ARCHITECTURE: content quality issues become QA blockers, not
    // GenerationContractError. Only machine contract corruption throws.
    const qaBlockers: string[] = [];

    // Field-level content issues (numeric propositions in title/excerpt/SEO)
    const fieldIssues = planNarrativeIssues(plan, [
      parsed.title,
      parsed.excerpt,
      parsed.seoTitle,
      parsed.seoDescription,
      ...repairedClaims.map((c) => c.claim),
    ]);
    qaBlockers.push(...fieldIssues);

    const safe = constrainGeneratedLinks(repaired, plan.internalLinks);
    // Deterministic qualitative repair for ILLUSTRATIVE unbound amounts: a
    // writer-invented figure inside a quotation or hypothetical frame ("I'm
    // using $50 of this extra money…") carries no meaning a qualitative phrase
    // cannot carry. Only the flagged token is rewritten, only in narrative
    // prose, and only when the rewrite leaves the block scanner-clean — the
    // Content Plan and every canonical fact stay untouched. Non-illustrative
    // unbound amounts keep their blockers.
    const qualitativeRepairs: string[] = [];
    for (const b of safe) {
      if (b.sourceObjectId || (b.type === 'paragraph' && b.quantitativeFactId)) continue;
      const rewrite = (text: string): string => {
        if (!planNarrativeIssues(plan, [text]).length) return text;
        const ownership = classifyQuantitativeOwnership(plan, text, {
          navigationalTitles: plan.internalLinks.map((l) => l.title),
        });
        if (ownership.kind !== 'UNBOUND_QUANTITATIVE_PROPOSITION') return text;
        const fixed = qualitativeIllustrativeRepair(text, ownership.token);
        if (fixed == null || fixed === text) return text;
        if (planNarrativeIssues(plan, [fixed]).length) return text;
        qualitativeRepairs.push(
          `qualitative-repair: "${ownership.token}" → qualitative equivalent [${JSON.stringify(text.slice(0, 60))}…]`,
        );
        return fixed;
      };
      if (b.type === 'list') b.items = b.items.map(rewrite);
      else if (b.type === 'faq') b.items = b.items.map((i) => ({ q: i.q, a: rewrite(i.a) }));
      else if (b.type === 'callout' && typeof b.text === 'string') b.text = rewrite(b.text);
      else if (b.type === 'paragraph' && typeof b.text === 'string') b.text = rewrite(b.text);
    }
    void qualitativeRepairs;
    const content = { blocks: safe, contentPlan: plan };
    // Machine contract issues still throw; content issues become QA blockers
    const machineIssues = articlePlanIssues({ id: plan.owner.articleId, content });
    // articlePlanIssues returns both machine and content issues. Separate:
    // machine = binding integrity (Changed/Duplicated/Unknown/Missing source object)
    // content = prose propositions (Prose asserts... / UNBOUND_QUANTITATIVE_PROPOSITION /
    // CANONICAL_CALCULATION_CONFLICT — the ownership classifier's verdicts).
    // Machine = throws, content = QA blockers.
    const proseBlocker = (i: string) =>
      /Prose asserts|UNBOUND_QUANTITATIVE_PROPOSITION|CANONICAL_CALCULATION_CONFLICT/.test(i);
    const machineFailures = machineIssues.filter((i) => !proseBlocker(i));
    if (machineFailures.length) throw new ContentPlanError(machineFailures.join('; '));
    // Prose propositions are content quality → QA blockers
    qaBlockers.push(...machineIssues.filter(proseBlocker));

    // Detect PROTECTED_FACT_CONFLICT: writer prose conflicts with canonical fact
    for (const b of safe) {
      if (b.sourceObjectId || (b.type === 'paragraph' && b.quantitativeFactId)) continue;
      const texts =
        b.type === 'list'
          ? b.items
          : b.type === 'faq'
            ? b.items.flatMap((i) => [i.q, i.a])
            : 'text' in b
              ? [b.text]
              : [];
      for (const text of texts) {
        const amounts = [...text.matchAll(/\$([\d,.]+)/g)].map((m) =>
          Number(m[1]!.replace(/,/g, '').replace(/\.$/, '')),
        );
        for (const amount of amounts) {
          const conflicts = allowedFacts.filter((f) => {
            const factAmounts = [...f.text.matchAll(/\$([\d,.]+)/g)].map((m) =>
              Number(m[1]!.replace(/,/g, '').replace(/\.$/, '')),
            );
            return factAmounts.some(
              (fa) =>
                Math.abs(fa - amount) > 1 &&
                Math.abs(Math.round(fa) - Math.round(amount)) > 0 &&
                Math.abs(fa - amount) < Math.abs(fa) * 0.5,
            );
          });
          if (conflicts.length && !compatibleFacts(allowedFacts, text).length) {
            qaBlockers.push(
              `PROTECTED_FACT_CONFLICT: prose "$${amount}" near canonical ${conflicts[0]!.text.slice(0, 80)}`,
            );
          }
        }
      }
    }

    const claims = [
      ...plan.claims,
      ...repairedClaims.map((c) =>
        c.claimType === 'CALCULATED_FACT'
          ? { ...c, claimType: 'SOURCE_REQUIRED_FACT' as const, url: undefined }
          : c,
      ),
    ];
    const assembledArticle = { ...parsed, blocks: safe, claims };
    return {
      article: skeletonWriting ? generatedArticleSchema.parse(assembledArticle) : assembledArticle,
      content,
      meta: result.meta,
      qaBlockers,
      qualitativeRepairs,
      packageRetry,
      narrativeCheckpoint: skeletonWriting?.checkpoint,
      narrativeLinkEvidence: skeletonAssembly?.evidence,
    };
  } catch (error) {
    // Preserve schema vs semantic failures for worker/operator accounting.
    // Flattening every Zod failure to `custom` hid real writer-schema zeros.
    throw new GenerationContractError(
      'Planned article',
      error instanceof z.ZodError
        ? error.issues
        : [{ code: 'custom', path: ['contentPlan'], message: String(error) }],
      result,
    );
  }
}
function compatibleFacts(
  facts: { id: string; sourceObjectId: string; text: string }[],
  text: string,
): { id: string; sourceObjectId: string; text: string }[] {
  const amounts = [...text.matchAll(/\$([\d,.]+)/g)].map((m) =>
    Number(m[1]!.replace(/,/g, '').replace(/\.$/, '')),
  );
  if (!amounts.length) return [];
  return facts.filter((f) => {
    const factAmounts = [...f.text.matchAll(/\$([\d,.]+)/g)].map((m) =>
      Number(m[1]!.replace(/,/g, '').replace(/\.$/, '')),
    );
    return amounts.every((a) =>
      factAmounts.some((fa) => Math.abs(fa - a) < 0.01 || Math.round(fa) === Math.round(a)),
    );
  });
}

export type PlanStageResult = TextGenerationResult<unknown>;
