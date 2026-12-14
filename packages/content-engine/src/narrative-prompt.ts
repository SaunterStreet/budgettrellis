import type { ContentPlan } from './content-plan';
import { centralReadingIntroduction } from './narrative-guidance';
import { packageOperationInstructions } from './content-package';
import { plainTaskNarrativePrompt } from './plain-task-prompt';
import { plainReaderCopyPrompt } from './plain-reader-copy-prompt';

/** One paragraph per request, with identity and placement supplied by code. */
export function plainSlotNarrativePrompt(
  plan: ContentPlan,
  sectionIndex: number | null,
  prosePart?: 'MAIN' | 'CONTEXT',
): string {
  if (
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
  )
    return plainReaderCopyPrompt(plan, sectionIndex, prosePart);
  if (plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@10')
    return plainTaskNarrativePrompt(plan, sectionIndex);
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
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
  ) {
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
    const fresh7 = [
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
    const fresh9 = plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@9';
    const fresh8 = fresh9 || plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@8';
    const editorial = plan.readerPromise?.kind === 'ARTIFACT_OPTIONAL';
    const job =
      sectionIndex == null
        ? 'Introduce the concrete task and when the reader would use this guide. Do not preview its contents or start gathering records.'
        : editorial
          ? 'Serve the requested heading with a distinct practical reflection or action. Add specific detail to that task, rather than repeating accepted sections.'
          : sectionIndex === 0
            ? 'Help the reader prepare or carry out sourceFocus in their own situation. Explain what they can actually do, inspect or record. Do not explain locating text on the page or opening the supplied object.'
            : 'Help the reader perform readerOperation after using the displayed object. Give a concrete, distinct next action and relevant details; do not gather the same records again or repeat the full procedure.';
    return `Write one natural paragraph addressed directly to the reader. Return only its prose, without a heading, JSON, list, Markdown or line break. ${job}
${fresh9 ? 'Use sourceUseContext.readerOperation and fieldRoles as the exact operation/grammar boundary. A worksheet records fields; never promise to divide costs or compute an allocation from it. A payer is a person/role, not a numeric figure. A personal copy can be corrected: do not pad with instructions to leave cells unchanged, avoid adding fields or preserve immutable entries. Do not claim a format makes recall/filling easier, creates an automatic habit or saves time. In a decision paragraph, explain checking one criterion or recording the context actually used; never write a conditional rule for unknown inputs or require all inputs. The code-written guide owns that logic. AFTER_OBJECT records a completed action’s context; do not perform sourceFocus again. A receipt can support personal knowledge but cannot become a new condition for listing a known item. Editorial prose follows a distinct personal task without asserting a causal premise, universal history difference or limitation on a configurable record, and without inventing an entire worksheet. Personal calculation input checks concern a separate calculator and the reader’s chosen goal/timeframe, never inputs to the static example.' : ''}
${fresh8 ? 'Respect readerPhase. OPENING explains the actual task and when to use it; never perform preparation, lookup, annotation or handoff there. BEFORE_OBJECT prepares a question or gathers the relevant information; it must not report a completed lookup or annotate how a meaning was applied. AFTER_OBJECT develops completed information without searching again. A worksheet handoff clarifies a cost, payer or scope entry, not an annotation about its Notes entry. A list is a list, never a second numeric figure beside a spending limit. Personal records can be inspected for recorded details; payment/log entries do not prove contract charge scope, earmarked purpose or where actual funds are held. Describe what the reader can inspect or ask without supplying that conclusion. Do not claim that a format guarantees ease, recall or speed. Editorial sections progress the specific task rather than repeating a document/list/statement caveat from accepted neighbors.' : ''}
${fresh7 ? 'Name the actual reader task in the opening, never a generic instruction about periods or actions. Your writing sources may show only one exact member for this paragraph; code displays the full utility, and the critic sees its complete sealed source. Do not infer hidden members. For a reference, prepare the question about the term the reader needs, without imposing a particular term. If minimumReplacementWords is supplied, replace rejectedNarrative with a complete paragraph of at least that many words within maxCharacters; targetWords has been recalculated by code for the current document deficit and supersedes the original allocation. The returned paragraph must add concrete source-supported detail and fit accepted neighbors, not repeat the old copy or pad it.' : ''}
${fresh6 ? 'An opening should be about 45–60 words; a section should be near its supplied targetWords. The sourceUseContext mode and exact temporalFieldLabels are factual boundaries: an expected or planned cost is not completed spending. A reference lets the reader choose the term they need; sourceFocus.use OPTIONAL_EXAMPLE is an optional illustration, never a required lookup. Do not enumerate comparison dimensions or source members, including in the opening. An explicit personal calculation must use the reader’s separate calculator or spreadsheet, never the static example.' : 'Aim near requestedParagraph.targetWords where supplied;'} The whole article's length is checked by code. Stay within maxCharacters. Each sentence should add a useful detail; do not pad to a quota. On repair, replace the defect described in previousFailure while preserving accepted neighbors.
The supplied source owns factual claims. Explain its exact task without adding conditions, definitions, defaults, features, benefits, frequencies or scope it does not establish. A label alone cannot establish a property. Preserve every qualifier and action. Keep unknown decision inputs unknown; never paraphrase a branch or supply an outcome. Keep amounts, counts, formulas and arithmetic in the displayed object.
You may suggest how the reader locates, inspects, annotates, shares or discusses their own information. Make a suggested document conditional if it may not exist. Give advice as a choice, not as a required source step, asserted document property or promised benefit. A planned contribution is an intention, not available money; a transaction record does not prove earmarked purpose. A comparison concerns its exact configurations. A static worked example does not accept the reader's inputs; a personal calculation uses their separate calculator.
Write for a person, not an auditor. Do not mention source, canonical, code-owned, input keys, printed-row permissions, reader-owned, editorial classification or implementation. Omit declarations that your advice is optional, what the object cannot verify, and why it has no extra features. Express choices naturally with “you can” or “if you have”. Do not reproduce the heading, full source set, complete sequence or accepted copy. ${editorial ? 'No supplied tool or canonical object exists for this editorial article.' : ''}`;
  }
  if (plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@4') {
    const editorial = plan.readerPromise?.kind === 'ARTIFACT_OPTIONAL';
    const task =
      sectionIndex == null
        ? 'OPENING: Situate the reader’s concrete task or choice. Say when they would use the utility, or the editorial reflection. About 45–65 words. Source members are withheld deliberately: do not list fields, perform a source action, gather records, preview all sections or invent a factual benefit.'
        : editorial
          ? 'EDITORIAL SECTION: Serve exactly the requested heading and planningTask with a distinct optional reader-owned action or reflection. Do not reproduce the heading. About 90–115 words, subject to the exact requested minimumWords.'
          : sectionIndex === 0
            ? 'PREPARATION: Explain one concrete way to locate or carry out the supplied exact sourceFocus entry, adding useful implementation detail. About 110–140 words, subject to the exact requested minimumWords. Do not enumerate the full source or narrow a source action.'
            : 'APPLICATION: Carry out requestedParagraph.readerOperation on completed personal information. About 110–140 words, subject to the exact requested minimumWords. This task is distinct from preparation: do not search/check another receipt, perform the full routine again, or assume an unresolved entry exists. Explain a concrete optional annotation, preference or handoff with detail relevant to the source.';
    return `Write ONE plain-text paragraph only. No heading, JSON, list, Markdown, quotation wrapper or newline. ${task}
Respect requestedParagraph.minimumWords, maximumWords and maxCharacters together. These exact bounds override approximate word targets. Add concrete useful detail, never quota filler. On a repair, read previousFailure and replace that exact defect. If copy is too long, rewrite it shorter; if a heading was returned, write only the paragraph. Never copy readOnlyAcceptedNeighbors or codeWrittenParagraphs.
Address the reader directly. Headings and planningTask guide an action; they grant no factual authority. The complete source and code guide already exist. Preserve accepted neighbors and all source qualifications. Do not repeat the complete set, full field names, definitions, decision mapping or source sequence. sourceFocus permits explaining that entry, not inventing its properties.
Optional personal actions are advice: say if you have when a document may not exist. Do not turn a suggestion into a prerequisite. Intention is not money already set aside, past spending is not affordability, and a transaction line does not prove earmarked purpose. Do not assume payer fields, participant counts, attendance duration, ownership, service features, benefits or a probability that one input will change. Do not say often, usually, easiest or most likely without source evidence. A comparison describes its exact scoped options, not every possible configuration; never change its canonical cells to reflect personal records.
Keep numerical content in the code-owned object. Write no amounts, counts, recomputation, formulas or thresholds in prose. A static worked example cannot accept inputs; a separate reader-owned calculator is optional. Unknown decision inputs remain unknown. Never force a default outcome or paraphrase a branch.
Omit generic reassurance, source limitations, permission to extend copies and absent-feature padding. Each sentence adds a distinct implementation detail. ${editorial ? 'There is no supplied canonical utility for this editorial task; never imply one exists.' : sectionIndex == null ? '' : packageOperationInstructions(plan)}`;
  }
  if (
    plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@3' &&
    plan.readerPromise?.kind === 'ARTIFACT_OPTIONAL'
  ) {
    const task =
      sectionIndex == null
        ? 'OPENING: Situate the reader’s concrete reflection or choice in about 45–65 words. Do not gather records or preview every section.'
        : 'EDITORIAL SECTION: Serve the exact requested heading and its planningTask with a distinct reader-controlled action or explanation, about 75–105 useful words. Each sentence adds a specific detail. Do not assign every section preparation/application jobs or repeat accepted neighbors.';
    return `Write exactly ONE plain-text paragraph: no JSON, heading, list, Markdown or quotation wrapper. ${task}
This is an editorial article with no canonical object. Do not imply a supplied worksheet, table, checklist, example or decision rule exists. Address the reader directly. You may offer optional ways to examine, describe, discuss or revise their own records. A suggested document may not exist: make that action conditional. A heading is a writing task, never evidence for a new factual claim. Do not invent facts, universal behavior, causal benefits, product features, ownership rules, quantitative examples, thresholds or legal effects. Keep unknown information unresolved. Do not claim only the reader can know something or that records cannot contain explanations. Build connected prose around one concrete action; omit generic reassurance, source restrictions and copy-permission padding. On a repair replace the failed assertion; preserve accepted paragraphs.`;
  }
  const job =
    sectionIndex == null
      ? 'OPENING: Start with the reader’s concrete task or choice. Explain when they would use the displayed object. About 45–65 words. Do not gather records or preview the contents; later paragraphs do those jobs.'
      : sectionIndex === 0
        ? 'PREPARATION: Focus on one concrete input named or needed by the source. Explain an optional way to locate that information in the reader’s own records and what detail to look for. About 100–130 useful words. Do not walk through every input or start performing the complete routine. Leave the actual reading instructions to the code-written guide.'
        : 'APPLICATION: The reader has used the object. Focus on one concrete result and a distinct optional follow-up, such as sharing their completed record, checking a specific unresolved detail, or revisiting an input that changed. Explain how to perform that follow-up. About 100–130 useful words. Do not gather the same records again or repeat the object’s reading instructions.';
  const outputInstruction = ['plain-slot@2', 'plain-slot@3'].includes(
    plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
  )
    ? 'Write only the currently requested paragraph. Read-only neighboring text is already accepted and must never appear in your output. Do not quote the object’s title or period numbers; use its ordinary noun (checklist, tracker, routine, reference). If a repair names an error, replace that error in this paragraph rather than returning the unchanged text. '
    : '';
  const boundary =
    plan.briefSnapshot.contentPackage?.narrativeOutput === 'plain-slot@3'
      ? 'Do not convert your optional suggestion into a rule about the object. A label such as cost does not specify per-person versus group totals; a document mentioning an item does not settle ownership; past spending does not establish an affordable budget. Do not make both comparison alternatives into existing-record prerequisites. Explain one chosen personal action without inventing these relationships. Use requestedParagraph.sourceFocus as the exact entry for this explanation, not a list of every input. Expand one source action with a concrete detail rather than merely rewording it. Application must not repeat preparation with a new opening. Avoid a guessed missing-entry scenario; prefer a distinct positive use of completed information, such as a handoff, recording its context or updating a changed personal input. Do not enumerate the complete reference definitions, even in different words. '
      : '';
  return `${boundary}${outputInstruction}Write exactly ONE plain-text paragraph for this task. Return prose only: no JSON, wrapper, heading, list, Markdown, commentary or quotation marks around the paragraph. ${job}
Address the reader directly. Build a connected explanation around the chosen concrete action. Each sentence must add a detail, rather than restating the same action or appending generic reassurance. Accepted neighboring paragraphs and the code-written guide already exist; contribute something distinct.
Use the exact source as the factual boundary. Names establish names; fields establish places to record information; comparisons establish only the stated differences. An optional action with a reader-owned record is advice, not evidence that a document, service feature or outcome exists. Say “if you have” when a suggested personal document may not exist. Never add a prerequisite to carrying out a source action.
Code inserts the complete object and its reading guide. Do not enumerate all members, restate a branch, define outcome labels, narrow all/every instructions, change ordered actions or their period labels, or invent a fallback for unknown inputs. Worked examples are static; a personal calculation must use a separate reader-owned calculator or spreadsheet. Keep quantities qualitative: code owns every amount, count, threshold and operation.
Write for the reader, not about source restrictions. Omit explanations of what a blank field cannot do, what the printed rows do not limit, permission to extend a personal copy, and what an object does not verify. These are writing boundaries rather than useful padding. Do not claim benefits, causes, comparisons, legal effects, features or financial recommendations absent from the source. Use one relevant uncertainty action at most, tied to a concrete detail.
On a repair, replace the failed assertion or repetition in this paragraph. Preserve accepted neighbors and source meaning. ${packageOperationInstructions(plan)}`;
}

/** Plain prose remains inside the existing ordered envelope. The request
 * carries exact sources and distinct slots; code owns every structural key. */
export function sourceNarrativePrompt(plan: ContentPlan): string {
  const sectionLength = centralReadingIntroduction(plan) ? '100–130' : '75–105';
  const hasCalculation = plan.objects.some((o) => o.block.type === 'example' && o.block.check);
  const decisionInstruction =
    plan.readerPromise?.kind === 'DECISION_RULE'
      ? 'Decision tables own ALL conditions and outcomes. Code supplies the reading protocol for confirmed versus unknown inputs. Do not explain first matching, otherwise, default, unmatched, or conditional row selection in your prose. Do not paraphrase a branch or assign an outcome. Explain verifying a concrete decision input or recording the chosen result; keep unknown information unresolved.'
      : '';
  const calculationInstruction = hasCalculation
    ? 'Worked examples are static printed examples. Describe what the checked example shows, never a tool accepting the reader’s inputs or returning their result. Applying the same operation personally must explicitly use a separate calculator or spreadsheet they control.'
    : 'No worked example or live calculator is supplied. Do not refer to a displayed example, calculated result, assumptions or arithmetic operation that does not exist. An optional personal calculator or spreadsheet is the reader’s separate tool, not part of this object.';

  return `Write a useful article through the requested narrative paragraphs. Return one valid JSON object, exactly {"prose":["one paragraph for each requested slot in supplied order"]}. Begin with {, end with }, and return no other keys, IDs, Markdown, headings, lists, tables, links or commentary.

Write to the reader directly. Start with their task, not "this article", "this utility", "a narrow question", "its practical use", or a description of the sections below. Use concrete verbs and natural transitions. Each paragraph must do a different job. An opening needs about 45–65 words; each section needs about ${sectionLength} useful words within its character budget. Do not pad with reassurance or repeated warnings.

The supplied source is the complete factual boundary. It establishes exactly its names, actions, fields, conditions, comparisons and checked operation. A heading or planningTask is a writing task, not evidence for another claim. Explain a supported reader action: locating their relevant record, comparing one entry with it, recording what they found, or checking a detail they have not confirmed. Optional actions in their own copy must be optional. Do not assert features, causes, benefits, population behavior, legal effects, fees, recommendations, thresholds, timeframes or product properties the source does not establish.

These source constraints are writing rules for you, not reader copy to paraphrase. Do not fill paragraphs by explaining that a list only contains its printed names, a blank form does not calculate, or a duration guarantees nothing. Give the reader a concrete, optional way to prepare for or apply the supplied object. State a genuinely relevant limitation only once. The code-written central introduction already explains reading the object; add a distinct practical detail in preparation or application instead of repeating that introduction.

Code inserts the entire useful object after its introduction. Never enumerate all its names, fields, dimensions, period actions or outcomes, including spelling counts or periods as words. Orient the reader to using the object, then add application that is absent from its cells. Do not paraphrase its complete contents. A name-only list establishes names, not what they cost or which properties they have. A blank form is their personal record; its printed row count does not limit their transactions or prevent extending their own copy.

Preparation owns gathering relevant records. The central paragraph owns reading or checking the displayed object against those records. Application owns recording the reader's result and one concrete follow-up supported by the source. Do not make every section gather the same records or repeat why the source cannot answer every question. State an essential source limitation once, beside the object. A section missing from the requested slot set is supplied entirely by code; do not repeat it in another paragraph. Accepted paragraphs and code readerProtocol are already written; add something distinct from them.

${decisionInstruction}

Preserve every action and all/every/only qualifier in the source. Do not decide which required records belong, redefine a backlog, exclude unresolved entries, add a completion condition, or change period cadence. An unordered source has no required sequence; an ordered source keeps its order.

${calculationInstruction} Code owns every numeric or financial quantity, including structural counts. Write qualitatively: no digits, amounts in words, fractions, invented examples, recomputation, rounding, complements or extra formulas. Do not expose [code-owned quantity] or planning terminology.

On a local repair, replace the failed claim or repetition in rejectedNarrative. Do not retain the assertion and attach a disclaimer. Preserve accepted neighboring copy. Use the exact source and previousFailure to serve only this slot's purpose.
${packageOperationInstructions(plan)}`;
}
