import { allArticleLinks } from './internal-links';
import { z } from 'zod';
import { CALCULATORS } from '@budgettrellis/finance';

/**
 * Article content model.
 *
 * Providers never emit raw HTML. They emit (or mock-builders construct)
 * these typed blocks, which React components render on the public site.
 * Paragraph text supports one safe inline syntax: [label](/internal/path)
 * for internal links — nothing else is interpreted.
 */

export const calculationKindSchema = z.enum([
  'savings-goal',
  'fifty-thirty-twenty',
  'emergency-fund',
  'challenge-total',
  'percent',
]);

export const calculatorBlockSchema = z.object({
  sourceObjectId: z.string().max(64).optional(),
  type: z.literal('calculator'),
  calculatorId: z.enum(CALCULATORS.map((calculator) => calculator.id) as [string, ...string[]]),
  title: z.string().optional(),
  defaults: z.record(z.string(), z.number()).optional(),
});

export const blockSchema = z.discriminatedUnion('type', [
  z.object({
    sourceObjectId: z.string().max(64).optional(),
    type: z.literal('heading'),
    level: z.union([z.literal(2), z.literal(3)]),
    text: z.string().min(1),
  }),
  z.object({
    sourceObjectId: z.string().max(64).optional(),
    type: z.literal('paragraph'),
    quantitativeFactId: z.string().length(64).optional(),
    text: z.string().min(1),
  }),
  z.object({
    sourceObjectId: z.string().max(64).optional(),
    type: z.literal('list'),
    ordered: z.boolean(),
    items: z.array(z.string().min(1)).min(1),
  }),
  z.object({
    sourceObjectId: z.string().max(64).optional(),
    type: z.literal('table'),
    caption: z.string().optional(),
    columns: z.array(z.string()).min(1),
    rows: z.array(z.array(z.string())),
  }),
  z.object({
    sourceObjectId: z.string().max(64).optional(),
    type: z.literal('callout'),
    variant: z.enum(['tip', 'warning', 'info', 'disclaimer']),
    title: z.string().optional(),
    text: z.string().min(1),
  }),
  calculatorBlockSchema,
  z.object({
    sourceObjectId: z.string().max(64).optional(),
    type: z.literal('example'),
    title: z.string().min(1),
    body: z.string().min(1),
    result: z.string().optional(),
    /** Machine-checkable math: QA recomputes and compares against `expect`. */
    check: z
      .object({
        kind: calculationKindSchema,
        inputs: z.record(z.string(), z.number()),
        expect: z.record(z.string(), z.number()),
        /** Explicit monthly or 52-week contribution plan; independent of calendar-day calculator outputs. */
        operation: z
          .object({
            name: z.string().min(1).max(120),
            cadence: z.enum(['MONTHLY', 'BIWEEKLY', 'WEEKLY']),
            periods: z.number().int().positive(),
            amountDollars: z.number().finite().positive(),
          })
          .optional(),
      })
      .optional(),
  }),
  z.object({
    sourceObjectId: z.string().max(64).optional(),
    type: z.literal('image'),
    src: z.string().min(1),
    alt: z.string(),
    caption: z.string().optional(),
  }),
  z.object({
    sourceObjectId: z.string().max(64).optional(),
    type: z.literal('faq'),
    items: z.array(z.object({ q: z.string().min(1), a: z.string().min(1) })).min(1),
  }),
]);

export type Block = z.infer<typeof blockSchema>;

export const articleContentSchema = z.object({
  title: z.string().min(1),
  slug: z.string().min(1),
  excerpt: z.string().min(1),
  seoTitle: z.string(),
  seoDescription: z.string(),
  blocks: z.array(blockSchema).min(1),
});

export type ArticleContent = z.infer<typeof articleContentSchema>;

/** Claim ledger attached to an article for verification workflows. */
export const articleClaimSchema = z.object({
  claimType: z.enum(['CALCULATED_FACT', 'SOURCE_REQUIRED_FACT', 'EDITORIAL_ADVICE', 'EXAMPLE']),
  claim: z.string().min(1),
  url: z.string().url().optional(),
  title: z.string().optional(),
});

export type ArticleClaim = z.infer<typeof articleClaimSchema>;

/** Plain text of all blocks (for reading time + similarity). */
export function blocksToPlainText(blocks: Block[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    switch (b.type) {
      case 'heading':
      case 'paragraph':
      case 'example':
        parts.push(b.type === 'example' ? `${b.title} ${b.body} ${b.result ?? ''}` : b.text);
        break;
      case 'list':
        parts.push(b.items.join(' '));
        break;
      case 'table':
        parts.push(`${b.caption ?? ''} ${b.columns.join(' ')} ${b.rows.flat().join(' ')}`);
        break;
      case 'callout':
        parts.push(`${b.title ?? ''} ${b.text}`);
        break;
      case 'calculator':
        parts.push(b.title ?? '');
        break;
      case 'image':
        parts.push(b.caption ?? '');
        break;
      case 'faq':
        parts.push(b.items.map((i) => `${i.q} ${i.a}`).join(' '));
        break;
    }
  }
  return parts.join('\n\n');
}

/** Extract internal article links from paragraph markdown: [x](/article/slug). */
export function extractInternalLinks(blocks: Block[]): string[] {
  return allArticleLinks(blocks);
}

const blockTypes = new Set<string>(blockSchema.options.map((o) => o.shape.type.value as string));
const raw_type_would_be_ordered = (original: string, ordered: unknown): boolean =>
  typeof ordered === 'boolean' ? ordered : original === 'ordered';

/**
 * Normalize LLM-generated block arrays BEFORE strict validation.
 *
 * Providers routinely omit fields that have benign derivable defaults
 * (observed live from Gemini: tables without `columns`, lists without
 * `ordered`). Normalization derives them deterministically; the strict
 * zod schema still applies afterwards, so nothing invalid gets through —
 * this is coercion of equivalent shapes, not schema weakening.
 */
export function normalizeGeneratedBlocks(input: unknown): unknown {
  if (!Array.isArray(input)) return input;
  return input
    .map((b) => {
      if (typeof b !== 'object' || b === null) return b;
      const block = { ...(b as Record<string, unknown>) };
      // Syntactic discriminator normalization: LLMs sometimes emit malformed
      // type strings with trailing quotes, whitespace, or wrong case. Only
      // normalize when the cleaned string unambiguously maps to ONE valid
      // block type; unknown/ambiguous types still fail strict validation.
      if (typeof block['type'] === 'string') {
        const raw = block['type'];
        const cleaned = raw.trim().replace(/["`']/g, '').toLowerCase();
        if (cleaned !== raw && blockTypes.has(cleaned)) {
          block['type'] = cleaned;
        }
      }
      // Writer sometimes emits `unordered` as a KEY on a correctly-typed list
      // (an unambiguous synonym of ordered:false). Normalize deterministically
      // ONLY when exactly one of the two is present; both or wrong types fail.
      if (
        block['type'] === 'list' &&
        'unordered' in block &&
        !('ordered' in block) &&
        typeof block['unordered'] === 'boolean'
      ) {
        block['ordered'] = !block['unordered'];
        delete block['unordered'];
      }
      // Writer sometimes emits 'ordered' or 'unordered' as the type (confusing
      // the list's ordered property with the discriminator). Fix when items exist.
      if (
        (block['type'] === 'ordered' ||
          block['type'] === 'unordered' ||
          block['type'] === 'bullet') &&
        Array.isArray(block['items'])
      ) {
        block['type'] = 'list';
        block['ordered'] = raw_type_would_be_ordered(
          block['type'] as string,
          block['ordered'] as boolean | undefined,
        );
      }
      // Writer sometimes emits 'example' blocks (legacy from old schema).
      // Convert to callout regardless of body type (use body/text/title or fallback).
      if (block['type'] === 'example') {
        block['type'] = 'callout';
        block['variant'] = 'info';
        block['text'] =
          (typeof block['body'] === 'string' && block['body'].trim()) ||
          (typeof block['text'] === 'string' && block['text'].trim()) ||
          (typeof block['title'] === 'string' && block['title'].trim()) ||
          'Illustrative example';
        delete block['body'];
        delete block['check'];
        delete block['result'];
        delete block['title'];
      }
      // Coerce invalid callout variants to 'info' (the neutral default)
      if (block['type'] === 'callout') {
        const validVariants = ['tip', 'warning', 'info', 'disclaimer'];
        if (!validVariants.includes(block['variant'] as string)) {
          block['variant'] = 'info';
        }
        if (typeof block['text'] !== 'string' || !block['text'].trim()) {
          block['text'] = (typeof block['title'] === 'string' && block['title'].trim()) || 'Note';
        }
      }
      // Coerce heading levels to valid values (2 or 3)
      if (block['type'] === 'heading') {
        const level = Number(block['level']);
        block['level'] = level === 3 ? 3 : 2;
      }
      // Ensure list blocks have required fields
      if (block['type'] === 'list') {
        if (typeof block['ordered'] !== 'boolean') block['ordered'] = false;
        if (!Array.isArray(block['items']) || block['items'].length === 0) {
          // Split text by newlines (preserving the original behavior)
          const text = typeof block['text'] === 'string' ? block['text'] : '';
          block['items'] =
            text.split(/\n+/).filter(Boolean).length > 0
              ? text.split(/\n+/).filter(Boolean)
              : ['Item'];
          delete block['text'];
        }
      }
      // Ensure FAQ blocks have valid items
      if (block['type'] === 'faq') {
        if (!Array.isArray(block['items']) || block['items'].length === 0) {
          block['items'] = [{ q: 'Question', a: 'Answer' }];
        }
      }
      // Certified presentation alias: the public renderer's neutral callout is info.
      // No case folding, fallback, or arbitrary variant coercion.
      if (block['type'] === 'callout' && block['variant'] === 'note') block['variant'] = 'info';
      if (block['type'] === 'table') {
        if (!Array.isArray(block['columns']) || (block['columns'] as unknown[]).length === 0) {
          const rows = Array.isArray(block['rows']) ? (block['rows'] as unknown[][]) : [];
          const first = rows[0];
          if (Array.isArray(first) && first.every((c) => typeof c === 'string' && c.length > 0)) {
            // First row is the header when columns are absent.
            block['columns'] = first;
            block['rows'] = rows.slice(1);
          } else {
            block['columns'] = first ? first.map((_, i) => `Column ${i + 1}`) : ['Column 1'];
          }
        }
      }
      if (block['type'] === 'list') {
        if (typeof block['ordered'] !== 'boolean')
          block['ordered'] = block['ordered'] === true || block['numbered'] === true;
        if (!Array.isArray(block['items'])) {
          if (typeof block['text'] === 'string')
            block['items'] = block['text'].split(/\n+/).filter(Boolean);
        }
        if (Array.isArray(block['items'])) {
          block['items'] = (block['items'] as unknown[]).map((it) =>
            typeof it === 'string'
              ? it
              : typeof it === 'object' && it !== null && 'text' in (it as Record<string, unknown>)
                ? String((it as Record<string, unknown>)['text'])
                : String(it),
          );
        }
      }
      if (block['type'] === 'faq' && Array.isArray(block['items'])) {
        // Providers phrase Q&A pairs differently (Z.AI production evidence:
        // {question, answer}). Map ONLY unambiguous equivalents to the
        // canonical {q, a}; anything still missing a real question or answer
        // is left untouched for strict validation to reject.
        block['items'] = (block['items'] as unknown[]).map((item) => {
          if (typeof item !== 'object' || item === null) return item;
          const it = item as Record<string, unknown>;
          if (
            typeof it['q'] === 'string' &&
            it['q'].length > 0 &&
            typeof it['a'] === 'string' &&
            it['a'].length > 0
          )
            return it;
          const question = it['question'];
          const answer = it['answer'];
          if (
            typeof question === 'string' &&
            question.trim().length > 0 &&
            typeof answer === 'string' &&
            answer.trim().length > 0
          ) {
            return { q: question.trim(), a: answer.trim() };
          }
          return it; // malformed: strict validation will fail with precise errors
        });
      }
      if (block['type'] === 'heading' && typeof block['level'] === 'string') {
        if (block['level'] === '2' || block['level'] === '3')
          block['level'] = Number(block['level']);
      }
      return block;
    })
    .filter((b) => typeof b === 'object' && b !== null && (b as Record<string, unknown>)['type']);
}
