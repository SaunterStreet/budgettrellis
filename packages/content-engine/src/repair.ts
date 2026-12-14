import { allowedInternalPath, mapArticleText, articleTextFields } from './internal-links';
import { z } from 'zod';
import {
  emergencyFundPlan,
  fiftyThirtyTwenty,
  fixedDailyChallenge,
  savingsGoalBreakdown,
} from '@budgettrellis/finance';
import { tokenSimilarity } from '@budgettrellis/shared';
import { blockSchema, blocksToPlainText, type Block } from './blocks';

/**
 * QA Repair Loop: issue taxonomy, patch schema, and patch validation.
 *
 * The repair model is deliberately narrow — an AI repair is a targeted,
 * strictly-validated edit of ONE block (or one article field), never a
 * regeneration. Everything here is pure logic so it is fully testable
 * without a database or provider.
 */

// ---------------------------------------------------------------------------
// Issue taxonomy (Phase 2)
// ---------------------------------------------------------------------------

export type RepairCategory =
  'SAFE_AI_EDITORIAL_REPAIR' | 'DETERMINISTIC_REPAIR' | 'SOURCE_REQUIRED' | 'HUMAN_ONLY';

export interface IssueClassification {
  category: RepairCategory;
  /** The AI Fix button may attempt this issue (SAFE_AI_* or SOURCE_REQUIRED). */
  aiRepairable: boolean;
  /** The issue concerns a claim that genuinely requires an external source. */
  sourceRequired: boolean;
}

/**
 * Explicit, testable classification of every QA check id. Unknown ids fail
 * safe to HUMAN_ONLY (never offer AI Fix for something unclassified).
 */
export const QA_ISSUE_TAXONOMY: Record<string, IssueClassification> = {
  'content-schema': { category: 'HUMAN_ONLY', aiRepairable: false, sourceRequired: false },
  'title-present': { category: 'HUMAN_ONLY', aiRepairable: false, sourceRequired: false },
  'slug-valid': { category: 'DETERMINISTIC_REPAIR', aiRepairable: false, sourceRequired: false },
  'description-present': {
    category: 'SAFE_AI_EDITORIAL_REPAIR',
    aiRepairable: true,
    sourceRequired: false,
  },
  'excerpt-length': {
    category: 'SAFE_AI_EDITORIAL_REPAIR',
    aiRepairable: true,
    sourceRequired: false,
  },
  'content-present': { category: 'HUMAN_ONLY', aiRepairable: false, sourceRequired: false },
  'duplicate-headings': {
    category: 'SAFE_AI_EDITORIAL_REPAIR',
    aiRepairable: true,
    sourceRequired: false,
  },
  'heading-hierarchy': {
    category: 'DETERMINISTIC_REPAIR',
    aiRepairable: false,
    sourceRequired: false,
  },
  'length-min': { category: 'HUMAN_ONLY', aiRepairable: false, sourceRequired: false },
  'length-max': { category: 'HUMAN_ONLY', aiRepairable: false, sourceRequired: false },
  'empty-sections': { category: 'HUMAN_ONLY', aiRepairable: false, sourceRequired: false },
  'internal-links': {
    category: 'DETERMINISTIC_REPAIR',
    aiRepairable: false,
    sourceRequired: false,
  },
  'duplicate-slug': {
    category: 'DETERMINISTIC_REPAIR',
    aiRepairable: false,
    sourceRequired: false,
  },
  'duplicate-title': { category: 'HUMAN_ONLY', aiRepairable: false, sourceRequired: false },
  'near-duplicate': { category: 'HUMAN_ONLY', aiRepairable: false, sourceRequired: false },
  'image-alt': { category: 'SAFE_AI_EDITORIAL_REPAIR', aiRepairable: true, sourceRequired: false },
  'claims-valid': { category: 'HUMAN_ONLY', aiRepairable: false, sourceRequired: false },
  'claims-sourced': { category: 'SOURCE_REQUIRED', aiRepairable: true, sourceRequired: true },
  calculations: { category: 'DETERMINISTIC_REPAIR', aiRepairable: false, sourceRequired: false },
  'placeholder-text': {
    category: 'SAFE_AI_EDITORIAL_REPAIR',
    aiRepairable: true,
    sourceRequired: false,
  },
  'generation-artifacts': {
    category: 'SAFE_AI_EDITORIAL_REPAIR',
    aiRepairable: true,
    sourceRequired: false,
  },
  // Plan-sealing verdicts are deterministic territory only: the AI editor
  // may never rewrite prose around verified calculations. A content-plan
  // check becomes repairable solely when qualitativePlanRepair() proves the
  // rewrite (illustrative unbound amounts) leaves the sealed plan clean.
  'content-plan': { category: 'DETERMINISTIC_REPAIR', aiRepairable: false, sourceRequired: false },
};

export function classifyQaCheck(checkId: string): IssueClassification {
  return (
    QA_ISSUE_TAXONOMY[checkId] ?? {
      category: 'HUMAN_ONLY',
      aiRepairable: false,
      sourceRequired: false,
    }
  );
}

// ---------------------------------------------------------------------------
// Patch schema (Phase 5)
// ---------------------------------------------------------------------------

/**
 * Intentionally limited operations. There is deliberately NO operation that
 * can touch publication state, approval state, provider config, or arbitrary
 * database fields — the schema itself is the boundary.
 */
export const qaRepairPatchSchema = z.discriminatedUnion('operation', [
  z.object({
    operation: z.literal('replace_block'),
    targetBlockIndex: z.number().int().min(0),
    replacement: blockSchema,
    reason: z.string().min(1).max(500),
  }),
  z.object({
    operation: z.literal('replace_paragraph_text'),
    targetBlockIndex: z.number().int().min(0),
    text: z.string().min(20).max(4000),
    reason: z.string().min(1).max(500),
  }),
  z.object({
    operation: z.literal('replace_heading_text'),
    targetBlockIndex: z.number().int().min(0),
    text: z.string().min(3).max(200),
    reason: z.string().min(1).max(500),
  }),
  z.object({
    operation: z.literal('replace_excerpt'),
    excerpt: z.string().min(50).max(300),
    reason: z.string().min(1).max(500),
  }),
  z.object({
    operation: z.literal('replace_seo_description'),
    seoDescription: z.string().min(50).max(320),
    reason: z.string().min(1).max(500),
  }),
]);

export type QaRepairPatch = z.infer<typeof qaRepairPatchSchema>;

/** Block types the AI may never replace or reword (deterministic territory). */
export const AI_UNTOUCHABLE_BLOCK_TYPES = new Set(['example', 'calculator', 'table']);

// ---------------------------------------------------------------------------
// Link and text safety
// ---------------------------------------------------------------------------

const LINK_RE = /\[([^\]]*)\]\(([^)]+)\)/g;

/** All link targets used in a text field (internal-link syntax only). */
export function extractTextLinks(text: string): string[] {
  const out: string[] = [];
  let m: RegExpExecArray | null;
  LINK_RE.lastIndex = 0;
  while ((m = LINK_RE.exec(text))) out.push(m[2] ?? '');
  return out;
}

/** Raw HTML tags or script-ish content must never enter article text. */
export function containsUnsafeMarkup(text: string): boolean {
  if (/<\s*\/?\s*[a-zA-Z!]/.test(text)) return true; // raw HTML tags
  if (/javascript\s*:/i.test(text)) return true;
  if (/on(?:click|load|error|mouse\w+)\s*=/i.test(text)) return true;
  return false;
}

/** Bare external URLs the original text did not already contain. */
export function introducesNewExternalUrl(newText: string, oldText: string): boolean {
  const existing = new Set(extractTextLinks(oldText));
  for (const target of extractTextLinks(newText)) {
    if (!existing.has(target)) return true; // any NEW internal link is also rejected
  }
  const bareUrl = /https?:\/\/[^\s)]+/g;
  const oldUrls = new Set(oldText.match(bareUrl) ?? []);
  for (const url of newText.match(bareUrl) ?? []) {
    if (!oldUrls.has(url)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Protected financial values (Phase 6)
// ---------------------------------------------------------------------------

/**
 * Numbers the AI must not silently change: outputs of machine-checked
 * example calculations, plus amounts in CALCULATED_FACT claims. Derived from
 * the SAME finance functions QA uses, so "protected" and "verified" can
 * never diverge.
 */
export function extractProtectedNumbers(
  blocks: Block[],
  calculatedClaimTexts: string[] = [],
): number[] {
  const values = new Set<number>();
  for (const b of blocks) {
    if (b.type !== 'example' || !b.check) continue;
    const computed = computeCheckOutputs(b.check);
    for (const v of Object.values(computed ?? {})) {
      if (v != null && Number.isFinite(v)) values.add(Math.round(v * 100) / 100);
    }
    // Inputs are part of the verified calculation too.
    for (const v of Object.values(b.check.inputs)) {
      if (Number.isFinite(v)) values.add(Math.round(v * 100) / 100);
    }
  }
  for (const text of calculatedClaimTexts) {
    for (const m of text.matchAll(/\$?\d[\d,]*(?:\.\d+)?/g)) {
      const n = Number((m[0] ?? '').replace(/[$,]/g, ''));
      if (Number.isFinite(n) && n > 0) values.add(Math.round(n * 100) / 100);
    }
  }
  return [...values];
}

export type ExampleCheck = Extract<Block, { type: 'example' }>['check'];

/** Compute a check's outputs with the canonical finance functions (qa.ts twins). */
export function computeCheckOutputs(
  check: NonNullable<ExampleCheck>,
): Record<string, number> | null {
  try {
    switch (check.kind) {
      case 'savings-goal': {
        const g = savingsGoalBreakdown(
          check.inputs['goalDollars'] ?? NaN,
          check.inputs['months'] ?? NaN,
        );
        return {
          monthlyDollars: g.monthlyDollars,
          weeklyDollars: g.weeklyDollars,
          dailyDollars: g.dailyDollars,
          biweeklyDollars: g.biweeklyDollars,
          paycheckDollars: g.paycheckDollars,
        };
      }
      case 'fifty-thirty-twenty': {
        const b = fiftyThirtyTwenty(check.inputs['income'] ?? NaN);
        return {
          needsDollars: b.needsDollars,
          wantsDollars: b.wantsDollars,
          savingsDollars: b.savingsDollars,
        };
      }
      case 'emergency-fund': {
        const p = emergencyFundPlan(
          check.inputs['monthlyEssentials'] ?? NaN,
          check.inputs['months'] ?? NaN,
          check.inputs['monthlyContribution'] ?? 0,
        );
        return { targetDollars: p.targetDollars, starterDollars: p.starterDollars };
      }
      case 'challenge-total': {
        const days = check.inputs['days'] ?? check.inputs['periods'] ?? NaN;
        const p = fixedDailyChallenge(Math.round(days), check.inputs['dailyDollars'] ?? NaN);
        return { totalDollars: p.totalDollars };
      }
      case 'percent': {
        const value = check.inputs['value'] ?? NaN;
        const total = check.inputs['total'] ?? NaN;
        return { percent: total === 0 ? 0 : (value / total) * 100 };
      }
      default:
        return null;
    }
  } catch {
    return null;
  }
}

function numberInText(n: number, text: string): boolean {
  const compact = text.replace(/,/g, '');
  const fixed2 = n.toFixed(2);
  const trimmed = fixed2.replace(/\.?0+$/, (m) => (fixed2.endsWith(m) && fixed2 !== m ? m : ''));
  const variants = new Set([fixed2, String(n), trimmed]);
  for (const v of variants) {
    const re = new RegExp(`(^|[^\\d.])${v.replace('.', '\\.')}([^\\d]|$)`);
    if (re.test(compact)) return true;
  }
  return false;
}

/** Number appears in text with a digit boundary (no partial matches). */
export function numberPresentInText(n: number, text: string): boolean {
  return numberInText(n, text);
}

/** Every protected number that appears in the old text must survive the edit. */
export function preservesProtectedNumbers(
  oldText: string,
  newText: string,
  protectedNumbers: number[],
): boolean {
  for (const n of protectedNumbers) {
    if (numberInText(n, oldText) && !numberInText(n, newText)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Patch validation (Phases 5 + 6 combined)
// ---------------------------------------------------------------------------

export interface PatchContext {
  blocks: Block[];
  protectedNumbers: number[];
}

export type PatchValidation = { ok: true; patch: QaRepairPatch } | { ok: false; error: string };

/**
 * Validate a provider-returned patch against the article state it claims to
 * patch. Rejects: schema-invalid patches, unknown/untouchable targets,
 * block-type changes, new links/URLs, unsafe markup, and protected-value
 * removals. Returns a typed error string for the repair audit trail.
 */
export function validateQaRepairPatch(input: unknown, ctx: PatchContext): PatchValidation {
  const parsed = qaRepairPatchSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      error: `patch schema: ${issue ? `${issue.path.join('.') || '(root)'} ${issue.message}` : 'invalid'}`,
    };
  }
  const patch = parsed.data;
  if ('targetBlockIndex' in patch) {
    const target = ctx.blocks[patch.targetBlockIndex];
    if (!target)
      return { ok: false, error: `target block ${patch.targetBlockIndex} does not exist` };
    if (AI_UNTOUCHABLE_BLOCK_TYPES.has(target.type)) {
      return {
        ok: false,
        error: `block ${patch.targetBlockIndex} is ${target.type} (deterministic — AI may not edit)`,
      };
    }
    if (patch.operation === 'replace_block') {
      if (patch.replacement.type !== target.type) {
        return {
          ok: false,
          error: `replacement type ${patch.replacement.type} != target type ${target.type}`,
        };
      }
      if (
        target.type === 'heading' &&
        patch.replacement.type === 'heading' &&
        patch.replacement.level !== target.level
      ) {
        return {
          ok: false,
          error: 'heading level changes are deterministic — AI may not change levels',
        };
      }
      if (
        target.type === 'image' &&
        patch.replacement.type === 'image' &&
        patch.replacement.src !== target.src
      ) {
        return { ok: false, error: 'image src may not change — only alt/caption are editable' };
      }
    }
    if (patch.operation === 'replace_paragraph_text' && target.type !== 'paragraph') {
      return { ok: false, error: `replace_paragraph_text targets a ${target.type} block` };
    }
    if (patch.operation === 'replace_heading_text' && target.type !== 'heading') {
      return { ok: false, error: `replace_heading_text targets a ${target.type} block` };
    }
  }
  if (patch.operation === 'replace_block') {
    const oldText = articleTextFields([ctx.blocks[patch.targetBlockIndex]!]).join('\n');
    const newText = articleTextFields([patch.replacement]).join('\n');
    if (
      containsUnsafeMarkup(newText) ||
      introducesNewExternalUrl(newText, oldText) ||
      !preservesProtectedNumbers(oldText, newText, ctx.protectedNumbers)
    )
      return {
        ok: false,
        error: 'replacement adds unsafe markup/links or removes protected values',
      };
  }
  if (patch.operation === 'replace_excerpt' || patch.operation === 'replace_seo_description') {
    const text = patch.operation === 'replace_excerpt' ? patch.excerpt : patch.seoDescription;
    if (containsUnsafeMarkup(text) || extractTextLinks(text).length || /https?:\/\//i.test(text))
      return { ok: false, error: 'field repair may not introduce links or citations' };
  }
  // Text safety + protected numbers, applied to whichever text pair changed.
  const textPair = newTextPair(patch, ctx.blocks);
  if (textPair) {
    const [oldText, newText] = textPair;
    if (containsUnsafeMarkup(newText))
      return { ok: false, error: 'patched text contains markup/script content' };
    if (introducesNewExternalUrl(newText, oldText))
      return { ok: false, error: 'patch adds a link/URL the original did not contain' };
    if (!preservesProtectedNumbers(oldText, newText, ctx.protectedNumbers)) {
      return { ok: false, error: 'patch removes a protected financial value from the target text' };
    }
  }
  return { ok: true, patch };
}

function newTextPair(patch: QaRepairPatch, blocks: Block[]): [string, string] | null {
  switch (patch.operation) {
    case 'replace_paragraph_text': {
      const target = blocks[patch.targetBlockIndex];
      return target && target.type === 'paragraph' ? [target.text, patch.text] : null;
    }
    case 'replace_heading_text': {
      const target = blocks[patch.targetBlockIndex];
      return target && target.type === 'heading' ? [target.text, patch.text] : null;
    }
    default:
      return null; // replace_block handled structurally; field ops are article-level
  }
}

// ---------------------------------------------------------------------------
// Claim ↔ content matching (Phase 8)
// ---------------------------------------------------------------------------

/** Individual text units (sentences/fields) claims can live in. */
export function contentTextUnits(blocks: Block[]): string[] {
  return articleTextFields(blocks).filter((text) => text.trim().length > 0);
}

const PRESENCE_THRESHOLD = 0.5;

/** Conservative presence test: a claim counts as removed only when NO text unit still substantially contains it. */
export function claimStillPresent(claim: string, blocks: Block[]): boolean {
  const units = contentTextUnits(blocks);
  const normClaim = normalizeText(claim);
  if (normClaim.length === 0) return false;
  for (const unit of units) {
    if (normalizeText(unit).includes(normClaim)) return true;
    if (tokenSimilarity(claim, unit) >= PRESENCE_THRESHOLD) return true;
  }
  return false;
}

/** Index of the block a claim most likely came from (null = not locatable). */
export function findBlockForClaim(claim: string, blocks: Block[]): number | null {
  let best = -1;
  let bestScore = 0.35; // minimum confidence to act on
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (!b) continue;
    if (b.type === 'example' || b.type === 'calculator' || b.type === 'table') continue;
    const units =
      b.type === 'paragraph'
        ? [b.text]
        : b.type === 'list'
          ? b.items
          : b.type === 'callout'
            ? [b.text]
            : b.type === 'faq'
              ? b.items.map((it: { q: string; a: string }) => `${it.q} ${it.a}`)
              : [];
    for (const unit of units) {
      const score = tokenSimilarity(claim, unit);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
  }
  return best >= 0 ? best : null;
}

function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’']s\b/g, '')
    .replace(/[’'"“”,—–;:!?().]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------------------
// Deterministic repairs (Phase 2 category B)
// ---------------------------------------------------------------------------

/**
 * Whitelist mirrors qa.ts internal-links check: static site paths plus
 * /article/<slug> links whose slug is a real published article.
 */
export function isAllowedInternalLink(
  path: string,
  publishedArticleSlugs: Set<string> = new Set(),
): boolean {
  return allowedInternalPath(path, publishedArticleSlugs);
}

/** Remove invalid internal-link markup while preserving the anchor text. */
export function stripInvalidInternalLinks(
  text: string,
  publishedArticleSlugs: Set<string>,
): string {
  return text.replace(LINK_RE, (full, label: string, target: string) =>
    isAllowedInternalLink(target, publishedArticleSlugs) ? full : label,
  );
}

export function stripInvalidLinksFromBlocks(
  blocks: Block[],
  publishedArticleSlugs: Set<string>,
): { blocks: Block[]; changed: boolean } {
  const out = mapArticleText(blocks, (text) =>
    stripInvalidInternalLinks(text, publishedArticleSlugs),
  );
  return { blocks: out, changed: JSON.stringify(out) !== JSON.stringify(blocks) };
}

/** Re-level headings so there are no jumps and the first heading is h2. */
export function relevelHeadings(blocks: Block[]): { blocks: Block[]; changed: boolean } {
  let changed = false;
  let lastLevel = 1;
  const out = blocks.map((b) => {
    if (b.type !== 'heading') return b;
    let level = b.level;
    if (level > lastLevel + 1) level = (lastLevel + 1) as 2 | 3;
    if (level < 2) level = 2;
    if (level !== b.level) {
      changed = true;
      lastLevel = level;
      return { ...b, level };
    }
    lastLevel = level;
    return b;
  });
  return { blocks: out, changed };
}

/** Recompute example check expectations from inputs (code, not AI invention). */
export function recomputeExampleChecks(blocks: Block[]): { blocks: Block[]; changed: boolean } {
  let changed = false;
  const out = blocks.map((b) => {
    if (b.type !== 'example' || !b.check) return b;
    const computed = computeCheckOutputs(b.check);
    if (!computed) return b;
    const expect: Record<string, number> = { ...b.check.expect };
    for (const [k, v] of Object.entries(computed)) expect[k] = Math.round(v * 100) / 100;
    const next = JSON.stringify(expect) !== JSON.stringify(b.check.expect);
    if (next) changed = true;
    return next ? { ...b, check: { ...b.check, expect } } : b;
  });
  return { blocks: out, changed };
}

/** Placeholder/artifact locators for AI targeting (mirrors qa.ts patterns). */
export const PLACEHOLDER_PATTERNS: [RegExp, string][] = [
  [/lorem ipsum/i, 'lorem ipsum'],
  [/\bTODO\b/, 'TODO'],
  [/\bFIXME\b/, 'FIXME'],
  [/\[insert [^\]]*\]/i, '[insert ...]'],
  [/as an AI/i, '"as an AI"'],
  [/example\.com/i, 'example.com'],
  [/your? (?:topic|subject|keyword) here/i, 'placeholder subject'],
];

export function findBlocksMatching(blocks: Block[], patterns: [RegExp, string][]): number[] {
  const hits: number[] = [];
  const plain = blocksToPlainText(blocks);
  const anyPattern = patterns.some(([re]) => re.test(plain));
  if (!anyPattern) return hits;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (!b) continue;
    const text =
      b.type === 'paragraph' || b.type === 'heading'
        ? b.text
        : b.type === 'list'
          ? b.items.join(' ')
          : b.type === 'callout'
            ? `${b.title ?? ''} ${b.text}`
            : null;
    if (text && patterns.some(([re]) => re.test(text))) hits.push(i);
  }
  return hits;
}
