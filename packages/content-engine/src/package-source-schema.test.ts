import { expect, it } from 'vitest';
import { briefOutputContract } from './contracts';
import { sourceBriefSchema } from './package-source-schema';
import { derivePackageReaderPromise } from './reader-promise';
import { designCases } from './fixtures/designed-package';
import { packageContractIssues } from './content-package';
type SourceSchema = {
  properties: {
    contentPackage: {
      additionalProperties: boolean;
      properties: {
        centralSource:
          | false
          | {
              properties: {
                block: {
                  properties: {
                    items?: { items: { maxLength: number } };
                    rows: { minItems: number; maxItems: number; items: { items: unknown[] }[] };
                  };
                };
              };
            };
      };
    };
  };
};
function decisionSchema(p: Parameters<typeof sourceBriefSchema>[1]) {
  return sourceBriefSchema(briefOutputContract, p) as unknown as SourceSchema;
}

it('provider source schema prevents duplicate default rows and calculation source invention', () => {
  const decision = designCases.decision();
  const schema = decisionSchema({ ...decision.promise, version: 'reader-promise@5' });
  const source = schema.properties.contentPackage.properties.centralSource;
  if (!source) throw Error('Expected source schema');
  const block = source.properties.block;
  expect(block.properties.rows.minItems).toBe(decision.promise.minimumOutcomes);
  expect(block.properties.rows.maxItems).toBe(decision.promise.minimumOutcomes);
  expect(block.properties.rows.items.at(-1)!.items[0]).toEqual({ const: 'Otherwise' });
  const calc = derivePackageReaderPromise({
    title: 'Calculate a Savings Goal',
    pinterestIntent: 'CALCULATION',
  });
  const calcSchema = decisionSchema(calc);
  expect(calcSchema.properties.contentPackage.properties).not.toHaveProperty('centralSource');
  expect(calcSchema.properties.contentPackage.additionalProperties).toBe(false);
  expect(briefOutputContract).not.toEqual(calcSchema);
});

it('a field name hidden in a caption cannot fulfill a required worksheet field', () => {
  const f = designCases.worksheet();
  const brief = structuredClone(f.context.brief);
  const block = brief.contentPackage!.centralSource!.block;
  if (block.type !== 'table') throw Error('Expected worksheet');
  const name = block.rows[0]![0]!;
  block.rows[0]![0] = 'Other information';
  block.caption = name;
  expect(packageContractIssues(brief, f.promise).join(' ')).toContain('actual row labels');
});

it('supplied calculation assumptions must survive unchanged', () => {
  const f = designCases.calculation();
  const promise = structuredClone(f.promise);
  promise.topicSnapshot.notes = 'Illustrative inputs: goalDollars=360; months=8';
  const changed = structuredClone(f.context.brief);
  expect(packageContractIssues(changed, promise).join(' ')).toContain('explicitly supplied');
});

it('complete promised decision labels own distinct row outcomes in the provider contract', () => {
  const promise = derivePackageReaderPromise({
    title: 'Keep, Pause, or Cancel? A Household Service Decision Rule',
    pinterestIntent: 'PINTEREST_ORIENTED',
    notes: 'Outcomes: Keep; Pause; Cancel.',
  });
  expect(promise.requiredNamedMembers).toEqual(['Keep', 'Pause', 'Cancel']);
  const source = decisionSchema({ ...promise, version: 'reader-promise@5' }).properties
    .contentPackage.properties.centralSource;
  if (!source) throw Error('Expected decision source');
  expect(source.properties.block.properties.rows.items.map((row) => row.items[1])).toEqual([
    { const: 'Keep' },
    { const: 'Pause' },
    { const: 'Cancel' },
  ]);
});
function copyLimit(promise: Parameters<typeof sourceBriefSchema>[1]) {
  const source = decisionSchema(promise).properties.contentPackage.properties.centralSource;
  if (!source) throw Error('Expected list source');
  return source.properties.block.properties.items!.items.maxLength;
}
it('new source copy hints agree with complete presentation envelopes without limiting required names', () => {
  for (const [title, kind, maxLength] of [
    ['18 Household Cost Categories', 'CATEGORY_SET', 24],
    ['7 Household Cost Categories', 'CATEGORY_SET', 30],
    ['4 Household Cost Categories', 'CATEGORY_SET', 44],
    ['6 Household Record Checks', 'CHECKLIST', 50],
    ['6 Household Record Review Steps', 'STEP_PROCESS', 65],
    ['8 Household Project Items', 'COUNTED_LIST', 74],
  ] as const) {
    const promise = derivePackageReaderPromise({ title, pinterestIntent: kind });
    expect(copyLimit(promise)).toBe(maxLength);
    const old = { ...promise, version: 'reader-promise@5' as const };
    expect(copyLimit(old)).toBe(600);
  }
  const required = derivePackageReaderPromise({
    title: '3 Household Cost Categories',
    pinterestIntent: 'CATEGORY_SET',
  });
  required.requiredNamedMembers = [
    'The exact complete supplied long name that must never be shortened',
  ];
  expect(copyLimit(required)).toBe(required.requiredNamedMembers[0]!.length);
});

it('fresh decisions expose a bounded confirmed-state map instead of independently authored conditions', () => {
  const schema = sourceBriefSchema(briefOutputContract, designCases.decision().promise, true);
  const pkg = schema.properties as Record<
    string,
    { properties: Record<string, unknown>; required: string[] }
  >;
  expect(pkg.contentPackage!.properties).not.toHaveProperty('centralSource');
  expect(pkg.contentPackage!.properties).toHaveProperty('decisionMap');
  expect(pkg.contentPackage!.required).toContain('decisionMap');
  expect(briefOutputContract).not.toEqual(schema);
});
