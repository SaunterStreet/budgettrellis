import { z } from 'zod';

/** Data-only personal context. No free relation, benefit or capability field.
 * This module deliberately has no package/plan imports: both fresh planning
 * and read-time claim verification share the same positive compiler. */
export const semanticMemberContextSchema = z.discriminatedUnion('kind', [
  z
    .object({
      member: z.string().min(1).max(74),
      kind: z.literal('CHECK_PERSONAL_INFORMATION'),
      focus: z.string().min(1).max(74),
    })
    .strict(),
  z
    .object({
      member: z.string().min(1).max(74),
      kind: z.literal('NOTE_PERSONAL_CONTEXT'),
      focus: z.string().min(1).max(74),
    })
    .strict(),
  z
    .object({
      member: z.string().min(1).max(74),
      kind: z.literal('PERSONAL_EXAMPLES'),
      examples: z
        .array(
          z
            .object({
              value: z.string().min(1).max(74),
              source: z.enum(['TOPIC', 'NOTES', 'CENTRAL_MEMBER']),
              memberIndex: z.number().int().nonnegative().optional(),
            })
            .strict(),
        )
        .min(1)
        .max(3),
    })
    .strict(),
]);
export const semanticContextSchema = z
  .object({
    version: z.literal('semantic-context@1'),
    inputs: z
      .object({
        topicTitle: z.string().min(1).max(500),
        notes: z.string().max(16000),
      })
      .strict(),
    entries: z.array(semanticMemberContextSchema).min(2).max(18),
  })
  .strict();
export type SemanticContext = z.infer<typeof semanticContextSchema>;
export const SEMANTIC_CONTEXT_CAPTION =
  'Optional personal inquiries or examples; no external record capabilities are established.';
interface ContextPromise {
  kind: string;
  topicSnapshot: { title: string; notes: string };
}
const exactSpan = (source: string, quote: string): boolean => {
  if (!quote.length || quote !== quote.trim()) return false;
  let start = source.indexOf(quote);
  while (start >= 0) {
    const before = source.slice(start - 1, start),
      after = source.slice(start + quote.length, start + quote.length + 1);
    if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) return true;
    start = source.indexOf(quote, start + 1);
  }
  return false;
};

export function renderTypedContextEntry(
  rawEntry: z.infer<typeof semanticMemberContextSchema>,
  centralMembers: readonly string[],
  inputs: SemanticContext['inputs'],
  expectedKind?: string,
): string {
  const entry = semanticMemberContextSchema.parse(rawEntry);
  if (!centralMembers.includes(entry.member))
    throw Error('Personal context must bind an exact retained central member.');
  if (entry.kind !== 'PERSONAL_EXAMPLES') {
    if (
      (expectedKind !== undefined && expectedKind !== 'COUNTED_LIST') ||
      !exactSpan(entry.member, entry.focus)
    )
      throw Error('Personal context focus must quote a complete exact span of its central member.');
    return entry.kind === 'CHECK_PERSONAL_INFORMATION'
      ? `If useful to you, check what information you personally have about ${entry.focus}.`
      : `If useful to you, note your own context for ${entry.focus}.`;
  }
  if (expectedKind !== undefined && expectedKind !== 'CATEGORY_SET')
    throw Error('Personal example labels belong only to their exact category source.');
  const seen = new Set<string>();
  for (const example of entry.examples) {
    if (
      (example.source === 'CENTRAL_MEMBER') !== (example.memberIndex !== undefined) ||
      seen.has(example.value)
    )
      throw Error('Personal examples require distinct exact source bindings.');
    const source =
      example.source === 'TOPIC'
        ? inputs.topicTitle
        : example.source === 'NOTES'
          ? inputs.notes
          : (centralMembers[example.memberIndex!] ?? '');
    if (!exactSpan(source, example.value))
      throw Error(
        'A personal example must quote its exact retained Topic, Notes or central member.',
      );
    seen.add(example.value);
  }
  return `Optional examples for your own grouping: ${entry.examples.map((e) => e.value).join('; ')}.`;
}

/** Compatibility helper for source planners; facts are never authorized by a
 * source quote. The only generated predicates are these personal operations. */
export function renderSemanticMemberContext(
  entry: z.infer<typeof semanticMemberContextSchema>,
  centralMembers: readonly string[],
  promise: ContextPromise,
): string {
  return renderTypedContextEntry(
    entry,
    centralMembers,
    { topicTitle: promise.topicSnapshot.title, notes: promise.topicSnapshot.notes },
    promise.kind,
  );
}

export function compileSemanticContextTable(
  rawContext: SemanticContext,
  centralMembers: readonly string[],
  expectedKind?: string,
): {
  type: 'table';
  columns: string[];
  rows: string[][];
  caption: string;
} {
  const context = semanticContextSchema.parse(rawContext);
  if (
    context.entries.length !== centralMembers.length ||
    context.entries.some((entry, i) => entry.member !== centralMembers[i])
  )
    throw Error('Typed context must bind every exact central member in its original order.');
  const examples = context.entries.every((entry) => entry.kind === 'PERSONAL_EXAMPLES');
  if (!examples && context.entries.some((entry) => entry.kind === 'PERSONAL_EXAMPLES'))
    throw Error('Typed context cannot mix category examples with personal record operations.');
  return {
    type: 'table',
    columns: ['Member', examples ? 'Example costs' : 'Suggested use'],
    rows: context.entries.map((entry) => [
      entry.member,
      renderTypedContextEntry(entry, centralMembers, context.inputs, expectedKind),
    ]),
    caption: SEMANTIC_CONTEXT_CAPTION,
  };
}

/** Positive read-time proof for NEW semantic packages only. A sealed free-text
 * table cannot acquire authority by being labelled PERSONAL_OPTIONAL. Every
 * supporting byte must be reconstructed from typed operations and bindings. */
export function semanticContextSourceIssues(
  rawContext: unknown,
  centralSource: unknown,
  secondarySources: unknown,
  promise?: ContextPromise,
): string[] {
  if (rawContext === undefined) {
    return Array.isArray(secondarySources) && secondarySources.length
      ? ['Semantic secondary sources require a typed personal-context proof.']
      : [];
  }
  try {
    const context = semanticContextSchema.parse(rawContext);
    if (
      promise &&
      (context.inputs.topicTitle !== promise.topicSnapshot.title ||
        context.inputs.notes !== promise.topicSnapshot.notes)
    )
      throw Error('Typed context inputs do not match the exact retained Topic and Notes.');
    const source = z
      .object({
        sectionIndex: z.number().int().nonnegative(),
        block: z
          .object({
            type: z.literal('list'),
            ordered: z.boolean(),
            items: z.array(z.string().min(1)).min(1),
          })
          .strict(),
      })
      .strict()
      .parse(centralSource);
    if (source.block.ordered)
      throw Error('Typed member context requires its unordered named central source.');
    const expected = compileSemanticContextTable(context, source.block.items, promise?.kind);
    const supporting = z
      .array(
        z
          .object({
            sectionIndex: z.number().int().nonnegative(),
            block: z
              .object({
                type: z.literal('table'),
                columns: z.array(z.string()),
                rows: z.array(z.array(z.string())),
                caption: z.string(),
              })
              .strict(),
          })
          .strict(),
      )
      .length(1)
      .parse(secondarySources);
    const actual = supporting[0]!;
    if (
      actual.sectionIndex !== 0 ||
      source.sectionIndex === actual.sectionIndex ||
      JSON.stringify([actual.block.columns, actual.block.rows, actual.block.caption]) !==
        JSON.stringify([expected.columns, expected.rows, expected.caption])
    )
      throw Error('Semantic secondary source does not match the complete typed context compiler.');
    return [];
  } catch (error) {
    return [error instanceof Error ? error.message : 'Invalid typed personal-context source.'];
  }
}
