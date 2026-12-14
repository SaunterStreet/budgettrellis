import { ARTIFACT_TEMPLATE, validateArtifactCurrentSource } from '@budgettrellis/creative-engine';
/**
 * Pinterest Production Engine V2 guards & composition.
 *
 * - CreativeFactSheet: deterministic financial truth from the article's
 *   machine-checked example blocks (never the LLM, never prose regex when a
 *   structured check exists).
 * - Creative Math Guard: every money figure on a Pin is validated in code;
 *   ambiguous cadences block, unambiguous rounding repairs are applied.
 * - Similarity Guard + batch diversity: deterministic, no AI calls.
 * - Board intelligence: keyword-cluster + hook-affinity recommendation.
 * - Publish safety validator: the gate before anything becomes a Pin.
 * - Recompose: deterministic fact-driven compositions replacing the old
 *   placeholder-data fallbacks (the root cause of the sparse first batch).
 */
import type { Block } from '@budgettrellis/content-engine';
import { getDb, Prisma } from '@budgettrellis/database';
import {
  evaluateCurrentBatch,
  compareCreatives,
  calculateCreativeSimilarity,
  perceptualFromGenerationMeta,
  V3_SIMILARITY_THRESHOLDS as V3_THRESHOLDS,
  certifiedPortfolioSiblings,
  type CreativeSimilarityVerdict,
} from '@budgettrellis/creative-engine';
import {
  currentCreativeBatch,
  HISTORY_STATUSES,
  isHistoryStatus,
  articleBlocks,
  factSheetFor,
  specFromRow,
} from './creative-state';
export {
  currentCreativeBatch,
  ACTIVE_STATUSES,
  HISTORY_STATUSES,
  isHistoryStatus,
  articleBlocks,
  factSheetFor,
  specFromRow,
} from './creative-state';
export type { ArticleWithBlocks } from './creative-state';
import {
  compositionProfile,
  structuralSignature,
  creativeHash,
  applyMathRepairs,
  validateCreativeSpecMath,
  type CreativeFactSheet,
  type CreativeSpec,
  type MathGuardResult,
} from '@budgettrellis/creative-engine';

// ---------------------------------------------------------------------------
// Lifecycle vocabulary (Phase 2) — one definition, used everywhere
// ---------------------------------------------------------------------------

/** The five fact-driven V2 compositions (recompose + rework LAYOUT mode). */
export const COMPOSE_VARIANTS = [
  'hero-timeline',
  'paycheck-hero',
  'cadence-table',
  'utility-checklist',
  'challenge-card',
] as const;

/** Operator rejection feedback persisted on the creative (learning data). */
export interface StoredRejection {
  reason: string;
  note?: string;
  at: string;
}

// ---------------------------------------------------------------------------
// Creative Math Guard (Phase 3)
// ---------------------------------------------------------------------------

export interface StoredMathGuard extends MathGuardResult {
  checkedAt: string;
  repaired?: string[];
}

/** Validate (and deterministically repair) one creative's money figures. */
export async function guardCreativeMath(creativeId: string): Promise<StoredMathGuard> {
  const db = getDb();
  const creative = await db.creative.findUniqueOrThrow({
    where: { id: creativeId },
    include: { article: true },
  });
  if (isHistoryStatus(creative.status) || creative.status === 'NOT_SELECTED')
    return (
      (creative.generationMeta as { mathGuard?: StoredMathGuard } | null)?.mathGuard ?? {
        status: 'BLOCKED',
        issues: [],
        assertions: [],
        checkedAt: new Date().toISOString(),
      }
    );
  const facts = creative.article ? factSheetFor(creative.article) : null;
  const spec = specFromRow(creative);
  let result: MathGuardResult = { status: 'PASS', issues: [], assertions: [] };
  const repaired: string[] = [];

  // Runs before the render cache check as well as before any new Chromium work.
  // A snapshot reproduces historical pixels; it cannot authorize stale publication.
  const sourceIssues = validateArtifactCurrentSource(spec, creative.article);
  if (sourceIssues.length)
    return {
      status: 'BLOCKED',
      assertions: [],
      repaired: [],
      checkedAt: new Date().toISOString(),
      issues: [{ text: 'Artifact source', amount: 0, reason: sourceIssues.join('; ') }],
    };
  let updated: CreativeSpec | null = null;
  if (
    facts ||
    spec.templateKey === ARTIFACT_TEMPLATE ||
    spec.templateKey.startsWith('v4.golden.') ||
    spec.data.golden
  ) {
    result = validateCreativeSpecMath(spec, facts);
    if (result.status === 'REPAIRABLE') {
      // Same-cadence rounding fixes only (e.g. $13.69 -> $13.70).
      const fix = (t: string) => applyMathRepairs(t, result);
      const data = { ...spec.data };
      if (data.caption) data.caption = fix(data.caption);
      if (data.bigValue) data.bigValue = fix(data.bigValue);
      if (data.items) data.items = data.items.map(fix);
      if (data.numbers)
        data.numbers = data.numbers.map((n) => ({
          ...n,
          value: fix(n.value),
          label: fix(n.label),
        }));
      if (data.rows)
        data.rows = data.rows.map((r) => [fix(r[0] ?? ''), fix(r[1] ?? '')] as [string, string]);
      if (data.vs)
        data.vs = {
          ...data.vs,
          left: fix(data.vs.left),
          right: fix(data.vs.right),
          leftLabel: fix(data.vs.leftLabel),
          rightLabel: fix(data.vs.rightLabel),
          verdict: fix(data.vs.verdict),
        };
      updated = { ...spec, headline: fix(spec.headline), subtitle: fix(spec.subtitle), data };
      repaired.push(
        ...[
          ...new Set(
            result.issues
              .filter((i) => i.repairTo !== undefined)
              .map((i) => `$${i.amount.toFixed(2)} → $${i.repairTo!.toFixed(2)}`),
          ),
        ],
      );
      await db.creative.update({
        where: {
          id: creativeId,
          status: { notIn: [...HISTORY_STATUSES, 'NOT_SELECTED'] },
          updatedAt: creative.updatedAt,
        },
        data: {
          contentHash: creativeHash(updated),
          headline: updated.headline,
          subtitle: updated.subtitle,
          data: JSON.parse(JSON.stringify(updated.data)) as Prisma.InputJsonValue,
        },
      });
      result = validateCreativeSpecMath(updated, facts);
    }
  }

  const stored: StoredMathGuard = {
    ...result,
    checkedAt: new Date().toISOString(),
    repaired: repaired.length ? repaired : undefined,
  };
  // QA-freshness stamp (Phase 18): the spec hash at guard time. Approval
  // recomputes the hash and refuses to approve a spec that changed after QA.
  // The visual composition profile rides along (business loop Part 1) so
  // every creative carries deterministic archetype metadata for analytics.
  const specNow = updated ?? spec;
  const composition = compositionProfile({
    templateKey: specNow.templateKey,
    layout: specNow.layout,
    headline: specNow.headline,
    data: specNow.data,
  });
  const signature = structuralSignature({
    templateKey: specNow.templateKey,
    layout: specNow.layout,
    headline: specNow.headline,
    data: specNow.data,
  });
  await persistMeta(creativeId, {
    mathGuard: stored,
    qaSpecHash: creativeHash(specNow),
    composition,
    structuralSignature: signature,
  });
  if (result.status === 'BLOCKED') {
    // Never relabel history rows (a late guard run on a rejected/superseded
    // creative must not resurrect it into the review batch).
    if (!isHistoryStatus(creative.status)) {
      await db.creative
        .update({
          where: { id: creativeId, status: { notIn: [...HISTORY_STATUSES, 'NOT_SELECTED'] } },
          data: { status: creative.status === 'APPROVED' ? 'APPROVED' : 'CONCEPT' },
        })
        .catch(() => {});
    }
  }
  return stored;
}

async function persistMeta(
  creativeId: string,
  patch: Record<string, unknown>,
  db: Prisma.TransactionClient = getDb(),
): Promise<void> {
  const row = await db.creative.findUniqueOrThrow({
    where: { id: creativeId },
    select: { generationMeta: true },
  });
  const meta = { ...((row.generationMeta as Record<string, unknown> | null) ?? {}), ...patch };
  await db.creative.update({
    where: { id: creativeId },
    data: { generationMeta: meta as Prisma.InputJsonValue },
  });
}

// ---------------------------------------------------------------------------
// Similarity Guard (Phase 10)
// ---------------------------------------------------------------------------

export interface StoredSimilarity extends CreativeSimilarityVerdict {
  checkedAt: string;
}

export async function refreshCreativeSimilarity(creativeId: string): Promise<StoredSimilarity> {
  const db = getDb();
  const creative = await db.creative.findUniqueOrThrow({ where: { id: creativeId } });
  const existing = await db.creative.findMany({
    where: {
      projectId: creative.projectId,
      id: { not: creative.id },
      status: { notIn: [...HISTORY_STATUSES] },
    },
    select: {
      id: true,
      headline: true,
      subtitle: true,
      family: true,
      hookType: true,
      templateKey: true,
      articleId: true,
      generationMeta: true,
      layout: true,
      data: true,
      cta: true,
    },
  });
  const stored: StoredSimilarity = {
    ...calculateCreativeSimilarity(
      creative,
      existing.filter(
        (peer) =>
          !(
            (creative.generationMeta as { batchId?: string } | null)?.batchId &&
            certifiedPortfolioSiblings(
              { spec: specFromRow(creative), generationMeta: creative.generationMeta },
              {
                spec: specFromRow(peer as Parameters<typeof specFromRow>[0]),
                generationMeta: peer.generationMeta,
              },
            )
          ),
      ),
    ),
    checkedAt: new Date().toISOString(),
  };
  await persistMeta(creativeId, { similarity: stored });
  return stored;
}

/** Compatibility name; this service explicitly persists the pure verdict. */
export { refreshCreativeSimilarity as assessCreativeSimilarity };

// ---------------------------------------------------------------------------
// Batch diversity (Phase 11)
// ---------------------------------------------------------------------------

export interface BatchQaReport {
  passed: boolean;
  violations: string[];
  checked: number;
  batchSeq: number;
  archetypes: number;
  historicalPairs: {
    currentId: string;
    historicalId: string;
    structural: number;
    perceptual: number | null;
  }[];
  /** Same-batch pairwise layer matrix (operator-facing "are these different?"). */
  pairs: {
    a: string;
    b: string;
    semantic: number;
    structural: number;
    perceptual: number | null;
  }[];
  /** CURRENT-BATCH DIVERSITY vs HISTORICAL NOVELTY are separate verdicts. */
  novelty: { archetype: string; historicalUses: number; note: string }[];
}

/**
 * V3 batch QA — CURRENT ACTIVE BATCH ONLY (history rows never inflate these
 * counts). Hard same-batch rules: duplicate composition archetype (ONE per
 * batch), structural near-duplicate (≥0.85), perceptual near-duplicate
 * (≥0.80 when render fingerprints exist), headline near-duplicate.
 * Historical novelty is reported separately and is advisory.
 */
export async function validateBatchDiversity(
  articleId: string,
  options: { persist?: boolean } = {},
): Promise<BatchQaReport> {
  const db = getDb();
  const articleRows = await db.creative.findMany({
    where: { articleId },
    select: {
      id: true,
      articleId: true,
      projectId: true,
      status: true,
      layout: true,
      headline: true,
      subtitle: true,
      family: true,
      hookType: true,
      templateKey: true,
      cta: true,
      data: true,
      generationMeta: true,
    },
    orderBy: { createdAt: 'asc' },
  });
  const { batchSeq, creatives } = currentCreativeBatch(articleRows, articleId);
  const currentIds = new Set(creatives.map((c) => c.id));
  const historicalPairs: BatchQaReport['historicalPairs'] = [];
  for (const current of creatives)
    for (const historical of articleRows.filter((c) => !currentIds.has(c.id))) {
      const input = (c: typeof current) => ({
        headline: c.headline,
        subtitle: c.subtitle,
        spec: {
          templateKey: c.templateKey,
          headline: c.headline,
          data: (c.data ?? {}) as Record<string, unknown>,
        },
        perceptual: perceptualFromGenerationMeta(c.generationMeta),
      });
      const layers = compareCreatives(input(current), input(historical));
      if (
        layers.structural >= V3_THRESHOLDS.historicalStructuralWarn ||
        (layers.perceptual ?? 0) >= V3_THRESHOLDS.sameBatchPerceptualWarn
      )
        historicalPairs.push({
          currentId: current.id,
          historicalId: historical.id,
          structural: layers.structural,
          perceptual: layers.perceptual,
        });
    }
  const report = evaluateCurrentBatch(
    creatives.map((c) => ({
      id: c.id,
      spec: specFromRow(c as Parameters<typeof specFromRow>[0]),
      generationMeta: c.generationMeta,
    })),
  );
  const pairs = report.pairs.map((p) => ({
    ...p,
    semantic: Math.round(p.semantic * 100) / 100,
    structural: Math.round(p.structural * 100) / 100,
    perceptual: p.perceptual == null ? null : Math.round(p.perceptual * 100) / 100,
  }));

  // Historical novelty (advisory, separate verdict — never inflates batch counts).
  const projectId = creatives[0]
    ? (
        await db.creative.findUniqueOrThrow({
          where: { id: creatives[0].id },
          select: { projectId: true },
        })
      ).projectId
    : null;
  const novelty: BatchQaReport['novelty'] = [];
  if (projectId) {
    const { noveltyUsage } = await import('./creative-v3');
    const usage = await noveltyUsage(projectId, [...currentIds]);
    const archetypes = new Set(
      creatives.map(
        (c) =>
          (c.generationMeta as { structuralSignature?: { compositionArchetype?: string } } | null)
            ?.structuralSignature?.compositionArchetype ?? '—',
      ),
    );
    for (const archetype of archetypes) {
      const uses = usage.archetypes.get(archetype) ?? 0;
      novelty.push({
        archetype,
        historicalUses: uses,
        note:
          uses === 0
            ? 'fresh composition'
            : uses < 4
              ? 'recently used — fine'
              : 'overused recently — prefer exploring',
      });
    }
  }
  if (options.persist !== false)
    for (const c of creatives)
      await persistMeta(c.id, {
        batch: {
          passed: report.passed,
          violations: report.violations,
          checkedAt: new Date().toISOString(),
        },
      });
  return {
    ...report,
    checked: creatives.length,
    batchSeq,
    archetypes: new Set(
      creatives.map(
        (c) =>
          structuralSignature({
            templateKey: c.templateKey,
            headline: c.headline,
            data: (c.data ?? {}) as Record<string, unknown>,
          }).compositionArchetype,
      ),
    ).size,
    pairs,
    novelty,
    historicalPairs,
  };
}

// ---------------------------------------------------------------------------
// Board intelligence (Phase 12)
// ---------------------------------------------------------------------------

export interface BoardRecommendation {
  boardId: string | null;
  boardName: string | null;
  confidence: number;
  reason: string;
}

/** Hook/keyword affinities: deterministic, extendable, no AI required. */
const BOARD_AFFINITIES: Record<string, string[]> = {
  'paycheck-budgeting': [
    'paycheck',
    'paid every',
    'biweekly',
    'bi-weekly',
    'payday',
    'per paycheck',
    '26',
  ],
  'savings-challenges': [
    'challenge',
    'tracker',
    '52-week',
    '30-day',
    'streak',
    'milestone',
    '12-month',
  ],
  'saving-money': ['save', 'savings', 'goal', '5,000', 'monthly', 'weekly', 'daily'],
  'budgeting-tips': ['budget', 'checklist', 'steps', 'how to', 'plan', 'system', 'routine'],
  'frugal-living': ['frugal', 'cheap', 'cut costs', 'no-spend', 'save money on'],
  'emergency-fund-tips': ['emergency', 'rainy day', 'unexpected', 'safety net'],
  'sinking-funds': ['sinking fund', 'envelope', 'earmarked', 'car repair', 'holidays'],
  'money-saving-ideas': ['ideas', 'ways to save', 'tips', 'hacks', 'smart moves'],
};

export async function recommendBoardForCreative(
  creative: {
    projectId?: string;
    headline: string;
    subtitle?: string;
    hookType?: string;
    articleId?: string | null;
    generationMeta?: unknown;
  },
  db: Prisma.TransactionClient = getDb(),
): Promise<BoardRecommendation> {
  const boards = await db.board.findMany({
    where: { enabled: true, ...(creative.projectId ? { projectId: creative.projectId } : {}) },
  });
  if (boards.length === 0)
    return { boardId: null, boardName: null, confidence: 0, reason: 'no enabled boards' };

  const meta =
    (creative.generationMeta as { visualStrategy?: string; boardKeywords?: string[] } | null) ?? {};
  const text = [
    creative.headline,
    creative.subtitle ?? '',
    meta.visualStrategy ?? '',
    ...(meta.boardKeywords ?? []),
  ]
    .join(' ')
    .toLowerCase();

  let articleCategorySlug: string | undefined;
  if (creative.articleId) {
    const article = await db.article.findUnique({
      where: { id: creative.articleId },
      select: { categoryId: true, category: { select: { slug: true } } },
    });
    articleCategorySlug = article?.category?.slug ?? undefined;
  }

  let best: { board: (typeof boards)[number]; score: number; hits: string[] } | null = null;
  for (const board of boards) {
    const keywords = new Set<string>([
      ...((board.keywords as string[] | null) ?? []),
      ...(BOARD_AFFINITIES[board.slug] ?? []),
      ...board.name
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length > 3),
    ]);
    const hits: string[] = [];
    for (const kw of keywords) {
      if (kw.length > 2 && text.includes(kw)) hits.push(kw);
    }
    let score = hits.length;
    if (articleCategorySlug && board.categorySlug === articleCategorySlug) score += 2;
    if (score > 0 && (!best || score > best.score)) best = { board, score, hits };
  }
  if (!best) {
    const fallback = boards[0]!;
    return {
      boardId: fallback.id,
      boardName: fallback.name,
      confidence: 0.2,
      reason: 'no keyword match — fallback to first enabled board',
    };
  }
  const confidence = Math.min(0.95, 0.45 + best.score * 0.1);
  return {
    boardId: best.board.id,
    boardName: best.board.name,
    confidence: Math.round(confidence * 100) / 100,
    reason: `matched ${best.hits.slice(0, 4).join(', ')}${best.board.categorySlug && articleCategorySlug === best.board.categorySlug ? ' + category' : ''}`,
  };
}

/** Persist the board recommendation on a creative (generationMeta.board). */
export async function assignBoardRecommendation(
  creativeId: string,
  db: Prisma.TransactionClient = getDb(),
): Promise<BoardRecommendation> {
  const creative = await db.creative.findUniqueOrThrow({ where: { id: creativeId } });
  const rec = await recommendBoardForCreative(creative, db);
  await persistMeta(creativeId, { board: rec }, db);
  return rec;
}

// ---------------------------------------------------------------------------
// Publish safety validator (Phase 15)
// ---------------------------------------------------------------------------

export { validateCreativePublishSafety } from './creative-readiness';
export type { PublishSafetyResult } from './creative-readiness';

// ---------------------------------------------------------------------------
// Render QA persistence (Phase 8) — called by the render path
// ---------------------------------------------------------------------------

export async function markRenderBlocked(creativeId: string, reason: string): Promise<void> {
  const db = getDb();
  const row = await db.creative.findUniqueOrThrow({
    where: { id: creativeId },
    select: { status: true, generationMeta: true, updatedAt: true },
  });
  if (isHistoryStatus(row.status) || row.status === 'NOT_SELECTED') return;
  const patch = {
    renderQa: {
      passed: false,
      issues: [{ kind: 'out-of-canvas', detail: reason }],
      metrics: {
        minFontPx: 0,
        headlineFontPx: null,
        bodyFontPx: null,
        hierarchyRatio: null,
        contentCoveragePct: 0,
        headlineChars: 0,
        headlineLines: 0,
      },
    },
  };
  await db.creative.updateMany({
    where: {
      id: creativeId,
      updatedAt: row.updatedAt,
      status: { notIn: [...HISTORY_STATUSES, 'NOT_SELECTED'] },
    },
    data: {
      status: 'RENDER_BLOCKED',
      generationMeta: {
        ...((row.generationMeta as Record<string, unknown> | null) ?? {}),
        ...patch,
      } as Prisma.InputJsonValue,
    },
  });
}

// ---------------------------------------------------------------------------
// Deterministic fact-driven composition (V2 — replaces placeholder fallbacks)
// ---------------------------------------------------------------------------

export const SCROLL_STOP_MECHANISMS: Record<string, string> = {
  NUMBER: 'SPECIFIC_NUMBER',
  QUESTION: 'QUESTION',
  CURIOSITY: 'SURPRISING_REFRAME',
  BENEFIT: 'SURPRISING_REFRAME',
  PROBLEM: 'PAIN_POINT',
  HOW_TO: 'HOW_TO',
  LIST: 'CHECKLIST',
  WARNING: 'MISTAKE_CONTRAST',
  COMPARISON: 'COMPARISON',
  CHALLENGE: 'CHALLENGE',
};

/** V2 composition -> canonical visual strategy (learning metadata accuracy). */
export const VARIANT_STRATEGY: Record<string, string> = {
  'hero-timeline': 'CODE_BIG_NUMBER',
  'paycheck-hero': 'CODE_BIG_NUMBER',
  'cadence-table': 'CODE_COMPARISON',
  'utility-checklist': 'CODE_CHECKLIST',
  'challenge-card': 'CODE_CHART',
};

export function mechanismFor(hookType: string, templateKey: string): string {
  if (/tracker|challenge-card|timeline/.test(templateKey)) return 'PROGRESS';
  if (/paycheck-hero/.test(templateKey)) return 'IDENTITY_SITUATION';
  if (/utility-card|checkbox/.test(templateKey)) return 'CHECKLIST';
  return SCROLL_STOP_MECHANISMS[hookType] ?? 'SURPRISING_REFRAME';
}

const formatMoney = (n: number): string =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Build a rich, fact-sheet-driven CreativeSpec for an article. Deterministic
 * in (article, variant) so recomposition is reproducible and free.
 */
export function composeSpecFromFacts(
  article: { title: string; slug: string; content: unknown; excerpt: string },
  facts: CreativeFactSheet | null,
  opts: { variant: string; hookType?: string; visualStrategy?: string },
): CreativeSpec {
  const blocks = articleBlocks(article);
  const headings = blocks
    .filter((b): b is Extract<Block, { type: 'heading' }> => b.type === 'heading' && b.level === 2)
    .map((b) => b.text);
  const listItems = blocks.flatMap((b) => (b.type === 'list' ? b.items : []));
  const monthly = facts?.targets.find((t) => t.cadence === 'MONTHLY')?.amount;
  const biweekly = facts?.targets.find((t) => t.cadence === 'BIWEEKLY')?.amount;
  const weekly = facts?.targets.find((t) => t.cadence === 'WEEKLY')?.amount;
  const daily = facts?.targets.find((t) => t.cadence === 'DAILY')?.amount;
  const goal = facts?.goalDollars;
  const goalShort =
    goal != null
      ? goal >= 1000
        ? `$${(goal / 1000) % 1 === 0 ? goal / 1000 : (goal / 1000).toFixed(1)}K`
        : formatMoney(goal)
      : '';

  const strategy = opts.visualStrategy ?? 'CODE_HEADLINE';
  const checklistItems = deriveChecklistItems(headings, listItems);

  const base = {
    hookType: (opts.hookType ?? 'NUMBER') as CreativeSpec['hookType'],
    data: { visualStrategy: strategy, visualMode: 'CODE' as const },
  };

  switch (opts.variant) {
    case 'hero-timeline':
      return {
        ...base,
        family: 'NUMBER_HOOK',
        templateKey: 'number-hook.hero-timeline',
        layout: 'hero-timeline',
        headline: goal != null ? `Your ${goalShort} Year, Mapped Out` : article.title.slice(0, 60),
        subtitle:
          goal != null
            ? `Four checkpoints from ${formatMoney(0)} to ${goalShort} — pick your cadence and go.`
            : article.excerpt.slice(0, 100),
        cta: 'Get the plan',
        palette: 'sage',
        data: {
          ...base.data,
          density: 'HIGH',
          bigValue: goal != null ? formatMoney(goal) : '',
          numbers: [monthly, biweekly, weekly, daily]
            .filter((v): v is number => v != null)
            .map((v: number, i: number) => ({
              value: formatMoney(v),
              label: ['per month', 'per paycheck', 'per week', 'per day'][i] ?? '',
            })),
        },
      };
    case 'paycheck-hero':
      return {
        ...base,
        family: 'NUMBER_HOOK',
        templateKey: 'number-hook.paycheck-hero',
        layout: 'paycheck-hero',
        hookType: 'NUMBER',
        headline: 'Paid Every 2 Weeks?',
        subtitle:
          biweekly != null
            ? `Auto-transfer ${formatMoney(biweekly)} each payday — 26 paychecks later, the goal is funded.`
            : article.excerpt.slice(0, 100),
        cta: 'See the paycheck plan',
        palette: 'terracotta',
        data: {
          ...base.data,
          density: 'LOW',
          scrollStopMechanism: 'IDENTITY_SITUATION',
          bigValue: biweekly != null ? formatMoney(biweekly) : '',
          items: ['26 paychecks a year', 'set it & forget it', '3-paycheck months = bonus'],
        },
      };
    case 'cadence-table':
      return {
        ...base,
        family: 'COMPARISON',
        templateKey: 'comparison.cadence-table',
        layout: 'cadence-table',
        hookType: 'COMPARISON',
        headline: goal != null ? `One Goal. Three Ways to ${goalShort}.` : 'One Goal. Three Ways.',
        subtitle: 'Same destination — choose the amount that matches how you get paid.',
        cta: 'Pick your cadence',
        palette: 'slate',
        data: {
          ...base.data,
          density: 'MEDIUM',
          numbers: [monthly, biweekly, weekly]
            .filter((v): v is number => v != null)
            .map((v: number, i: number) => ({
              value: formatMoney(v),
              label: ['MONTHLY', 'PER PAYCHECK', 'WEEKLY'][i] ?? '',
            })),
          caption: goal != null ? `Every road reaches ${goalShort} in 12 months.` : '',
        },
      };
    case 'utility-checklist':
      return {
        ...base,
        family: 'CHECKLIST',
        templateKey: 'checklist.utility-card',
        layout: 'utility-card',
        hookType: 'LIST',
        headline: 'Before Your Next Paycheck: 5 Things',
        subtitle: '',
        cta: 'Save this checklist',
        palette: 'butter',
        data: { ...base.data, density: 'HIGH', items: checklistItems },
      };
    case 'challenge-card':
      return {
        ...base,
        family: 'SAVINGS_CHALLENGE',
        templateKey: 'savings-challenge.challenge-card',
        layout: 'challenge-card',
        hookType: 'CHALLENGE',
        headline:
          goal != null ? `The 12-Month ${goalShort} Challenge` : 'The 12-Month Savings Challenge',
        subtitle:
          monthly != null
            ? `Nine check-ins, one funded goal. It starts with ${formatMoney(monthly)}.`
            : 'Month-by-month milestones that keep the streak alive.',
        cta: 'Start month one',
        palette: 'forest',
        data: {
          ...base.data,
          density: 'MEDIUM',
          numbers: [monthly, weekly]
            .filter((v): v is number => v != null)
            .map((v: number, i: number) => ({
              value: formatMoney(v),
              label: i === 0 ? 'per month' : 'or per week',
            })),
        },
      };
    default:
      return {
        ...base,
        family: 'MINIMAL_TYPOGRAPHY',
        templateKey: 'minimal-typography.centered',
        layout: 'centered',
        headline: article.title.slice(0, 80),
        subtitle: article.excerpt.slice(0, 110),
        cta: 'Read the plan',
        palette: 'sage',
        data: { ...base.data, density: 'LOW' },
      };
  }
}

function deriveChecklistItems(headings: string[], listItems: string[]): string[] {
  const actionItems = listItems
    .map((i) =>
      i.replace(/^(You |Don't |Do |Stop |Start |Make |Set |Track |Review |Automate )/i, (m) => m),
    )
    .filter((i) => i.length > 12 && i.length < 90);
  const headingItems = headings
    .filter((h) => h.length > 10 && h.length < 80)
    .map((h) => h.replace(/^.?:\s*/, ''))
    .map((h) => (/[a-z]/.test(h) ? h : h.toLowerCase()));
  const merged = [...actionItems, ...headingItems];
  const seen = new Set<string>();
  return merged
    .filter((i) => {
      const k = i.toLowerCase().slice(0, 30);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 5);
}

/**
 * Deterministically recompose an existing creative into its V2 fact-driven
 * composition: rebuilds the spec from article facts, updates the row, resets
 * render state. Free (no AI), reproducible, math-guard clean by construction.
 */
export async function recomposeCreative(
  creativeId: string,
  opts: { variant?: string } = {},
): Promise<{ ok: true; variant: string; spec: CreativeSpec } | { ok: false; reason: string }> {
  const db = getDb();
  const creative = await db.creative.findUniqueOrThrow({
    where: { id: creativeId },
    include: { article: true },
  });
  if (!creative.article) return { ok: false, reason: 'creative has no linked article' };
  if (isHistoryStatus(creative.status) || creative.status === 'NOT_SELECTED')
    return { ok: false, reason: 'History is immutable — create a rework successor' };
  const article = creative.article;
  const facts = factSheetFor(article);

  const requested = opts.variant && opts.variant !== 'next' ? opts.variant : undefined;
  const variant =
    requested ??
    (() => {
      const meta = (creative.generationMeta as { composedVariant?: string } | null) ?? {};
      const currentIdx = (COMPOSE_VARIANTS as readonly string[]).indexOf(
        meta.composedVariant ?? '',
      );
      return COMPOSE_VARIANTS[(currentIdx + 1) % COMPOSE_VARIANTS.length]!;
    })();

  const spec = composeSpecFromFacts(
    {
      title: article.title,
      slug: article.slug,
      content: article.content,
      excerpt: article.excerpt,
    },
    facts,
    {
      variant,
      hookType: creative.hookType || undefined,
      visualStrategy: VARIANT_STRATEGY[variant],
    },
  );
  spec.data = { ...spec.data, scrollStopMechanism: mechanismFor(spec.hookType, spec.templateKey) };
  const hash = creativeHash(spec);
  const dupe = await db.creative.findFirst({
    where: {
      projectId: creative.projectId,
      contentHash: hash,
      id: { not: creative.id },
      // Historical rows may share the canonical hash; only live occupancy blocks.
      status: { notIn: [...HISTORY_STATUSES] },
    },
  });
  if (dupe)
    return {
      ok: false,
      reason: `this composition already exists as another creative (${dupe.templateKey})`,
    };

  await db.creative.update({
    where: {
      id: creativeId,
      status: { notIn: [...HISTORY_STATUSES, 'NOT_SELECTED'] },
      updatedAt: creative.updatedAt,
    },
    data: {
      family: spec.family,
      templateKey: spec.templateKey,
      layout: spec.layout,
      hookType: spec.hookType,
      headline: spec.headline,
      subtitle: spec.subtitle,
      cta: spec.cta,
      data: JSON.parse(JSON.stringify(spec.data)) as Prisma.InputJsonValue,
      contentHash: hash,
      status: 'CONCEPT',
      mediaAssetId: null,
      generationMeta: {
        ...((creative.generationMeta as Record<string, unknown> | null) ?? {}),
        composedVariant: variant,
        visualStrategy: spec.data.visualStrategy,
        visualMode: 'CODE',
        density: spec.data.density,
        scrollStopMechanism: spec.data.scrollStopMechanism,
        source: 'recompose-v2',
        // Spec changed after QA — the stamp must not certify the new spec.
        qaSpecHash: null,
      } as Prisma.InputJsonValue,
    },
  });
  return { ok: true, variant, spec };
}
