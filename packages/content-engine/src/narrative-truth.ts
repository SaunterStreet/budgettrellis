import type { ContentPlan } from './content-plan';
import type { NarrativeSlot } from './article-skeleton';
import { sourceUseContext } from './narrative-use-context';
import { comparisonRecapIssues } from './comparison-recap';
import { frequencyAssertionCopy, readerFrequencyQuestionCopy } from './personal-lookup-language';
import {
  readerTaskBoundaryIssues,
  personalEaseChoiceCopy,
  subjectiveEaseQuestionCopy,
} from './reader-task-boundary';
import { readerCopyQualityIssues } from './reader-copy-quality';

/** A narrow purpose check: generic instructions need an actual subject from
 * the request. This cannot certify usefulness or infer synonyms/importance. */
export function openingPurposeIssues(text: string, plan: ContentPlan): string[] {
  if (
    ![
      'plain-slot@7',
      'plain-slot@8',
      'plain-slot@9',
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
  const structural = new Set(
    'a an the to of for in on before after how why what which your own personal simple practical guide reference calculation calculator savings goal step steps routine plan planning schedule decision rule challenge check checks tracker term terms category categories budget money cost costs spending expense expenses record records label labels handoff use using and or with first second third four five six seven eight nine ten'.split(
      ' ',
    ),
  );
  const subject = (plan.topicTitle.toLowerCase().match(/[a-z]+/g) ?? []).filter(
    (word) => word.length >= 4 && !structural.has(word),
  );
  const prose = new Set(text.toLowerCase().match(/[a-z]+/g) ?? []);
  return subject.length && !subject.some((word) => prose.has(word))
    ? [
        'Opening needs the actual requested subject, rather than generic instructions about periods, actions, conditions or records.',
      ]
    : [];
}

/** Additional checks for the new prose-only writer. They cannot certify all
 * natural-language truth; human source review remains an acceptance gate. */
export function narrativeTruthIssues(
  paragraphs: readonly string[],
  plan: ContentPlan,
  slot?: Pick<NarrativeSlot, 'sectionIndex' | 'readerPhase' | 'sourceFocus' | 'periodSource'>,
): string[] {
  const issues: string[] = [];
  const unordered =
    plan.objects.some((o) => o.block.type === 'list' && !o.block.ordered) &&
    !plan.objects.some((o) => o.block.type === 'list' && o.block.ordered);
  const namesOnly = plan.objects.some(
    (o) =>
      o.block.type === 'list' &&
      o.block.items.every(
        (item) =>
          item.split(/\s+/).length <= 6 &&
          !/\b(?:check|review|confirm|mark|record|add|gather|sort|match|keep|move|pay|if|when|because)\b/i.test(
            item,
          ),
      ),
  );
  const sourceText = JSON.stringify(plan.objects.map((o) => o.block)).toLowerCase();
  const fresh6 = [
    'plain-slot@6',
    'plain-slot@7',
    'plain-slot@8',
    'plain-slot@9',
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
  ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
  const fresh13 = [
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
  const fresh11 =
    plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@11' ||
    [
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
  const fresh10 = fresh11 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@10';
  const fresh9 = fresh10 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@9';
  const fresh8 = fresh9 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@8';
  for (const text of paragraphs) {
    if (fresh11) issues.push(...readerCopyQualityIssues(text, plan));
    issues.push(...readerTaskBoundaryIssues(text, plan, slot));
    if (fresh9) {
      if (/\b(?:fieldRoles|PERSON_OR_ROLE|MONEY_ENTRY|CONTEXT_NOTE|EXACT_LABEL)\b/.test(text))
        issues.push('Literal role metadata guides the writer; it must not appear in reader prose.');
      if (
        plan.readerPromise?.kind === 'DECISION_RULE' &&
        /\bif\b[^.!?]{0,100}\b(?:one|either|any)\b[^.!?]{0,45}\b(?:input|answer|criterion|condition)s?\b[^.!?]{0,45}\b(?:unknown|unconfirmed|unresolved)\b[^.!?]{0,140}\b(?:leave|keep|mark)\b[^.!?]{0,35}\b(?:choice|decision|outcome)\b[^.!?]{0,25}\b(?:blank|unresolved|open)\b/i.test(
          text,
        )
      )
        issues.push(
          'Code owns unknown-input rules. Do not assert that any unknown input prevents a choice; an inactive input may be unknown in a complete matching condition.',
        );
      if (
        plan.readerPromise?.kind === 'WORKSHEET' &&
        slot?.sectionIndex === null &&
        /\b(?:work out|calculate|determine|show)\b[^.!?]{0,70}\b(?:how[^.!?]{0,30}(?:costs?|amounts?) (?:divide|split)|each (?:person|member)(?:\u2019s|'s)? share|cost (?:division|allocation))\b/i.test(
          text,
        )
      )
        issues.push(
          'A blank record does not supply a cost-division/allocation operation. Situate recording its named entries without promising an unowned calculation.',
        );
      if (slot?.readerPhase === 'AFTER_OBJECT') {
        const actions = slot.sourceFocus
          ? [slot.sourceFocus.entry]
          : plan.objects.flatMap((object) =>
              object.block.type === 'list' ? object.block.items : [],
            );
        for (const entry of actions) {
          const action = entry
            .replace(/^(?:day|week|month|phase|step)\s+\d+\s*[:.]?\s*/i, '')
            .toLowerCase()
            .replace(/[.!?]$/, '');
          const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          if (new RegExp(`\\byou can(?: also)? ${escape(action)}\\b`, 'i').test(text))
            issues.push(
              'Application records a completed source action’s context; it must not perform that same action again.',
            );
        }
      }
      for (const sentence of text.split(/(?<=[.!?])\s+/)) {
        if (sourceText.includes(sentence.toLowerCase())) continue;
        if (
          /\byou can (?:answer|finish|complete|fill|write|record|log)\b[^.!?]{0,65}\bin (?:just |only )?(?:a few|a couple of|one|a) (?:seconds?|minutes?|moments?)\b/i.test(
            sentence,
          )
        )
          issues.push(
            'A completion-time promise needs actual retained evidence; a reader-controlled recording task provides none.',
          );
        if (
          /\b(?:makes?|making|keeps?|keeping|becomes?|becoming)\b[^.!?]{0,70}\b(?:easier to (?:recall|remember|fill|complete|record)|automatic|second nature)\b/i.test(
            sentence,
          )
        )
          issues.push(
            'Guaranteed recall, filling ease or automatic habits need retained evidence, not a format label or a suggested recording action.',
          );
        if (
          /\b(?:leave|keep)\b[^.!?]{0,45}\b(?:cells?|fields?|entries|figures?)\b[^.!?]{0,35}\b(?:as you entered|unchanged|unaltered)\b/i.test(
            sentence,
          )
        )
          issues.push(
            'Immutable article source is not a requirement to keep personal entries unchanged. Omit that copy-permission padding and develop the actual context.',
          );
        if (
          /\b(?:expectations?|assumptions?|habits?)\b[^.!?]{0,90}\b(?:decide|determine|control|steer)\b[^.!?]{0,75}\b(?:hear|heard|land|notice|conversation|response)\b/i.test(
            sentence,
          )
        )
          issues.push(
            'A psychological causal rule is not established by an editorial heading. Offer a personal observation/question without asserting that mechanism.',
          );
        if (
          /\b(?:a|the|every|any) new [a-z-]+\b[^.!?]{0,70}\b(?:begins? its (?:life|history) with|has no (?:history|past|context)|lacks? (?:history|context))\b/i.test(
            sentence,
          )
        )
          issues.push(
            'Newness alone does not establish an object’s complete history or lack of personal context. Describe the actual known story rather than a universal class difference.',
          );
        if (
          !plan.objects.length &&
          /\b(?:a|the|your|this|that) (?:journal|record|notebook|spending log|personal log)\b[^.!?]{0,140}\b(?:does not|doesn't|cannot|can't|never)\b[^.!?]{0,55}\b(?:total|sum|compare|calculate|hold|contain|record|store)\b/i.test(
            sentence,
          )
        )
          issues.push(
            'A configurable personal record has no unowned universal storage/arithmetic restriction. Describe the reader’s chosen use without inventing that limitation.',
          );
        if (
          !plan.objects.length &&
          /\b(?:set up|create|build|draw|make)\b[^.!?]{0,65}\b(?:two|three|four|five|six|seven|eight|nine|ten) columns\b/i.test(
            sentence,
          )
        )
          issues.push(
            'Prose cannot introduce a complete unplanned structured worksheet. Serve the editorial task without inventing source-owned cardinality and fields.',
          );
        if (/\b(?:payer|contribution owner) figure\b/i.test(sentence))
          issues.push(
            'A payer or contribution owner names a person/role, not a numeric money figure. Keep the field’s actual role.',
          );
      }
      const firstAction =
        slot?.sourceFocus?.entry ??
        plan.objects.flatMap((object) =>
          object.block.type === 'list' ? object.block.items : [],
        )[0] ??
        '';
      const namesFromPersonalKnowledge =
        /^(?:(?:day|week|month|phase|step)\s+\d+\s*[:.]?\s*)?(?:list|name|identify)\b/i.test(
          firstAction,
        ) &&
        !/\b(?:receipts?|documents?|records?|evidence|verified|confirmed|amounts?|prices?|totals?|balances?|payments?)\b/i.test(
          firstAction,
        );
      if (
        namesFromPersonalKnowledge &&
        /\b(?:no|cannot find any|without a) (?:record|receipt|document|evidence)\b[^.!?]{0,85}\b(?:rather than a confirmed|not a confirmed|unconfirmed|only documented)\b|\blist\b[^.!?]{0,45}\breflects? what your records show rather than what you remember\b/i.test(
          text,
        )
      )
        issues.push(
          'A suggested document is not a new prerequisite for naming an item the reader knows. Preserve all/every and personal knowledge; lack of paperwork is not automatically an unknown entry.',
        );
    }
    if (slot?.sectionIndex === null) issues.push(...openingPurposeIssues(text, plan));
    if (
      [
        'plain-slot@5',
        'plain-slot@6',
        'plain-slot@7',
        'plain-slot@8',
        'plain-slot@9',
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
      ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
      /\b(?:canonical|code[- ]owned|reader[- ]owned|sourceFocus|goalDollars|displayed source|source entry)\b/i.test(
        text,
      )
    )
      issues.push('Reader prose must not expose construction terminology or raw source keys.');
    if (fresh6) {
      issues.push(...comparisonRecapIssues(text, plan));
      if (
        !/[.!?]["'’”)]*$/.test(text.trim()) ||
        /\b(?:and|or|because|if|unless|the|a|an|whether)\s*[.!?]*["'’”)]*\s*$/i.test(text)
      )
        issues.push(
          'Narrative needs complete sentences with intact terminal punctuation, not a truncated or dangling ending.',
        );
      if (
        /\b(?:sourceUseContext|OPTIONAL_EXAMPLE|STATIC_WORKED_EXAMPLE|CONFIRMED_INPUT_DECISION)\b/.test(
          text,
        )
      )
        issues.push('Raw construction context must not appear in reader prose.');
      const temporal = sourceUseContext(plan)
        .temporalFieldLabels.map((field) => field.label)
        .join(' ');
      if (
        /\b(?:expected|planned|estimated|intended)\b/i.test(temporal) &&
        !/\b(?:actual|paid|spent|received)\b/i.test(temporal) &&
        /\b(?:record|pass along|hand off|report|summari[sz]e)\b[^.!?]{0,70}\b(?:what you(?: have)? spent|(?:your )?actual spending|what you paid|(?:your )?paid costs)\b/i.test(
          text,
        ) &&
        !/\b(?:expected|planned|estimated|forecast|intended|compare|compared|basis|estimate)\b/i.test(
          text,
        )
      )
        issues.push(
          'A planned/expected amount field cannot be presented as recording completed actual spending. Preserve its exact temporal role.',
        );
      if (
        plan.objects.some((object) => object.block.type === 'example' && object.block.check) &&
        /\b(?:the|this|that) (?:calculation|example|calculator)\b[^.!?]{0,40}\b(?:uses?|takes?|accepts?|returns?|produces?|gives?)\b[^.!?]{0,65}\b(?:you|your|supply|enter|inputs?)\b/i.test(
          text,
        ) &&
        !/\b(?:separate|personal|your own) (?:calculator|spreadsheet)\b/i.test(text)
      )
        issues.push(
          'A static worked example cannot consume the reader’s supplied figures. Identify a separate personal calculator/spreadsheet for that application.',
        );
      if (plan.readerPromise?.kind === 'REFERENCE') {
        const reference = plan.objects.find((object) => object.block.type === 'table')?.block;
        if (reference?.type === 'table' && reference.rows.length > 1) {
          for (const sentence of text.split(/(?<=[.!?])\s+/)) {
            const term = reference.rows[0]?.[0] ?? '';
            const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            if (
              term &&
              new RegExp(
                `\\b(?:then|first|start by|begin by)\\b[^.!?]{0,40}\\b(?:find|locate|look up)\\b[^.!?]{0,30}${escaped}\\b`,
                'i',
              ).test(sentence) &&
              !/\b(?:for example|for instance)\b/i.test(sentence) &&
              !new RegExp(`\\bif\\b[^.!?]{0,35}${escaped}\\b`, 'i').test(sentence)
            )
              issues.push(
                'Reference lookup must follow the term the reader needs. A first-member focus is an optional example, not a required starting term.',
              );
          }
        }
      }
    }
    if (fresh8) {
      const map = plan.briefSnapshot.contentPackage?.decisionMap;
      const decision = plan.briefSnapshot.contentPackage?.centralSource?.block;
      const hasInactiveInput =
        map &&
        decision?.type === 'table' &&
        decision.rows.some((row) => map.inputs.some((input) => !(row[0] ?? '').includes(input)));
      if (
        hasInactiveInput &&
        (slot?.readerPhase === 'BEFORE_OBJECT' || /\bbefore\b/i.test(text)) &&
        /\b(?:confirm|verify|check|know)\b[^.!?]{0,35}\b(?:both|all|every|the two)\b[^.!?]{0,35}\b(?:inputs?|criteria|conditions?|answers?)\b/i.test(
          text,
        ) &&
        !/\b(?:for the|for a|for your) (?:applicable|matching|selected|specific) (?:condition|branch)\b/i.test(
          text,
        )
      )
        issues.push(
          'Some exact decision branches do not use every input. Confirm the inputs needed for the applicable complete condition; do not make an inactive unknown input a prerequisite for all outcomes.',
        );
      if (
        slot?.readerPhase === 'OPENING' &&
        /\b(?:start by|begin by|first)\s+(?:gathering|collecting|opening|writing|recording|annotating|listing)\b/i.test(
          text,
        )
      )
        issues.push(
          'The opening situates the task; preparation or annotation belongs in its assigned later section.',
        );
      for (const sentence of text.split(/(?<=[.!?])\s+/)) {
        if (sourceText.includes(sentence.toLowerCase())) continue;
        const negates = /\b(?:does not|do not|doesn't|don't|cannot|can't|never|not proof)\b/i.test(
          sentence,
        );
        if (
          !negates &&
          /\b(?:payment records?|bank statements?|transaction records?)\b/i.test(sentence) &&
          /\b(?:confirm|prove|establish)\b[^.!?]{0,50}\b(?:current rent|contract|what (?:the |your )?payment covers)\b/i.test(
            sentence,
          )
        )
          issues.push(
            'A payment/transaction record establishes the paid transaction, not contractual rent or what the payment covers. Confirm contractual scope from its actual terms.',
          );
        if (
          !negates &&
          /\b(?:contribution logs?|running balances?)\b/i.test(sentence) &&
          /\b(?:where|location)\b[^.!?]{0,45}\b(?:money|funds|cash)\b[^.!?]{0,25}\b(?:sits?|held|located|kept)\b/i.test(
            sentence,
          )
        )
          issues.push(
            'A contribution log or recorded balance is not proof of where actual money is held. Keep record and funds-location roles distinct.',
          );
        if (
          !negates &&
          /\b(?:list|lists)\b/i.test(sentence) &&
          /\b(?:two|both) figures\b/i.test(sentence) &&
          !/\b(?:price|cost|total|amount) of (?:the |your )?(?:list|purchases)\b/i.test(sentence)
        )
          issues.push(
            'A purchase list is not a numerical figure. Name an actual source-supported price/total operand instead of claiming the list itself is a number.',
          );
        if (
          !negates &&
          /\b(?:plain|simple|blank|this|that|the) (?:format|form|record|note|entry)\b[^.!?]{0,55}\b(?:makes?|keeps?|ensures?|guarantees?)\b[^.!?]{0,45}\b(?:easy|easier|flexible|fast|faster|quick|quicker)\b/i.test(
            sentence,
          )
        )
          issues.push(
            'A record format does not establish guaranteed ease, flexibility or speed. Describe reader-controlled use without asserting an unsupported benefit.',
          );
      }
      if (
        slot?.readerPhase === 'BEFORE_OBJECT' &&
        plan.readerPromise?.kind === 'REFERENCE' &&
        /\b(?:write|add|record)\b[^.!?]{0,35}\b(?:note|explanation)\b[^.!?]{0,70}\b(?:how you|used|applied|meaning)\b/i.test(
          text,
        )
      )
        issues.push(
          'Before a reference lookup, prepare the term/question to check. A note about how you applied its meaning belongs after the lookup.',
        );
    }
    if (
      [
        'plain-slot@7',
        'plain-slot@8',
        'plain-slot@9',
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
    ) {
      for (const sentence of text.split(/(?<=[.!?])\s+/)) {
        if (sourceText.includes(sentence.toLowerCase())) continue;
        if (
          /\b(?:the|a|your|our) (?:usual|normal|typical) (?:instinct|response|reaction|habit|behavio[u]?r)\b|\b(?:filling|writing|recording|completing|logging)\b[^.!?]{0,45}\b(?:takes?|requires?) (?:only |just )?(?:a |one |a few )?(?:moments?|seconds?|minutes?)\b|\b(?:note|entry|journal|record)\b[^.!?]{0,70}\b(?:tells you|helps you remember|reveals|shows|captures)\b[^.!?]{0,45}\b(?:more|better)\b[^.!?]{0,35}\bthan\b/i.test(
            sentence,
          )
        )
          issues.push(
            'Behavioral norms, completion-time and recall comparisons require exact evidence; optional reflection supplies none.',
          );
      }
    }
    if (
      [
        'plain-slot@4',
        'plain-slot@5',
        'plain-slot@6',
        'plain-slot@7',
        'plain-slot@8',
        'plain-slot@9',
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
    ) {
      for (const sentence of text.split(/(?<=[.!?])\s+/)) {
        if (sourceText.includes(sentence.toLowerCase())) continue;
        if (
          /\b(?:often|most likely|more likely|least likely|most easily|easiest)\b/i.test(
            fresh13
              ? readerFrequencyQuestionCopy(
                  subjectiveEaseQuestionCopy(personalEaseChoiceCopy(sentence)),
                ).replace(/\bhow\s+often\b/gi, 'frequency')
              : fresh10
                ? personalEaseChoiceCopy(sentence).replace(/\bhow\s+often\b/gi, 'frequency')
                : fresh6
                  ? sentence.replace(/\bhow\s+often\b/gi, 'frequency')
                  : sentence,
          )
        )
          issues.push(
            'Probability, frequency or ease rankings need exact retained evidence.' +
              ([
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
                ? ` Unsupported sentence: “${sentence}”`
                : ''),
          );
        if (/\b(?:two of you|both days|both weekends)\b/i.test(sentence))
          issues.push(
            'Narrative cannot supply an unowned participant count or attendance duration.',
          );
        if (
          /\b(?:bank|card|account) statement\b/i.test(sentence) &&
          /\b(?:set aside|earmarked|reserved for)\b/i.test(sentence)
        )
          issues.push(
            'A transaction statement does not establish earmarked purpose or available funds.',
          );
        if (
          /\b(?:planned|intended|expected) (?:contribution|gift|donation)\b/i.test(sentence) &&
          /\b(?:set aside|already available|funds available)\b/i.test(sentence)
        )
          issues.push(
            'A planned contribution does not establish money already set aside or available.',
          );
      }
    }
    if (
      [
        'plain-slot@3',
        'plain-slot@4',
        'plain-slot@5',
        'plain-slot@6',
        'plain-slot@7',
        'plain-slot@8',
        'plain-slot@9',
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
    ) {
      for (const sentence of text.split(/(?<=[.!?])\s+/)) {
        if (
          unordered &&
          /\b(?:in (?:their |the |that )?(?:displayed |listed |same )?order|in sequence)\b/i.test(
            sentence,
          ) &&
          !(
            ['plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(
              plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
            ) &&
            /\b(?:can|could|may|might)\s+(?:sit|stay|be (?:kept|stored|filed))\b[^.!?]{0,110}\bin (?:the )?order (?:you|they|we) (?:already |previously )?(?:filed|stored|recorded)\b/i.test(
              sentence,
            ) &&
            !/\b(?:must|required|follow|work through|perform|complete|carry out)\b/i.test(sentence)
          ) &&
          !/\b(?:no required|not required|need not|do not|don't|never)\b/i.test(sentence)
        )
          issues.push('Independent source prompts do not establish a required sequence.');
        if (
          /\b(?:that|this|single|specific)\s+(?:detail|entry|record|figure)\b[^.!?]{0,65}\b(?:decides|proves|settles|establishes)\b/i.test(
            sentence,
          ) &&
          !/\b(?:does not|doesn't|cannot|can't|never)\b/i.test(sentence) &&
          !sourceText.includes(sentence.toLowerCase())
        )
          issues.push(
            'A suggested personal-record check does not prove or decide an unowned conclusion.',
          );
        if (
          plan.readerPromise?.kind === 'COMPARISON' &&
          /\bcomparison\b[^.!?]{0,35}\b(?:only (?:becomes|is) useful|requires? you to have|needs? both)\b/i.test(
            sentence,
          ) &&
          !sourceText.includes(sentence.toLowerCase())
        )
          issues.push('Comparing options does not require already keeping both record formats.');
      }
    }
    if (
      /\b(?:inserted|code[- ]owned|canonical)\s+(?:list|table|source|object|utility|schedule|checklist)\b|\bnarrative slot\b/i.test(
        text,
      )
    )
      issues.push('Internal article construction instructions leaked into reader prose.');
    if (
      unordered &&
      /\b(?:in the order (?:given|shown|listed)|follow the sequence|work (?:from )?top to bottom)\b/i.test(
        text,
      )
    )
      issues.push('An unordered source does not establish a required sequence.');
    if (
      (fresh9
        ? /\b(?:usually|typically|commonly|rarely|seldom|tend(?:s)? to)\b/i
        : /\b(?:usually|typically|commonly|tend(?:s)? to)\b/i
      ).test(
        fresh13
          ? frequencyAssertionCopy(readerFrequencyQuestionCopy(text))
          : fresh9
            ? frequencyAssertionCopy(text)
            : text,
      )
    )
      issues.push(
        'Narrative frequency claims require retained evidence, not an explanatory guess.',
      );
    if (
      unordered &&
      ['COUNTED_LIST', 'CATEGORY_SET'].includes(plan.readerPromise?.kind ?? '') &&
      /\b(?:protect|fund|pay|prioritize|cover)\b[^.!?]{0,60}\bfirst\b/i.test(text)
    )
      issues.push('Independent category names do not establish a financial priority rule.');
    if (namesOnly) {
      const claims =
        text.match(
          /\b(?:(?:weakens|softens|hardens|absorbs moisture)|(?:can|will) (?:protect|cushion|brace|prevent damage)|(?:is|are) (?:un)?suitable for|provides? (?:better )?protection|(?:is|are) (?:waterproof|rigid|durable|safe))\b/gi,
        ) ?? [];
      if (claims.some((claim) => !sourceText.includes(claim.toLowerCase())))
        issues.push(
          'A name-only source does not establish material properties, safety or performance. Verify actual requirements instead.',
        );
    }
    if (slot?.periodSource) {
      const action = slot.periodSource.entry.replace(
        /^(?:day|week|month|phase|step)\s+\d+\s*[:.]?\s*/i,
        '',
      );
      const verb = /^([a-z]+)\b/i.exec(action)?.[1]?.toLowerCase();
      if (verb && !/^(?:do not|never|avoid|without)\b/i.test(action)) {
        const inflected = verb.endsWith('e') ? `${verb.slice(0, -1)}(?:e|ing)` : `${verb}(?:ing)?`;
        if (
          new RegExp(`\\b(?:without|avoid|do not|don't|never)\\s+${inflected}\\b`, 'i').test(text)
        )
          issues.push('Narrative negates the exact affirmative action assigned to this period.');
      }
    }
    if (
      /\b(?:people|planners|families|households|consumers|customers|budgets|costs|memberships|subscriptions)\b[^.!?]{0,60}\b(?:often|typically|commonly|usually|tend(?:s)? to)\b/i.test(
        text,
      ) ||
      /\b(?:the|a|another)\s+common\s+(?:mistake|strain|problem|habit|gap)\b/i.test(text)
    )
      issues.push(
        'Narrative asserts unverified population behavior or a common-problem claim. Describe reader-controlled use instead.',
      );
    if (plan.readerPromise?.kind === 'DECISION_RULE') {
      const uncertaintyMappings = [
        ...text.matchAll(
          /\b(?:unsure|uncertain|missing|unavailable|cannot verify|do not know|don't know)\b([^.!?]{0,140}?)\b(?:mark|treat|count|assume|record)\b([^.!?]{0,60}?)\b(?:no|not(?!\s+(?:yet\s+)?(?:known|verified|resolved))|false|unused|negative)\b/gi,
        ),
      ];
      if (
        uncertaintyMappings.some(
          (m) => !/\b(?:not|don't|never|avoid)(?:\s+(?:\w+ly|ever)){0,2}\s*$/i.test(m[1]!),
        )
      )
        issues.push(
          'Decision narrative converts unknown evidence into a negative condition. Keep uncertainty unresolved until verified; source rows alone own condition mappings.',
        );
      if (
        /\bpause\s+means\b[^.!?]{0,100}\b(?:stop paying|no payment|without paying|free|no charge)\b/i.test(
          text,
        )
      )
        issues.push(
          'An outcome label does not establish a product billing feature. Verify actual terms before interpreting an account action.',
        );
    }
  }
  return [...new Set(issues)];
}
