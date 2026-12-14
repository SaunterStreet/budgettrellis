import type { ContentPlan } from './content-plan';

/** Structural reading modes and literal qualifiers only. No default value,
 * interpretation of a filled entry, invented timing or new source claim. */
export function sourceUseContext(plan: ContentPlan) {
  const modes: Record<string, string> = {
    CALCULATION: 'STATIC_WORKED_EXAMPLE',
    DECISION_RULE: 'CONFIRMED_INPUT_DECISION',
    REFERENCE: 'LOOK_UP_THE_TERM_YOU_NEED',
    WORKSHEET: 'BLANK_PERSONAL_RECORD',
    TRACKER: 'BLANK_PERIOD_RECORD',
    SCHEDULE: 'ORDERED_PERIOD_ACTIONS',
    CHALLENGE: 'ORDERED_PERIOD_ACTIONS',
    STEP_PROCESS: 'ORDERED_ACTIONS',
    CHECKLIST: 'INDEPENDENT_CHECKS',
    CATEGORY_SET: 'COST_CATEGORIES',
    COUNTED_LIST: 'COMPLETE_NAMED_SET',
    COMPARISON: 'EXACT_SCOPED_ALTERNATIVES',
    ARTIFACT_OPTIONAL: 'EDITORIAL_REFLECTION',
  };
  const temporalFieldLabels = plan.objects.flatMap((object) => {
    const b = object.block;
    if (b.type !== 'table') return [];
    const labels =
      b.columns[0]?.toLowerCase() === 'field' ? b.rows.map((row) => row[0]!) : b.columns;
    return labels
      .filter((label) =>
        /\b(?:expected|planned|estimated|intended|actual|paid|spent|received)\b/i.test(label),
      )
      .map((label) => ({ objectId: object.id, label }));
  });
  const base = {
    mode: modes[plan.readerPromise?.kind ?? ''] ?? 'EXACT_SOURCE',
    temporalFieldLabels,
  };
  if (
    ![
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
    return base;
  // Literal label roles guide grammar; they never establish an amount's scope,
  // ownership, legal obligation or whether an entry is available/confirmed.
  const fieldRoles = plan.objects.flatMap((object) => {
    const b = object.block;
    if (b.type !== 'table') return [];
    const labels =
      b.columns[0]?.toLowerCase() === 'field' ? b.rows.map((row) => row[0]!) : b.columns;
    return labels.map((label) => ({
      objectId: object.id,
      label,
      role: /^(?:payer|contribution owner|contact|recipient)$/i.test(label)
        ? 'PERSON_OR_ROLE'
        : /\b(?:cost|price|amount|balance|total)\b/i.test(label)
          ? 'MONEY_ENTRY'
          : /^(?:notes?|comments?|context|memo)$/i.test(label)
            ? 'CONTEXT_NOTE'
            : 'EXACT_LABEL',
    }));
  });
  const operation: Record<string, string> = {
    WORKSHEET:
      'Record your own information beside the named blank fields. This is a record, not a calculation or a rule allocating costs.',
    TRACKER:
      'Record your own information for the displayed periods. This is a record, not a promise of easier recall or automatic behavior.',
    CALCULATION:
      'Understand the checked static example. Any personal calculation uses your separate calculator and your own chosen goal/input scope.',
    DECISION_RULE:
      'Check a criterion and use the complete code-written conditions. Prose never supplies branch rules or rules for unknown inputs.',
    REFERENCE: 'Choose the term/question you need and consult its exact local definition.',
    COMPARISON:
      'Read the actual differences between the explicitly scoped alternatives; record your own preference rather than claiming a universal feature.',
    CATEGORY_SET:
      'Use the named categories with your own costs; records can support your knowledge but are not a new condition for knowing an expense.',
    COUNTED_LIST:
      'Consult the actual suggestions for your task; no ranking, compulsory sequence or invented property.',
    CHECKLIST:
      'Perform the independent complete checks. Record the context of a completed check afterward rather than performing it again.',
    STEP_PROCESS:
      'Follow the complete actions in order. Record completed result context afterward rather than performing the action again.',
    SCHEDULE:
      'Carry out each complete action in its stated period; personal knowledge or records can supply information without a new proof requirement.',
    CHALLENGE:
      'Carry out each complete period action. Do not narrow all/every to only documented entries or impose a new classification.',
    ARTIFACT_OPTIONAL:
      'Develop the exact reader-controlled reflection/task. No supplied tool, invented universal format restriction or empirical premise exists.',
  };
  return {
    ...base,
    fieldRoles,
    readerOperation:
      operation[plan.readerPromise?.kind ?? ''] ?? 'Use only the exact source operation.',
  };
}

export function trackerContextOperation(plan: ContentPlan): string {
  const table = plan.objects.find((object) => object.block.type === 'table')?.block;
  const notes =
    table?.type === 'table'
      ? table.columns.find((label) => /^(?:notes?|context|comments?|memo)$/i.test(label.trim()))
      : undefined;
  return notes
    ? `Add relevant personal context to one completed entry in its existing ${JSON.stringify(notes)} column. Do not repeat gathering the entry or invent another field.`
    : 'Add relevant personal context to one completed entry in a separate personal note. Do not repeat gathering the entry or invent a form field.';
}

/** The actual blank form owns the contextual field; never demand an external
 * note when a sealed Notes/Context field is already available. */
export function worksheetContextOperation(plan: ContentPlan): string {
  const table = plan.objects.find((o) => o.block.type === 'table')?.block;
  const field =
    table?.type === 'table'
      ? table.rows.find((row) =>
          /^(?:notes?|context|comments?|memo)$/i.test(row[0]?.trim() ?? ''),
        )?.[0]
      : undefined;
  return field
    ? `Describe the scope or personal purpose of one completed entry using the existing ${JSON.stringify(field)} field. Keep the completed figure’s actual scope; do not perform the entry again.`
    : 'Describe the actual scope or personal purpose of one completed entry. An optional personal note is available; do not invent a form field or repeat filling the entry.';
}
