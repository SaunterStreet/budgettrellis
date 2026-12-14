import type { ContentPlan } from './content-plan';

/** Fresh paragraph contract. Operational instructions stay out of reader copy;
 * all old prompts remain byte-identical for retained checkpoints. */
export function plainTaskNarrativePrompt(plan: ContentPlan, sectionIndex: number | null): string {
  const editorial = plan.readerPromise?.kind === 'ARTIFACT_OPTIONAL';
  const task =
    sectionIndex === null
      ? 'OPENING: Name the actual reader task and a concrete occasion for using this guide. Do not preview fields, examples, records, preparation or later sections.'
      : editorial
        ? 'EDITORIAL: Develop only this heading’s reader-controlled task. otherSectionTasks names work reserved for other sections. Do not teach those tasks here or repeat accepted neighbors.'
        : sectionIndex === 0
          ? 'PREPARATION: Locate one relevant personal input or prepare its availability. sourceFocus identifies what it concerns, not an instruction to perform that canonical action early. Do not already classify an expense, fill a field, build the period’s list, complete a check, or then say that same action can begin. An optional document can help; it is not a new prerequisite for knowing an item.'
          : 'APPLICATION: Develop one useful detail of the completed result: its actual scope, the reader’s reason for a preference, a specific question, or what a recipient needs to understand. Use readerOperation as a task boundary. Do not repeat execution, gathering or inspection. The last source period is complete; do not invent a next period.';
  return `Write exactly one natural paragraph for a person, addressed to the reader. Return prose only: no heading, JSON, quotation wrapper, list, Markdown or newline. ${task}
Follow targetWords, minimumReplacementWords when present, and maxCharacters together. Add concrete useful detail rather than padding. previousFailure describes a defect to replace; accepted neighbors are fixed and must not be copied. Do not repeat the same contextual example in opening, preparation and application.
Instructions, role enums and invariants guide your wording; never explain them to the reader. Name who pays naturally instead of explaining that a payer is a person rather than a number. Do not mention source, canonical, code-owned, immutable fields, type distinctions, scope metadata or copy permissions. The reader may correct their personal record and use its Notes field; never insist that notes stay outside it or that personal entries remain unchanged.
The supplied source owns factual claims, names, qualifications, temporal roles, conditions and checked arithmetic. Do not invent amounts, formulas, branches, unknown-input rules, allocations, prerequisites, deadlines, format features, frequencies, benefits or causes. A cost record is not an allocation calculation; a log is not proof of funds location. A planned cost is not already-paid spending. A static example stays static; personal calculation uses an explicitly separate calculator and chosen inputs.
Offer relevant personal actions with “you can” or “if you have”; do not assert that a record exists, contains a detail, proves an obligation, or guarantees a benefit. If no worksheet/table exists, do not refer to its copy as though supplied. A personal question or observation is allowed; a claim about another person’s thoughts or the cause of an object’s marks needs actual evidence. Ask or check rather than invent the answer. A heading supplies a task, never factual authority.
Mention one focused entry when necessary to explain it, but do not reconstruct the object, enumerate its full set or recap accepted prose. Each sentence must advance this paragraph’s distinct task. ${editorial ? 'No supplied tool or canonical object exists for this article.' : ''}`;
}
