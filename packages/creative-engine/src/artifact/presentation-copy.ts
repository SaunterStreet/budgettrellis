/**
 * Deterministic presentation compression for article artifacts.
 *
 * Canonical source copy stays authoritative and untouched: the artifact
 * payload, provenance, identity and equivalence never see this layer. Given
 * a source sentence it derives a PRIMARY (verb + object, or category name)
 * and a SECONDARY (timing, qualifiers, remainder) using ONLY source words.
 * Splits happen at structurally safe boundaries — sentence ends, top-level
 * colons, clause commas, subordinate-clause edges, trailing detail
 * prepositions — never inside parentheticals, never mid coordination, never
 * at an arbitrary word count. When no safe boundary exists it returns null
 * and the renderer falls back to the full source sentence.
 */
import { parseGroupBody } from './grammar';

export interface CompressedItem {
  /** The complete canonical statement (authoritative, provenance-bound). */
  sourceText: string;
  /** Short action/category label: a verbatim fragment of the source. */
  primary: string;
  /** Supporting detail: timing, qualifiers, remainder — source words only. */
  secondary: string;
}

/** Subordinators: the subordinate clause becomes secondary, order preserved. */
const SUBORDINATORS = /\s+(before|after|when|until|so that|because)\s+/i;
/**
 * Prepositions that may START a trailing detail phrase. Deliberately narrow:
 * genitive "of" and purpose "for" complete the object noun phrase and must
 * never be severed from it ("Save an emergency fund OF three months").
 */
const DETAIL_PREPOSITIONS = new Set(['to', 'into', 'onto', 'from', 'with', 'for']);
/** Timing/context openers: a short label like "On deposit day". */
export const TIMING_LABEL = /^(on|at|before|after|during|while|when|each|every|in)\b[^:]{2,38}$/i;
/** A primary label must end on a content word, never on a connective,
 * determiner, preposition or negator — those strand a severed meaning. */
const TRAILING_STOP = new Set([
  'and',
  'or',
  'nor',
  'but',
  'yet',
  'so',
  'then',
  'than',
  'as',
  'the',
  'a',
  'an',
  'your',
  'their',
  'its',
  'his',
  'her',
  'our',
  'my',
  'to',
  'of',
  'with',
  'without',
  'for',
  'from',
  'into',
  'onto',
  'in',
  'on',
  'at',
  'by',
  'per',
  'using',
  'that',
  'which',
  'who',
  'if',
  'when',
  'while',
  'not',
  'never',
  'no',
  'every',
  'each',
  'any',
  'some',
  'all',
  'both',
]);

/** Words whose disappearance would materially change meaning. */
const QUALIFIERS = [
  'only',
  'must',
  'never',
  'always',
  'each',
  'every',
  'at least',
  'at most',
  'if',
  'unless',
  'before',
  'after',
  'when',
  'until',
  'immediately',
  'separate',
  'mental',
  'written',
  'required',
  'optional',
];

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);
const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9$%.()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const numericTokens = (text: string) =>
  normalize(text)
    .split(' ')
    .filter((w) => /\d/.test(w));
const wordOf = (token: string) => token.replace(/[^a-z]/gi, '').toLowerCase();
const endsOnStopWord = (text: string) => {
  const last = words(text).at(-1);
  return last != null && TRAILING_STOP.has(wordOf(last));
};

/** Depth of parentheses at `at` (negative would be unmatched ')'). */
const parenDepthAt = (text: string, at: number): number => {
  let depth = 0;
  for (let i = 0; i < at; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') depth--;
  }
  return depth;
};

const ABBREVIATION = /\b(?:e\.g|i\.e|etc|vs|Mr|Mrs|Ms|Dr|Jr|Sr|St|approx|no)$/i;

/** Split into sentence units at top level (never inside parentheticals). A
 * terminal period at the very end of the text does not create a unit. */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === '(') {
      // skip the parenthetical wholesale — it cannot contain a boundary
      let depth = 1,
        j = i + 1;
      while (j < text.length && depth > 0) {
        if (text[j] === '(') depth++;
        else if (text[j] === ')') depth--;
        j++;
      }
      i = j - 1;
      continue;
    }
    if (i === text.length - 1 || !/[.!?]/.test(ch)) continue;
    const after = /^(\s+)(["“([]*)([A-Z])/.exec(text.slice(i + 1));
    if (!after) continue;
    const head = text.slice(start, i + 1);
    const lastWord = /(\S+)[.!?]$/.exec(head)?.[1];
    if (lastWord && (lastWord.length <= 1 || ABBREVIATION.test(lastWord))) continue;
    out.push(head.trim());
    start = i + 1 + after[1]!.length;
  }
  const tail = text.slice(start).trim();
  if (tail) out.push(tail);
  return out.length ? out : [text.trim()];
}

/** First top-level (paren depth 0) match of `re` in `text`. */
function topLevelMatch(text: string, re: RegExp): RegExpExecArray | null {
  re.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    if (parenDepthAt(text, match.index) === 0) return match;
    re.lastIndex = match.index + 1;
  }
  return null;
}

interface SplitCandidate {
  primary: string;
  /** Secondary parts in source order; joined with ' — ' for display. */
  secondaryParts: string[];
}

/** A subordinate tail is a timing modifier only when it is short and does not
 * coordinate a second clause ("…before your next payday AND WHICH fall after"
 * severs a which-clause, it is not a modifier). */
function subordinateTails(main: string): SplitCandidate | null {
  const match = topLevelMatch(main, SUBORDINATORS);
  if (!match) return null;
  const head = main.slice(0, match.index).trim();
  const tail = main.slice(match.index + match[0].length).trim();
  const headWords = words(head);
  if (headWords.length < 3 || headWords.length > 9) return null;
  const tailWords = words(tail);
  if (!tailWords.length || tailWords.length > 10) return null;
  if (/\b(?:and|or|but)\s+(?:which|you|it|they|then)\b/i.test(tail)) return null;
  if (endsOnStopWord(head)) return null;
  if (wordOf(headWords.at(-1)!) === 'not') return null;
  return { primary: head, secondaryParts: [match[1] + ' ' + tail] };
}

/** Preposition cut: only a trailing detail phrase (recipient/instrument/
 * manner), never a genitive, and never leaving a stranded determiner. */
function prepositionCut(main: string): SplitCandidate | null {
  const mainWords = words(main);
  for (let i = 3; i < mainWords.length - 2; i++) {
    if (!DETAIL_PREPOSITIONS.has(wordOf(mainWords[i]!))) continue;
    const head = mainWords.slice(0, i).join(' ');
    const tail = mainWords.slice(i).join(' ');
    if (endsOnStopWord(head)) return null;
    if (words(tail).length < 3) continue;
    if (i > 8) break;
    return { primary: head, secondaryParts: [tail] };
  }
  return null;
}

/**
 * Faithful, self-validating decomposition of one verb-led source statement.
 * Returns null whenever any fidelity rule cannot be satisfied — the caller
 * then renders the full source sentence instead.
 */
export function decomposeAction(source: string, labelPrefix?: string): CompressedItem | null {
  const sourceText = source.replace(/\s+/g, ' ').trim();
  if (sourceText.length < 12) return null;

  let body = sourceText;
  let timingPart: string | null = null;
  // The extraction's label/detail boundary is not a semantic boundary. Only a
  // timing/context label ("On deposit day:") is meaningfully separable; any
  // other label is just the leading words of the same sentence, which the
  // sentence-aware split below handles on its own terms.
  const label = labelPrefix?.trim() ?? '';
  if (label && TIMING_LABEL.test(label) && words(label).length <= 4) {
    timingPart = label.replace(/:$/, '').trim();
    body = body
      .slice(label.length)
      .replace(/^[\s:]+/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const sentences = splitSentences(body);
  let candidate: SplitCandidate | null = null;

  // Preferred boundary: a complete first sentence. Sentence ends are the one
  // boundary that can never sever a syntactic unit.
  const first = sentences[0]!;
  const firstWords = words(first.replace(/[.!?]+$/, ''));
  if (
    sentences.length > 1 &&
    firstWords.length >= 2 &&
    firstWords.length <= 7 &&
    !endsOnStopWord(first)
  ) {
    const rest = sentences.slice(1).join(' ');
    if (rest) candidate = { primary: first, secondaryParts: [rest] };
  }

  // Single sentence (or unusable first sentence): structural boundaries only.
  // Any later sentences always join the secondary — a boundary inside the
  // first sentence may never silently drop the rest of the source.
  if (!candidate) {
    const main = sentences[0]!;
    const trailing = sentences.length > 1 ? [sentences.slice(1).join(' ')] : [];
    const colon = topLevelMatch(main, /:/);
    if (colon) {
      const head = main.slice(0, colon.index).trim();
      const tail = main.slice(colon.index + 1).trim();
      const headWords = words(head);
      if (headWords.length >= 2 && headWords.length <= 6 && !endsOnStopWord(head) && tail)
        candidate = { primary: head, secondaryParts: [tail, ...trailing].filter(Boolean) };
    }
    if (!candidate) {
      // ", then …" is the one comma that reliably begins a new clause; a bare
      // comma may sit inside the object noun phrase and is never a boundary.
      const comma = topLevelMatch(main, /,\s(?=then\s+)/i);
      if (comma) {
        const head = main.slice(0, comma.index).trim();
        const tail = main.slice(comma.index + comma[0].length).trim();
        const headWords = words(head);
        if (headWords.length >= 2 && headWords.length <= 8 && !endsOnStopWord(head) && tail)
          candidate = { primary: head, secondaryParts: [tail, ...trailing].filter(Boolean) };
      }
    }
    if (!candidate) {
      const structural = subordinateTails(main) ?? prepositionCut(main);
      if (structural)
        candidate = {
          primary: structural.primary,
          secondaryParts: [...structural.secondaryParts, ...trailing].filter(Boolean),
        };
    }
  }

  if (!candidate) return null;

  const primary = candidate.primary
    .replace(/\s+/g, ' ')
    .replace(/[,:;]+$/, '')
    .replace(/[.]$/, '')
    .trim();
  const secondaryParts = [
    ...(timingPart ? [timingPart] : []),
    ...candidate.secondaryParts.filter((part) => part.replace(/[^a-z0-9]/gi, '')),
  ];
  const secondary = secondaryParts.join(' — ').replace(/\s+/g, ' ').trim();
  const item: CompressedItem = {
    sourceText,
    primary: primary.charAt(0).toUpperCase() + primary.slice(1),
    secondary,
  };
  return faithful(item) ? item : null;
}

/** Decompose a category list entry: index badge, semantic name, examples. */
export function decomposeCategoryItem(
  label: string,
  detail: string,
): {
  index: string | null;
  name: string;
  examples: string | null;
} | null {
  const indexMatch = /^group\s+([a-z0-9]{1,3})$/i.exec(label.trim());
  const index = indexMatch ? indexMatch[1]!.toUpperCase() : null;
  const body = parseGroupBody(detail.replace(/[.\s]+$/, ''));
  const name = (body?.name ?? detail).replace(/\\/g, '').trim();
  if (!name || name.length > 44) return null;
  return {
    index,
    name,
    examples: body?.examples ? body.examples.replace(/,\s*/g, ' · ') : null,
  };
}

/**
 * Presentation-fidelity contract. A compressed item is faithful when the
 * primary is a verbatim source fragment, no numeric token, meaning-bearing
 * qualifier, parenthetical or quotation mark vanished, and both tiers fit
 * their feed-copy budgets. This is the same check decomposeAction applies to
 * itself; exported for regression use.
 */
export function presentationFidelity(item: CompressedItem): string[] {
  const issues: string[] = [];
  const haystack = normalize(`${item.primary} ${item.secondary}`);
  const source = normalize(item.sourceText);
  if (!source.startsWith(normalize(item.primary)) && !source.includes(normalize(item.primary)))
    issues.push('PRIMARY_NOT_SOURCE_FRAGMENT');
  const primaryWords = words(normalize(item.primary));
  if (primaryWords.length < 2 || primaryWords.length > 7) issues.push('PRIMARY_WORD_BUDGET');
  if (words(normalize(item.secondary)).length > 18) issues.push('SECONDARY_WORD_BUDGET');
  for (const token of numericTokens(item.sourceText))
    if (!haystack.includes(token)) issues.push(`LOST_NUMERIC:${token}`);
  for (const qualifier of QUALIFIERS) {
    if (source.includes(qualifier) && !haystack.includes(qualifier))
      issues.push(`LOST_QUALIFIER:${qualifier}`);
  }
  // Parentheticals and quotations are structural units: every one that exists
  // in the source must survive, balanced, somewhere in the display copy.
  const parens = (text: string) => (text.match(/[()]/g) ?? []).length;
  if (parens(item.sourceText) !== parens(`${item.primary} ${item.secondary}`))
    issues.push('PARENTHETICAL_LOST');
  const quotes = (text: string) => (text.match(/["“”]/g) ?? []).length;
  if (quotes(item.sourceText) !== quotes(`${item.primary} ${item.secondary}`))
    issues.push('QUOTATION_LOST');
  if (endsOnStopWord(item.primary)) issues.push('PRIMARY_ENDS_ON_CONNECTIVE');
  return issues;
}

const faithful = (item: CompressedItem) => presentationFidelity(item).length === 0;

/** Comparable siblings share one typography contract. A failed semantic or
 * layout bound in any sibling makes the whole set render intact. */
export function decomposeActionSet(
  items: readonly { label: string; detail: string; sourceText?: string }[],
  fits: (item: CompressedItem) => boolean = () => true,
): (CompressedItem | null)[] {
  const parts = items.map((item) =>
    decomposeAction(
      item.sourceText ?? `${item.label} ${item.detail}`.replace(/\s+/g, ' ').trim(),
      item.label,
    ),
  );
  return parts.every((part) => part !== null && fits(part)) ? parts : items.map(() => null);
}
