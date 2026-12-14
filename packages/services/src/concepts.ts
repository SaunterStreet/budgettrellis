/**
 * Pinterest Growth Engine: distinct marketing concepts per article.
 *
 * One article -> several genuinely different angles (paycheck math, weekly
 * target, beginner framing, challenge, comparison...), each with its own
 * audience, hook, visual strategy, and template pairing — NOT one headline
 * re-skinned across 30 templates.
 *
 * Deterministic diversity guard rejects near-paraphrases before persistence.
 */
import { z } from 'zod';
import { getDb, Prisma } from '@budgettrellis/database';
import { ProviderNotConfiguredError } from '@budgettrellis/ai';
import { tokenSimilarity } from '@budgettrellis/shared';
import { createRoutedProvider } from './ai-settings';
import { budgetTrellis } from '@budgettrellis/config';
import type { Block } from '@budgettrellis/content-engine';
import { blocksToPlainText } from '@budgettrellis/content-engine';

export const VISUAL_STRATEGIES = [
  'CODE_BIG_NUMBER',
  'CODE_COMPARISON',
  'CODE_CHECKLIST',
  'CODE_CHART',
  'CODE_STEP_PLAN',
  'CODE_HEADLINE',
  'RUNWAY_LIFESTYLE',
  'RUNWAY_EDITORIAL',
  'RUNWAY_OBJECT_SCENE',
] as const;
export type VisualStrategy = (typeof VISUAL_STRATEGIES)[number];

const conceptSchema = z.object({
  angle: z.string().min(3).max(60),
  audience: z.string().min(3).max(80),
  intent: z.enum(['save', 'click', 'learn', 'try']),
  hookType: z.enum([
    'NUMBER',
    'QUESTION',
    'LIST',
    'CONTRAST',
    'STORY',
    'CHALLENGE',
    'MISTAKE',
    'PROCESS',
  ]),
  headline: z.string().min(8).max(120),
  subheadline: z.string().max(120).default(''),
  promise: z.string().max(160).default(''),
  visualStrategy: z.enum(VISUAL_STRATEGIES),
  keywordCluster: z.string().max(60).default(''),
});

const conceptsResponseSchema = z.object({ concepts: z.array(conceptSchema).min(1).max(12) });

export interface ConceptDiversityReport {
  accepted: number;
  rejectedNearDuplicates: { headline: string; vs: string; similarity: number }[];
  warnings: string[];
}

/** Deterministic near-duplicate guard (E3): token Jaccard + class uniqueness. */
export function diversityFilter(
  candidates: z.infer<typeof conceptSchema>[],
  opts: { maxSimilarity?: number } = {},
): { kept: z.infer<typeof conceptSchema>[]; report: ConceptDiversityReport } {
  const maxSimilarity = opts.maxSimilarity ?? 0.55;
  const kept: z.infer<typeof conceptSchema>[] = [];
  const rejected: ConceptDiversityReport['rejectedNearDuplicates'] = [];
  const seenClasses = new Set<string>();
  const warnings: string[] = [];

  for (const c of candidates) {
    const normalized = c.headline
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    let duplicate = false;
    for (const k of kept) {
      const sim = tokenSimilarity(normalized, k.headline.toLowerCase());
      if (sim >= maxSimilarity) {
        rejected.push({
          headline: c.headline,
          vs: k.headline,
          similarity: Math.round(sim * 100) / 100,
        });
        duplicate = true;
        break;
      }
    }
    if (duplicate) continue;
    const classKey = `${c.angle}|${c.hookType}|${c.visualStrategy}`;
    if (seenClasses.has(classKey)) {
      warnings.push(
        `duplicate class ${classKey} for "${c.headline.slice(0, 40)}" — kept first only`,
      );
      continue;
    }
    seenClasses.add(classKey);
    kept.push(c);
  }
  return { kept, report: { accepted: kept.length, rejectedNearDuplicates: rejected, warnings } };
}

/** Deterministic zero-credential concept builder (mock path). */
export function buildMockConcepts(
  article: { title: string; slug: string; category?: { name: string } | null },
  count: number,
): z.infer<typeof conceptSchema>[] {
  const pools: z.infer<typeof conceptSchema>[] = [
    {
      angle: 'beginner',
      audience: 'budgeting beginners',
      intent: 'learn',
      hookType: 'QUESTION',
      headline: 'Never Saved Before? Start With This Plan',
      subheadline: 'a realistic first-year goal',
      promise: 'A gentle on-ramp for first-time savers',
      visualStrategy: 'CODE_CHECKLIST',
      keywordCluster: 'how to save 5000 in a year',
    },
    {
      angle: 'challenge',
      audience: 'challenge lovers',
      intent: 'try',
      hookType: 'CHALLENGE',
      headline: 'The 12-Month $5,000 Challenge',
      subheadline: 'month-by-month milestones',
      promise: 'Milestone markers keep the streak alive',
      visualStrategy: 'CODE_CHART',
      keywordCluster: '5000 savings challenge',
    },
    {
      angle: 'comparison',
      audience: 'skeptics',
      intent: 'click',
      hookType: 'CONTRAST',
      headline: 'Wishing for $5,000 vs. Planning for It',
      subheadline: 'same year, different outcome',
      promise: 'The difference is one monthly decision',
      visualStrategy: 'CODE_COMPARISON',
      keywordCluster: 'save 5000 in 12 months',
    },
    {
      angle: 'lifestyle',
      audience: 'visual planners',
      intent: 'save',
      hookType: 'STORY',
      headline: 'A Calm Desk, a Simple Plan, $5,000',
      subheadline: 'systems over willpower',
      promise: 'What simple saving actually looks like',
      visualStrategy: 'RUNWAY_LIFESTYLE',
      keywordCluster: 'money saving ideas',
    },
    {
      angle: 'mistake',
      audience: 'repeat quitters',
      intent: 'learn',
      hookType: 'MISTAKE',
      headline: 'Why Most $5,000 Goals Die by March',
      subheadline: 'and the fix that survives',
      promise: 'Avoid the three classic failure points',
      visualStrategy: 'CODE_CHECKLIST',
      keywordCluster: 'how to save $5000 in a year',
    },
    {
      angle: 'monthly-target',
      audience: 'monthly budgeters',
      intent: 'save',
      hookType: 'NUMBER',
      headline: '$5,000 a Year Breaks Down to This Monthly Number',
      subheadline: 'plan it like a bill',
      promise: 'Treat savings like a bill and it gets paid',
      visualStrategy: 'CODE_BIG_NUMBER',
      keywordCluster: 'how much to save per month',
    },
    {
      angle: 'paycheck-math',
      audience: 'biweekly-paid young adults',
      intent: 'save',
      hookType: 'NUMBER',
      headline: 'From Every Paycheck to $5,000',
      subheadline: 'the 26-paycheck math',
      promise: 'See the exact per-paycheck number that reaches the goal in a year',
      visualStrategy: 'CODE_BIG_NUMBER',
      keywordCluster: 'biweekly savings plan',
    },
    {
      angle: 'weekly-target',
      audience: 'weekly planners',
      intent: 'try',
      hookType: 'NUMBER',
      headline: 'The Weekly Number That Adds Up to $5,000',
      subheadline: '52 weeks, one habit',
      promise: 'A weekly amount small enough to actually keep',
      visualStrategy: 'CODE_STEP_PLAN',
      keywordCluster: 'weekly savings plan',
    },
  ];
  const amount = /\d[\d,]*/.exec(article.title)?.[0] ?? '$5,000';
  return pools
    .slice(0, Math.min(count, pools.length))
    .map((c) => ({ ...c, headline: c.headline.replaceAll('$5,000', amount) }));
}

function buildPrompt(
  article: { title: string; excerpt: string; categoryName: string; keyPoints: string[] },
  count: number,
  signals: string[],
): { system: string; prompt: string } {
  const system = [
    `You are a Pinterest growth strategist for ${budgetTrellis.brandName}, a budgeting publication for ${budgetTrellis.audience}.`,
    'Create marketing concepts that are genuinely DIFFERENT from each other: distinct audiences, intents, hooks, and visual treatments.',
    'Never invent statistics or financial figures beyond what the article states. Educational tone, no clickbait lies.',
  ].join(' ');
  const prompt = `Create ${count} distinct Pinterest marketing concepts for this article as JSON.

Article: ${article.title}
Category: ${article.categoryName}
Excerpt: ${article.excerpt}
Key content points: ${article.keyPoints
    .slice(0, 6)
    .map((p) => `- ${p}`)
    .join('\n')}
${signals.length > 0 ? `Observed performance signals (associations, not rules): ${signals.join('; ')}` : ''}

Return JSON: { "concepts": [ { "angle" (short class like paycheck-math|weekly-target|beginner|challenge|comparison|mistake|lifestyle|monthly-target), "audience", "intent" ("save"|"click"|"learn"|"try"), "hookType" ("NUMBER"|"QUESTION"|"LIST"|"CONTRAST"|"STORY"|"CHALLENGE"|"MISTAKE"|"PROCESS"), "headline" (<=120 chars, Pinterest title style), "subheadline", "promise", "visualStrategy" (${VISUAL_STRATEGIES.map((v) => `"${v}"`).join('|')}), "keywordCluster" } ] }

Each concept must target a DIFFERENT angle class.`;
  return { system, prompt };
}

export interface GenerateConceptsResult {
  created: { id: string; headline: string; angle: string; visualStrategy: string }[];
  diversity: ConceptDiversityReport;
  source: 'ai' | 'mock';
  provider?: string;
  model?: string;
}

export async function generateMarketingConcepts(
  articleId: string,
  count = 6,
): Promise<GenerateConceptsResult> {
  const db = getDb();
  const article = await db.article.findUniqueOrThrow({
    where: { id: articleId },
    include: { category: { select: { name: true } } },
  });
  const blocks = ((article.content as { blocks?: Block[] } | null)?.blocks ?? []) as Block[];
  const plain = blocksToPlainText(blocks);
  const keyPoints = plain
    .split(/(?<=\.)\s+/)
    .filter((s) => s.length > 30)
    .slice(0, 8);

  const signals: string[] = [];
  try {
    const { anglePerformanceSummary } = await import('./insights');
    signals.push(...(await anglePerformanceSummary(article.projectId)).slice(0, 4));
  } catch {
    // insights are optional input
  }

  let parsed: z.infer<typeof conceptsResponseSchema> | null = null;
  let source: 'ai' | 'mock' = 'mock';
  let meta: { provider?: string; model?: string } = {};
  try {
    const provider = await createRoutedProvider('CREATIVE_CONCEPT_GENERATION');
    const result = await provider.generateStructured<unknown>({
      ...buildPrompt(
        {
          title: article.title,
          excerpt: article.excerpt,
          categoryName: article.category?.name ?? 'Budgeting',
          keyPoints,
        },
        count,
        signals,
      ),
      task: 'creative-concepts.generate',
      promptVersion: 'concepts@v1',
      temperature: 0.8,
    });
    const validated = conceptsResponseSchema.safeParse(result.data);
    if (validated.success) {
      parsed = validated.data;
      source = 'ai';
      meta = { provider: result.meta.provider, model: result.meta.model };
    }
  } catch (error) {
    if (!(error instanceof ProviderNotConfiguredError)) {
      // Route exhaustion or transient failure everywhere: fall through to the
      // deterministic mock so the pipeline never hard-stops on concept ideas.
      meta = { provider: 'mock-fallback' };
    }
  }

  const candidates =
    parsed?.concepts.slice(0, count + 4) ??
    buildMockConcepts(
      { title: article.title, slug: article.slug, category: article.category },
      count + 2,
    );
  const { kept, report } = diversityFilter(candidates);
  const finalConcepts = kept.slice(0, count);

  // Visual mix (Phase 4): configurable CODE/RUNWAY allocation. For a batch of
  // 6 at the default 30% AI share that means 1-2 Runway-assisted concepts —
  // never all-code, never all-AI.
  const { getAiSettings } = await import('./ai-settings');
  let aiPercent = 30;
  try {
    aiPercent = (await getAiSettings()).aiAssistedPercent;
  } catch {
    /* default */
  }
  const targetAi =
    finalConcepts.length >= 2
      ? Math.max(1, Math.round((finalConcepts.length * aiPercent) / 100))
      : 0;
  const aiCount = () => finalConcepts.filter((c) => c.visualStrategy.startsWith('RUNWAY_')).length;
  for (const c of finalConcepts) {
    if (aiCount() < targetAi && !c.visualStrategy.startsWith('RUNWAY_')) {
      c.visualStrategy = /object|still/i.test(`${c.angle} ${c.headline}`)
        ? 'RUNWAY_OBJECT_SCENE'
        : 'RUNWAY_LIFESTYLE';
    } else if (aiCount() > Math.max(targetAi, 1) && c.visualStrategy.startsWith('RUNWAY_')) {
      c.visualStrategy = c.hookType === 'NUMBER' ? 'CODE_BIG_NUMBER' : 'CODE_CHECKLIST';
    }
  }

  const created: GenerateConceptsResult['created'] = [];
  for (const c of finalConcepts) {
    const row = await db.creativeConcept.upsert({
      where: { articleId_headline: { articleId, headline: c.headline } },
      update: {
        angle: c.angle,
        audience: c.audience,
        intent: c.intent,
        hookType: c.hookType,
        subheadline: c.subheadline,
        promise: c.promise,
        visualStrategy: c.visualStrategy,
        keywordCluster: c.keywordCluster,
        source,
        status: 'DRAFT',
      },
      create: {
        projectId: article.projectId,
        articleId,
        angle: c.angle,
        audience: c.audience,
        intent: c.intent,
        hookType: c.hookType,
        headline: c.headline,
        subheadline: c.subheadline,
        promise: c.promise,
        visualStrategy: c.visualStrategy,
        keywordCluster: c.keywordCluster,
        experimentFamily: `${c.angle}-${new Date().toISOString().slice(0, 10)}`,
        source,
        generationMeta: JSON.parse(JSON.stringify(meta)) as Prisma.InputJsonValue,
      },
    });
    created.push({
      id: row.id,
      headline: row.headline,
      angle: row.angle,
      visualStrategy: row.visualStrategy,
    });
  }

  return { created, diversity: report, source, ...meta };
}

export async function approveConcept(conceptId: string, approve: boolean): Promise<void> {
  const db = getDb();
  await db.creativeConcept.update({
    where: { id: conceptId },
    data: { status: approve ? 'APPROVED' : 'REJECTED' },
  });
}
