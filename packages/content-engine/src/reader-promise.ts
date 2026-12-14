/** Reader purpose is an input contract, not a guess made from renderability.
 * Derivation uses the entire retained topic input. Its evidence and hash travel
 * into the brief and seal. Unknown/conflicting purpose fails closed. */
import { z } from 'zod';
import { planHash, ContentPlanError } from './plan-contract';
import type { Block } from './blocks';
import type { ContentPlan } from './content-plan';
import { packageArticleIssues } from './content-package';
import { decisionMapSourceIssues, type DecisionMap } from './decision-map';

export const READER_PROMISE_VERSION = 'reader-promise@1' as const;
export const promiseKindSchema = z.enum([
  'COUNTED_LIST',
  'CHECKLIST',
  'DECISION_RULE',
  'COMPARISON',
  'CATEGORY_SET',
  'WORKSHEET',
  'TRACKER',
  'CALCULATION',
  'SCHEDULE',
  'CHALLENGE',
  'STEP_PROCESS',
  'REFERENCE',
  'ARTIFACT_OPTIONAL',
  'AMBIGUOUS',
]);
export type ReaderPromiseKind = z.infer<typeof promiseKindSchema>;
export const topicPromiseInputSchema = z
  .object({
    title: z.string().min(1).max(500),
    primaryKeyword: z.string().max(500).default(''),
    secondaryKeywords: z.array(z.string().max(500)).max(30).default([]),
    notes: z.string().max(16000).default(''),
    searchIntent: z.string().max(1000).default(''),
    pinterestIntent: z.string().max(1000).default(''),
    briefIntent: z.string().max(1000).default(''),
  })
  .strict();
export type TopicPromiseInput = z.input<typeof topicPromiseInputSchema>;
const evidenceSchema = z
  .object({
    field: z.string(),
    quote: z.string(),
    start: z.number().int().nonnegative(),
    end: z.number().int().nonnegative(),
    kind: promiseKindSchema,
    weight: z.number(),
  })
  .strict();
export const readerPromiseSchema = z
  .object({
    version: z.enum([
      READER_PROMISE_VERSION,
      'reader-promise@2',
      'reader-promise@3',
      'reader-promise@4',
      'reader-promise@5',
      'reader-promise@6',
      'reader-promise@7',
    ]),
    id: z.string().length(64),
    inputHash: z.string().length(64),
    origin: z.enum(['TOPIC', 'LEGACY_SEALED_CONTEXT', 'TOPIC_CENTRAL_ROLE', 'TOPIC_PACKAGE']),
    topicSnapshot: topicPromiseInputSchema,
    kind: promiseKindSchema,
    subject: z.string(),
    cardinality: z.number().int().positive().max(128).nullable(),
    memberUnit: z.string().nullable(),
    periodRequirement: z
      .object({
        unit: z.enum(['DAY', 'WEEK', 'MONTH']),
        count: z.number().int().positive().max(128),
      })
      .nullable(),
    minimumOutcomes: z.number().int().min(0).max(16),
    requiredNamedMembers: z.array(z.string()).max(128),
    requiredOutcomeSubjects: z.array(z.array(z.string()).min(1).max(8)).max(8),
    standalone: z.boolean(),
    provenance: z.literal('CERTIFIED_SOURCE_ONLY'),
    evidence: z.array(evidenceSchema),
    reasons: z.array(z.string()),
  })
  .strict();
export type ReaderPromise = z.infer<typeof readerPromiseSchema>;
export function isDesignedReaderPromise(p?: ReaderPromise): p is ReaderPromise & {
  version:
    | 'reader-promise@3'
    | 'reader-promise@4'
    | 'reader-promise@5'
    | 'reader-promise@6'
    | 'reader-promise@7';
} {
  return [
    'reader-promise@3',
    'reader-promise@4',
    'reader-promise@5',
    'reader-promise@6',
    'reader-promise@7',
  ].includes(p?.version ?? '');
}
export const utilityPlanSchema = z
  .object({
    promiseId: z.string().length(64),
    sourceSections: z.array(z.number().int().nonnegative()).max(20),
    missingReasons: z.array(z.string().max(400)).max(8).optional(),
  })
  .strict();
export type ReaderUtilityPlan = z.infer<typeof utilityPlanSchema>;
const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
};
const numeral = (s: string) => NUMBER_WORDS[s.toLowerCase()] ?? Number(s);
const NUMBER = `(?:\\d+|${Object.keys(NUMBER_WORDS).join('|')})`;
export function hasLeadingStructuralCount(text: string): boolean {
  return new RegExp(`^${NUMBER}\\b`, 'i').test(text.trim());
}
const COUNT = new RegExp(
  `\\b(${NUMBER})[ -]+((?:[a-z-]+\\s+){0,3})(items?|things?|checks?|questions?|categories|expenses|costs?|fees|groups?|buckets?|steps?|ways|swaps|tips|members|documents|supplies|fields?|columns?|calculations?|branches|outcomes)\\b`,
  'gi',
);
/** Ontology of utility roles, applied to every input field with source evidence.
 * Counts are attached to member nouns, never durations, money or date tokens. */
const SIGNALS: [ReaderPromiseKind, RegExp, number][] = [
  ['CHECKLIST', /\b(?:checklist|checks|things to check)\b/gi, 4],
  [
    'DECISION_RULE',
    /\b(?:decision(?:[ -]rule|[ -]branches)?|filter|rule|choose|choices|binary|three[ -]way|multi[ -]way)\b/gi,
    4,
  ],
  ['COMPARISON', /\b(?:comparison|compare|compared|versus|vs)\b/gi, 4],
  ['CATEGORY_SET', /\b(?:category set|categor(?:y|ies)|groups|buckets|taxonomy)\b/gi, 4],
  ['WORKSHEET', /\b(?:worksheet|fill[ -]in|fillable|form)\b/gi, 4],
  ['TRACKER', /\b(?:tracker|tracking|log|record over time)\b/gi, 4],
  [
    'CALCULATION',
    /\b(?:calculation|calculate|work out|how much|what share|find the (?:monthly|weekly|biweekly) amount)\b/gi,
    4,
  ],
  ['SCHEDULE', /\b(?:schedule|calendar|appointments|timing sequence)\b/gi, 4],
  ['CHALLENGE', /\bchallenge\b/gi, 4],
  [
    'STEP_PROCESS',
    /\b(?:step[ -]by[ -]step|step process|process|routine|sequence|priority (?:plan|order|ladder)|planning system)\b/gi,
    4,
  ],
  [
    'REFERENCE',
    /\b(?:reference (?:list|set)|unnumbered (?:list|reference)|list of|list|reference)\b/gi,
    2,
  ],
];
const fieldsOf = (t: z.infer<typeof topicPromiseInputSchema>) =>
  [
    ['title', t.title, 3],
    ['primaryKeyword', t.primaryKeyword, 2],
    ...t.secondaryKeywords.map((v, i) => [`secondaryKeywords.${i}`, v, 0.5]),
    ['notes', t.notes, 3],
    ['searchIntent', t.searchIntent, 1],
    ['pinterestIntent', t.pinterestIntent, 0.5],
    ['briefIntent', t.briefIntent, 2],
  ] as [string, string, number][];
function mentionRole(field: string, text: string, index: number, length: number): number {
  const before = text.slice(0, index),
    boundary = Math.max(
      before.lastIndexOf('.'),
      before.lastIndexOf('!'),
      before.lastIndexOf('?'),
      before.lastIndexOf(';'),
      before.lastIndexOf('\n'),
    );
  const clause = text.slice(boundary + 1, index + length).trim();
  if (/^(?:avoid|do not|don't|never|not\b)/i.test(clause)) return 0;
  if (field !== 'notes') return 1;
  if (
    /\b(?:central|primary|promised|core|main|required|must|build[^.!?]*around|preserve[^.!?]*as)\b/i.test(
      clause,
    )
  )
    return 1.5;
  return /\b(?:include|optional|examples?|presentation|suitable|strong candidate|fallback)\b/i.test(
    clause,
  )
    ? 0.5
    : 1;
}
export function deriveReaderPromise(
  input: TopicPromiseInput,
  origin: ReaderPromise['origin'] = 'TOPIC',
  version: ReaderPromise['version'] = READER_PROMISE_VERSION,
): ReaderPromise {
  const topicSnapshot = topicPromiseInputSchema.parse(input),
    evidence: ReaderPromise['evidence'] = [],
    reasons: string[] = [];
  const fields = fieldsOf(topicSnapshot),
    scores = new Map<ReaderPromiseKind, number>(),
    counts: number[] = [],
    memberUnits: string[] = [],
    branchCounts: number[] = [];
  const designedVersion = [
    'reader-promise@3',
    'reader-promise@4',
    'reader-promise@5',
    'reader-promise@6',
    'reader-promise@7',
  ].includes(version);
  const optionalIntent =
    version !== 'reader-promise@1'
      ? topicSnapshot.pinterestIntent.replace(/_/g, ' ')
      : topicSnapshot.pinterestIntent;
  const countSource = ['reader-promise@6', 'reader-promise@7'].includes(version)
    ? COUNT.source
        .replace(
          '[a-z-]+',
          '(?!(?:for|of|to|before|after|in|on|at|with|about|from|vs|versus)\\b)[a-z-]+',
        )
        .replace('{0,3}', '{0,8}')
    : COUNT.source;
  const countPattern =
    version !== 'reader-promise@1'
      ? new RegExp(
          countSource.replace(
            'members|documents',
            [
              'reader-promise@4',
              'reader-promise@5',
              'reader-promise@6',
              'reader-promise@7',
            ].includes(version)
              ? ['reader-promise@5', 'reader-promise@6', 'reader-promise@7'].includes(version)
                ? 'members|alternatives?|terms?|labels?|records?|receipts?|documents'
                : 'members|alternatives?|terms?|labels?|documents'
              : 'members|terms?|labels?|documents',
          ),
          'gi',
        )
      : COUNT;
  const optional =
    /\b(?:artifact[ -]optional|editorial(?: essay)?|narrative only|no artifact promise|no utility)\b/i.test(
      optionalIntent,
    );
  for (const [field, text, weight] of fields) {
    // Verbs inside explicitly supplied canonical members are source copy,
    // not another promised operation. Opt-in origin keeps historical seals
    // byte-for-byte rebuildable under their original interpretation.
    const centralDeclarations =
      ['TOPIC_CENTRAL_ROLE', 'TOPIC_PACKAGE'].includes(origin) && field === 'notes'
        ? [
            ...text.matchAll(
              origin === 'TOPIC_PACKAGE'
                ? /\b(?:central utility is|notes define(?: the)? central utility:)\s*[^.!?\n:]*\b(?:list|reference|checklist|worksheet|tracker|routine|schedule|challenge|decision map|comparison|card|form|fields)\b[^.!?\n:]*/gi
                : /\b(?:central utility is|notes define(?: the)? central utility:)\s*[^.!?\n:]*\b(?:list|reference|checklist|worksheet|tracker|routine|schedule|challenge|decision map|comparison)\b[^.!?\n:]*/gi,
            ),
          ].map((match) => ({ start: match.index!, end: match.index! + match[0].length }))
        : [];
    if (origin === 'TOPIC_PACKAGE' && field === 'notes') {
      const form = /\bblank\b[^.!?\n:]{0,100}\b(?:card|form)\b[^.!?\n:]{0,80}\bfields\b/i.exec(
        text,
      );
      if (
        form &&
        centralDeclarations.some((span) => form.index >= span.start && form.index < span.end)
      )
        evidence.push({
          field,
          quote: form[0],
          start: form.index,
          end: form.index + form[0].length,
          kind: 'WORKSHEET',
          weight: weight * 4,
        });
    }
    for (const [kind, pattern, strength] of SIGNALS) {
      pattern.lastIndex = 0;
      for (const match of text.matchAll(pattern)) {
        if (
          centralDeclarations.length &&
          !centralDeclarations.some((span) => match.index! >= span.start && match.index! < span.end)
        )
          continue;
        // In an explicit A-vs-B comparison, format names inside either
        // option are the compared subjects, not a second promised operation.
        // Only title/keyword option spans are refined; conflicting Notes
        // operations and historical promise versions retain their rules.
        if (
          ['reader-promise@4', 'reader-promise@5', 'reader-promise@6', 'reader-promise@7'].includes(
            version,
          ) &&
          kind === 'TRACKER' &&
          ['title', 'primaryKeyword'].includes(field)
        ) {
          const options = text.split(/[?:]/, 1)[0]!;
          if (/\s(?:vs\.?|versus)\s/i.test(options) && match.index! < options.length) continue;
        }
        // A format named in the prepositional subject of a reference guide
        // is what its terms describe, not a second reader operation. Preserve
        // explicit Notes conflicts and all earlier sealed derivations.
        if (version === 'reader-promise@7' && kind === 'TRACKER' && field === 'title') {
          const head = /\breference(?:\s+(?:guide|list|set))?\s+(?:to|for|of|about)\s+/i.exec(text);
          if (head && match.index! >= head.index + head[0].length) continue;
        }
        const prefix = text.slice(Math.max(0, match.index! - 45), match.index!).toLowerCase();
        // An explicitly secondary/negated format does not redefine the promise.
        if (
          /\b(?:optional|peripheral|not|rather than|instead of|never|no)\s+(?:a\s+|an\s+|generic\s+|only\s+|a fill-in\s+)?$/.test(
            prefix,
          )
        )
          continue;
        const roleWeight = mentionRole(field, text, match.index!, match[0].length);
        if (!roleWeight) continue;
        const n = weight * strength * roleWeight;
        evidence.push({
          field,
          quote: match[0],
          start: match.index!,
          end: match.index! + match[0].length,
          kind,
          weight: n,
        });
      }
    }
    countPattern.lastIndex = 0;
    for (const rawMatch of text.matchAll(countPattern)) {
      // An explicit number-unit compound (14-Item) owns the count before
      // later moving-day context. Keep established modifier-noun parsing
      // for phrases such as seven household record terms.
      const direct =
        ['reader-promise@6', 'reader-promise@7'].includes(version) && rawMatch[0].includes('-')
          ? new RegExp(countPattern.source.replace(/\{0,(?:3|8)\}/, '{0}'), 'i').exec(rawMatch[0])
          : null;
      const match =
        direct?.index === 0 && /^\w+-/.test(direct[0])
          ? Object.assign(direct, { index: rawMatch.index })
          : rawMatch;
      // A currency quantity cannot become a member count. Historical seals
      // retain their original derivation; the nearest member noun owns @6 counts.
      if (
        ['reader-promise@6', 'reader-promise@7'].includes(version) &&
        /[$€£]\s*$/.test(text.slice(0, match.index))
      )
        continue;
      const durationModifier =
        version === 'reader-promise@7'
          ? /^(?:hour|minute|day|week|month|year|dollar|percent)s?\b/i
          : /\b(?:hour|minute|day|week|month|year|dollar|percent)s?\b/i;
      if (durationModifier.test(match[2]!.trim())) continue;
      const roleWeight = mentionRole(field, text, match.index!, match[0].length);
      if (roleWeight < 1) continue;
      const n = numeral(match[1]!);
      if (!Number.isInteger(n) || n < 1 || n > 128) continue;
      if (/branches|outcomes/i.test(match[3]!)) {
        branchCounts.push(n);
        continue;
      }
      if (
        !field.startsWith('secondaryKeywords') &&
        field !== 'searchIntent' &&
        field !== 'pinterestIntent'
      ) {
        counts.push(n);
        memberUnits.push(match[3]!.toLowerCase());
      }
      const kind: ReaderPromiseKind = /categor|groups?|buckets?/i.test(match[3]!)
        ? 'CATEGORY_SET'
        : /checks|questions/i.test(match[3]!)
          ? 'CHECKLIST'
          : /steps/i.test(match[3]!)
            ? 'STEP_PROCESS'
            : version !== 'reader-promise@1' && /terms?|labels?/i.test(match[3]!)
              ? 'REFERENCE'
              : 'COUNTED_LIST';
      const strength = weight * 5;
      evidence.push({
        field,
        quote: match[0],
        start: match.index!,
        end: match.index! + match[0].length,
        kind,
        weight: strength,
      });
    }
  }
  // Corroboration across independent Topic fields matters; repeated mentions
  // in a single Notes block cannot swamp the original subject/intent.
  const fieldRoles = new Map<string, { kind: ReaderPromiseKind; score: number }>();
  for (const e of evidence) {
    const key = `${e.field}:${e.kind}`,
      prior = fieldRoles.get(key);
    if (!prior || e.weight > prior.score) fieldRoles.set(key, { kind: e.kind, score: e.weight });
  }
  for (const role of fieldRoles.values())
    scores.set(role.kind, (scores.get(role.kind) ?? 0) + role.score);
  // A specific task refines a generic list/reference or a surface alternative.
  const specific = [...scores.entries()]
    .filter(
      ([k]) =>
        k !== 'COUNTED_LIST' &&
        (k !== 'REFERENCE' ||
          (['reader-promise@6', 'reader-promise@7'].includes(version) &&
            memberUnits.some((u) => /^(?:terms?|labels?)$/.test(u)))),
    )
    .sort((a, b) => b[1] - a[1]);
  let kind: ReaderPromiseKind = 'AMBIGUOUS';
  if (optional) kind = 'ARTIFACT_OPTIONAL';
  else if (specific.length) {
    const [first, score] = specific[0]!;
    const second = specific[1];
    const decisionIsTask =
      first === 'DECISION_RULE' &&
      evidence.some(
        (e) => e.kind === first && /rule|filter|decision|binary/.test(e.quote.toLowerCase()),
      );
    const compatibleRefinement =
      second &&
      ((first === 'CHALLENGE' && ['TRACKER', 'SCHEDULE', 'STEP_PROCESS'].includes(second[0])) ||
        (first === 'CHECKLIST' && second[0] === 'STEP_PROCESS') ||
        (first === 'STEP_PROCESS' && second[0] === 'CHECKLIST'));
    const conflict =
      second &&
      second[1] === score &&
      !(decisionIsTask && second[0] === 'COMPARISON') &&
      !compatibleRefinement;
    kind = conflict ? 'AMBIGUOUS' : first;
    if (conflict) reasons.push(`Conflicting explicit utility roles: ${first} / ${second[0]}.`);
  } else if (scores.has('COUNTED_LIST')) kind = 'COUNTED_LIST';
  else if ((scores.get('REFERENCE') ?? 0) >= 6) kind = 'REFERENCE';
  if (new Set(counts).size > 1) {
    kind = 'AMBIGUOUS';
    reasons.push('Conflicting required member cardinalities.');
  }
  if (
    /\b(?:either|not (?:yet )?chosen|has not chosen|not specified)\b/i.test(topicSnapshot.notes) &&
    specific.length >= 2
  ) {
    kind = 'AMBIGUOUS';
    reasons.push('Topic leaves the central utility unresolved.');
  }
  if (kind === 'AMBIGUOUS' && !reasons.length)
    reasons.push(
      'The complete topic input does not specify a defensible central reader utility. Clarify the topic or Notes.',
    );
  const requiredNamedMembers: string[] = [];
  const named = topicSnapshot.notes.match(
    /\b(?:exact (?:fields|members) required|required (?:members|fields)|(?:distinct |required )?outcomes|named alternatives)\s*:\s*([^.!?\n]+)/i,
  );
  if (named)
    requiredNamedMembers.push(
      ...named[1]!
        .split(
          designedVersion ? /\s*[|/;]\s*|,\s*(?:and\s+)?/ : /\s*\|\s*|\s*\/\s*|,\s*(?:and\s+)?/,
        )
        .map((s) => s.trim())
        .filter(Boolean),
    );
  if (origin === 'TOPIC_PACKAGE') {
    const exact = exactTopicMembers(topicSnapshot.notes);
    if (exact.length && !requiredNamedMembers.length) requiredNamedMembers.push(...exact);
    if (
      exact.length &&
      ['WORKSHEET', 'COUNTED_LIST', 'CATEGORY_SET', 'CHECKLIST', 'STEP_PROCESS'].includes(kind)
    ) {
      if (counts.length && counts.some((count) => count !== exact.length)) {
        kind = 'AMBIGUOUS';
        reasons.push('Explicit source members conflict with the promised count.');
      } else counts.push(exact.length);
    }
  }
  // Notes may state exact outcomes as the final node of an explicit decision
  // flow. Preserve those labels without inventing branches or interpreting
  // slash-separated presentation alternatives such as "card/flow".
  if (kind === 'DECISION_RULE' && !requiredNamedMembers.length) {
    const flowOutcomes =
      /(?:→|->)\s*([\p{L}][\p{L} -]{0,24}(?:\s*\/\s*[\p{L}][\p{L} -]{0,24}){1,7})(?=[.;!\n]|$)/u.exec(
        topicSnapshot.notes,
      );
    if (flowOutcomes)
      requiredNamedMembers.push(...flowOutcomes[1]!.split('/').map((s) => s.trim()));
  }
  const cardinality = ['ARTIFACT_OPTIONAL', 'AMBIGUOUS'].includes(kind)
    ? null
    : (counts[0] ?? null);
  const memberUnit = cardinality === null ? null : (memberUnits[0] ?? null);
  const duration = ['SCHEDULE', 'TRACKER', 'CHALLENGE'].includes(kind)
    ? new RegExp(`\\b(${NUMBER})[ -]+(days?|weeks?|months?)\\b`, 'i').exec(topicSnapshot.title)
    : null;
  const periodRequirement =
    duration && numeral(duration[1]!) > 0 && numeral(duration[1]!) <= 128
      ? {
          unit: duration[2]!.toUpperCase().replace(/S$/, '') as 'DAY' | 'WEEK' | 'MONTH',
          count: numeral(duration[1]!),
        }
      : null;
  if (kind === 'CATEGORY_SET' && cardinality !== null && !requiredNamedMembers.length) {
    const namedTitle = topicSnapshot.title.split(':').slice(1).join(':').trim();
    const members = namedTitle.split(/,\s*(?:and\s+)?|\s+and\s+/i).map((s) => s.trim());
    if (
      members.length === cardinality &&
      members.every((s) => /^[\p{L}][\p{L}\s'-]{1,40}$/u.test(s))
    )
      requiredNamedMembers.push(...members);
  }
  const alternativeTitle = topicSnapshot.title.split(/[?:]/, 1)[0]!;
  const alternatives = ['DECISION_RULE', 'COMPARISON'].includes(kind)
    ? alternativeTitle.split(
        designedVersion
          ? /,\s*(?:(?:or|and)\s+)?|\s+(?:or|vs\.?|versus)\s+/i
          : /\s+(?:or|vs\.?|versus)\s+/i,
      )
    : [];
  const alternativeStop = new Set(
    'build pay down first it should would can use this that which choose pick keep make do'.split(
      ' ',
    ),
  );
  const choiceSubjects = alternatives.map((side) =>
    subjectWords(side).filter(
      (word) => (designedVersion && ['keep', 'use'].includes(word)) || !alternativeStop.has(word),
    ),
  );
  const requiredOutcomeSubjects =
    choiceSubjects.length >= 2 &&
    choiceSubjects.length <= 8 &&
    choiceSubjects.every((words) => words.length > 0 && words.length <= 8)
      ? choiceSubjects
      : [];
  const minimumOutcomes =
    kind === 'COMPARISON'
      ? 2
      : kind === 'DECISION_RULE'
        ? Math.max(
            branchCounts[0] ?? 0,
            /\bthree[ -]way\b/i.test(fields.map((f) => f[1]).join(' ')) ? 3 : 0,
            requiredNamedMembers.length,
            designedVersion ? requiredOutcomeSubjects.length : 0,
            /\b(?:decision|binary|choose|choice|filter)\b/i.test(fields.map((f) => f[1]).join(' '))
              ? 2
              : 1,
          )
        : 0;
  const core = {
    version,
    inputHash: planHash(topicSnapshot),
    origin,
    topicSnapshot,
    kind,
    subject: topicSnapshot.primaryKeyword || topicSnapshot.title,
    cardinality,
    memberUnit,
    periodRequirement,
    minimumOutcomes,
    requiredNamedMembers,
    requiredOutcomeSubjects,
    standalone: !['ARTIFACT_OPTIONAL', 'AMBIGUOUS'].includes(kind),
    provenance: 'CERTIFIED_SOURCE_ONLY' as const,
    evidence,
    reasons,
  };
  return { ...core, id: planHash(core) };
}
/** New package authoring understands explicit enum intent and counted reference units. Historical @1 derivation remains unchanged. */
export function derivePackageReaderPromise(input: TopicPromiseInput) {
  return deriveReaderPromise(input, 'TOPIC', 'reader-promise@7');
}
/** Fresh production inputs distinguish canonical copy from task declarations. */
export function derivePracticalReaderPromise(input: TopicPromiseInput) {
  return deriveReaderPromise(input, 'TOPIC_PACKAGE', 'reader-promise@7');
}
/** Literal operator-supplied members; no inference, paraphrase or new facts. */
export function exactTopicMembers(notes: string): string[] {
  const match =
    /\b(?:exact(?:ly)?[^.!?\n:]{0,100}\b(?:fields|members|checks|items|cost list|costs)|required (?:fields|members))\s*:\s*([^.!?\n]+)/i.exec(
      notes,
    );
  if (!match || !/[;|]/.test(match[1]!)) return [];
  return match[1]!
    .split(/\s*[;|]\s*/)
    .map((member) => member.trim())
    .filter(Boolean);
}
export function readReaderPromise(raw: unknown): ReaderPromise {
  const p = readerPromiseSchema.parse(raw),
    rebuilt = deriveReaderPromise(p.topicSnapshot, p.origin, p.version);
  if (planHash(p) !== planHash(rebuilt))
    throw new ContentPlanError('Changed or forged reader promise');
  return p;
}
export function legacyReaderPromise(
  plan: Pick<ContentPlan, 'topicTitle' | 'briefSnapshot'>,
): ReaderPromise {
  return deriveReaderPromise(
    {
      title: plan.topicTitle,
      primaryKeyword: plan.briefSnapshot.keywords[0] ?? '',
      secondaryKeywords: plan.briefSnapshot.keywords.slice(1),
      briefIntent: plan.briefSnapshot.angle,
    },
    'LEGACY_SEALED_CONTEXT',
  );
}
export type FulfillmentState = 'FULFILLED' | 'PARTIAL' | 'MISSING';
export interface PromiseFulfillment {
  state: FulfillmentState;
  objectIds: string[];
  objectSets?: string[][];
  reasons: string[];
  objects: { id: string; state: FulfillmentState; reasons: string[] }[];
}
const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
export const normalizePromiseCopy = normalize;
const SUBJECT_STOP = new Set(
  'a an the how what to for of and or your you simple practical guide useful reader source standalone complete list reference category categories set checklist checks things rule decision comparison calculation tracker worksheet process routine plan budget money spending step steps weekly monthly daily annual biweekly personal'.split(
    ' ',
  ),
);
const subjectWords = (s: string) =>
  normalize(s)
    .split(' ')
    .filter((w) => w.length >= 3 && !SUBJECT_STOP.has(w))
    .map((w) => w.replace(/ies$/, 'y').replace(/s$/, ''));
const metaInstruction =
  /\b(?:add|update|mark|maintain|review|save)\s+(?:a |an |the |your )?(?:note |not sure yet )?(?:row|column|table|worksheet|tracker)\b|\bset (?:a |the )?(?:monthly )?review date\b|\bupdate (?:the |your )?[a-z ]{0,70}column\b|\b(?:suggest|explain|include|describe|discuss)\s+(?:a |an |the )?(?:list|checklist|decision|reference|comparison)\b/i;
const standaloneDependent =
  /\b(?:the (?:table|section|list) (?:above|below)|as (?:mentioned|explained) (?:above|below)|two circled|refer to this section)\b/i;
const bodyStrings = (b: Block): string[] =>
  b.type === 'list'
    ? b.items
    : b.type === 'table'
      ? [...b.columns, ...b.rows.flat(), b.caption ?? '']
      : b.type === 'example'
        ? [
            b.title,
            b.body,
            b.result ?? '',
            b.check?.kind.replace(/-/g, ' ') ?? '',
            b.check?.operation?.name ?? '',
          ]
        : [];
function shape(
  p: ReaderPromise,
  b: Block,
  sourceContract?: string,
): { compatible: boolean; members: string[]; outcomes: string[] } {
  const list = b.type === 'list' ? b.items : [],
    table = b.type === 'table' ? b : null;
  const fields = table?.rows.filter((r) => r.length === 2 && r[1] === '').map((r) => r[0]!) ?? [];
  const periods =
    list.length >= 2 && list.every((s) => /^(?:day|week|month|phase|step)\s+\S+\s*[:.]/i.test(s));
  switch (p.kind) {
    case 'COUNTED_LIST':
    case 'CATEGORY_SET': {
      const corpus = ' ' + normalize(bodyStrings(b).join(' ')) + ' ';
      const named =
        p.requiredNamedMembers.length >= 2 &&
        p.requiredNamedMembers.every((name) => corpus.includes(' ' + normalize(name) + ' '));
      return {
        compatible:
          named ||
          (list.length >= 2 &&
            !list.some((item) =>
              /^(?:add|update|mark|maintain|set|explain|suggest|review|save|create|write|calculate)\b/i.test(
                item.trim(),
              ),
            )),
        members: named ? p.requiredNamedMembers : list,
        outcomes: [],
      };
    }
    case 'REFERENCE':
      if (
        isDesignedReaderPromise(p) &&
        table &&
        /^term$/i.test(table.columns[0] ?? '') &&
        /^meaning$/i.test(table.columns[1] ?? '')
      )
        return {
          compatible:
            table.rows.length >= 2 &&
            table.rows.every((r) => r.length === 2 && r.every((c) => c.trim().length > 0)),
          members: table.rows.map((r) => r.join(' — ')),
          outcomes: [],
        };
      return {
        compatible:
          list.length >= 2 &&
          !list.some((item) =>
            /^(?:add|update|mark|maintain|set|explain|suggest|review|save|create|write|calculate)\b/i.test(
              item.trim(),
            ),
          ),
        members: list,
        outcomes: [],
      };
    case 'CHECKLIST':
    case 'STEP_PROCESS':
      return {
        compatible:
          list.length >= 2 &&
          (!periods || p.kind === 'STEP_PROCESS') &&
          list.every(
            (text) =>
              /^(?:(?:step|check)\s+\S+\s*[:.]\s*)?(?:open|list|mark|group|create|use|split|confirm|check|pay|move|set|write|record|review|choose|compare|calculate|subtract|add|assign|give|name|sort|track|schedule|identify|keep|remove|take|pause|ask|note|save|cover|transfer|fund|look|decide|count|find|plan|read|test|measure|select|put|make|gather|verify)\b/i.test(
                text.trim(),
              ) ||
              (p.version === 'reader-promise@7' && /^agree\s+\S/i.test(text.trim())) ||
              (p.version === 'reader-promise@7' &&
                [
                  'plain-slot@11',
                  'plain-slot@12',
                  'plain-slot@13',
                  'plain-slot@14',
                  'plain-slot@15',
                  'plain-slot@16',
                  'plain-slot@17',
                  'plain-slot@18',
                  'plain-slot@19',
                  'plain-slot@20',
                  'plain-slot@21',
                  'plain-slot@22',
                  'plain-slot@23',
                  'plain-slot@24',
                  'plain-slot@25',
                  'plain-slot@26',
                  'plain-slot@27',
                  'plain-slot@28',
                  'plain-slot@29',
                  'plain-slot@30',
                  'plain-slot@31',
                  'plain-slot@32',
                  'plain-slot@33',
                  'plain-slot@34',
                  'plain-slot@35',
                ].includes(sourceContract ?? '') &&
                /^(?:sum|total)\s+\S/i.test(text.trim())) ||
              ([
                'reader-promise@4',
                'reader-promise@5',
                'reader-promise@6',
                'reader-promise@7',
              ].includes(p.version) &&
                /^(?:adjust|reconcile|inspect|collect|organize|match|audit)\s+\S/i.test(
                  text.trim(),
                )),
          ),
        members: list,
        outcomes: [],
      };
    case 'WORKSHEET':
      return { compatible: fields.length >= 2, members: fields, outcomes: [] };
    case 'TRACKER':
      return {
        compatible:
          (periods && list.every((s) => /\b(?:record|log|track|mark)\b/i.test(s))) ||
          Boolean(
            table &&
            table.columns.length >= (isDesignedReaderPromise(p) ? 2 : 3) &&
            table.rows.length >= 2,
          ),
        members: periods ? list : (table?.rows.map((r) => r.join(' ')) ?? []),
        outcomes: [],
      };
    case 'SCHEDULE':
    case 'CHALLENGE':
      if (
        p.kind === 'CHALLENGE' &&
        b.type === 'example' &&
        b.check &&
        ['savings-goal', 'challenge-total'].includes(b.check.kind)
      )
        return { compatible: true, members: [b.check.kind], outcomes: [] };
      return {
        compatible:
          periods ||
          Boolean(
            table &&
            table.columns.length >= 2 &&
            table.rows.length >= 2 &&
            /period|week|day|date|phase|when/i.test(table.columns[0]!),
          ),
        members: periods ? list : (table?.rows.map((r) => r.join(' ')) ?? []),
        outcomes: [],
      };
    case 'CALCULATION':
      return {
        compatible: b.type === 'example' && Boolean(b.check),
        members: b.type === 'example' && b.check ? [b.check.kind] : [],
        outcomes: [],
      };
    case 'COMPARISON':
      return {
        compatible: Boolean(
          table &&
          table.columns.length >= 3 &&
          table.rows.length >= 1 &&
          table.rows.every((r) => r.length === table.columns.length),
        ),
        members: table?.rows.map((r) => r.join(' ')) ?? [],
        outcomes: table?.columns.slice(1) ?? [],
      };
    case 'DECISION_RULE': {
      const decision =
        table && /^if$/i.test(table.columns[0] ?? '') && /^choose$/i.test(table.columns[1] ?? '');
      const filter = list.length >= 1 && list.every((s) => /^.{6,}\?\s+If yes,\s+\S/.test(s));
      const choiceRows = list.map((s) =>
        /^(?:choose|pick|select|go with|opt for|keep|try)\s+([a-z][a-z\s'-]{1,22}?)\s+when\s+(.{8,180})$/i.exec(
          s.trim(),
        ),
      );
      const choices = list.length >= 2 && choiceRows.every(Boolean);
      return {
        compatible: Boolean(decision || filter || choices),
        members: decision ? table!.rows.map((r) => r.join(' ')) : filter || choices ? list : [],
        outcomes: decision
          ? [...new Set(table!.rows.map((r) => normalize(r[1] ?? '')))]
          : filter
            ? [
                ...new Set(
                  list.flatMap((s) =>
                    [...s.matchAll(/\bIf (?:yes|no),\s+([^.!?]+[.!?]?)/gi)].map((m) =>
                      normalize(m[1]!),
                    ),
                  ),
                ),
              ]
            : choices
              ? [...new Set(choiceRows.map((m) => normalize(m![1]!)))]
              : [],
      };
    }
    default:
      return { compatible: false, members: [], outcomes: [] };
  }
}
export function assessPromiseObject(
  p: ReaderPromise,
  o: { id: string; block: Block },
  sectionHeadings: string[] = [],
  sourceContract?: string,
  decisionMap?: DecisionMap,
): { id: string; state: FulfillmentState; reasons: string[] } {
  const s = shape(p, o.block, sourceContract),
    reasons: string[] = [];
  if (!s.compatible)
    return { id: o.id, state: 'MISSING', reasons: [`Object shape does not supply ${p.kind}.`] };
  if (
    p.kind === 'DECISION_RULE' &&
    /questions?/.test(p.memberUnit ?? '') &&
    !(o.block.type === 'list' && o.block.items.every((item) => /\?\s+If yes,/i.test(item)))
  )
    reasons.push(
      'A promised question set requires every actual source question, not a count of outcome rows.',
    );
  if (p.periodRequirement) {
    const b = o.block,
      period = p.periodRequirement;
    const formulaCount =
      b.type === 'example' && b.check
        ? period.unit === 'DAY' && b.check.kind === 'challenge-total'
          ? b.check.inputs.days
          : period.unit === 'MONTH' && b.check.kind === 'savings-goal'
            ? b.check.inputs.months
            : undefined
        : undefined;
    const entries =
      b.type === 'list' ? b.items : b.type === 'table' ? b.rows.map((row) => row[0] ?? '') : [];
    const labels = entries.map((entry) => /^(day|week|month)\s+(\d+)\s*[:.]?/i.exec(entry.trim()));
    const complete =
      formulaCount === period.count ||
      (labels.length === period.count &&
        labels.every((m, i) => m && m[1]!.toUpperCase() === period.unit && Number(m[2]) === i + 1));
    if (!complete)
      reasons.push(
        `Required complete ${period.count}-${period.unit.toLowerCase()} utility; source duration/periods are incomplete or different.`,
      );
  }
  if (p.cardinality !== null && s.members.length !== p.cardinality)
    reasons.push(
      `Required ${p.cardinality} complete members; object supplies ${s.members.length}.`,
    );
  const ordinals = s.members.map((member) => /^Step\s+(\d+)\s*[:.]/i.exec(member.trim()));
  if (
    ordinals.some(Boolean) &&
    (!ordinals.every(Boolean) || ordinals.some((m, i) => Number(m![1]) !== i + 1))
  )
    reasons.push('Source step ordinals are incomplete, duplicated or out of sequence.');
  if (s.members.length && new Set(s.members.map(normalize)).size !== s.members.length)
    reasons.push('Repeated members do not count toward completeness.');
  if (
    p.version !== 'reader-promise@1' &&
    p.kind === 'DECISION_RULE' &&
    p.minimumOutcomes === 2 &&
    o.block.type === 'table' &&
    !(
      decisionMap?.version === 'decision-map@2' &&
      decisionMap.unknownOutcome &&
      decisionMapSourceIssues(decisionMap, o.block).length === 0
    ) &&
    (s.outcomes.length !== 2 || o.block.rows.length !== 2)
  )
    reasons.push(
      'A binary package must own exactly two stable outcomes and one complete explicit condition per outcome. Extra outcome variants or independent rule rows require explicit branch logic; never infer AND/OR in rendering.',
    );
  if (s.outcomes.length < p.minimumOutcomes)
    reasons.push(
      `Required ${p.minimumOutcomes} distinct outcomes; object supplies ${s.outcomes.length}.`,
    );
  if (p.requiredOutcomeSubjects.length) {
    const outcomeWords = s.outcomes.map((outcome) => subjectWords(outcome));
    // Match alternatives to distinct visible outcomes. Mentioning the other
    // choice only inside a condition does not supply that decision branch.
    const match = (index: number, used: Set<number>): boolean =>
      index === p.requiredOutcomeSubjects.length ||
      outcomeWords.some((words, outcomeIndex) => {
        if (
          used.has(outcomeIndex) ||
          !p.requiredOutcomeSubjects[index]!.every((word) => words.includes(word))
        )
          return false;
        return match(index + 1, new Set([...used, outcomeIndex]));
      });
    if (!match(0, new Set()))
      reasons.push(
        `Required title alternatives in distinct outcomes: ${p.requiredOutcomeSubjects.map((words) => words.join(' ')).join(' / ')}.`,
      );
  }
  const copy = bodyStrings(o.block).join(' '),
    corpus = normalize([...sectionHeadings, copy].join(' '));
  for (const member of p.requiredNamedMembers)
    if (!normalize(copy).includes(normalize(member)))
      reasons.push(`Missing exact named member: ${member}.`);
  const subject = subjectWords(p.subject);
  if (
    subject.length &&
    !subject.some((w) =>
      normalize(corpus)
        .split(' ')
        .some((token) => token.replace(/ies$/, 'y').replace(/s$/, '') === w),
    )
  )
    reasons.push('Object does not identify the promised semantic subject.');
  if (p.standalone && standaloneDependent.test(copy))
    reasons.push('Object requires external article context.');
  const memberCopy = o.block.type === 'list' ? o.block.items : s.members;
  const writerDirections = memberCopy.some((m) =>
    /\b(?:article promise|writer|outline|introductory framing)\b/i.test(m),
  );
  const maintenanceCount = memberCopy.filter((m) => metaInstruction.test(normalize(m))).length;
  const proceduralPackage =
    p.version !== 'reader-promise@1' &&
    ['CHECKLIST', 'STEP_PROCESS', 'TRACKER', 'SCHEDULE', 'CHALLENGE'].includes(p.kind);
  // A complete routine may contain a review check alongside its substantive
  // work. Maintenance-only substitutes and reference/decision replacements
  // still fail, and every member must remain visible in the selected artifact.
  const permittedMaintenance =
    proceduralPackage && maintenanceCount <= Math.floor(memberCopy.length / 3);
  if (s.members.length && (writerDirections || (maintenanceCount > 0 && !permittedMaintenance)))
    reasons.push(
      'Object includes maintenance/meta instructions in place of promised reader members.',
    );
  return { id: o.id, state: reasons.length ? 'PARTIAL' : 'FULFILLED', reasons };
}
export function assessPlanPromise(
  plan: Pick<ContentPlan, 'objects' | 'briefSnapshot' | 'topicTitle' | 'readerPromise'>,
  override?: ReaderPromise,
): PromiseFulfillment {
  const p = override
    ? readReaderPromise(override)
    : plan.readerPromise
      ? readReaderPromise(plan.readerPromise)
      : legacyReaderPromise(plan);
  if (p.kind === 'ARTIFACT_OPTIONAL')
    return {
      state: 'FULFILLED',
      objectIds: [],
      objects: [],
      reasons: ['No canonical artifact is required.'],
    };
  if (p.kind === 'AMBIGUOUS')
    return { state: 'MISSING', objectIds: [], objects: [], reasons: p.reasons };
  const objects = plan.objects.map((o) => {
      const result = assessPromiseObject(
        p,
        o,
        o.sourceSections.map((i) => plan.briefSnapshot.outline[i]?.heading ?? ''),
        plan.briefSnapshot.contentPackage?.narrativeOutput,
        plan.briefSnapshot.contentPackage?.decisionMap,
      );
      if (
        plan.readerPromise &&
        plan.briefSnapshot.utilityPlan &&
        (!plan.briefSnapshot.utilityPlan.sourceSections.length ||
          o.sourceSections.some((i) => !plan.briefSnapshot.utilityPlan!.sourceSections.includes(i)))
      )
        return {
          ...result,
          state: result.state === 'MISSING' ? ('MISSING' as const) : ('PARTIAL' as const),
          reasons: [
            ...result.reasons,
            'Object is outside the brief’s original promise source plan.',
          ],
        };
      return result;
    }),
    fulfilled = objects.filter((o) => o.state === 'FULFILLED');
  const objectSets = fulfilled.map((o) => [o.id]);
  if (
    !fulfilled.length &&
    ['COUNTED_LIST', 'CATEGORY_SET', 'REFERENCE', 'DECISION_RULE'].includes(p.kind)
  ) {
    const candidates = plan.objects.filter((o) => {
      const assessed = objects.find((r) => r.id === o.id)!;
      return (
        o.block.type === 'list' &&
        shape(p, o.block, plan.briefSnapshot.contentPackage?.narrativeOutput).compatible &&
        assessed.reasons.every((r) =>
          /^Required \d+ complete members|Required \d+ distinct outcomes|Required title alternatives|Object does not identify/.test(
            r,
          ),
        )
      );
    });
    if (candidates.length > 1) {
      const combined = {
        id: 'complete-source-group',
        block: {
          type: 'list' as const,
          ordered: false,
          items: candidates.flatMap((o) => (o.block.type === 'list' ? o.block.items : [])),
        },
      };
      const assessed = assessPromiseObject(
        p,
        combined,
        candidates.flatMap((o) =>
          o.sourceSections.map((i) => plan.briefSnapshot.outline[i]?.heading ?? ''),
        ),
        plan.briefSnapshot.contentPackage?.narrativeOutput,
      );
      if (assessed.state === 'FULFILLED') objectSets.push(candidates.map((o) => o.id));
    }
  }
  return {
    state: objectSets.length
      ? 'FULFILLED'
      : objects.some((o) => o.state === 'PARTIAL')
        ? 'PARTIAL'
        : 'MISSING',
    objectIds: [...new Set(objectSets.flat())],
    objectSets,
    objects,
    reasons: objectSets.length
      ? []
      : objects.flatMap((o) => o.reasons).slice(0, 8).length
        ? objects.flatMap((o) => o.reasons).slice(0, 8)
        : ['No canonical object fulfills the original reader promise.'],
  };
}
export function assessArticlePromise(
  plan: ContentPlan,
  blocks: readonly Record<string, unknown>[],
  override?: ReaderPromise,
): PromiseFulfillment {
  const assessed = assessPlanPromise(plan, override);
  if (assessed.state !== 'FULFILLED' || !assessed.objectIds.length) return assessed;
  const placementIssues = packageArticleIssues(blocks as Block[], plan);
  if (placementIssues.length)
    return { ...assessed, state: 'PARTIAL', objectIds: [], reasons: placementIssues };
  const seen = assessed.objectIds.filter((id) => {
    const o = plan.objects.find((o) => o.id === id)!;
    const matches = blocks.filter((b) => b.sourceObjectId === id);
    if (matches.length !== 1) return false;
    const { sourceObjectId: _id, ...body } = matches[0]!;
    return planHash(body) === planHash(o.block);
  });
  return {
    ...assessed,
    state:
      seen.length === assessed.objectIds.length ? 'FULFILLED' : seen.length ? 'PARTIAL' : 'MISSING',
    objectIds: seen,
    reasons:
      seen.length === assessed.objectIds.length
        ? []
        : ['Promised canonical source objects are missing, changed or duplicated in the article.'],
  };
}
export function assertPromiseFulfilled(plan: ContentPlan): void {
  if (!plan.readerPromise) return;
  const result = assessPlanPromise(plan);
  if (result.state !== 'FULFILLED')
    throw new ContentPlanError(`READER_PROMISE_${result.state}: ${result.reasons.join('; ')}`);
}
