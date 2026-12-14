/** Quantitative truth boundary, not a blacklist of quantitative vocabulary.
 * Roles are determined by units, predicates and noun classes. No sentence is
 * exempted as a whole: protected propositions are checked before free structure.
 */
export type QuantitativeLanguage =
  | { kind: 'quantitative'; token: string; rule: string }
  | { kind: 'non-quantitative'; grammaticalUses: string[] };
export type QuantitativeViolation = { text: string; token: string; rule: string };
const cardinal =
  '(?:\\d+(?:\\.\\d+)?|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|dozens?|a dozen|a few|few|several|a couple of|couple|pair|single)';
const ordinal =
  '(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|fifteenth|\\d+(?:st|nd|rd|th))';
const structuralNouns =
  '(?:buckets?|categories|category|rows?|columns?|cells?|questions?|answers?|steps?|parts?|stages?|points?|checklists?|lists?|items?|instructions?|sections?|headings?|anchors?|perspectives?|shifts?|habits?|choices?|ideas?|options?|goals?|priorities|priority|decisions?|milestones?|tasks?|templates?|budgets?|cycles?|windows?|accounts?|places?|reasons?|changes?|clarifications?|examples?|methods?)';
const temporalUnits =
  '(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?|pay cycles|pay periods)';
const re = (s: string, flags = 'i') => new RegExp(s, flags);
const normal = (s: string) => s.normalize('NFKC').replace(/[‐‑–—]/g, '-');
function sentenceViolation(raw: string): QuantitativeViolation | undefined {
  let t = raw;
  const hit = (rule: string, p: RegExp): QuantitativeViolation | undefined => {
    const m = t.match(p);
    return m ? { text: raw, token: m[0], rule } : undefined;
  };
  // A date can name a row/heading. A deadline/payment assertion cannot use this path.
  if (
    /^(?:(?:date|month|label|row|column)\s*:\s*)?(?:(?:january|february|march|april|may|june|july|august|september|october|november|december)(?:\s+\d{1,2},?)?(?:\s+\d{4})?|\d{4}-\d{2}-\d{2})[.!]?$/i.test(
      t.trim(),
    )
  )
    return;
  // Numbered headings/items and named phases describe the authored document only.
  t = t.replace(
    re(
      `^\\s*(?:(?:step|part|section|phase)\\s+(?:${cardinal}|${ordinal})\\s*[:.)-]?|(?:${cardinal}|${ordinal})[.)]\\s+)`,
    ),
    '',
  );
  // Conditional pay cadence and indefinite calendar locations describe a scenario, not elapsed time.
  if (/\b(?:if|whether|imagine)\s+(?:you\s+)?(?:(?:get|are)\s+)?paid\b/i.test(t))
    t = t.replace(
      /\b(?:more than )?(?:twice|once)\s+(?:a|per|in one calendar)\s+month\b/gi,
      ' schedule ',
    );
  t = t.replace(/\bon a day (?=when\b)/gi, ' on an occasion ');
  t = t.replace(
    /\b(?:rather than|instead of|beats)\s+(?:a|an)\s+(?:day|week|month|year)\s+of\b/gi,
    ' contrasting experience ',
  );
  const protectedRules: [string, RegExp][] = [
    ['money', /[$€£¥]\s*(?:[\d,.]+|[A-Z]\b)|\b(?:USD|EUR|GBP)\s*\d/i],
    [
      'money',
      re(
        `\\b(?:${cardinal}|a|an)\\s+(?:[a-z]+[- ]+)?(?:dollars?|cents?|euros?|pounds?)\\b(?!\\s+(?:amounts?|figures?|values?)\\b)`,
      ),
    ],
    ['unit-rate', /\b(?:earn|receive|get)\b[^.!?;]{0,40}\b(?:for every|for each|per)\s+dollar\b/i],
    [
      'asserted-schedule',
      /\b(?:payment|deposit|deadline|paycheck)\s+(?:is due|arrives|occurs|is paid)\b[^.!?;]*(?:monthly|weekly|every|january|february|march|april|may|june|july|august|september|october|november|december)/i,
    ],
    ['percentage-or-ratio', /[%‰]|\b(?:per cent|basis points?|bps)\b|\d\s*[:/÷=]\s*\d/i],
    [
      'percentage-or-ratio',
      re(
        `\\b${cardinal}\\s+(?:percent|percentage|in|out of|to)\\s*(?:${cardinal}|people|households|workers)?\\b`,
      ),
    ],
    [
      'population-claim',
      /\b(?:most|average|typical|median|majority of|many)\s+(?:[a-z-]+\s+){0,2}(?:households?|families|workers?|people|banks?|lenders?|utilities|companies|freelancers|advice)\b/i,
    ],
    [
      'empirical-count',
      re(
        `\\b(?:survey|study|research|report|data|source|banks?|employers?|households?|families|workers?|companies|lenders?)\\b[^.!?;]{0,60}\\b(?:has|contains|shows|found|reports|uses|offers|requires)\\b[^.!?;]{0,40}\\b(?:${cardinal}|${ordinal})\\b`,
      ),
    ],
    [
      'arithmetic-relation',
      /\b(?:(?:multipl\w*|divid\w*)\b[^.!?;]{0,60}\bby|(?:split|divide|share|distribute)\b[^.!?;]{0,60}\bequally|equal (?:shares|payments|amounts|portions)|(?:savings|income|payment|contribution|balance)\s+(?:equals?|matches?)|(?:is|are|equals?)\s+(?:the\s+)?(?:sum|difference|product|quotient|remainder)\s+of|(?:income|savings|salary|payment|balance|expenses|costs|contribution|amount|total)\s+(?:plus|minus|times)|proportional to|pro rata|prorated)\b/i,
    ],
    ['duration', re(`\\b(?:${cardinal}|a|an)[- ]+${temporalUnits}\\b`)],
    [
      'total-allocation',
      /\b(?:save|spend|invest|transfer|withdraw|deposit)\s+(?:all (?:of )?(?:your|the)|every|each|the entire|your entire)\s+(?:income|savings|salary|paycheck|bonus|balance|dollar)\b/i,
    ],
    [
      'zero-cost-assertion',
      /\b(?:no|without|free of)\s+(?:fees?|costs?|charges?|interest|taxes)\b/i,
    ],
  ];
  // Temporal vocabulary is free; an amount of elapsed time is not a cadence label.

  for (const [rule, p] of protectedRules) {
    if (rule === 'duration')
      t = t.replace(
        re(`\\b(?:every|each)\\s+(?:${cardinal}\\s+)?${temporalUnits}\\b`, 'gi'),
        ' cadence ',
      );
    const v = hit(rule, p);
    if (v) return v;
  }
  // These are grammatical compounds, not multiplication/fraction assertions.
  t = t.replace(/\bdouble[- ]check(?:s|ed|ing)?\b/gi, ' checking ');
  t = t.replace(
    /\bhalfway through (?:the |your |a )?(?:month|week|year|process|routine)\b/gi,
    (m) => (/\b(?:arrives?|paid|due|takes|equals?)\b/i.test(raw) ? m : ' relative position '),
  );
  // Conditional schedule vocabulary is descriptive, never a numeric payroll conversion.
  if (/\b(?:if|whether|imagine)\b/i.test(raw))
    t = t.replace(
      /\b(?:reviewed|checked|tested|read|written|repeated)\s+(?:twice|once)\b/gi,
      ' repeated procedure ',
    );
  const fraction = hit(
    'fraction-or-multiplier',
    /\b(?:half|halves|halve[ds]?|halving|halfway|double[ds]?|doubling|twice|triple[ds]?|tripling|thrice|twofold|threefold|(?:one|a)[- ]third|(?:one|a) quarter|quarters of)\b/i,
  );
  if (fraction) return fraction;
  // Numbers used as evidence for an outcome are not freed by a structural noun.
  const causal = hit(
    'quantified-outcome',
    re(
      `\\b${cardinal}\\b[^.!?;]{0,65}\\b(?:(?:saves?|reduces?|increases?|boosts?|cuts?|lowers?) (?:money|debt|income|savings|costs|expenses|returns)|guarantees?|proves?|results? in)\\b`,
    ),
  );
  if (causal) return causal;
  // Authored organization: a cardinal/ordinal modifies a structural noun, including
  // ordinary adjectival modifiers. No financial unit or amount is exempted above.
  t = t.replace(
    re(
      `\\b(?:${cardinal}|${ordinal})[- ]+(?:(?:spending|checking|savings|paycheck|simple|useful|important|deliberate|mapping|structural|right|small|common|biggest|more)\\s+){0,2}${structuralNouns}\\b`,
      'gi',
    ),
    ' structure ',
  );
  t = t.replace(
    re(`\\b(?:step|part|section|phase)\\s+(?:${cardinal}|${ordinal})\\b`, 'gi'),
    ' structure ',
  );
  // Definite dates in a hypothetical schedule label the author's example. No amounts
  // or factual deadlines have been admitted by this rule.
  if (/\b(?:if|imagine)\b/i.test(t))
    t = t.replace(re(`\\b(?:${ordinal})\\b`, 'gi'), ' date label ');
  // Singular "one" can stand in for a previously mentioned object. Exact physical
  // counts below still fail; ordinals/pronouns alone do not assert a measured truth.
  t = t.replace(
    /\b(?:between|before|after|until)\s+one\s+(?:deposit|paycheck|event)\b/gi,
    ' relative event ',
  );
  t = t.replace(
    /\b(?:pause|skip|defer|resume|restart)\b[^.!?;]{0,30}\bfor one (?:deposit|paycheck|cycle|event)\b/gi,
    ' procedural interval ',
  );
  t = t.replace(/\b(?:a few|few|several)\b/gi, ' indefinite ');
  t = t.replace(/\b(?:one|single|once|first|second|third|fourth|fifth|zero-based)\b/gi, (m) =>
    m.toLowerCase() === 'one' &&
    /\bone\s+(?:payment|deposit|paycheck|worker|person|household|bank)\b/i.test(t)
      ? m
      : ' reference ',
  );
  t = t.replace(/\bzero\s+(?:guilt|deliberation|judgment|pressure|friction)\b/gi, ' emphasis ');
  const remaining = hit('unbound-count-or-range', re(`\\b(?:${cardinal})\\b|[\\p{N}$€£¥%‰]`, 'iu'));
  if (remaining) return remaining;
  // Cadence words/month names alone are descriptors. World assertions need evidence.
  return hit(
    'asserted-schedule',
    /\b(?:payment|deposit|deadline|paycheck)\s+(?:is due|arrives|occurs|is paid)\b[^.!?]*(?:monthly|weekly|every month|january|february|march|april|may|june|july|august|september|october|november|december)/i,
  );
}
export function quantitativePropositions(
  text: string,
  referenceTitles: readonly string[] = [],
): QuantitativeViolation[] {
  const words = (s: string): string[] =>
    normal(s)
      .toLowerCase()
      .replace(/\bsaving(?:s)?\b/g, 'save')
      .match(/[$€£¥%‰]|[a-z]+|[0-9][0-9,.]*/g) ?? [];
  const labels = text.replace(/\{internal link:\s*([^}]+)\}/gi, (full, label: string) => {
    const w = words(label);
    const matches = referenceTitles.filter((title) => {
      const tw = words(title);
      const quantities = (tokens: string[]) =>
        tokens.filter((token) => /[0-9$€£¥%‰]/.test(token)).join('|');
      return (
        w.length >= 3 && quantities(w) === quantities(tw) && w.every((word) => tw.includes(word))
      );
    });
    return matches.length === 1 ? ' referenced article ' : full;
  });
  const t = normal(labels)
    .replace(/^\s*\d+[.)]\s+/, '')
    .replace(/\[([^\]]+)\]\(\/[^)]+\)/g, '$1');
  return t.split(/(?<=[.!?;])\s+(?=[A-Z"'])/).flatMap((s) => {
    const v = sentenceViolation(s);
    return v ? [v] : [];
  });
}
export function classifyQuantitativeLanguage(
  text: string,
  referenceTitles: readonly string[] = [],
): QuantitativeLanguage {
  const v = quantitativePropositions(text, referenceTitles)[0];
  return v
    ? { kind: 'quantitative', token: v.token, rule: v.rule }
    : {
        kind: 'non-quantitative',
        grammaticalUses: ['document-structure-or-non-assertive-language'],
      };
}
