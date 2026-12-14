import type { ContentPlan } from './content-plan';
import type { NarrativeSlot } from './article-skeleton';

/** Literal, auditable fresh-contract checks. These do not certify arbitrary
 * semantics or rewrite reader copy. Older source/checkpoint behavior is kept. */
export function readerTaskBoundaryIssues(
  text: string,
  plan: ContentPlan,
  slot?: Pick<NarrativeSlot, 'sectionIndex' | 'readerPhase' | 'sourceFocus' | 'periodSource'>,
): string[] {
  if (
    ![
      'plain-slot@10',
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
  )
    return [];
  const issues: string[] = [];
  const kind = plan.readerPromise?.kind;
  const fresh12 = [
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
  ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
  const source = JSON.stringify(plan.objects.map((o) => o.block)).toLowerCase();
  const lists = plan.objects.flatMap((o) => (o.block.type === 'list' ? o.block.items : []));
  const first = (lists[0] ?? '').replace(/^(?:day|week|month|step)\s+\d+\s*[:.]?\s*/i, '');
  const hasNotes = plan.objects.some(
    (o) =>
      o.block.type === 'table' &&
      [...o.block.columns, ...o.block.rows.flat()].some((label) => /^notes?$/i.test(label)),
  );
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    if (source.includes(sentence.toLowerCase())) continue;
    if (
      fresh12 &&
      kind === 'REFERENCE' &&
      slot?.readerPhase === 'BEFORE_OBJECT' &&
      /\b(?:look for|find|inspect|read)\b[^.!?]{0,90}\b(?:guide['’]s Term column|(?:the|its) Meaning|Meaning (?:shown|given)|term in the guide)\b/i.test(
        sentence,
      )
    )
      issues.push(
        'Preparation identifies the question or term; consulting the guide’s Term/Meaning row belongs to the displayed reference task.',
      );
    if (
      fresh12 &&
      /\b(?:silence|pause)\b[^.!?]{0,80}\b(?:give|allow)\b[^.!?]{0,55}\b(?:thought|idea|feeling)\b[^.!?]{0,35}\b(?:surface|emerge)\b/i.test(
        sentence,
      )
    )
      issues.push(
        'A pause is not evidence of a psychological effect. Invite an actual observation or question instead of promising what silence brings out.',
      );
    if (
      fresh12 &&
      /\b(?:matters? more than|tells? you more than|list .*?matters? more than)\b/i.test(sentence)
    )
      issues.push(
        'A method or information-value ranking needs actual supporting evidence, not a reflective writing task.',
      );
    const mention =
      /\b(?:your|the|this|that) (?:own |personal )?(?:copy of (?:the |a )?)worksheet\b/i.exec(
        sentence,
      );
    if (
      mention &&
      kind !== 'WORKSHEET' &&
      !source.includes('worksheet') &&
      !/\bif you (?:have|keep|use|make)\b[^.!?]{0,65}\bworksheet\b/i.test(
        text.slice(0, text.indexOf(sentence) + mention.index + mention[0].length),
      )
    )
      issues.push(
        'No worksheet is supplied. Describe a personal note or make an actual personal worksheet suggestion conditional.',
      );
    if (
      /\b(?:payer (?:is|as)|identify the payer as) (?:a )?person(?: or role)?\b|\bperson or role rather than (?:a )?figure\b/i.test(
        sentence,
      )
    )
      issues.push(
        'Apply the field role naturally by naming who pays; do not explain internal person-versus-number typing in reader prose.',
      );
    if (
      /\b(?:entries|cells|fields|figures)\b[^.!?]{0,45}\b(?:stay|remain|kept)\b[^.!?]{0,30}\b(?:as (?:you )?recorded|unchanged|unaltered)\b/i.test(
        sentence,
      )
    )
      issues.push(
        'Personal entries are editable. Develop the actual reader task instead of padding it with immutable-entry instructions.',
      );
    if (
      kind === 'WORKSHEET' &&
      hasNotes &&
      /\b(?:not inside (?:its|the) fields|keep (?:that |the |your )?note separate from the worksheet|notes? (?:must|should) (?:stay|remain|be) outside)\b/i.test(
        sentence,
      )
    )
      issues.push(
        'The personal worksheet has a Notes field. Do not forbid using it or force contextual notes outside the form.',
      );
    if (
      slot?.readerPhase === 'AFTER_OBJECT' &&
      ['SCHEDULE', 'CHALLENGE'].includes(kind ?? '') &&
      /\b(?:pick up|begin|start|move (?:on )?to|carry (?:on|forward) to)\b[^.!?]{0,35}\b(?:the )?next (?:period|day|week|month)\b/i.test(
        sentence,
      )
    )
      issues.push(
        'This application follows the final displayed period. Do not invent a further period; develop completed-result context.',
      );
    if (
      slot?.readerPhase === 'BEFORE_OBJECT' &&
      kind === 'CATEGORY_SET' &&
      /\b(?:write|record|enter|copy)\b[^.!?]{0,40}\b(?:full )?category name\b[^.!?]{0,30}\bbeside\b/i.test(
        sentence,
      )
    )
      issues.push(
        'Preparation makes cost information available. Assigning and writing the new category belongs after using the category object.',
      );
    if (
      slot?.readerPhase === 'BEFORE_OBJECT' &&
      kind === 'WORKSHEET' &&
      /\b(?:copy|write|enter)\b[^.!?]{0,80}\b(?:into|beside|in) (?:the )?[a-z -]{0,40}field\b/i.test(
        sentence,
      )
    )
      issues.push(
        'Preparation makes an entry available; filling its named worksheet field belongs to the displayed worksheet task.',
      );
    if (kind === 'ARTIFACT_OPTIONAL') {
      if (
        /\b(?:every|any|each) (?:budget )?change\b[^.!?]{0,45}\btrades? (?:something|a thing) away\b/i.test(
          sentence,
        )
      )
        issues.push(
          'Relabeling or documenting a budget need not trade money away. A universal tradeoff claim needs its actual quantitative scope.',
        );
      if (
        !/\b(?:ask|check) (?:whether|if)|\?/.test(sentence) &&
        /\b(?:histories|history|pressures|expectations|assumptions)\b[^.!?]{0,75}\b(?:shape|determine|drive|cause)\b[^.!?]{0,55}\b(?:speak|hear|feel|respond|act)\b/i.test(
          sentence,
        )
      )
        issues.push(
          'A psychological cause is not established by a writing task. Ask/check the person’s actual meaning rather than assert that mechanism.',
        );
      if (
        /\b(?:each|every) (?:mark|scratch|scuff)\b[^.!?]{0,50}\b(?:points to|proves|shows)\b[^.!?]{0,55}\b(?:moment|history|handling|life)\b/i.test(
          sentence,
        )
      )
        issues.push(
          'Physical traces do not establish an unwitnessed event or its cause. Use actual personal knowledge or a question instead.',
        );
    }
  }
  if (
    slot?.readerPhase === 'BEFORE_OBJECT' &&
    ['SCHEDULE', 'CHALLENGE'].includes(kind ?? '') &&
    /^list\b/i.test(first) &&
    /\byou can (?:start by )?(?:list(?:ing)?|note|name)\b/i.test(text) &&
    /\b(?:ready|move)\b[^.!?]{0,50}\bfirst period\b/i.test(text)
  )
    issues.push(
      'Do not complete the first period’s listing and then say that same period can begin. Prepare the information without performing the period action.',
    );
  if (
    slot?.readerPhase === 'AFTER_OBJECT' &&
    kind === 'STEP_PROCESS' &&
    /\bamount each person agreed to cover\b/i.test(text) &&
    !/\b(?:agreed share|contribution|allocate|allocation|split)\b/i.test(source)
  )
    issues.push(
      'A reconciled total does not allocate personal shares. Describe the completed total’s scope without adding contribution amounts.',
    );
  return [...new Set(issues)];
}

/** Personal ease is a chosen subjective criterion, not a method ranking.
 * Only QA's matching copy changes; the paid paragraph remains untouched. */
export function personalEaseChoiceCopy(sentence: string): string {
  return sentence.replace(/\b(?:person|someone) you (?:talk|speak) with most easily\b/gi, (match) =>
    match.replace(/most easily/i, 'by your personal choice'),
  );
}

/** A reader’s felt ease is a subjective question, not a population or method
 * ranking. Matching-only projection retains the paid original sentence. */
export function subjectiveEaseQuestionCopy(sentence: string): string {
  return sentence.replace(
    /\b(?:which|what)\b[^.!?]{0,100}\bfeels? easiest\b(?=[^.!?]*\?)/gi,
    (match) => match.replace(/easiest/i, 'clear by your own preference'),
  );
}
