import { expect, it } from 'vitest';
import { designCases } from './fixtures/designed-package';
import { packageOperationInstructions, packageOperationIssues } from './content-package';

it('describes the physical sealed record rather than inferring rows from its topic', () => {
  const plan = designCases.tracker().plan;
  const table = plan.objects[0]!.block;
  if (table.type !== 'table') throw Error('Expected record');
  const instructions = packageOperationInstructions(plan);
  expect(instructions).toContain(`Exactly ${table.rows.length} rows`);
  expect(instructions).toContain(`one row per ${table.columns[0]}`);
  expect(instructions).toContain(JSON.stringify(table.columns.slice(1)));
  expect(packageOperationIssues('Use one row per purchase.', plan)).not.toEqual([]);
  expect(packageOperationIssues('There are unlimited entries.', plan)).not.toEqual([]);
  expect(packageOperationIssues('Do not use one row per purchase.', plan)).toEqual([]);
  expect(packageOperationIssues('Use one row per labeled period.', plan)).toEqual([]);
});
it('a worksheet is one vertical form, not one row per item', () => {
  const plan = designCases.worksheet().plan;
  expect(packageOperationInstructions(plan)).toContain('One vertical form');
  expect(packageOperationIssues('Use a row for each item.', plan)).not.toEqual([]);
  expect(packageOperationIssues('Complete the named fields for your plan.', plan)).toEqual([]);
});
it('definitions do not imply mutually exclusive classifications', () => {
  const plan = designCases.reference().plan;
  expect(packageOperationIssues('These are mutually exclusive labels.', plan)).not.toEqual([]);
  expect(packageOperationIssues('These are not mutually exclusive labels.', plan)).toEqual([]);
});
it('a natural-language decision table cannot certify exhaustive exclusive coverage', () => {
  const plan = structuredClone(designCases.decision().plan);
  expect(packageOperationIssues('Every case has exactly one outcome.', plan)).toEqual([]);
  plan.readerPromise!.version = 'reader-promise@3';
  expect(packageOperationIssues('Every case has exactly one outcome.', plan)).not.toEqual([]);
  expect(
    packageOperationIssues('If no condition applies, this guide does not decide that case.', plan),
  ).toEqual([]);
});
it('fresh unskeletonized decision instructions do not request an absent Otherwise row', () => {
  const plan = designCases.decision().plan;
  expect(packageOperationInstructions(plan)).toContain('there is no Otherwise/default outcome');
  expect(packageOperationInstructions(plan)).not.toContain('last Otherwise row applies');
  const historical = structuredClone(plan);
  historical.readerPromise!.version = 'reader-promise@5';
  expect(packageOperationInstructions(historical)).toContain('last Otherwise row applies');
});
it('unsupported population claims are blocked across utility families', () => {
  for (const build of Object.values(designCases)) {
    const plan = build().plan;
    expect(packageOperationIssues('Most people forget to review their records.', plan)).not.toEqual(
      [],
    );
    expect(packageOperationIssues('Check your own records before deciding.', plan)).toEqual([]);
  }
});
it('legacy narrative policy and source seals are unchanged', () => {
  const plan = structuredClone(designCases.worksheet().plan);
  plan.briefSnapshot.contentPackage!.version = 'content-package@1';
  expect(packageOperationInstructions(plan)).toBe('');
  expect(packageOperationIssues('Use one row per item. Most people prefer it.', plan)).toEqual([]);
});

it('new ordered decision coverage must survive sealed-source validation without inferred conditions', async () => {
  const { packageContractIssues } = await import('./content-package');
  const f = designCases.decision();
  expect(packageContractIssues(f.context.brief, f.promise)).toEqual([]);
  const changed = structuredClone(f.context.brief);
  const table = changed.contentPackage!.centralSource!.block;
  if (table.type !== 'table') throw Error('Expected decision');
  table.rows[table.rows.length - 1]![0] = 'Otherwise';
  expect(packageContractIssues(changed, f.promise).join(' ')).toContain('Otherwise');
  table.rows[table.rows.length - 1]![0] = 'You prefer to offer the item for sale';
  delete table.caption;
  expect(packageContractIssues(changed, f.promise).join(' ')).toContain('first-match');
});

it('negated population behavior is still an unsupported empirical claim', () => {
  const plan = designCases.checklist().plan;
  expect(packageOperationIssues('Most people do not review their records.', plan)).not.toEqual([]);
  expect(packageOperationIssues('Do not assume most people skip this check.', plan)).toEqual([]);
});
