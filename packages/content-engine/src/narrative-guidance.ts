import type { ContentPlan } from './content-plan';
export const DECISION_UNKNOWN_INPUT_GUIDANCE = 'Check unknown inputs before choosing.';
/** This protocol defines three-valued reading behavior without inventing or
 * paraphrasing any condition-to-outcome mapping. The table remains authoritative. */
export function decisionReadingProtocol(plan: ContentPlan): string | undefined {
  if (
    plan.briefSnapshot.contentPackage?.authoringVersion !== 'article-skeleton@3' ||
    plan.readerPromise?.kind !== 'DECISION_RULE'
  )
    return;
  if (['reader-promise@6', 'reader-promise@7'].includes(plan.readerPromise.version))
    return 'Use confirmed inputs to read the rule from top to bottom. Choose the first condition you confirm as true only after earlier conditions are known not to match. If a needed input is unknown, leave the decision unresolved and check that input; an unknown answer is not a false answer. If none of the visible conditions match, the rule does not select a choice. Keep that case unresolved instead of inventing a fallback.';
  return 'Use confirmed inputs to read the rule. If an input needed for your choice is unknown, leave the decision unresolved and check that input. An unknown answer is not a false answer. Use an otherwise row only when the earlier conditions are known not to match.';
}

/** Only fresh, simple source packages use a code-owned central introduction.
 * Reading instructions describe the retained structure, never source properties
 * or another decision mapping. Richer articles keep their narrative slots. */
export function centralReadingIntroduction(plan: ContentPlan): string | undefined {
  const pkg = plan.briefSnapshot.contentPackage;
  const supportingExamples =
    pkg != null &&
    [
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(pkg?.narrativeOutput ?? '') &&
    ['COUNTED_LIST', 'CATEGORY_SET'].includes(plan.readerPromise?.kind ?? '') &&
    pkg.centralSource?.block.type === 'list' &&
    pkg.secondarySources?.length === 1 &&
    pkg.secondarySources[0]?.sectionIndex === 0 &&
    pkg.secondarySources[0]?.block.type === 'table' &&
    pkg.secondarySources[0].block.columns.length === 2 &&
    pkg.secondarySources[0].block.columns[0] === 'Member' &&
    pkg.secondarySources[0].block.columns[1] ===
      (plan.readerPromise?.kind === 'CATEGORY_SET' ? 'Example costs' : 'Suggested use') &&
    pkg.secondarySources[0].block.rows.length === pkg.centralSource.block.items.length &&
    pkg.secondarySources[0].block.rows.every(
      (row, i) =>
        row[0] ===
        (pkg.centralSource?.block.type === 'list' ? pkg.centralSource.block.items[i] : undefined),
    );
  if (
    !plan.readerPromise ||
    !['reader-promise@6', 'reader-promise@7'].includes(plan.readerPromise.version) ||
    pkg?.authoringVersion !== 'article-skeleton@3' ||
    plan.briefSnapshot.outline.length !== 3 ||
    plan.briefSnapshot.claims?.length ||
    (pkg.secondarySources?.length && !supportingExamples) ||
    plan.objects.some(
      (o) => o.sourceSections[0] !== 1 && !(supportingExamples && o.sourceSections[0] === 0),
    )
  )
    return;
  if (plan.readerPromise.kind === 'DECISION_RULE' && pkg.centralSource?.block.type === 'table')
    return decisionReadingProtocol(plan);
  if (
    [
      'plain-slot@2',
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
    ].includes(pkg.narrativeOutput ?? '')
  ) {
    const block = pkg.centralSource?.block;
    if (plan.readerPromise.kind === 'COMPARISON' && block?.type === 'table')
      return 'Read across the same named dimension to compare the alternatives. Keep each option heading beside its values.';
    if (
      plan.readerPromise.kind === 'CALCULATION' &&
      plan.objects.some((o) => o.block.type === 'example' && o.block.check)
    )
      return 'This is a static worked example: its checked result belongs to the displayed inputs. Use a separate calculator or spreadsheet for your own figures.';
    if (plan.readerPromise.kind === 'CATEGORY_SET' && block?.type === 'list')
      return 'Use the category names to organize your own cost records, keeping each complete name with the costs you assign to it.';
    if (plan.readerPromise.kind === 'COUNTED_LIST' && block?.type === 'list')
      return 'Consult the complete suggestions below for your task. Keep each suggestion’s qualifications with it when making your own choice.';
    if (plan.readerPromise.kind === 'REFERENCE' && block?.type === 'table')
      return 'Find the term you need and read its meaning in the same row. Keep the term and its complete definition together.';
    if (plan.readerPromise.kind === 'WORKSHEET' && block?.type === 'table')
      return 'Enter your own information beside each named field. Keep the label with its entry so the completed worksheet remains understandable.';
    if (plan.readerPromise.kind === 'TRACKER' && block?.type === 'table')
      return 'Use the row for the period you are recording. Enter your information under the matching column labels and retain those labels with your entries.';
    if (['SCHEDULE', 'CHALLENGE'].includes(plan.readerPromise.kind) && block?.type === 'list')
      return 'Work through the periods in their displayed order. Carry out each complete action in its named period, including its conditions and qualifications.';
    if (['CHECKLIST', 'STEP_PROCESS'].includes(plan.readerPromise.kind) && block?.type === 'list')
      return `${block.ordered ? 'Follow the actions in their displayed order.' : 'Use the checks as independent prompts.'} Read each complete action with its object, conditions and exceptions.`;
  }
  if (plan.readerPromise.kind === 'COMPARISON' && pkg.centralSource?.block.type === 'table')
    return 'Read across a named dimension to compare the alternatives on the same point, then check that point against your own records. Keep the column headings with their cells so the alternatives remain distinct. Use the displayed differences as written. Leave a detail you have not confirmed open for checking before applying the comparison to your own choice.';
  if (
    plan.readerPromise.kind === 'CALCULATION' &&
    plan.objects.some((o) => o.block.type === 'example' && o.block.check)
  )
    return 'This is a static worked example. Read the named inputs, operation and checked result together; the printed result belongs to those supplied inputs. Keep those labels beside the result when reviewing what it shows. To apply the same operation to different figures, use a separate calculator or spreadsheet you control and verify your own inputs there.';
  if (plan.readerPromise.version !== 'reader-promise@7') return;
  const block = pkg.centralSource?.block;
  if (!block) return;
  if (['COUNTED_LIST', 'CATEGORY_SET'].includes(plan.readerPromise.kind) && block.type === 'list')
    return 'Read the complete set of names alongside your own plan or records. Use each name as a prompt to check what applies to your situation, keeping any necessary qualification with that name. Make a personal copy if you want to record your choices. When you cannot confirm a detail, note what you need to check beside the relevant entry rather than filling the gap with a guess.';
  if (plan.readerPromise.kind === 'REFERENCE' && block.type === 'table')
    return 'Find the term you want to check and read its meaning in the same row. Compare that definition with the entry or situation you are describing, keeping the term and meaning together in any personal notes. Use the definition as written. If you cannot confirm the detail needed to apply a term, keep that question open and check the relevant record before assigning the label.';
  if (plan.readerPromise.kind === 'WORKSHEET' && block.type === 'table')
    return 'Make a personal copy of the blank worksheet and enter the information each named field asks for. Keep the field label beside its entry so you can read the completed copy later. Use your own records for those entries. Leave an unconfirmed detail visible for checking, and keep supporting notes or documents with your copy so you can review and update your information.';
  if (plan.readerPromise.kind === 'TRACKER' && block.type === 'table')
    return 'Find the row for the period you are recording and enter the information requested by its column labels. Keep those labels with your entries when making a personal copy. Check each entry against the record it came from, and distinguish an unconfirmed detail from a confirmed value. Keep supporting notes with your copy if you need more room to describe what happened during a period.';
  if (['SCHEDULE', 'CHALLENGE'].includes(plan.readerPromise.kind) && block.type === 'list')
    return 'Read each period label together with its complete action, then work through the periods in their displayed order. Keep every action attached to its named period in your personal copy. Retain any condition or qualification when carrying out the action. Record what you completed and what still needs checking beside that period, so your next review can start from the actual progress you made.';
  if (['CHECKLIST', 'STEP_PROCESS'].includes(plan.readerPromise.kind) && block.type === 'list')
    return `${block.ordered ? 'Follow the actions in their displayed order.' : 'Use the checks as separate prompts for your review.'} Read each complete action, keeping its object, condition and any exception together. Compare the named detail with information you actually have. In your personal notes, distinguish what you checked from a detail you still need to verify. Keep those notes with the relevant records so you can return to an open question without treating it as an answered one.`;
}

/** A narrow introduction names only the verified utility and its literal
 * reading structure. It claims no benefit, prerequisite or unseen result.
 * Rich/legacy packages and editorial articles retain their authored opening. */
export function centralOpening(plan: ContentPlan): string | undefined {
  const pkg = plan.briefSnapshot.contentPackage;
  if (
    !pkg ||
    ![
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
    ].includes(pkg.narrativeOutput ?? '') ||
    !centralReadingIntroduction(plan)
  )
    return;
  const structure: Record<string, string> = {
    COUNTED_LIST: 'suggestions',
    CATEGORY_SET: 'category names',
    CHECKLIST: 'checks',
    STEP_PROCESS: 'actions',
    SCHEDULE: 'periods and actions',
    CHALLENGE: 'periods and actions',
    WORKSHEET: 'field labels',
    TRACKER: 'period and column labels',
    COMPARISON: 'options and dimensions',
    DECISION_RULE: 'conditions and outcomes',
    CALCULATION: 'inputs, operation and checked result',
    REFERENCE: 'terms and definitions',
  };
  const parts = structure[plan.readerPromise?.kind ?? ''];
  if (!parts || !pkg.centralUtilityName) return;
  return `Use “${pkg.centralUtilityName}” below with your own confirmed information. Read its complete ${parts} together, including every displayed qualification.`;
}
