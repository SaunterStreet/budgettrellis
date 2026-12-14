import { MIN_ARTICLE_WORDS } from './article-length';
import { sourceOperationCheck } from './source-operations';
import { financialMeaningIssues } from './financial-state';
import { allowedInternalPath } from './internal-links';
import {
  fiftyThirtyTwenty,
  emergencyFundPlan,
  fixedDailyChallenge,
  savingsGoalBreakdown,
} from '@budgettrellis/finance';
import { isValidSlug, tokenSimilarity } from '@budgettrellis/shared';
import {
  articleClaimSchema,
  blockSchema,
  blocksToPlainText,
  extractInternalLinks,
  type ArticleClaim,
  type Block,
} from './blocks';

/**
 * Automated content QA.
 *
 * Critical failures block the READY/PUBLISHED transition (enforced by the
 * orchestrator, which stores this report on the article). Warnings surface
 * in admin but do not block.
 */

export type QaSeverity = 'critical' | 'warning' | 'info';

export interface QaCheck {
  id: string;
  severity: QaSeverity;
  passed: boolean;
  message: string;
}

export interface QaReport {
  score: number;
  passed: boolean;
  criticalFailures: number;
  warnings: number;
  checks: QaCheck[];
  ranAt: string;
}

export interface QaContext {
  /** Slugs that already exist for other articles (duplicate detection). */
  existingSlugs: Set<string>;
  publishedSlugs?: Set<string>;
  /** Titles that already exist for other articles. */
  existingTitles: Set<string>;
  /** Excerpts of other published/ready articles for near-duplicate warnings. */
  otherExcerpts: { slug: string; excerpt: string }[];
}

export interface QaInput {
  title: string;
  slug: string;
  excerpt: string;
  seoDescription: string;
  blocks: Block[];
  claims: ArticleClaim[];
}

const PLACEHOLDER_PATTERNS: [RegExp, string][] = [
  [/lorem ipsum/i, 'lorem ipsum'],
  [/\bTODO\b/, 'TODO'],
  [/\bFIXME\b/, 'FIXME'],
  [/\[insert [^\]]*\]/i, '[insert ...]'],
  [/as an AI/i, '"as an AI"'],
  [/example\.com/i, 'example.com'],
  [/your? (?:topic|subject|keyword) here/i, 'placeholder subject'],
];

const ARTIFACT_PATTERNS: [RegExp, string][] = [
  [/in this (?:article|post),? (?:we|i)? ?(?:will|you)/i, '"In this article, we will..."'],
  [/in today'?s world/i, '"In today\'s world"'],
  [/delve into/i, '"delve into"'],
  [/it'?s important to note/i, '"it\'s important to note"'],
  [/as (?:an )?ai language model/i, 'AI language model reference'],
  [/\*\*[^*]+\*\*/, 'markdown **bold** remnants'],
  [/  +[^\n]/, 'double spaces'],
];

export function runQa(input: QaInput, ctx: QaContext): QaReport {
  const checks: QaCheck[] = [];
  const add = (id: string, severity: QaSeverity, passed: boolean, message: string) =>
    checks.push({ id, severity, passed, message });

  const parsedBlocks = blockSchema.array().safeParse(input.blocks);
  if (!parsedBlocks.success)
    return {
      score: 0,
      passed: false,
      criticalFailures: 1,
      warnings: 0,
      checks: [
        {
          id: 'content-schema',
          severity: 'critical',
          passed: false,
          message: 'Invalid content blocks',
        },
      ],
      ranAt: new Date().toISOString(),
    };
  const plain = blocksToPlainText(input.blocks);
  const financialIssues = financialMeaningIssues([
    ...input.blocks,
    { type: 'paragraph', text: input.excerpt },
  ]);
  add(
    'financial-state-scope',
    'critical',
    financialIssues.length === 0,
    financialIssues.join('; ') || 'Financial record states and amount scopes remain consistent.',
  );
  const words = plain.split(/\s+/).filter(Boolean).length;

  // --- Presence & validity -------------------------------------------------
  add(
    'title-present',
    'critical',
    input.title.trim().length >= 8,
    'Title must be at least 8 characters.',
  );
  add(
    'slug-valid',
    'critical',
    isValidSlug(input.slug),
    `Slug "${input.slug}" must be 1-80 chars of [a-z0-9$%-].`,
  );
  add(
    'description-present',
    'critical',
    input.excerpt.trim().length >= 50 && input.seoDescription.trim().length >= 50,
    'Excerpt and SEO description must each be at least 50 characters.',
  );
  add(
    'excerpt-length',
    'warning',
    input.excerpt.length <= 165,
    `Excerpt is ${input.excerpt.length} chars (recommended <= 165).`,
  );

  // --- Structure -------------------------------------------------------------
  add(
    'content-present',
    'critical',
    input.blocks.length >= 3,
    'Article must contain at least 3 content blocks.',
  );
  const headings = input.blocks.filter(
    (b): b is Extract<Block, { type: 'heading' }> => b.type === 'heading',
  );
  add(
    'duplicate-headings',
    'critical',
    new Set(headings.map((h) => h.text.trim().toLowerCase())).size === headings.length,
    'Headings must be unique.',
  );
  let hierarchyOk = true;
  const hierarchyIssues: string[] = [];
  let lastLevel = 1; // implicit document title is level 1
  for (const h of headings) {
    if (h.level > lastLevel + 1) {
      hierarchyOk = false;
      hierarchyIssues.push(`"${h.text.slice(0, 40)}" jumps h${lastLevel} -> h${h.level}`);
    }
    lastLevel = h.level;
  }
  if (headings.length > 0 && (headings[0]?.level ?? 2) === 3) {
    hierarchyOk = false;
    hierarchyIssues.push('first heading is h3 (should be h2)');
  }
  add(
    'heading-hierarchy',
    'critical',
    hierarchyOk,
    hierarchyIssues.length > 0
      ? hierarchyIssues.join('; ')
      : 'Heading levels must not skip (h2 -> h3).',
  );

  add(
    'length-min',
    'critical',
    words >= MIN_ARTICLE_WORDS,
    `Article has ${words} words (minimum ${MIN_ARTICLE_WORDS}).`,
  );
  add(
    'length-max',
    'warning',
    words <= 5000,
    `Article has ${words} words (recommended maximum 5000).`,
  );

  const emptySections: string[] = [];
  for (let i = 0; i < input.blocks.length; i++) {
    const b = input.blocks[i];
    const next = input.blocks[i + 1];
    if (b?.type === 'heading' && (next === undefined || next.type === 'heading')) {
      emptySections.push(`"${b.text.slice(0, 40)}"`);
    }
  }
  add(
    'empty-sections',
    'warning',
    emptySections.length === 0,
    emptySections.length > 0 ? `Sections with no content: ${emptySections.join(', ')}` : '',
  );

  // --- Links ---------------------------------------------------------------
  const links = extractInternalLinks(input.blocks);
  const broken = links.filter(
    (link) => !allowedInternalPath(link, ctx.publishedSlugs ?? ctx.existingSlugs, input.slug),
  );
  add(
    'internal-links',
    'critical',
    broken.length === 0,
    broken.length > 0 ? `Links to non-existent articles: ${broken.join(', ')}` : '',
  );

  // --- Duplicates ----------------------------------------------------------
  add(
    'duplicate-slug',
    'critical',
    !ctx.existingSlugs.has(input.slug),
    `Slug "${input.slug}" already exists.`,
  );
  const lowerTitle = input.title.trim().toLowerCase();
  add(
    'duplicate-title',
    'warning',
    !ctx.existingTitles.has(lowerTitle),
    'An article with this title already exists.',
  );
  const nearDup = ctx.otherExcerpts
    .map((o) => ({ slug: o.slug, similarity: tokenSimilarity(input.excerpt, o.excerpt) }))
    .filter((o) => o.similarity > 0.8)
    .sort((a, b) => b.similarity - a.similarity)[0];
  add(
    'near-duplicate',
    'warning',
    !nearDup,
    nearDup
      ? `Excerpt is ${(nearDup.similarity * 100).toFixed(0)}% similar to "${nearDup.slug}".`
      : '',
  );

  // --- Media ---------------------------------------------------------------
  const missingAlt = input.blocks.filter(
    (b): b is Extract<Block, { type: 'image' }> => b.type === 'image' && b.alt.trim().length < 5,
  );
  add(
    'image-alt',
    'critical',
    missingAlt.length === 0,
    missingAlt.length > 0 ? `${missingAlt.length} image(s) missing alt text.` : '',
  );

  // --- Claims & sources ----------------------------------------------------
  const claimParse = articleClaimSchema.array().safeParse(input.claims);
  add(
    'claims-valid',
    'critical',
    claimParse.success,
    claimParse.success ? '' : 'Claim ledger failed schema validation.',
  );
  const unsourced = input.claims.filter(
    (c) => c.claimType === 'SOURCE_REQUIRED_FACT' && (!c.url || !/^https?:\/\//.test(c.url)),
  );
  add(
    'claims-sourced',
    'critical',
    unsourced.length === 0,
    unsourced.length > 0
      ? `${unsourced.length} source-required claim(s) lack a URL: ${unsourced.map((c) => `"${c.claim.slice(0, 50)}"`).join('; ')}`
      : '',
  );

  // --- Calculation verification --------------------------------------------
  const calcFailures: string[] = [];
  for (const b of input.blocks) {
    if (b.type === 'example' && b.check) {
      const ok = verifyArticleCalculation(b.check, calcFailures);
      const operation = sourceOperationCheck(b);
      if (operation.error) calcFailures.push(operation.error);
      if (!ok) {
        // message appended inside verifyCheck
      }
    }
  }
  add(
    'calculations',
    'critical',
    calcFailures.length === 0,
    calcFailures.length > 0 ? calcFailures.join('; ') : '',
  );

  // --- Placeholder & artifacts ----------------------------------------------
  const placeholderHits = PLACEHOLDER_PATTERNS.filter(([re]) => re.test(plain)).map(
    ([, label]) => label,
  );
  add(
    'placeholder-text',
    'critical',
    placeholderHits.length === 0,
    placeholderHits.length > 0 ? `Placeholder text found: ${placeholderHits.join(', ')}` : '',
  );
  const artifactHits = ARTIFACT_PATTERNS.filter(([re]) => re.test(plain)).map(([, label]) => label);
  add(
    'generation-artifacts',
    'warning',
    artifactHits.length === 0,
    artifactHits.length > 0 ? `Likely generation artifacts: ${artifactHits.join(', ')}` : '',
  );

  const criticalFailures = checks.filter((c) => c.severity === 'critical' && !c.passed).length;
  const warnings = checks.filter((c) => c.severity === 'warning' && !c.passed).length;
  const score = Math.max(0, 100 - criticalFailures * 25 - warnings * 8);

  return {
    score,
    passed: criticalFailures === 0,
    criticalFailures,
    warnings,
    checks,
    ranAt: new Date().toISOString(),
  };
}

interface CheckSpec {
  kind: 'savings-goal' | 'fifty-thirty-twenty' | 'emergency-fund' | 'challenge-total' | 'percent';
  inputs: Record<string, number>;
  expect: Record<string, number>;
}

const TOLERANCE = 0.000001; // cents-level rounding

/**
 * Displayed-percentage precision contract: article copy states percentages
 * at two decimals (e.g. 8.33% for 50/600). Percentage checks therefore
 * compare at 2-decimal precision — half-up, with a float-artifact epsilon —
 * instead of raw IEEE-754 equality, which would fail every repeating
 * decimal the display correctly rounds. Money checks keep the cent-level
 * TOLERANCE above and are unaffected.
 */
const PERCENT_DECIMALS = 2;
export function displayPercent(value: number): number {
  const factor = 10 ** PERCENT_DECIMALS;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}
function percentMatches(computed: number, expected: number): boolean {
  return Math.abs(displayPercent(computed) - displayPercent(expected)) <= TOLERANCE;
}

export function verifyArticleCalculation(check: CheckSpec, failures: string[]): boolean {
  if (
    Object.keys(check.expect).length === 0 ||
    [...Object.values(check.inputs), ...Object.values(check.expect)].some(
      (n) => !Number.isFinite(n),
    )
  ) {
    failures.push('Calculation requires finite inputs and nonempty expectations');
    return false;
  }
  let computed: Record<string, number> | null = null;
  try {
    switch (check.kind) {
      case 'savings-goal': {
        const g = savingsGoalBreakdown(
          check.inputs['goalDollars'] ?? NaN,
          check.inputs['months'] ?? NaN,
        );
        computed = {
          monthlyDollars: g.monthlyDollars,
          weeklyDollars: g.weeklyDollars,
          dailyDollars: g.dailyDollars,
          biweeklyDollars: g.biweeklyDollars,
          paycheckDollars: g.paycheckDollars,
        };
        break;
      }
      case 'fifty-thirty-twenty': {
        const b = fiftyThirtyTwenty(check.inputs['income'] ?? NaN);
        computed = {
          needsDollars: b.needsDollars,
          wantsDollars: b.wantsDollars,
          savingsDollars: b.savingsDollars,
        };
        break;
      }
      case 'emergency-fund': {
        const p = emergencyFundPlan(
          check.inputs['monthlyEssentials'] ?? NaN,
          check.inputs['months'] ?? NaN,
          check.inputs['monthlyContribution'] ?? 0,
        );
        computed = { targetDollars: p.targetDollars, starterDollars: p.starterDollars };
        break;
      }
      case 'challenge-total': {
        const days = check.inputs['days'] ?? check.inputs['periods'] ?? NaN;
        const p = fixedDailyChallenge(Math.round(days), check.inputs['dailyDollars'] ?? NaN);
        computed = { totalDollars: p.totalDollars };
        break;
      }
      case 'percent': {
        const value = check.inputs['value'] ?? NaN;
        const total = check.inputs['total'] ?? NaN;
        computed = { percent: total === 0 ? 0 : (value / total) * 100 };
        break;
      }
    }
  } catch (err) {
    failures.push(
      `${check.kind}: invalid inputs (${err instanceof Error ? err.message : 'error'})`,
    );
    return false;
  }
  let ok = true;
  const percentCheck = check.kind === 'percent';
  for (const [key, expected] of Object.entries(check.expect)) {
    const actual = computed?.[key];
    const matches = percentCheck
      ? Number.isFinite(actual) && percentMatches(actual as number, expected)
      : Number.isFinite(actual) && Math.abs((actual as number) - expected) <= TOLERANCE;
    if (!matches) {
      ok = false;
      failures.push(
        `${check.kind}.${key}: expected ${expected}, computed ${actual ?? 'undefined'}`,
      );
    }
  }
  return ok;
}
