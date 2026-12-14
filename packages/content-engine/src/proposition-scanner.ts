/**
 * V6 PROPOSITION SCANNER — semantic claim classification, not lexical pattern matching.
 *
 * The scanner identifies PROPOSITIONS (claims about measurable quantities)
 * rather than matching quantitative-LOOKING vocabulary. Text is safe by
 * default; only detected propositions require binding.
 *
 * Architecture: digit-bearing amounts and percentages are ALWAYS propositions
 * (they carry measurable truth regardless of context). Ambiguous patterns
 * (spelled-out numbers, durations, comparatives) are classified by their
 * semantic role — structural, descriptive, or asserting.
 *
 * Everything not matched by these patterns is inherently free.
 */

export type PropositionCategory =
  | 'empirical-claim'
  | 'financial-amount'
  | 'percentage'
  | 'ratio'
  | 'measured-duration'
  | 'comparative-quantity'
  | 'asserted-count';

export type PropositionConfidence = 'hard' | 'soft';

export interface Proposition {
  category: PropositionCategory;
  token: string;
  sentence: string;
  explanation: string;
  /**
   * HARD: digit-bearing machine-checkable quantities (currency symbols,
   * percentages, ratios, Unicode fractions). Near-zero false-positive rate;
   * blocks writer validation.
   * SOFT: semantic heuristics (durations, population claims, comparatives,
   * spelled-out numbers). Advisory — surfaces in Article QA, never blocks
   * generation.
   */
  confidence: PropositionConfidence;
}

// ---------------------------------------------------------------------------
// Tier 1: unambiguous digit-bearing propositions — ALWAYS require binding
// ---------------------------------------------------------------------------

const CURRENCY_DIGIT = /(?:[$€£¥]\s*\d[\d,.]*|\b(?:USD|EUR|GBP)\s*\d[\d,.]*)/g;
const DIGIT_CURRENCY_WORD = /\b\d+(?:\.\d+)?\s*(?:dollars|cents|euros|pounds)\b/gi;
const DIGIT_PERCENTAGE =
  /(?:\d+(?:\.\d+)?\s*[%‰]|\b\d+(?:\.\d+)?\s+percent(?:age points?)?\b|\b\d+(?:\.\d+)?\s+per\s+cent\b|\b\d+\s+basis\s+points?\b|\b\d+\s+bps\b)/gi;
const DIGIT_RATIO = /\b\d+(?:\.\d+)?\s*[:/÷⁄]\s*\d+(?:\.\d+)?/g;
const UNICODE_FRACTION = /[½⅓¼¾⅔⅛⅜⅝⅞]/g;
const DIGIT_FINANCIAL_COUNT =
  /\b\d+(?:\.\d+)?\s+(?:paychecks?|deposits?|transfers?|withdrawals?|contributions?|expenses?|payments?)\b/gi;

// ---------------------------------------------------------------------------
// Tier 2: population/empirical claims
// ---------------------------------------------------------------------------

// Population claims that assert measurable statistics ("most workers are paid biweekly")
// are genuine. Descriptive/attitudinal uses ("many people find budgeting hard")
// describe feelings, not measurements.
const POPULATION_STATISTICAL =
  /\b(?:most|the average|the typical|average|typical|median|majority of)\s+(?:[a-z-]+\s+){0,3}(?:people|households?|families|workers?|americans?|adults?|consumers?|employees?|banks?|lenders?|employers?|companies|freelancers?)\b\s+(?:are|have|spend|save|earn|pay|get|receive|use|prefer|need|want to do|do not)\b[^.!?;]{0,60}\b(?:\d|[$%]|dollars?|percent|more than|less than|twice|half|weekly|biweekly|monthly|annually)\b/gi;

// ---------------------------------------------------------------------------
// Tier 3: measured durations (digit + temporal unit + assertion verb)
// ---------------------------------------------------------------------------

const DIGIT_DURATION =
  /\b\d+(?:\.\d+)?\s*(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?)\b/gi;

const ASSERTION_VERB =
  /\b(?:takes?|took|requires?|lasts?|lasted|spends?|spent|waits?|waited|costs?|paid|earns?|saves?|needed?|only|means?|contain[s]?|includes?|covers?|equals?)\b/i;

// ---------------------------------------------------------------------------
// Tier 4: comparative arithmetic (not idioms)
// ---------------------------------------------------------------------------

const HYPHENATED_FRACTION =
  /\b(?:one[- ]third|one[- ]quarter|three[- ]quarters?|two[- ]thirds?)\b/gi;
const SINGLE_TEMPORAL = /\b(?:a|an)\s+(?:minute|second|hour|day|week|month|year)\b/gi;
const ASSERTED_SCHEDULE =
  /\b(?:payment|deposit|deadline|paycheck)\s+(?:is\s+due|arrives?|occurs?|is\s+paid)\b[^.!?;]*(?:january|february|march|april|may|june|july|august|september|october|november|december|monthly|weekly)/i;
const PAIR_COUNT =
  /\ba\s+(?:pair|dozen|couple)\s+of\s+(?:paychecks?|deposits?|payments?|dollars?|transfers?)\b/gi;
const CAUSAL_COUNT =
  /\b\d+\s+\w+[^.!?;]{0,40}\b(?:contain|includes?|covers?|requires?)\b[^.!?;]{0,20}\b\d+\b/gi;
const COMPARATIVE_ARITHMETIC =
  /\b(?:(?:twice|double|triple|half)\s+(?:as\s+(?:much|many|long)|the\s+(?:amount|number|size|income|savings|cost))|(?:will|would|could|can)\s+(?:double|triple)|(?:one|a)\s+third\s+of|(?:one|a)\s+quarter\s+of|three\s+quarters\s+of|half\s+of)\b/gi;

// ---------------------------------------------------------------------------
// Spelled-out cardinals — classified by what they modify
// ---------------------------------------------------------------------------

const DOZEN_PATTERN = /\ba\s+dozen\s+(\w+)\b/gi;
const CARDINAL_WORD =
  /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million)\b/gi;

const STRUCTURAL_NOUNS = new Set([
  'bucket',
  'buckets',
  'row',
  'rows',
  'column',
  'columns',
  'cell',
  'cells',
  'step',
  'steps',
  'section',
  'sections',
  'part',
  'parts',
  'phase',
  'phases',
  'heading',
  'headings',
  'list',
  'lists',
  'item',
  'items',
  'question',
  'questions',
  'answer',
  'answers',
  'checklist',
  'checklists',
  'template',
  'templates',
  'category',
  'categories',
  'option',
  'options',
  'idea',
  'ideas',
  'tip',
  'tips',
  'example',
  'examples',
  'instruction',
  'instructions',
  'point',
  'points',
  'reason',
  'reasons',
  'goal',
  'goals',
  'priority',
  'priorities',
  'milestone',
  'milestones',
  'task',
  'tasks',
  'anchor',
  'anchors',
  'table',
  'tables',
  'chart',
  'charts',
  'block',
  'blocks',
  'entry',
  'entries',
  'line',
  'lines',
  'tab',
  'tabs',
  'panel',
  'panels',
  'sheet',
  'sheets',
  'method',
  'methods',
  'approach',
  'approaches',
  'perspective',
  'perspectives',
  'habit',
  'habits',
  'choice',
  'choices',
  'thing',
  'things',
  'way',
  'ways',
  'word',
  'words',
  'dollar',
  'dollars',
]);

const SAFE_COMPOUNDS = new Set([
  'double-check',
  'double-checked',
  'double-checking',
  'second-guess',
  'one-size-fits-all',
  'zero-based',
  'zero-sum',
  'one-off',
  'one-time',
]);

const CADENCE_ADJ =
  /(?:monthly|weekly|yearly|annually|quarterly|biweekly|hourly|daily|dollar-based|dollar-denominated|paycheck-to-paycheck|paycheck-by-paycheck|month-long|week-long|year-long|day-long|short-term|long-term|medium-term|full-time|part-time|real-time)/i;

const HYPOTHETICAL =
  /\b(?:if|imagine|suppose|say|let's|for example|for instance|hypothetically|consider|in this (?:scenario|example|case))\b/i;

const MARKER_START = /^\s*\d+[.)]\s/;

const DATE_ONLY =
  /^(?:(?:january|february|march|april|may|june|july|august|september|october|november|december)(?:\s+\d{1,2},?)?(?:\s+\d{4})?|\d{4}-\d{2}-\d{2})[.!]?$/i;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function nextWord(sentence: string, index: number, matchLen: number): string {
  const after = sentence.slice(index + matchLen).trim();
  return (after.split(/\s+/)[0] ?? '').toLowerCase().replace(/[^a-z]/g, '');
}

function prevWord(sentence: string, index: number): string {
  const before = sentence.slice(0, index).trim();
  const words = before.split(/\s+/);
  return (words[words.length - 1] ?? '').toLowerCase().replace(/[^a-z-]/g, '');
}

function isStructuralNounAfter(sentence: string, index: number, matchLen: number): boolean {
  return STRUCTURAL_NOUNS.has(nextWord(sentence, index, matchLen));
}

function isCompoundOrIdiom(sentence: string, index: number, match: string): boolean {
  // Check if part of a safe compound
  const window = sentence.slice(Math.max(0, index - 15), index + match.length + 15).toLowerCase();
  for (const compound of SAFE_COMPOUNDS) {
    if (window.includes(compound)) return true;
  }
  // Check if preceded by a cadence adjective (e.g. "dollar-based")
  const word = match.toLowerCase();
  if (CADENCE_ADJ.test(word)) return true;
  const before = prevWord(sentence, index);
  if (before.endsWith('-') || sentence[index - 1] === '-') return true;
  return false;
}

function isDistributiveContext(sentence: string, index: number, match: string): boolean {
  // "every dollar" / "each paycheck" / "all of your income" — distributive
  const window = sentence.slice(Math.max(0, index - 20), index + match.length + 5).toLowerCase();
  return /\b(?:every|each|all of|any of|no)\s+(?:single\s+)?(?:dollar|cent|paycheck|deposit|month|week|year|day|check|transaction|expense|category|bucket|goal)\b/i.test(
    window,
  );
}

function isDiscourseReference(sentence: string, index: number, match: string): boolean {
  // "one" used as a pronoun or discourse reference
  if (match.toLowerCase() !== 'one') return false;
  const before = sentence.slice(Math.max(0, index - 30), index + match.length).toLowerCase();
  return (
    /\b(?:this|that|the|each|per|from)\s+one\b/i.test(before) ||
    /\bown\s+one\b/i.test(before) ||
    /\bone\s+(?:arrives?|comes?\s+due|is\s+due)\b/i.test(before)
  );
}

function isSentenceHypothetical(sentence: string): boolean {
  return HYPOTHETICAL.test(sentence);
}

function isSentenceInstruction(sentence: string): boolean {
  return /\b(?:use|create|set up|add|make|build|draw|label|name|open|divide|split|assign|organize|arrange|format|design|structure)\b/i.test(
    sentence,
  );
}

function hasAssertionVerb(sentence: string): boolean {
  return ASSERTION_VERB.test(sentence);
}

// ---------------------------------------------------------------------------
// Sentence scanner
// ---------------------------------------------------------------------------

function scanSentence(sentence: string): Proposition[] {
  const props: Proposition[] = [];
  const push = (
    category: PropositionCategory,
    token: string,
    explanation: string,
    confidence: PropositionConfidence = 'soft',
  ) => {
    // Avoid duplicate tokens from overlapping patterns
    if (!props.some((p) => p.token === token)) {
      props.push({ category, token, sentence, explanation, confidence });
    }
  };

  const hypothetical = isSentenceHypothetical(sentence);

  // --- Tier 1: digit-bearing amounts/percentages/ratios — ALWAYS propositions ---

  for (const m of sentence.matchAll(CURRENCY_DIGIT)) {
    push(
      'financial-amount',
      m[0],
      'A digit-bearing currency amount requires Content Plan binding.',
      'hard',
    );
  }
  for (const m of sentence.matchAll(DIGIT_CURRENCY_WORD)) {
    push('financial-amount', m[0], 'A spelled-out currency amount with digits requires binding.');
  }
  for (const m of sentence.matchAll(DIGIT_PERCENTAGE)) {
    push('percentage', m[0], 'A digit-bearing percentage requires Content Plan binding.', 'hard');
  }
  for (const m of sentence.matchAll(DIGIT_RATIO)) {
    push('ratio', m[0], 'A digit-bearing ratio requires Content Plan binding.', 'hard');
  }
  for (const m of sentence.matchAll(UNICODE_FRACTION)) {
    push('comparative-quantity', m[0], 'A Unicode fraction requires Content Plan binding.', 'hard');
  }
  for (const m of sentence.matchAll(DIGIT_FINANCIAL_COUNT)) {
    push('asserted-count', m[0], 'A digit-quantified financial count requires binding.', 'hard');
  }

  if (props.length) return props; // Digit-bearing propositions found — no need for further analysis

  // --- Tier 2: population/empirical claims ---

  for (const m of sentence.matchAll(POPULATION_STATISTICAL)) {
    if (!hypothetical) {
      push('empirical-claim', m[0], 'A statistical population claim requires external evidence.');
    }
  }
  // Non-statistical population generalizations ("Most people do not [verb]")
  // without measurable quantities are still unsupported empirical claims.
  const nonStatistical = sentence.match(
    /\b(?:most|majority of)\s+(?:people|households?|families|workers?)\b\s+(?:do not|don't|cannot|can't|will not|won't)\b/i,
  );
  if (nonStatistical && !hypothetical) {
    push(
      'empirical-claim',
      nonStatistical[0],
      'An unsupported population generalization requires evidence.',
    );
  }
  // Population + comparative assertion: "The average household spends more on X than Y"
  // — a measurable comparative claim without digits still requires evidence.
  const popComparative = sentence.match(
    /\b(?:the average|the typical|average|typical|median|most)\s+(?:[a-z-]+\s+){0,2}(?:household|family|person|worker|consumer|american)\b[^.!?;]{0,50}\b(?:spends?|pays?|earns?|saves?|has|owes?|more|less|most|fewer)\b/i,
  );
  if (popComparative && !hypothetical) {
    push(
      'empirical-claim',
      popComparative[0],
      'A comparative spending/income claim about a population requires evidence.',
    );
  }
  if (props.length) return props;

  // --- Tier 3: comparative arithmetic ---

  for (const m of sentence.matchAll(COMPARATIVE_ARITHMETIC)) {
    if (!isCompoundOrIdiom(sentence, m.index ?? 0, m[0])) {
      push(
        'comparative-quantity',
        m[0],
        'A comparative quantity (half/double/twice) requires binding.',
      );
    }
  }
  for (const m of sentence.matchAll(HYPHENATED_FRACTION)) {
    push('comparative-quantity', m[0], 'A fraction requires canonical binding.');
  }
  for (const m of sentence.matchAll(PAIR_COUNT)) {
    push('asserted-count', m[0], 'A paired financial count requires binding.');
  }
  const asm = sentence.match(ASSERTED_SCHEDULE);
  if (asm && !hypothetical) {
    push('empirical-claim', asm[0], 'An asserted payment schedule requires evidence.');
  }
  // Frequency assertion: "twice a month" / "three paychecks" in a claiming context
  const freqAssert = sentence.match(
    /\b(?:twice|three|four|five|\d+)\s+(?:a|per)\s+(?:month|week|year)\b/i,
  );
  if (freqAssert && hasAssertionVerb(sentence) && !hypothetical && !CADENCE_ADJ.test(sentence)) {
    push('asserted-count', freqAssert[0], 'A frequency assertion requires binding.');
  }
  // Spelled-cardinal causal: "Two months always contain three paychecks."
  const causalSpelled = sentence.match(
    /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+\w+[^.!?;]{0,30}\b(?:contain|includes?|covers?|requires?|means?)\b[^.!?;]{0,20}\b(?:one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b/i,
  );
  if (causalSpelled && !hypothetical) {
    push('asserted-count', causalSpelled[0], 'A spelled cardinal count relation requires binding.');
  }
  const causal = sentence.match(CAUSAL_COUNT);
  if (causal && !hypothetical) {
    push('asserted-count', causal[0], 'A causal count relation requires binding.');
  }
  if (props.length) return props;

  // --- Tier 4: measured durations with digits ---
  for (const m of sentence.matchAll(DIGIT_DURATION)) {
    if (hasAssertionVerb(sentence) && !hypothetical) {
      push(
        'measured-duration',
        m[0],
        'A digit-quantified duration with an assertion verb requires binding.',
        'hard',
      );
    }
  }
  // Article + singular temporal unit with assertion verb: "It takes a minute."
  // FREE when: (a) a frequency expression precedes it ("once a month", "twice
  // a year"), (b) describing income types/arrangements ("paid weekly, twice a
  // month"), or (c) the sentence is hypothetical. These are cadence
  // descriptors, not measured durations.
  const incomePattern =
    /\b(?:paid|pay|income|salary|wage|earn(?:ings)?)\b[^.!?;]{0,40}\b(?:whether|or)\b|\bwhether\s+you\s+(?:are\s+)?paid\b/i;
  const frequencyExpression = /\b(?:once|twice|thrice|\d+\s+times)\s+(?:a|an|per)\s+/i;
  if (
    hasAssertionVerb(sentence) &&
    !hypothetical &&
    !incomePattern.test(sentence) &&
    !frequencyExpression.test(sentence)
  ) {
    const stm = sentence.match(SINGLE_TEMPORAL);
    if (stm) push('measured-duration', stm[0], 'A duration estimate requires evidence or binding.');
  }
  if (props.length) return props;

  // --- Tier 4b: spelled-out currency, ratios, and ranges ---

  // Spelled-out dollar amounts: "a hundred dollars", "fifty dollars", "a dollar"
  const ARTICLE_CURRENCY = /\b(?:a|an)\s+(?:dollars?|cents?|euros?|pounds?)\b/gi;
  const SPELLED_CURRENCY =
    /\b(?:a\s+|one\s+|\d+\s+)?(?:hundred|thousand|million\s+)?(?:fifty|forty[- ]five|forty|thirty|twenty|fifteen|ten|nine|eight|seven|six|five|four|three|two|one|hundred)\s+(?:dollars?|cents?|euros?|pounds?)\b/gi;
  for (const m of sentence.matchAll(SPELLED_CURRENCY)) {
    if (
      !isCompoundOrIdiom(sentence, m.index ?? 0, m[0]) &&
      !isDistributiveContext(sentence, m.index ?? 0, m[0])
    ) {
      push(
        'financial-amount',
        m[0],
        'A spelled-out currency amount requires Content Plan binding.',
        'soft',
      );
    }
  }
  for (const m of sentence.matchAll(ARTICLE_CURRENCY)) {
    // "a dollar" in "Save a dollar" is a financial proposition; "a dollar-based
    // method" is an adjective; "every dollar" is distributive; "a dollar of
    // your income" / "each dollar" / "a dollar assigned" are distributive;
    // "If a dollar doesn't have a bucket" is a hypothetical subject.
    const isAdjectival = /dollar[- ]based|dollar[- ]denominated|dollar[- ]driven/i.test(sentence);
    const isDistributiveUsage =
      isDistributiveContext(sentence, m.index ?? 0, m[0]) ||
      /\b(?:a|each|every)\s+dollar\s+(?:of|from|in|assigned|gets?|has|doesn|does not|didn)\b/i.test(
        sentence,
      ) ||
      /\bassign\b[^.!?;]{0,20}\bto\s+a\s+dollar\b/i.test(sentence) ||
      /\ba\s+dollar\s+(?:amount|figure|value|number|target|goal)\b/i.test(sentence);
    const isHypotheticalSubject =
      hypothetical && /\b(?:if|when|unless)\b[^.!?;]{0,20}\ba\s+dollar\b/i.test(sentence);
    // "Not a percentage of a dollar" / "without a dollar" — negation or
    // preposition-object describes what something ISN'T; not a measured amount.
    const isNegatedOrPrepositional =
      /\b(?:not|no|never|without|rather than|instead of)\b[^.!?;]{0,30}\ba\s+dollar\b/i.test(
        sentence,
      ) ||
      /\b(?:percentage|portion|share|fraction|ratio)\s+of\s+a\s+dollar\b/i.test(sentence) ||
      /\bof\s+a\s+dollar\b/i.test(sentence);
    if (
      !isDistributiveUsage &&
      !isAdjectival &&
      !isCompoundOrIdiom(sentence, m.index ?? 0, m[0]) &&
      !isHypotheticalSubject &&
      !isNegatedOrPrepositional
    ) {
      push('financial-amount', m[0], 'A currency reference requires Content Plan binding.');
    }
  }

  // Spelled-out ratios: "one in four", "two to three", "a ratio of two to three"
  const SPELLED_RATIO =
    /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+(?:in|out of|to)\s+(?:one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b/gi;
  for (const m of sentence.matchAll(SPELLED_RATIO)) {
    if (!isStructuralNounAfter(sentence, m.index ?? 0, m[0].length)) {
      const isDigitBearing = /\d/.test(m[0]);
      push(
        'ratio',
        m[0],
        'A ratio requires Content Plan binding.',
        isDigitBearing ? 'hard' : 'soft',
      );
    }
  }

  // Spelled-out ranges: "between ten and twenty dollars"
  const SPELLED_RANGE =
    /\bbetween\s+(?:ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|\d+)\s+and\s+(?:ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|\d+)\s+(?:dollars?|cents?|percent)/gi;
  for (const m of sentence.matchAll(SPELLED_RANGE)) {
    push('financial-amount', m[0], 'A spelled-out dollar range requires Content Plan binding.');
  }

  // Spelled-out percentages: "forty-five percent", "fifty percent"
  const SPELLED_PERCENT =
    /\b(?:fifty|forty[- ]five|forty|thirty[- ]five|thirty|twenty[- ]five|twenty|fifteen|seventy[- ]five|eighty|ninety|ten|seventy|sixty|hundred)\s+(?:percent|basis\s+points?|bps)\b/gi;
  for (const m of sentence.matchAll(SPELLED_PERCENT)) {
    push('percentage', m[0], 'A spelled-out percentage requires Content Plan binding.');
  }

  // Measured durations with assertion verb (spelled out): "takes a few minutes"
  const ASSERTED_DURATION =
    /\b(?:takes?|took|requires?|lasts?|lasted|spends?|spent|waits?|waited)\b[^.!?;]{0,30}\b(?:only\s+)?(?:a\s+few|several|a\s+couple\s+of|\d+)\s+(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?)\b/i;
  const dm2 = sentence.match(ASSERTED_DURATION);
  if (dm2 && !hypothetical) {
    push('measured-duration', dm2[0], 'A measured duration claim requires evidence or binding.');
  }

  // Comparative: "Double your savings", "Save half your income"
  const COMPARATIVE_BROAD =
    /\b(?:double|triple|halve[ds]?)\s+(?:your|the|their|my|our)\s+(?:savings|income|money|contributions?|payments?|deposits?|rate|returns?|spending|expenses?|costs?|debt|budget)\b|\bhalf\s+(?:your|the|their|my|our)\s+(?:income|savings|money|bonus|paycheck|spending)\b/gi;
  for (const m of sentence.matchAll(COMPARATIVE_BROAD)) {
    push('comparative-quantity', m[0], 'A comparative arithmetic claim requires binding.');
  }

  // "Halfway through the month means two weeks" — duration assertion
  const HALFWAY_DURATION =
    /\bhalfway\s+through\b[^.!?;]{0,40}\bmeans?\b[^.!?;]{0,20}\b(?:two|three|\d+)\s+(?:weeks?|days?|months?)\b/gi;
  for (const m of sentence.matchAll(HALFWAY_DURATION)) {
    push('measured-duration', m[0], 'A halfway duration assertion requires binding.');
  }

  // Zero-cost and arithmetic-relation propositions
  for (const m of sentence.matchAll(ZERO_COST)) {
    push('financial-amount', m[0], 'A zero-cost assertion requires evidence.');
  }
  for (const m of sentence.matchAll(ARITHMETIC_RELATION)) {
    push('financial-amount', m[0], 'An arithmetic relation claim requires canonical binding.');
  }

  if (props.length) return props;

  // --- Tier 5: spelled-out cardinals in potentially asserting contexts ---

  // "a dozen" + financial noun → asserted count
  for (const dm of sentence.matchAll(DOZEN_PATTERN)) {
    const noun = dm[1]?.toLowerCase() ?? '';
    if (!STRUCTURAL_NOUNS.has(noun) && noun.length > 0) {
      push('asserted-count', dm[0], 'A dozen + financial noun requires binding.');
    }
  }
  if (props.length) return props;

  // Quick check: if the sentence has no assertion verb and no digits, cardinals are structural
  const hasDigits = /\d/.test(sentence);

  for (const m of sentence.matchAll(CARDINAL_WORD)) {
    const word = m[0];

    // Free: safe compounds, ordinals, idioms
    if (isCompoundOrIdiom(sentence, m.index ?? 0, word)) continue;

    // Free: structural noun modifier ("three buckets", "one row")
    if (isStructuralNounAfter(sentence, m.index ?? 0, word.length)) continue;

    // Free: distributive context ("every dollar", "each month")
    if (isDistributiveContext(sentence, m.index ?? 0, word)) continue;

    // Free: discourse reference ("this one", "one arrives")
    if (isDiscourseReference(sentence, m.index ?? 0, word)) continue;

    // Free: numbered list markers
    if (m.index === 0 && MARKER_START.test(sentence)) continue;

    // Free: date labels
    if (DATE_ONLY.test(sentence.trim())) continue;

    // Free: hypothetical scenario without financial assertion
    if (hypothetical && !hasDigits && !hasAssertionVerb(sentence)) continue;

    // Free: sentence is a structural instruction and no financial content
    if (isSentenceInstruction(sentence) && !hasDigits) continue;

    // Check: cardinal + temporal unit + assertion verb → measured duration
    const after = sentence.slice((m.index ?? 0) + word.length).trim();
    const temporalMatch = after.match(
      /^(?:\d+\s+)?(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?|pay\s+cycles?|pay\s+periods?)\b/i,
    );
    if (temporalMatch && hasAssertionVerb(sentence) && !hypothetical) {
      push(
        'measured-duration',
        `${word} ${temporalMatch[0]}`,
        'A spelled-out duration claim requires evidence.',
      );
      break;
    }

    // Check: cardinal + financial noun + assertion verb → asserted count
    const financialMatch = after.match(
      /^(?:\d+\s+)?(?:paychecks?|deposits?|transfers?|payments?|contributions?|dollars?|cents?)\b/i,
    );
    if (
      financialMatch &&
      hasAssertionVerb(sentence) &&
      !hypothetical &&
      !isStructuralNounAfter(sentence, m.index ?? 0, word.length)
    ) {
      push(
        'asserted-count',
        `${word} ${financialMatch[0]}`,
        'A financial count in an asserting context requires binding.',
      );
      break;
    }

    // Fallback: unbound cardinal in an asserting financial context (not structural, not hypothetical)
    if (
      !hypothetical &&
      hasAssertionVerb(sentence) &&
      !hasDigits &&
      !isStructuralNounAfter(sentence, m.index ?? 0, word.length) &&
      !isDistributiveContext(sentence, m.index ?? 0, word)
    ) {
      // Only flag if the cardinal modifies something that looks financial/empirical
      const context = after.match(
        /^\s+(?:[a-z]+\s+){0,2}(?:dollars?|cents?|income|salary|expenses?|savings?|fees?|debt|budget|paycheck)/i,
      );
      if (context) {
        push(
          'asserted-count',
          word,
          'A number word in a financial asserting context requires binding.',
        );
        break;
      }
    }
  }

  return props;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * A text is a "title variant" of the topic if it shares the topic's
 * quantitative skeleton — the writer may rephrase the operator's title
 * but cannot add new quantities this way.
 */
function isTitleVariant(text: string, topicTitle: string): boolean {
  const quantities = (s: string) =>
    (s.match(/[$€£¥]\s*[\d,.]+|\d+(?:\.\d+)?\s*[%‰]?|\d+/g) ?? []).sort().join('|');
  const textQ = quantities(text);
  const topicQ = quantities(topicTitle);
  if (!textQ) return false; // no quantities to authorize
  return textQ === topicQ || (textQ.length > 0 && topicQ.includes(textQ.split('|')[0]!));
}

function sentences(text: string): string[] {
  return text
    .normalize('NFKC')
    .replace(/\[([^\]]+)\]\(\/[^)]+\)/g, '$1')
    .replace(/\{internal link:\s*([^}]+)\}/gi, '$1')
    .split(/(?<=[.!?;])\s+(?=[A-Z"'\d$€£¥])/)
    .filter((s) => s.trim().length > 0);
}

export function scanPropositions(
  text: string,
  referenceTitles: readonly string[] = [],
  /** Operator-authored topic title — its quantities are pre-authorized. */
  topicTitle?: string,
): Proposition[] {
  if (typeof text !== 'string' || !text.trim()) return [];
  // The topic title is operator input, not a writer claim. If the text
  // IS the topic title (or a close title variant), quantities from the
  // topic are allowed.
  if (topicTitle && isTitleVariant(text, topicTitle)) return [];
  const matchReference = (label: string, full: string): string => {
    const labelWords = label.toLowerCase().match(/[a-z]+|[$%€£¥]|[0-9][0-9,.]*/g) ?? [];
    const hasQuantity = labelWords.some((w) => /[$%€£¥]|[0-9]/.test(w));
    if (!hasQuantity) return label;
    const matching = referenceTitles.filter((title) => {
      const tw = title.toLowerCase().match(/[a-z]+|[$%€£¥]|[0-9][0-9,.]*/g) ?? [];
      const quantities = (tokens: string[]) =>
        tokens.filter((t: string) => /[$%€£¥]|[0-9]/.test(t)).join('|');
      return (
        labelWords.length >= 3 &&
        quantities(labelWords) === quantities(tw) &&
        labelWords.every((w: string) => (tw as string[]).includes(w))
      );
    });
    return matching.length === 1 ? ' referenced article ' : full;
  };
  const processed = text
    .replace(/\{internal link:\s*([^}]+)\}/gi, (full, label: string) => matchReference(label, full))
    .replace(/\[([^\]]+)\]\(\/[^)]+\)/g, (full, label: string) => matchReference(label, full));
  return sentences(processed).flatMap((s) => scanSentence(s.trim()));
}

/**
 * Returns the first HARD proposition (blocks generation) or undefined.
 * SOFT propositions are advisory only — they surface in Article QA.
 */
export function unboundProposition(
  text: string,
  referenceTitles: readonly string[] = [],
): string | undefined {
  const props = scanPropositions(text, referenceTitles);
  const hard = props.filter((p) => p.confidence === 'hard');
  if (!hard.length) return undefined;
  const p = hard[0]!;
  return `${p.token} (${p.category}: ${p.explanation})`;
}

/** Soft (advisory) findings for Article QA review — never blocks generation. */
export function softPropositions(
  text: string,
  referenceTitles: readonly string[] = [],
): Proposition[] {
  return scanPropositions(text, referenceTitles).filter((p) => p.confidence === 'soft');
}

/** Classification result for the compatibility API. */
export type QuantitativeLanguage =
  | { kind: 'quantitative'; token: string; rule: string }
  | { kind: 'non-quantitative'; grammaticalUses: string[] };

export function classifyQuantitativeLanguage(
  text: string,
  referenceTitles: readonly string[] = [],
): QuantitativeLanguage {
  const hard = scanPropositions(text, referenceTitles).filter((p) => p.confidence === 'hard');
  if (hard.length) {
    return {
      kind: 'quantitative',
      token: hard[0]!.token,
      rule: `${hard[0]!.category}: ${hard[0]!.explanation}`,
    };
  }
  return {
    kind: 'non-quantitative',
    grammaticalUses: ['no hard quantitative proposition detected'],
  };
}

export type PropositionViolation = Proposition;

// --- Zero-cost assertions ---
const ZERO_COST = /\b(?:no|without|free of)\s+(?:fees?|costs?|charges?|interest|taxes)\b/gi;
const ARITHMETIC_RELATION =
  /\b(?:(?:multipl\w+|divid\w*)\b[^.!?;]{0,60}\bby|(?:split|divide|share|distribute)\b[^.!?;]{0,60}\bequally|equal\s+(?:shares?|payments?|amounts?|portions)|(?:savings|income|payment|balance)\s+(?:equals?|matches?)|(?:is|are|equals?)\s+(?:the\s+)?(?:sum|difference|product|quotient)\s+of)\b/gi;
