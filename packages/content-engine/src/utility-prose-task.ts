import type { Block } from './blocks';
import type { ContentPlan } from './content-plan';
/** A small prose unit retains its actual utility operation. Generic context
 * writing must not replace a preference, annotation or confirmed-input task. */
const APPLICATION: Record<string, string> = {
  COUNTED_LIST:
    'Describe one personal context detail attached to a suggestion the reader actually chose. Preserve its qualifications; do not search again, rank its benefits or repeat the complete suggestions.',
  CATEGORY_SET:
    'Describe an optional personal reason or context for assigning one recorded expense to an existing category. Keep that reason reader-chosen; do not define the category, promise consistent classifications or prescribe membership from a name alone.',
  CHECKLIST:
    'Describe the actual context of one completed check in a personal note. Name what the reader checked or who confirmed it, conditionally. Do not perform the check again or assume it was unresolved.',
  STEP_PROCESS:
    'Describe one actual completed action result and the personal context to record beside it. Do not repeat the action or routine, forecast benefits or require another step.',
  SCHEDULE:
    'Describe a completed period result and the reader’s own contextual note. Preserve the actual period and action; do not invent a further period, repeat preparation or predict what follows.',
  CHALLENGE:
    'Describe the personal context of an actual completed challenge action. Do not repeat the action, prescribe a further action or infer a benefit.',
  WORKSHEET:
    'Describe the reader’s own purpose or scope of one completed entry using its literal field role. Use an actual Notes field if present, otherwise a separate personal note. Do not invent a field or infer a debt, duty or available money from payment or intention.',
  TRACKER:
    'Describe one recorded entry’s actual personal context, using the supplied Notes field if present or a separate personal note. Payment alone does not establish a repayment agreement, debt or reimbursement. Do not repeat recording the entry or claim a memory benefit.',
  COMPARISON:
    'Describe one preference the reader could record on a visible comparison dimension. Make it their own choice grounded in their circumstances; do not restate row differences, count preparation steps or assert which option is better.',
  DECISION_RULE:
    'Describe the reader’s own confirmed input context beside their recorded choice, without assuming a choice was reached. Do not explain branches, defaults, unknown-input behavior or outcome mappings again.',
  CALCULATION:
    'Describe the reader’s own chosen purpose or scope beside a personal calculation result. Respect the source input roles and a partial versus full purchase goal. Do not repeat finding inputs, promise accuracy, or make the static example interactive.',
  REFERENCE:
    'Apply one literal local definition to a conditional personal entry or question. Explain the actual entry context; do not repeat the whole definition, invent a different meaning or merely prescribe copying the term.',
};
export function utilityProseTask(plan: ContentPlan, part: 'MAIN' | 'CONTEXT'): string {
  const task = APPLICATION[plan.readerPromise?.kind ?? ''];
  if (!task) throw Error('A utility prose task requires a supported sealed promise.');
  return part === 'MAIN'
    ? task + ' Leave the distinct clarification question to the next explanation.'
    : 'Ask one distinct personal clarification question about the accepted application, and describe the actual personal information needed to answer it. Use a real recipient only when the task calls for one; never require a recipient for every guide. Do not infer their needs from familiarity or experience. Do not repeat the accepted action, definition, source differences, search or annotation. The question must stand alone; never solicit an assistant reply.';
}

/** Positive operation only. Negative truth safeguards stay in system/review
 * instructions, rather than becoming an example of public reader copy. */
export function utilityParagraphOperation(plan: ContentPlan): string {
  if (
    ['plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(
      plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
    ) &&
    plan.readerPromise?.kind === 'CATEGORY_SET'
  )
    return 'Describe a personal note about an expense already assigned to the focused category. Develop its actual intended location, event, project or recipient context, conditionally; the classification is complete. Do not choose, assign, split, inspect or classify the expense again, redefine the category, or infer its scope from who paid.';
  if (plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@20') {
    const explanation: Record<string, string> = {
      COUNTED_LIST:
        'Explain one actual suggestion through a concrete conditional personal use. Keep its exact scope and qualifications; do not add a requirement, promise a benefit, or repeat the complete list.',
      CATEGORY_SET:
        'Explain a personal use of one existing category in the reader’s own cost record. Preserve the actual category name and reader-chosen context; do not invent a category definition or membership rule from its name.',
      COMPARISON:
        'Explain one retained difference on a visible dimension through the reader’s own use of the explicitly configured alternatives. Add a concrete conditional use case, not a full table recap, workflow count, additional feature or efficiency claim.',
      REFERENCE:
        'Explain one literal retained definition through a conditional personal entry or question. Preserve its exact meaning and scope; do not merely prescribe copying the label, invent a new meaning, or repeat the full reference.',
    };
    if (explanation[plan.readerPromise?.kind ?? '']) return explanation[plan.readerPromise!.kind]!;
  }
  const task = APPLICATION[plan.readerPromise?.kind ?? ''];
  if (!task) throw Error('A utility paragraph requires a supported sealed promise.');
  return task.split(/(?<=[.])\s+/)[0]!;
}

/** Some routines begin by gathering/reading records themselves. Requiring
 * that same preparation before the object contradicts their first action. */
export function preparationProseTask(
  plan: ContentPlan,
  part: 'MAIN' | 'CONTEXT',
): string | undefined {
  if (
    !sourceStartsWithPreparation(
      plan.readerPromise?.kind ?? '',
      plan.objects.map((o) => o.block),
      [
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
      ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? ''),
      [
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
      ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? ''),
    )
  )
    return;
  if (
    [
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
    return 'Explain the actual personal occasion for using the full routine. Leave gathering, opening, reading and checking inputs to its displayed preparation action. Preserve all/every/only coverage: do not choose a narrower category, record subset or timeframe unless the source itself supplies that scope. Develop the reader’s occasion without inventing a deadline, benefit, prerequisite or fact about their records.';
  return part === 'MAIN'
    ? 'Identify the personal situation and the particular record or period to which you intend to apply this routine. Develop a conditional personal choice of scope, without gathering, opening, reading or checking the source inputs: a displayed action already covers that preparation. Do not invent prerequisites or facts about the record.'
    : 'Ask one personal question that clarifies the intended scope or actual occasion for using the routine. Describe the reader’s self-chosen context needed to answer it, without repeating that scope choice or gathering, opening, reading or checking inputs outside their canonical action.';
}

export function sourceStartsWithPreparation(
  kind: string,
  blocks: readonly Block[],
  includeVerification = false,
  includePeriodPreparation = false,
): boolean {
  if (!['CHECKLIST', 'STEP_PROCESS', 'SCHEDULE', 'CHALLENGE'].includes(kind)) return false;
  if (includePeriodPreparation && ['SCHEDULE', 'CHALLENGE'].includes(kind))
    return blocks
      .flatMap((b) => (b.type === 'list' ? b.items : []))
      .some((entry) =>
        /^(?:gather|collect|locate|find|open|read|review|check|confirm|verify)\b/i.test(
          entry.replace(/^(?:Day|Week|Month|Phase)\s+\d+\s*:\s*/i, ''),
        ),
      );
  const first = blocks
    .flatMap((b) => (b.type === 'list' ? b.items : []))[0]
    ?.replace(/^(?:Day|Week|Month|Step)\s+\d+\s*:\s*/i, '');
  return Boolean(
    first &&
    (/^(?:gather|collect|locate|find|open|read|review|check)\b/i.test(first) ||
      (includeVerification && /^(?:confirm|verify)\b/i.test(first))),
  );
}

/** One exact source element, explained beside its complete code-owned object.
 * These operations grant no new factual authority or outcome mapping. */
export function centralExplanationTask(plan: ContentPlan): string {
  const tasks: Record<string, string> = {
    COUNTED_LIST:
      'Explain one actual suggestion through a concrete conditional personal use. Keep its exact scope and qualifications; do not repeat the complete list or invent eligibility rules.',
    CATEGORY_SET:
      'Explain the use of one exact category name in the reader’s own cost record. Keep their personal context conditional; do not invent definitions or membership rules from a label.',
    REFERENCE:
      'Explain one literal retained definition through a concrete conditional personal entry. Preserve the definition’s complete scope and meaning; do not repeat the full reference or invent a different meaning.',
    COMPARISON:
      'Explain one retained difference on a visible dimension through a concrete conditional use of the configured alternatives. Do not recap every dimension, invent features, count workflow steps or claim one option is better.',
    CHECKLIST:
      'Explain one exact check through a concrete conditional personal situation. Preserve its full action, object and qualifiers; do not repeat all checks or add a completion requirement.',
    STEP_PROCESS:
      'Explain one exact action through a concrete conditional personal situation. Keep its original scope and position; do not repeat the sequence or create a new prerequisite, consequence or next step.',
    TRACKER:
      'Explain how one literal field relates to the reader’s own entry for its named period. Keep unknown personal facts conditional and do not fill the tracker, redefine Cost, aggregate entries or prescribe an accounting rule.',
    WORKSHEET:
      'Explain how one literal field relates to the reader’s own entry. Use only the field’s actual role, without filling it or inferring a financial responsibility, debt or available money.',
    SCHEDULE:
      'Explain one exact period action through a concrete conditional personal situation. Preserve its complete timing and scope; do not move it, repeat all periods or add an action outside the schedule.',
    CHALLENGE:
      'Explain one exact period action through a concrete conditional personal situation. Preserve its complete timing and scope; do not move it, repeat all periods or extend the challenge.',
    DECISION_RULE:
      'Explain one literal decision criterion through a concrete conditional personal circumstance. Do not select or paraphrase outcomes, invent an input default, narrow qualifications or repeat code-owned unknown-input instructions.',
    CALCULATION:
      'Explain the exact role of a displayed input in a reader’s own chosen goal and timeframe. Distinguish a savings goal from unrelated price or budget figures. Do not repeat arithmetic, give new quantities or turn the static example into a calculator.',
  };
  const task = tasks[plan.readerPromise?.kind ?? ''];
  if (!task) throw Error('Central explanation requires a supported sealed utility.');
  return (
    task +
    ' Explain this source element, not the source’s absent features or a generic note. Leave preparation and completed-result context to their separate paragraphs.'
  );
}
