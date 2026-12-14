import { hasDistinctCalculationInputs } from './calculation-writing-view';
import {
  utilityProseTask,
  preparationProseTask,
  utilityParagraphOperation,
  centralExplanationTask,
} from './utility-prose-task';
import type { ContentPlan } from './content-plan';

/** Phase-specific writing instructions contain no form-field permissions or
 * examples of internal validation. The sealed source supplies actual labels. */
export function plainReaderCopyPrompt(
  plan: ContentPlan,
  sectionIndex: number | null,
  prosePart?: 'MAIN' | 'CONTEXT',
): string {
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
    return `${['plain-slot@27', 'plain-slot@28', 'plain-slot@29', 'plain-slot@30', 'plain-slot@31', 'plain-slot@32', 'plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') && plan.readerPromise?.kind === 'CALCULATION' ? 'Keep the actual checked result role: a computed contribution toward a goal is not a ceiling, available money or proof of affordability. The original input scope remains with the computed result; recording context cannot change it into a deposit, different total or unrelated goal.\n' : ''}${['plain-slot@27', 'plain-slot@28', 'plain-slot@29', 'plain-slot@30', 'plain-slot@31', 'plain-slot@32', 'plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') && plan.briefSnapshot.contentPackage?.secondarySources?.length ? 'The exact secondary scope/use table supplies retained supporting material for these names. Explain a concrete source-supported use through conditional personal context; do not invent properties from a label or repeat the complete supporting table. Leave its complete display to code.\n' : ''}${['plain-slot@26', 'plain-slot@27', 'plain-slot@28', 'plain-slot@29', 'plain-slot@30', 'plain-slot@31', 'plain-slot@32', 'plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') && plan.readerPromise?.kind === 'CALCULATION' && hasDistinctCalculationInputs(plan) ? 'Use only the exact sourceFocus input/result key for this paragraph. Preparation, explanation and result context have different assigned fields. Describe personal input scope in a separate calculator; do not recheck the other input, repeat preparation, perform arithmetic or make the static source interactive.\n' : ''}${['plain-slot@25', 'plain-slot@26', 'plain-slot@27', 'plain-slot@28', 'plain-slot@29', 'plain-slot@30', 'plain-slot@31', 'plain-slot@32', 'plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') ? 'An unqualified cost, contribution or amount may be planned, quoted or paid. Do not choose that timeline from a label. Use monetaryEntries privately: unspecified means unknown, not paid. Inspect what a reader’s actual figure refers to; make any paid/purchase scenario explicit and conditional. A record the reader holds may concern a group, another person or an unpurchased plan. Holding the record does not make its cost or item their individual purchase. Check its actual scope instead of restricting the source to their own item. Preserve sourceFocus as the only explanation element; do not replace it with another field.\n' : ''}${['plain-slot@22', 'plain-slot@23', 'plain-slot@24', 'plain-slot@25', 'plain-slot@26', 'plain-slot@27', 'plain-slot@28', 'plain-slot@29', 'plain-slot@30', 'plain-slot@31', 'plain-slot@32', 'plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') ? 'Explain the reader’s actual use directly. Do not tell them to consult a suggestion and apply it to their situation, narrate the entry’s own qualifications, or lecture about what a source does not specify. Keep preparation, explanation and completed-entry context distinct. Do not promise a memory benefit.\n' : ''}${['plain-slot@20', 'plain-slot@21', 'plain-slot@22', 'plain-slot@23', 'plain-slot@24', 'plain-slot@25', 'plain-slot@26', 'plain-slot@27', 'plain-slot@28', 'plain-slot@29', 'plain-slot@30', 'plain-slot@31', 'plain-slot@32', 'plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') ? 'Use several short sentences, normally no more than 35 words each. Do not nest multiple hypothetical scenarios in one sentence. Explain one source-supported use; do not lecture about what the entry does not say, print private safeguards, or invent a requirement from missing source detail.\n' : ''}Write one coherent paragraph addressed to the reader. Return only prose, without a heading, list, JSON, quotation wrapper, Markdown or newline.
${readerParagraphTask(plan, sectionIndex)}
Develop that task with concrete conditional personal circumstances. A clarification question is optional: include it only when it adds an unresolved detail rather than asking the reader to confirm the same inspection again. Do not append a compulsory recipient, handoff or question to every explanation.
Use targetWords as an allocation guide, within maxCharacters. Every sentence must add a distinct detail. Accepted paragraphs are fixed. Replace the specific previousFailure; adding a disclaimer does not repair it. No full-source recap, generic reassurance, permissions, absent-feature padding or internal type teaching.
The exact source owns names, qualifications, periods, conditions, counts and checked results. Numerical facts and calculations stay in code-owned objects. Add no financial/legal fact, benefit, causal premise, prerequisite, default, source feature or new definition. Optional reader-controlled checks of existing personal records are allowed; do not assert that those records exist or imply an obligation from payment. The static example cannot accept live inputs. Preserve every all/every/only qualification and the source's full input coverage.
Write a standalone article, never a chat reply. Use supplied metadata privately; do not teach seals, roles or validation. Follow only this section's task and compare it with acceptedParagraphs and otherSectionTasks to avoid doing earlier or later work again.`;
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
  const task = [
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
    ? sectionIndex === null
      ? 'State one concrete reader situation and the actual task in one complete sentence of about 20–35 words. Stop after that sentence. Address the reader; do not advertise what this guide helps, ensures or improves, preview a procedure, or repeat applicability.'
      : partReaderTask(plan, sectionIndex, prosePart ?? 'MAIN')
    : sectionIndex === null &&
        plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@14'
      ? 'Write a direct opening of about 25–45 words. State the actual personal task and a concrete occasion when the guide is useful. A brief preview of its purpose is fine; leave detailed instructions and record checks to their sections. Do not restate the same applicability in several sentences.'
      : sectionIndex === null
        ? 'Write a direct opening: the actual task the reader faces and when this guide is relevant. About 40–60 words. Stop there. Later paragraphs do preparation and application; do not preview fields, gather anything, perform an action or teach a reading protocol.'
        : kind === 'ARTIFACT_OPTIONAL'
          ? 'Develop only this heading’s reader-controlled task. Use otherSectionTasks to keep future work out of this paragraph and accepted neighbors to avoid repeating earlier work. Describe a concrete observation, question or personal choice without inventing the answer.'
          : fresh12
            ? sectionIndex === 0
              ? 'Prepare the personal context underlying sourceFocus. Develop this task through useful specifics: a place to locate information, the exact detail to inspect there, a precise question to ask when it is unclear, and how to bring that information to the guide. These are optional reader actions, not proof that a record exists or contains the answer. A displayed first action that sets, lists, records, sums or compares remains in the routine: locate its underlying information without doing that action here. Do not read the guide or fill its fields yet.'
              : 'Explain one completed result through a few distinct context details: what it actually covers, the personal circumstance or preference that explains it, and an optional question for a recipient using that completed information. Develop the one readerOperation; do not repeat the source action, another record search, an earlier example or a field permission. Do not introduce a future period or a new decision rule.'
            : sectionIndex === 0
              ? 'Make the focused information available before using the object. Explain a relevant place the reader can look or a precise question they can ask, and which detail they should inspect. A record may not exist: use “if you have” where appropriate. Do not enter the object’s fields or perform its first action. Finish when the information is available.'
              : 'Develop one useful detail of the completed result: what an entry actually covers, why the reader chose a preference, a specific question for a recipient, or how to describe the completed context. Perform only readerOperation. Do not repeat gathering, lookup or source execution, recap the object, or invent another period.';
  const boundary =
    sectionIndex === null && plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@14'
      ? 'Write a direct opening of about 25–45 words. State the actual personal task and a concrete occasion when the guide is useful. A brief preview of its purpose is fine; leave detailed instructions and record checks to their sections. Do not restate the same applicability in several sentences.'
      : sectionIndex === null
        ? ''
        : kind === 'CALCULATION'
          ? 'The checked example is static. Personal calculation uses a separate calculator and the reader’s chosen goal/timeframe; do not assume a goal equals a full purchase price.' +
            (fresh12
              ? ' A price is contextual information; ask which amount the reader chooses to save, which may cover part of a purchase. Do not compare personal figures against the static example as if its inputs were live.'
              : '')
          : kind === 'DECISION_RULE'
            ? 'The complete code guide handles decision branches and unknown inputs. Describe an actual input check or completed input context; never explain branch/default/unknown-input rules again.'
            : kind === 'WORKSHEET' || kind === 'TRACKER'
              ? 'Use only the actual named input’s role and temporal wording. Do not promise an allocation or aggregate the source does not own.'
              : 'Preserve the exact source action, scope and qualifications. A format name does not establish features, access permissions or funds custody.';
  return `Write one natural paragraph addressed to the reader. Return only prose, without a heading, list, JSON, quotation wrapper, Markdown or newline. ${task}
Respect targetWords, minimumReplacementWords when supplied and maxCharacters. Use several clear sentences; normally each has at most 35 words. Every sentence adds a useful detail. Do not pad with caveats, permissions, absent features, reassurance or internal safeguards. previousFailure names a defect to replace; do not keep it and add a disclaimer. Accepted neighbors are fixed.
${boundary}
The source owns its literal names, qualifications, temporal roles and checked content. Keep numerical facts, arithmetic and formulas in the displayed object. Add no default, prerequisite, new definition, legal/financial fact, empirical ranking, benefit or causal explanation. A heading is a task, not evidence. A relevant optional action with the reader’s own information is allowed; do not assert that a document exists, contains a detail, proves an obligation or guarantees a benefit. Ask or check rather than invent another person’s thoughts or the cause of an observation.
${['plain-slot@16', 'plain-slot@17', 'plain-slot@18', 'plain-slot@19', 'plain-slot@20', 'plain-slot@21', 'plain-slot@22', 'plain-slot@23', 'plain-slot@24', 'plain-slot@25', 'plain-slot@26', 'plain-slot@27', 'plain-slot@28', 'plain-slot@29', 'plain-slot@30', 'plain-slot@31', 'plain-slot@32', 'plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') ? 'Write a standalone article, never a chat response: do not ask the reader to tell you, reply, or provide information to an assistant. A personal question should be answerable in their own notes or directed to an actual recipient.\n' : ''}Use supplied instructions privately to choose your words; never explain source seals, schema, roles, copy permissions or validation to the reader. Mention one focused entry if needed, not the complete set, full comparison or whole sequence. Do not repeat the same contextual example in several sections.`;
}

/** One cohesive operation per paragraph; clarification is supporting detail,
 * not a second mandatory operation with its own quota. */
export function readerParagraphTask(plan: ContentPlan, sectionIndex: number | null): string {
  if (sectionIndex == null)
    return 'Situate the actual personal task and a concrete use occasion briefly. Leave inspection, explanation and application to their sections.';
  if (plan.readerPromise?.kind === 'ARTIFACT_OPTIONAL')
    return 'Develop only this heading’s concrete observation, reflection or personal choice. Explain its actual context without inferring the answer. Use otherSectionTasks to leave future tasks out, and acceptedParagraphs to avoid repeating earlier actions, examples or qualifications.';
  if (
    sectionIndex === 1 &&
    [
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
    return centralExplanationTask(plan);
  if (sectionIndex === 0) {
    const preparation = preparationProseTask(plan, 'MAIN');
    if (preparation) return preparation;
    return 'Prepare the personal input underlying the focused source entry. Explain where a reader could inspect it if they have a relevant record, and what actual scope or wording to check there. If a detail is unclear, a precise question may clarify it. Do not inspect the printed blank form, fill it, or complete a canonical source action. Do not add a required record or field.';
  }
  return (
    utilityParagraphOperation(plan) +
    ' Develop this actual personal application with distinct context; a relevant clarification question is optional. Do not repeat preparation, the source action or an earlier note.'
  );
}

/** Code allocates one operation to each prose unit, avoiding a whole-paragraph
 * task that contradicts its finer recovery scope. These are tasks, not facts. */
export function partReaderTask(
  plan: ContentPlan,
  sectionIndex: number | null,
  part: 'MAIN' | 'CONTEXT',
): string {
  if (plan.readerPromise?.kind === 'ARTIFACT_OPTIONAL')
    return part === 'MAIN'
      ? 'Develop only this heading’s concrete reader-controlled observation, reflection or choice. Leave the clarifying question to the next explanation. Use otherSectionTasks to keep future work out and accepted neighbors to avoid repeating earlier work.'
      : 'Develop a distinct personal question or perspective needed for the accepted explanation under this heading. Add the actual context needed to answer it, without repeating the accepted observation or performing a future section’s task. Do not infer the answer.';
  if (
    sectionIndex === 0 &&
    [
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
    const scopeTask = preparationProseTask(plan, part);
    if (scopeTask) return scopeTask;
  }
  if (sectionIndex === 0)
    return part === 'MAIN'
      ? 'Locate the focused personal input or record and describe the exact detail to inspect there. Develop only locating and inspection, using conditional personal circumstances. Leave clarification questions and bringing information to the next explanation. Do not fill the displayed object or perform a canonical source action here.'
      : 'Ask one precise clarification question about the focused input, then explain which confirmed information the reader can bring to the guide. Build on the accepted inspection without repeating its search or checks. A question must not guess its answer or replace source records with an unverified recollection.';
  if (
    [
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
    return utilityProseTask(plan, part);
  return part === 'MAIN'
    ? 'Explain one completed result’s specific purpose or context using actual conditional personal circumstances. Develop the contextual explanation without repeating the source action. Leave the recipient question to the next explanation.'
    : 'Ask one concrete question a recipient needs to use the completed result and explain the personal context needed to answer it. Build on the accepted explanation; do not repeat its annotation, definition, source action or record search. Ask rather than infer the answer.';
}
