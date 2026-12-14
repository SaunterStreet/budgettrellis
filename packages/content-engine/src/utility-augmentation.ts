/**
 * Bounded utility augmentation — the recovery path for the rare upstream miss.
 *
 * A Pinterest-oriented plan that reaches UTILITY_INSUFFICIENT gets exactly ONE
 * augmentation pass: deterministic structural extraction first (no provider
 * call); only if that fails, ONE AI proposal call whose output is worthless
 * unless code can reconstruct every value from referenced source blocks. The
 * model is an extractor/proposer; provenance authority stays with source
 * reconstruction. Weak evidence (generic advice, tips, summaries, invented
 * numbers) is never promoted.
 */
import { type Block } from './blocks';
import type { ContentIntent, CreativeReadiness } from './utility-readiness';
import { creativeReadiness, utilityOfObject } from './utility-readiness';
import type { TextGenerationProvider } from '@budgettrellis/ai';
import { z } from 'zod';

export type AugmentationKind = 'NONE' | 'DETERMINISTIC' | 'AI_ASSISTED';

export interface AugmentedObject {
  name: string;
  block: Block;
  /** Exact source evidence for operator review and AI-proposal verification. */
  sourceExcerpt: string;
}

export interface AugmentationResult {
  kind: AugmentationKind;
  objects: AugmentedObject[];
  reason: string;
}

/* ------------------------------------------------------------------ */
/* Deterministic extraction from ARTICLE BLOCKS (evidence tier B/C).   */
/* ------------------------------------------------------------------ */

const PERIOD_ROW = /^(?:day|week)\s+(\d+)\s*[:.]\s*(.+)$/i;

/** Deterministic candidates from article blocks. Each returns a canonical
 * object ONLY on strong structural evidence; anything ambiguous is skipped. */
function deterministicObjects(blocks: readonly Block[]): AugmentedObject[] {
  const out: AugmentedObject[] = [];
  // 1. Prose day/week plans: >= 3 blocks or list items led by "Day N:".
  const periodTexts: { text: string; excerpt: string }[] = [];
  for (const b of blocks) {
    if (b.type === 'list' && Array.isArray(b.items))
      for (const item of b.items) {
        const m = PERIOD_ROW.exec(String(item).trim());
        if (m)
          periodTexts.push({
            text: String(item).trim(),
            excerpt: `list item: ${String(item).trim()}`,
          });
      }
    if (b.type === 'paragraph' && typeof b.text === 'string') {
      const m = PERIOD_ROW.exec(b.text.trim());
      if (m) periodTexts.push({ text: b.text.trim(), excerpt: `paragraph: ${b.text.trim()}` });
    }
    if (b.type === 'heading' && typeof b.text === 'string') {
      const m = PERIOD_ROW.exec(b.text.trim());
      if (m) periodTexts.push({ text: b.text.trim(), excerpt: `heading: ${b.text.trim()}` });
    }
  }
  const parsedPeriods = periodTexts
    .map((p) => ({ ...p, m: PERIOD_ROW.exec(p.text)! }))
    .filter((p) => p.m);
  if (parsedPeriods.length >= 3) {
    const periods = parsedPeriods.map((p) => Number(p.m![1]));
    const unique = new Set(periods);
    if (unique.size === parsedPeriods.length) {
      const entries = parsedPeriods
        .sort((a, b) => Number(a.m![1]) - Number(b.m![1]))
        .map((p) => p.m![0]!.trim());
      out.push({
        name: 'Day-by-day plan (augmented)',
        block: { type: 'list', ordered: true, items: entries },
        sourceExcerpt: parsedPeriods
          .map((p) => p.excerpt.slice(0, 60))
          .join(' | ')
          .slice(0, 400),
      });
    }
  }
  // 2. Explicit worksheet field instructions: "Record/X, Y and Z" tables already
  // in the article are bound; prose templates "table with columns for a, b, c".
  for (const b of blocks) {
    const text = b.type === 'paragraph' || b.type === 'callout' ? String(b.text ?? '') : '';
    const m = /(?:table|worksheet)\s+template\s+with\s+columns\s+for\s+([^.]{6,120})/i.exec(text);
    if (!m) continue;
    const columns = m[1]!
      .split(/,\s*(?:and\s+)?|\s+and\s+/i)
      .map((c) => c.trim().replace(/\.$/, ''))
      .filter((c) => c.length >= 2 && c.length <= 28);
    if (columns.length >= 2 && columns.length <= 5 && new Set(columns).size === columns.length)
      out.push({
        name: 'Tracking table (augmented)',
        block: {
          type: 'table',
          columns: ['Field', ...columns.map((c) => c.charAt(0).toUpperCase() + c.slice(1))],
          rows: columns.map((c) => [c.charAt(0).toUpperCase() + c.slice(1), '']),
        },
        sourceExcerpt: text.slice(0, 300),
      });
  }
  // 3. Ordered prose routines: >= 3 verb-led list items that never became plan
  // objects (legacy articles whose plans predate catalog v2 semantics).
  for (const b of blocks) {
    if (b.type !== 'list' || b.ordered !== true || !Array.isArray(b.items)) continue;
    const items = (b.items as unknown[]).map(String);
    const verbLed = items.filter((x) =>
      /^(?:open|list|mark|pay|schedule|move|transfer|write|check|set|save|review|track|build|subtract|assign|choose|confirm|calculate|start|create)\b/i.test(
        x.trim(),
      ),
    );
    if (items.length >= 3 && items.length <= 8 && verbLed.length === items.length)
      out.push({
        name: 'Recommended steps (augmented)',
        block: { type: 'list', ordered: true, items },
        sourceExcerpt: items.slice(0, 3).join(' | ').slice(0, 300),
      });
  }
  return out.slice(0, 2);
}

/* ------------------------------------------------------------------ */
/* AI-assisted proposal — one call, verified by source reconstruction. */
/* ------------------------------------------------------------------ */

const proposalSchema = z
  .object({
    utilityFamily: z.enum([
      'TRACKER',
      'WORKSHEET',
      'ACTION_CHECKLIST',
      'REFERENCE',
      'CALCULATION',
      'DECISION',
      'COMPARISON',
    ]),
    name: z.string().min(1).max(80),
    /** Verbatim source substrings the utility is built from. */
    sourceQuotes: z.array(z.string().min(8).max(400)).min(1).max(8),
    /** The proposed block, constrained to structures code can rebuild. */
    block: z.discriminatedUnion('type', [
      z.object({
        type: z.literal('list'),
        ordered: z.literal(true),
        items: z.array(z.string().min(4).max(360)).min(2).max(8),
      }),
      z.object({
        type: z.literal('table'),
        columns: z.array(z.string().min(2).max(30)).min(2).max(6),
        rows: z.array(z.array(z.string()).length(2)).min(2).max(6),
      }),
    ]),
  })
  .strict();

/** Every item/value in the proposed block must be reconstructable from the
 * article's own text. The model proposed; the source decides. */
function reconstructFromSource(
  proposal: z.infer<typeof proposalSchema>,
  blocks: readonly Block[],
): AugmentedObject | null {
  const corpus = JSON.stringify(blocks).replace(/\\n/g, ' ').replace(/\s+/g, ' ') ?? '';
  const normalize = (s: string) =>
    s
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase()
      .replace(/[.,;:]+$/, '');
  const corpusNorm = normalize(corpus);
  const quotable = proposal.sourceQuotes.filter((q) => corpusNorm.includes(normalize(q)));
  if (quotable.length === 0) return null;
  if (proposal.block.type === 'table') {
    const fields = proposal.block.rows
      .map((row) => row[0]!.trim())
      .filter((label) => label.length >= 2 && label.length <= 30);
    const seen = new Set(fields.map((f) => f.toLowerCase()));
    if (fields.length < 2 || seen.size !== fields.length) return null;
    // Field labels must appear in the source corpus.
    if (!fields.every((f) => corpusNorm.includes(normalize(f)))) return null;
    return {
      name: proposal.name,
      block: {
        type: 'table',
        columns: ['Field', ...proposal.block.columns.slice(1)],
        rows: fields.map((f) => [f, '']),
      },
      sourceExcerpt: quotable.join(' | ').slice(0, 400),
    };
  }
  const items = proposal.block.items.map((x) => x.replace(/\s+/g, ' ').trim());
  // Each item must be reconstructable: the item itself, or its >=4-word
  // fragments, verbatim in source. No invented wording survives.
  const verified = items.filter(
    (item) =>
      corpusNorm.includes(normalize(item)) ||
      item
        .split(/(?<=[.!?])\s+/)
        .every(
          (sentence) => sentence.split(' ').length < 4 || corpusNorm.includes(normalize(sentence)),
        ),
  );
  if (verified.length !== items.length || items.length < 2) return null;
  const block: Block =
    proposal.utilityFamily === 'TRACKER'
      ? { type: 'list', ordered: true, items }
      : { type: 'list', ordered: true, items };
  return { name: proposal.name, block, sourceExcerpt: quotable.join(' | ').slice(0, 400) };
}

export interface AugmentInput {
  plan: unknown;
  intent: ContentIntent;
  readiness: CreativeReadiness;
  articleBlocks: readonly Block[];
  /** Routed provider for the single AI attempt; omit in tests/shadow. */
  provider?: TextGenerationProvider;
}

/** Exactly one bounded augmentation pass for a UTILITY_INSUFFICIENT plan. */
export async function augmentUtility(input: AugmentInput): Promise<AugmentationResult> {
  if (input.intent !== 'PINTEREST_ORIENTED')
    return { kind: 'NONE', objects: [], reason: 'Editorial intent: no augmentation.' };
  if (input.readiness.state !== 'UTILITY_INSUFFICIENT')
    return {
      kind: 'NONE',
      objects: [],
      reason: `Readiness ${input.readiness.state}: no augmentation needed.`,
    };

  // Pass 1 — deterministic structural extraction. No provider call.
  const deterministic = deterministicObjects(input.articleBlocks);
  const meaningful = deterministic.filter((o) => utilityOfObject({ id: 'probe', block: o.block }));
  if (meaningful.length > 0)
    return {
      kind: 'DETERMINISTIC',
      objects: meaningful,
      reason: `Recovered ${meaningful.length} utility object(s) from article structure.`,
    };

  // Pass 2 — ONE AI proposal, verified by source reconstruction.
  if (input.provider) {
    try {
      const result = await input.provider.generateStructured<unknown>({
        task: 'CONTENT_QA',
        promptVersion: 'utility-augmentation@1',
        temperature: 0.1,
        maxOutputTokens: 1400,
        schemaHint: {},
        system:
          'You extract an EXISTING useful reader structure from article text. Copy source wording verbatim; never invent steps, fields, categories or numbers. Respond with ONE JSON object only: either {"utilityFamily":"TRACKER|WORKSHEET|ACTION_CHECKLIST|REFERENCE|DECISION|COMPARISON","name":string,"sourceQuotes":[string],"block":{"type":"list","ordered":true,"items":[string]} or {"type":"table","columns":[string],"rows":[[string,string]]}} — or {"none":true} when no strong structure exists.',
        prompt: `Article blocks: ${JSON.stringify(input.articleBlocks).slice(0, 12000)}\nExisting plan utilities: ${JSON.stringify(input.readiness.canonicalUtilities)}\nPropose ONE utility (TRACKER for day/week plans, WORKSHEET for fill-in fields, ACTION_CHECKLIST for explicit steps, REFERENCE for explicit categories) with sourceQuotes that appear VERBATIM in the blocks.`,
      });
      if (
        result.data &&
        typeof result.data === 'object' &&
        (result.data as { none?: unknown }).none === true
      )
        return {
          kind: 'NONE',
          objects: [],
          reason: 'AI found no strong utility structure in the source; augmentation declined.',
        };
      const proposal = proposalSchema.safeParse(result.data);
      if (proposal.success) {
        const reconstructed = reconstructFromSource(proposal.data, input.articleBlocks);
        if (reconstructed && utilityOfObject({ id: 'probe', block: reconstructed.block }))
          return {
            kind: 'AI_ASSISTED',
            objects: [reconstructed],
            reason: 'AI-proposed and source-verified utility recovered.',
          };
        return {
          kind: 'NONE',
          objects: [],
          reason: 'AI proposal could not be proven from source; augmentation rejected.',
        };
      }
      return {
        kind: 'NONE',
        objects: [],
        reason: 'AI proposal failed schema; augmentation rejected.',
      };
    } catch {
      return { kind: 'NONE', objects: [], reason: 'AI augmentation call failed; no retry.' };
    }
  }
  return {
    kind: 'NONE',
    objects: [],
    reason: 'No deterministic structure found and no provider available.',
  };
}

/** Readiness after merging augmented objects (pre-seal, new articles only). */
export function readinessWithAugmentation(
  plan: unknown,
  augmented: readonly AugmentedObject[],
  intent: ContentIntent,
): CreativeReadiness {
  const base = plan as { objects?: unknown[] } | null;
  const merged = {
    ...(base ?? {}),
    objects: [
      ...((base?.objects as { id: string; block: Block }[] | undefined) ?? []),
      ...augmented.map((o, i) => ({
        id: `augmented-${i}-${o.name.replace(/\W+/g, '-').toLowerCase().slice(0, 24)}`,
        block: o.block,
      })),
    ],
  };
  return creativeReadiness(merged, intent);
}

/** Augmentation observability without leaking schema internals. */
export function augmentationSummary(result: AugmentationResult): {
  kind: AugmentationKind;
  objects: number;
  reason: string;
  bindings: string[];
} {
  return {
    kind: result.kind,
    objects: result.objects.length,
    reason: result.reason.slice(0, 200),
    bindings: result.objects.map((o) => o.sourceExcerpt.slice(0, 120)),
  };
}
