/** A provider sees the selected reader operation, not a union of every source
 * format. Runtime seals/fulfillment checks remain authoritative. */
import type { ReaderPromise } from './reader-promise';
import { DECISION_EVALUATION_CAPTION } from './content-package';
type Schema = Record<string, unknown>;
const string = (extra: Schema = {}): Schema => ({ type: 'string', ...extra });
const array = (items: unknown, minItems: number, maxItems = minItems): Schema => ({
  type: 'array',
  items,
  minItems,
  maxItems,
});
const object = (properties: Schema): Schema => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const tuple = (items: unknown[]): Schema => ({
  ...array(items, items.length),
  additionalItems: false,
});
/** Fresh open-ended designs stay within existing full-object presentations.
 * An operator's exact count/set always wins, even if no presentation fits. */
export function practicalSourceRowLimit(p: ReaderPromise): number | undefined {
  if (p.origin !== 'TOPIC_PACKAGE') return undefined;
  const required =
    p.periodRequirement?.count ?? p.cardinality ?? (p.requiredNamedMembers.length || undefined);
  if (required !== undefined) return undefined;
  return (
    {
      REFERENCE: 6,
      WORKSHEET: 6,
      STEP_PROCESS: 6,
      SCHEDULE: 6,
      CHALLENGE: 6,
      CHECKLIST: 8,
      TRACKER: 8,
    } as Partial<Record<ReaderPromise['kind'], number>>
  )[p.kind];
}
export function sourceBriefSchema(
  schemaHint: Schema,
  p: ReaderPromise,
  confirmedDecisionMap = false,
  completeDecisionCriteria = false,
): Schema {
  const result = structuredClone(schemaHint);
  if (
    !['reader-promise@4', 'reader-promise@5', 'reader-promise@6', 'reader-promise@7'].includes(
      p.version ?? '',
    )
  )
    return result;
  const properties = result.properties as Record<string, Schema>;
  // New source authoring owns concise complete labels before sealing. This
  // provider hint never changes the schema used to read historical plans.
  const calculation = properties.calculationRequests!.items as Schema;
  const calculationFields = calculation.properties as Record<string, Schema>;
  const labelFields = calculationFields.labels!.properties as Record<string, Schema>;
  for (const field of Object.values(labelFields)) field.maxLength = 24;
  const packageProperties = properties.contentPackage!.properties as Record<string, unknown>;
  // The provider proposes bounded confirmed states; code constructs and checks
  // the source rows. Historical decision requests keep their row contract.
  if (confirmedDecisionMap && p.kind === 'DECISION_RULE' && p.version === 'reader-promise@7') {
    delete packageProperties.centralSource;
    packageProperties.decisionMap = object({
      version: { const: completeDecisionCriteria ? 'decision-map@2' : 'decision-map@1' },
      inputs: array(string({ minLength: 5, maxLength: completeDecisionCriteria ? 120 : 44 }), 1, 3),
      cases: array(
        object({
          answers: array({ type: 'boolean' }, 1, 3),
          choice: p.requiredNamedMembers.length
            ? { anyOf: [{ enum: p.requiredNamedMembers }, { type: 'null' }] }
            : { anyOf: [string({ minLength: 2, maxLength: 80 }), { type: 'null' }] },
        }),
        2,
        8,
      ),
    });
    const pkg = properties.contentPackage!;
    pkg.required = [
      ...(pkg.required as string[]).filter((s) => s !== 'centralSource'),
      'decisionMap',
    ];
    return result;
  }
  delete packageProperties.decisionMap;
  packageProperties.centralUtilityName = string({ minLength: 5, maxLength: 60 });
  const count = p.cardinality;
  let block: Schema | false;
  if (p.kind === 'CALCULATION' || p.kind === 'ARTIFACT_OPTIONAL') block = false;
  else if (
    ['COUNTED_LIST', 'CATEGORY_SET', 'CHECKLIST', 'STEP_PROCESS', 'SCHEDULE', 'CHALLENGE'].includes(
      p.kind,
    )
  ) {
    const size = p.periodRequirement?.count ?? count;
    const copyCeiling =
      p.version !== 'reader-promise@7'
        ? 600
        : ['COUNTED_LIST', 'CATEGORY_SET'].includes(p.kind)
          ? (size ?? 0) > 12
            ? 24
            : p.kind === 'CATEGORY_SET'
              ? (size ?? 0) >= 7
                ? 30
                : 44
              : 74
          : p.kind === 'CHECKLIST' && (size ?? 0) >= 6
            ? 50
            : 65;
    // Hints shape newly authored copy only. Exact required names override a
    // short-copy hint; runtime provenance/completeness and renderer capacity
    // remain separate, with honest zeros for objects that cannot fit.
    const maxLength = Math.max(copyCeiling, ...p.requiredNamedMembers.map((s) => s.length));
    block = object({
      type: { const: 'list' },
      ordered: { const: ['STEP_PROCESS', 'SCHEDULE', 'CHALLENGE'].includes(p.kind) },
      items: array(
        string({ minLength: 1, maxLength }),
        size ?? 2,
        size ?? practicalSourceRowLimit(p) ?? 128,
      ),
    });
  } else if (p.kind === 'DECISION_RULE') {
    const labels = p.requiredNamedMembers;
    const choose = string(labels.length ? { enum: labels } : { minLength: 2 });
    const rows = Array.from({ length: p.minimumOutcomes }, (_, i) =>
      tuple([
        i === p.minimumOutcomes - 1 && !['reader-promise@6', 'reader-promise@7'].includes(p.version)
          ? { const: 'Otherwise' }
          : string({ minLength: 8 }),
        // Complete supplied outcome labels already own cardinality. Asking
        // the model to choose independently from the same enum for every
        // row permits duplicate outcomes and a missing promised branch.
        labels.length === p.minimumOutcomes ? { const: labels[i] } : choose,
      ]),
    );
    block = object({
      type: { const: 'table' },
      columns: tuple([{ const: 'If' }, { const: 'Choose' }]),
      rows: tuple(rows),
      caption: { const: DECISION_EVALUATION_CAPTION },
    });
  } else {
    const columns =
      p.kind === 'REFERENCE'
        ? tuple([{ const: 'Term' }, { const: 'Meaning' }])
        : p.kind === 'WORKSHEET'
          ? tuple([{ const: 'Field' }, { const: 'Your entry' }])
          : array(
              string({ minLength: 1, maxLength: 80 }),
              p.kind === 'COMPARISON' ? 3 : 2,
              p.kind === 'COMPARISON' ? 3 : 4,
            );
    const cells =
      p.kind === 'WORKSHEET'
        ? tuple([string({ minLength: 1 }), { const: '' }])
        : p.kind === 'REFERENCE'
          ? tuple([string({ minLength: 1 }), string({ minLength: 1 })])
          : array(string(), p.kind === 'COMPARISON' ? 3 : 2, p.kind === 'COMPARISON' ? 3 : 4);
    const size = p.periodRequirement?.count ?? count;
    block = object({
      type: { const: 'table' },
      columns,
      rows: array(cells, size ?? 2, size ?? practicalSourceRowLimit(p) ?? 128),
    });
    // A table caption is optional except the executable decision contract.
    (block.properties as Schema).caption = string({ maxLength: 160 });
  }
  if (block === false) {
    // With additionalProperties=false, omission excludes this property
    // without offering a literal false sentinel for JSON-mode models to copy.
    delete packageProperties.centralSource;
  } else
    packageProperties.centralSource = object({
      sectionIndex: { type: 'integer', minimum: 0 },
      block,
    });
  return result;
}
