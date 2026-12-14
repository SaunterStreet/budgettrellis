import { expect, it } from 'vitest';
import { readContentPlan } from './content-plan';
import historical from './fixtures/development-plain23-entry-context.json';
import {
  compileSemanticContextTable,
  semanticContextSourceIssues,
  type SemanticContext,
} from './semantic-context';

function fixture() {
  const members = [
    'Appliance price quote record',
    'Purchase date and receipt copy',
    'Maintenance and warranty history record',
  ];
  const promise = {
    kind: 'COUNTED_LIST',
    topicSnapshot: { title: '3 Appliance Purchase Conversation Records', notes: '' },
  };
  const context: SemanticContext = {
    version: 'semantic-context@1',
    inputs: { topicTitle: promise.topicSnapshot.title, notes: promise.topicSnapshot.notes },
    entries: members.map((member) => ({
      member,
      kind: 'CHECK_PERSONAL_INFORMATION',
      focus: member,
    })),
  };
  context.entries[1] = {
    member: members[1]!,
    kind: 'CHECK_PERSONAL_INFORMATION',
    focus: 'Purchase date',
  };
  const central = { sectionIndex: 1, block: { type: 'list', ordered: false, items: members } };
  const secondary = [
    { sectionIndex: 0, block: compileSemanticContextTable(context, members, promise.kind) },
  ];
  return { members, promise, context, central, secondary };
}

it('positive typed context proof reconstructs every supporting byte', () => {
  const f = fixture();
  expect(semanticContextSourceIssues(f.context, f.central, f.secondary, f.promise)).toEqual([]);
  expect(f.secondary[0]!.block.rows[1]).toEqual([
    'Purchase date and receipt copy',
    'If useful to you, check what information you personally have about Purchase date.',
  ]);
});

it('the exact admitted receipt-to-contributor relation cannot be sealed as a personal example', () => {
  const f = fixture();
  const failedSource = structuredClone(f.secondary);
  failedSource[0]!.block.rows[1]![1] =
    'If the receipt shows the amount paid and purchase date, it clarifies who contributed what';
  expect(semanticContextSourceIssues(undefined, f.central, failedSource).join(' ')).toContain(
    'typed personal-context proof',
  );
  expect(semanticContextSourceIssues(f.context, f.central, failedSource).join(' ')).toContain(
    'complete typed context compiler',
  );
  const injected = structuredClone(f.context);
  injected.entries[1] = {
    ...injected.entries[1]!,
    focus: 'Receipt identifies payer',
  } as SemanticContext['entries'][number];
  expect(semanticContextSourceIssues(injected, f.central, failedSource).join(' ')).toContain(
    'exact span',
  );
});

it('source-binding changes, new predicates and extra secondary prose cannot be authorized by a proof', () => {
  const f = fixture();
  for (const mutate of [
    (s: typeof f.secondary) => (s[0]!.block.rows[1]![1] = 'Receipts are often filed separately.'),
    (s: typeof f.secondary) => (s[0]!.block.columns[1] = 'Established capability'),
    (s: typeof f.secondary) => (s[0]!.block.caption = 'This record proves who paid.'),
    (s: typeof f.secondary) => (s[0]!.sectionIndex = 1),
    (s: typeof f.secondary) => s[0]!.block.rows.reverse(),
    (s: typeof f.secondary) => s.push(structuredClone(s[0]!)),
  ]) {
    const changed = structuredClone(f.secondary);
    mutate(changed);
    expect(semanticContextSourceIssues(f.context, f.central, changed)).not.toEqual([]);
  }
  const changedCentral = structuredClone(f.central);
  changedCentral.block.items[1] = 'Receipt and bank statement';
  expect(semanticContextSourceIssues(f.context, changedCentral, f.secondary)).not.toEqual([]);
  changedCentral.block.items = [...f.members];
  changedCentral.block.ordered = true;
  expect(semanticContextSourceIssues(f.context, changedCentral, f.secondary)).not.toEqual([]);
  expect(semanticContextSourceIssues(f.context, f.central, [])).not.toEqual([]);
});

it('proofs cannot introduce new actors, relations, certainty or incomplete/reordered members', () => {
  const f = fixture();
  for (const mutate of [
    (c: SemanticContext) => c.entries.pop(),
    (c: SemanticContext) => c.entries.reverse(),
    (c: SemanticContext) => (c.entries[1]!.member = 'Foreign record'),
    (c: SemanticContext) => Object.assign(c.entries[1]!, { actor: 'GROUP' }),
    (c: SemanticContext) => Object.assign(c.entries[1]!, { relation: 'PROVES_PAYER' }),
    (c: SemanticContext) => Object.assign(c.entries[1]!, { certainty: 'KNOWN' }),
  ]) {
    const changed = structuredClone(f.context);
    mutate(changed);
    expect(semanticContextSourceIssues(changed, f.central, f.secondary)).not.toEqual([]);
  }
});

it('exact Topic and Notes ownership survives proof reconstruction', () => {
  const f = fixture();
  for (const changed of [
    { ...f.context, inputs: { ...f.context.inputs, topicTitle: 'Foreign topic' } },
    { ...f.context, inputs: { ...f.context.inputs, notes: 'Invented evidence' } },
  ])
    expect(
      semanticContextSourceIssues(changed, f.central, f.secondary, f.promise).join(' '),
    ).toContain('exact retained Topic and Notes');
  const examples: SemanticContext = {
    version: 'semantic-context@1',
    inputs: { topicTitle: '3 Expense Categories', notes: 'dish soap; bus fares; movie tickets' },
    entries: ['Cleaning', 'Transport', 'Entertainment'].map((member, i) => ({
      member,
      kind: 'PERSONAL_EXAMPLES',
      examples: [{ value: ['dish soap', 'bus fares', 'movie tickets'][i]!, source: 'NOTES' }],
    })),
  };
  const members = examples.entries.map((e) => e.member);
  const central = { sectionIndex: 1, block: { type: 'list', ordered: false, items: members } };
  const secondary = [
    { sectionIndex: 0, block: compileSemanticContextTable(examples, members, 'CATEGORY_SET') },
  ];
  expect(
    semanticContextSourceIssues(examples, central, secondary, {
      kind: 'CATEGORY_SET',
      topicSnapshot: { title: examples.inputs.topicTitle, notes: examples.inputs.notes },
    }),
  ).toEqual([]);
  const forged = structuredClone(examples);
  const entry = forged.entries[0]!;
  if (entry.kind !== 'PERSONAL_EXAMPLES') throw Error('fixture');
  entry.examples[0]!.value = 'automatic goal balance';
  expect(semanticContextSourceIssues(forged, central, secondary)).not.toEqual([]);
});

it('historical sealed packages retain their original meaning and need no new proof', () => {
  for (const c of historical.cases) expect(readContentPlan(c.plan)).toEqual(c.plan);
  expect(semanticContextSourceIssues(undefined, undefined, undefined)).toEqual([]);
});
