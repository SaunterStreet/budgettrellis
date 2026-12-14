/**
 * Adaptive presentation grammar selection for article artifacts.
 *
 * The grammar depends on ARTIFACT FAMILY + PAYLOAD SHAPE + INFORMATION COUNT
 * + RELATIONSHIPS BETWEEN ITEMS — never family alone. A two-step action list
 * is a flow, not a shrunken checklist; a category list is a card grid, not
 * checkbox rows. Artifact semantics are untouched: only the presentation
 * changes, and every displayed character remains source copy or template
 * copy that is true of the payload itself.
 */
import type { VisualArtifact } from './model';

export type ArtifactGrammarId =
  /** ACTION_CHECKLIST, exactly 2 ordered steps. */
  | 'TWO_STEP_FLOW'
  /** ACTION_CHECKLIST, 3–5 ordered steps. */
  | 'NUMBERED_STEPS'
  /** ACTION_CHECKLIST, 6–8 steps — compact rows. */
  | 'CHECKLIST_ROWS'
  /** CHECKLIST family, 2–4 labelled category groups. */
  | 'CATEGORY_CARDS'
  /** Generic labelled items without a stronger shape. */
  | 'IDEAS_LIST';

export interface CategoryChip {
  name: string;
  examples?: string;
}

export interface PresentationGrammar {
  id: ArtifactGrammarId;
  /** Source-parsed category chips, only when the source states them explicitly. */
  chips?: CategoryChip[];
  /** Items the grammar displays (already bounded per grammar). */
  items: { label: string; detail: string }[];
}

const NUMBER_WORDS: Record<number, string> = { 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five' };

/** Timing vocabulary that makes an ordered presentation a genuine sequence
 * (day/week cadence, explicit ordering words) rather than decoration. */
export const TIMING_SIGNAL =
  /\b(?:day \d|week \d|first|second|third|then|next|after that|before you|on (?:day|payday|deposit day)|each (?:day|week|month)|every (?:day|week|month)|day one|week one)\b/i;

/**
 * Parse "fixed bills (rent, insurance), variable essentials (…), and
 * everything else" into chips — but ONLY when the item's own label says it is
 * a container ("three buckets", "four groups") AND the stated count matches
 * the parsed parts. Any mismatch returns null: chips are never guessed.
 */
export function parseCategoryChips(item: { label: string; detail: string }): CategoryChip[] | null {
  if (!/(bucket|group|categor|pile|column|lane|bucket)/i.test(item.label)) return null;
  const countWord = item.label.match(/\b(two|three|four|five)\b/i)?.[1]?.toLowerCase();
  const stated = countWord
    ? ({ two: 2, three: 3, four: 4, five: 5 } as Record<string, number>)[countWord]
    : undefined;
  // Split on commas that are not inside parentheses (parentheses hold examples).
  const parts: string[] = [];
  let depth = 0,
    current = '';
  const colon = item.detail.indexOf(':');
  const chipBody =
    colon >= 0 && colon < 40 && !/[,()]/.test(item.detail.slice(0, colon))
      ? item.detail.slice(colon + 1).trim()
      : item.detail;
  for (const ch of chipBody) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else current += ch;
  }
  parts.push(current);
  const cleaned = parts.map((p) => p.trim()).filter((p) => p.length > 0);
  if (cleaned.length < 2 || cleaned.length > 4) return null;
  if (stated !== undefined && stated !== cleaned.length) return null;
  const chips: CategoryChip[] = [];
  for (const part of cleaned) {
    const match = part.match(/^(.{2,30}?)\s*\(([^()]{2,70})\)$/);
    if (match) {
      chips.push({ name: match[1]!.trim(), examples: match[2]!.trim() });
      continue;
    }
    const bare = part
      .replace(/^(?:and|or)\s+/i, '')
      .replace(/[.;,]$/, '')
      .trim();
    if (bare.length < 3 || bare.length > 34) return null;
    chips.push({ name: bare });
  }
  return chips;
}

/** Split "Recurring annual expenses (subscriptions, taxes)" card bodies. */
export function parseGroupBody(detail: string): { name: string; examples?: string } | null {
  const match = detail.match(/^(.{4,60}?)\s*\(([^()]{4,110})\)$/);
  if (!match) return null;
  return { name: match[1]!.trim(), examples: match[2]!.trim() };
}

/**
 * Feed-size hook derived from the article's own title: the pre-colon segment
 * when it is short enough to set large. Falls back to template copy that is
 * true of the payload, never to invented editorial claims.
 */
export function articleHook(title: string): string | null {
  const segment = title.split(/[:?]/)[0]!.trim().replace(/[.]$/, '');
  // Keep both operands of a comparison/decision promise in the hook.
  if (/\b(?:or|versus|vs)\b/i.test(segment) && segment.length <= 60) return segment;
  if (segment.length >= 4 && segment.length <= 24 && !/^\d+$/.test(segment))
    return segment.charAt(0).toUpperCase() + segment.slice(1);
  // Long or colon-free titles: derive the hook from the segment's closing
  // noun phrase ("... Put in a Sinking Fund?" -> "Sinking Fund"). Generic
  // template copy ("Do these first") is a fallback of last resort because a
  // shared headline across articles reads as a semantic duplicate.
  const tail = titleTailHook(title);
  if (tail) return tail;
  return null;
}

const HOOK_STOP =
  /^(?:a|an|the|of|in|on|for|to|and|or|but|your|you|my|when|while|before|after|should|would|could|do|does|did|without|with|from|that|which|who|whom|whose)$/i;
const HOOK_LEAD =
  /^(?:how\s+much\s+(?:should|do)\s+(?:you|we|i)\s+|how\s+(?:to|much|many)\s+|what\s+(?:(?:should|do)\s+(?:you|we|i)\s+(?:do\s+)?(?:with\s+)?|(?:is|are|should|do)\s+)|why\s+(?:do|does|should)\s+|when\s+(?:should|do)\s+(?:you|we)\s+|do\s+(?:you|we)\s+)/i;

/** Source-derived fallback hooks for titles without a short lead segment.
 * Head-first ("Plan Your Bills"), then closing noun phrase ("Sinking Fund").
 * Generic template copy is the last resort: a shared headline across articles
 * reads as a live semantic duplicate even when the useful values differ. */
export function titleTailHook(title: string): string | null {
  const segment = (title.split(/[:?]/)[0] ?? title).trim();
  const stripped = segment.replace(HOOK_LEAD, '').trim();
  if (stripped.length >= 4 && stripped.length <= 24)
    return stripped.charAt(0).toUpperCase() + stripped.slice(1);
  const words = stripped
    .split(/\s+/)
    .map((w) => w.replace(/[^\w$%'’-]/g, ''))
    .filter(Boolean);
  const head = (() => {
    const four = words.slice(0, 4);
    while (four.length && HOOK_STOP.test(four[four.length - 1]!)) four.pop();
    return four.length >= 2 ? four.join(' ') : null;
  })();
  // A closing noun phrase ("Sinking Fund", "Window Shopping") is the better
  // hook; reject verb/adverb tails ("Become Emergencies", "Every Time") and
  // fall back to the opening words ("15 Expenses", "Plan Your Bills").
  const TAIL_BAD =
    /^(?:become|becomes|became|want|wanted|came|got|made|make|more|enough|time|times|every|when|while|where|talk|talking|wrong|first|next|last|new|old|them|you|it|here|there|now|then|again|away|back|home|done|over|up|down|out|need|needs|needed|(?:didn|don|doesn|can|couldn|wouldn|shouldn|won)['’]t)$/i;
  const tailWords = words.filter((w) => !HOOK_STOP.test(w)).slice(-2);
  const tail =
    tailWords.length === 2 && tailWords.every((w) => !TAIL_BAD.test(w))
      ? tailWords.join(' ')
      : null;
  // A hook cut from a NEGATED phrase inverts the topic's meaning
  // ("...Without Doing Math" -> "Doing Math"). Reject those tails outright.
  const negated =
    tail !== null &&
    new RegExp(
      String.raw`(?:without|no|not|never)\s+` +
        tail
          .split(' ')
          .map((w) => w.replace(/\W/g, ''))
          .join(String.raw`\s+`) +
        '$',
      'i',
    ).test(segment);
  const candidates = [negated ? null : tail, head];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const hook = candidate.trim();
    if (hook.length < 4 || hook.length > 24) continue;
    // Keep the source's own word casing; only capitalize the first letter.
    return hook.charAt(0).toUpperCase() + hook.slice(1);
  }
  return null;
}

export function presentationGrammar(artifact: VisualArtifact): PresentationGrammar {
  const items = (artifact.payload.items ?? artifact.payload.checklist?.items ?? []).slice(
    0,
    artifact.payload.utilityRole === 'CATEGORY_SET' ? 12 : 8,
  );
  if (artifact.kind === 'ACTION_CHECKLIST' && items.length === 2) {
    // The second step frequently enumerates the buckets it creates; expose
    // them as chips when — and only when — the source states them explicitly.
    const chips = parseCategoryChips(items[1]!) ?? parseCategoryChips(items[0]!) ?? undefined;
    return { id: 'TWO_STEP_FLOW', items, chips };
  }
  if (artifact.kind === 'ACTION_CHECKLIST' && items.length >= 3 && items.length <= 5)
    return { id: 'NUMBERED_STEPS', items };
  if (artifact.kind === 'ACTION_CHECKLIST') return { id: 'CHECKLIST_ROWS', items };
  if (artifact.payload.utilityRole === 'CATEGORY_SET') return { id: 'CATEGORY_CARDS', items };
  if (artifact.kind === 'CHECKLIST' && items.length >= 2 && items.length <= 4) {
    // Card grammar fits when every group has a short label and a bounded body.
    const fits = items.every(
      (item) =>
        item.label.length > 0 &&
        item.label.length <= 20 &&
        item.detail.length > 0 &&
        item.detail.length <= 120,
    );
    if (fits) return { id: 'CATEGORY_CARDS', items };
  }
  return { id: 'IDEAS_LIST', items: items.slice(0, 4) };
}

/** Count-true template headline for category-card grammars. Kept under
 * 20 characters so the hook always sets on a single measured line. */
export function categoryHeadline(count: number): string | null {
  const word = NUMBER_WORDS[count];
  return word ? `${word} expense groups` : null;
}

/* ---------------------------------------------------------------------------
 * WORKSHEET topologies: materially different certified compositions for the
 * same field payload. Selection is deterministic from the artifact's own id
 * and (optionally) the recently used topologies — least-recently-used wins
 * among the structurally compatible set. Quality beats diversity: a topology
 * only ever becomes compatible when the actual fields fit it.
 * ------------------------------------------------------------------------- */
export type WorksheetTopology = 'FORM' | 'CARD_GRID' | 'LEDGER_SPLIT' | 'SPLIT' | 'FILL_IN_CARD';

export const WORKSHEET_TOPOLOGIES: readonly WorksheetTopology[] = [
  'FORM',
  'CARD_GRID',
  'LEDGER_SPLIT',
  'SPLIT',
  'FILL_IN_CARD',
];

/** Layout id fragment for a topology ('worksheet-form-object' etc.). */
export const worksheetLayoutId = (topology: WorksheetTopology): string =>
  `worksheet-${topology.toLowerCase().replace(/_/g, '-')}`;

export function parseWorksheetLayoutId(layout: string): WorksheetTopology | null {
  const m = layout.match(/^worksheet-(form|card-grid|ledger-split|split|fill-in-card)(?:-|$)/);
  return m ? (m[1]!.replace(/-/g, '_').toUpperCase() as WorksheetTopology) : null;
}

const hashOf = (s: string): number =>
  [...s].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 7);

/** Deterministic topology for one worksheet artifact. `recent` (most recent
 * first, bounded) only breaks ties toward variety: every candidate is already
 * structurally compatible, so quality never yields to diversity. */
export function worksheetTopology(
  fields: readonly { label: string }[],
  artifactId: string,
  recent: readonly WorksheetTopology[] = [],
): WorksheetTopology {
  const compatible: WorksheetTopology[] = ['FORM'];
  if (fields.length >= 4 && fields.length <= 6 && fields.every((f) => f.label.length <= 22))
    compatible.push('CARD_GRID');
  if (fields.length >= 3 && fields.length <= 6 && fields.every((f) => f.label.length <= 26))
    compatible.push('LEDGER_SPLIT');
  if (fields.length >= 3 && fields.length <= 6 && fields.every((f) => f.label.length <= 18))
    compatible.push('SPLIT');
  if (fields.length >= 3 && fields.length <= 5) compatible.push('FILL_IN_CARD');
  const hash = hashOf(artifactId);
  const ordinal: Record<WorksheetTopology, number> = {
    FORM: 0,
    CARD_GRID: 1,
    LEDGER_SPLIT: 2,
    SPLIT: 3,
    FILL_IN_CARD: 4,
  };
  let best: WorksheetTopology = compatible[0]!;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const candidate of compatible) {
    // Recently used topologies are PENALIZED (least-recently-used wins among
    // the compatible set); the hash rotates the default preference.
    const recency = recent.indexOf(candidate);
    const score =
      (recency === -1 ? 0 : recency + 1) * 100 + ((hash + ordinal[candidate] * 97) % 100);
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

/* ---------------------------------------------------------------------------
 * Semantic headline lines. A display headline that must wrap chooses its own
 * break so meaning survives: never end a line on a connective/determiner,
 * never strand a lone short word (the noun completing the meaning) on the
 * last line, and prefer breaking BEFORE a coordination ("Repair It / or
 * Replace It") so neither side of an A-or-B is severed.
 * ------------------------------------------------------------------------- */
const FUNCTION_WORD =
  /^(?:and|or|nor|but|that|which|who|whom|whose|to|of|for|with|without|your|the|a|an|in|on|at|by|from|into|onto|per|as|is|are|was|be)$/i;

export function semanticHeadlineLines(title: string, charsPerLine: number): string {
  const words = title.split(/\s+/).filter(Boolean);
  if (words.length < 2 || title.length <= charsPerLine) return title;
  const fits = (parts: string[]) => parts.join(' ').length <= charsPerLine;
  let best: { lines: string[]; score: number } | null = null;
  for (let cut = 1; cut < words.length; cut++) {
    const left = words.slice(0, cut);
    const right = words.slice(cut);
    if (!fits(left) || !fits(right)) continue;
    // A line must never END on a function word ("Repair It or / …").
    if (FUNCTION_WORD.test(left[left.length - 1]!)) continue;
    // A lone very short word on either line is a severed meaning fragment
    // ("… Replace / It"): reject cuts that strand one.
    if (right.length === 1 && right[0]!.length <= 4) continue;
    if (left.length === 1 && left[0]!.length <= 4) continue;
    // Prefer breaking just before a coordination so both sides stay whole.
    const beforeCoordination = /^(?:or|and|nor|but|versus|vs\.?)$/i.test(right[0]!) ? -25 : 0;
    // Prefer balanced lines (smaller length difference).
    const score =
      Math.abs(left.join(' ').length - right.join(' ').length) + beforeCoordination + cut * 0.01;
    if (!best || score < best.score) best = { lines: [left.join(' '), right.join(' ')], score };
  }
  return best ? best.lines.join('\n') : title;
}

/**
 * Canvas balance: intentional whitespace passes, accidental dead canvas does
 * not. Measured from the design plan's own node boxes (the DOM probe's
 * content bands exclude headline panels, so it cannot see this). We compute
 * the occupied vertical span, the merged content bands, and the largest dead
 * gap between them \u2014 including the gap between the last content band and the
 * CTA footer. Calibrated against the released artifact renders: the sparse
 * two-row checklist control fails (span 44%, footer gap 32%); equation,
 * split-compare, flow, steps and card grammars all pass without maximizing
 * coverage \u2014 a quiet but distributed canvas is still intentional whitespace.
 */
export interface PlanCanvasNode {
  id: string;
  box: { x: number; y: number; w: number; h: number };
}

export const CANVAS_BALANCE_LIMITS = { minSpan: 0.55, maxDeadGap: 0.3 } as const;

export function canvasBalance(nodes: readonly PlanCanvasNode[]): {
  passed: boolean;
  span: number;
  deadGap: number;
  detail: string;
} {
  const footer = nodes.find((n) => n.id === 'cta');
  const intervals = nodes
    .filter((n) => n.box.h > 0 && !['brand', 'url', 'cta'].includes(n.id))
    .map((n) => [n.box.y, n.box.y + n.box.h] as const)
    .sort((a, b) => a[0] - b[0]);
  if (!intervals.length)
    return { passed: false, span: 0, deadGap: 1, detail: 'no content nodes on the canvas' };
  const merged: [number, number][] = [];
  for (const [start, end] of intervals) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1] + 0.01) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  const span = merged[merged.length - 1]![1] - merged[0]![0];
  let deadGap = 0;
  for (let i = 1; i < merged.length; i++)
    deadGap = Math.max(deadGap, merged[i]![0] - merged[i - 1]![1]);
  if (footer) deadGap = Math.max(deadGap, footer.box.y - merged[merged.length - 1]![1]);
  else deadGap = Math.max(deadGap, 1 - merged[merged.length - 1]![1]);
  const pct = (n: number) => Math.round(n * 100);
  const passed =
    span >= CANVAS_BALANCE_LIMITS.minSpan && deadGap <= CANVAS_BALANCE_LIMITS.maxDeadGap;
  return {
    passed,
    span,
    deadGap,
    detail: passed
      ? `content span ${pct(span)}% of canvas, largest dead gap ${pct(deadGap)}%`
      : `content span ${pct(span)}% (min ${pct(CANVAS_BALANCE_LIMITS.minSpan)}%) with a ${pct(deadGap)}% dead gap (max ${pct(CANVAS_BALANCE_LIMITS.maxDeadGap)}%) \u2014 the canvas reads as an unfinished document`,
  };
}
