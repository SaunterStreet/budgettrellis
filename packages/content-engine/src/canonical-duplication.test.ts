import { expect, it } from 'vitest';
import retained from './fixtures/practical-canonical-duplicates.json';
import incident from './fixtures/practical-validator-incident20-03.json';
import { obviousCanonicalDuplicateIssues } from './canonical-duplication';
import { blockSchema, type Block } from './blocks';
import { designCases } from './fixtures/designed-package';

it('rejects the retained complete pool-pass prose recap, but permits discussing two members', () => {
  const retained = incident.genuineCases.find((c) => c.id === 'package-dev-16')!;
  expect(
    obviousCanonicalDuplicateIssues(
      retained.blocks as Block[],
      retained.objects as { block: Block }[],
    ),
  ).toHaveLength(1);
  const list = retained.objects[2]!.block as Extract<Block, { type: 'list' }>;
  expect(
    obviousCanonicalDuplicateIssues(
      [{ type: 'paragraph', text: list.items.slice(0, 2).join(' ') }],
      retained.objects as { block: Block }[],
    ),
  ).toEqual([]);
});

it('detects an explicitly enumerated category inventory inside prose', () => {
  const block: Block = {
    type: 'list',
    ordered: false,
    items: ['Entry ticket', 'Travel', 'Food', 'Locker'],
  };
  expect(
    obviousCanonicalDuplicateIssues(
      [
        {
          type: 'paragraph',
          text: 'The four costs are entry ticket, travel, food and locker. Check them before booking.',
        },
      ],
      [{ block }],
    ),
  ).toHaveLength(1);
});

it.each(retained.cases)('blocks the exact retained $id literal utility recreation', (fixture) => {
  const objects = fixture.sourceObjects.map((object) => ({
    block: blockSchema.parse(object.block),
  }));
  const blocks = fixture.duplicateBlocks.map((block) => blockSchema.parse(block));
  expect(obviousCanonicalDuplicateIssues(blocks, objects)).toHaveLength(1);
});

it('all field names remain usable in substantial ordinary explanations without creating another blank form', () => {
  const fixture = retained.cases[1]!;
  const blocks = fixture.duplicateBlocks.map((block) =>
    blockSchema.parse({
      ...block,
      text: block.text.replace(/^\d+\. /, '').replace(/: ______ — /, ': '),
    }),
  );
  expect(
    obviousCanonicalDuplicateIssues(
      blocks,
      fixture.sourceObjects.map((o) => ({ block: blockSchema.parse(o.block) })),
    ),
  ).toEqual([]);
});

it('field names used as headings and FAQ questions remain ordinary explanation, while blank fields in headings are copied forms', () => {
  const fixture = retained.cases[1]!,
    source = blockSchema.parse(fixture.sourceObjects[0]!.block);
  if (source.type !== 'table') throw Error('Fixture is a table.');
  const fields = source.rows.map((row) => row[0]!);
  const objects = [{ block: source }];
  const headings: Block[] = fields.flatMap((field) => [
    { type: 'heading', level: 3, text: field },
    {
      type: 'paragraph',
      text: 'Use this field to record information for your own plan before choosing what to do.',
    },
  ]);
  expect(obviousCanonicalDuplicateIssues(headings, objects)).toEqual([]);
  expect(
    obviousCanonicalDuplicateIssues(
      [
        {
          type: 'faq',
          items: fields.map((field) => ({
            q: field,
            a: 'Check your own records before deciding what to put here.',
          })),
        },
      ],
      objects,
    ),
  ).toEqual([]);
  expect(
    obviousCanonicalDuplicateIssues(
      fields.map((field) => ({ type: 'heading', level: 3, text: field + ': ______' })),
      objects,
    ),
  ).toHaveLength(1);
});

it.each(['paragraph', 'callout', 'FAQ'])(
  'complete pipe/ASCII reference rows are detected inside %s',
  (type) => {
    const { plan } = designCases.reference(),
      source = plan.objects[0]!.block;
    if (source.type !== 'table') throw Error('Fixture is a table.');
    const text = [source.columns.join(' | '), ...source.rows.map((r) => r.join(' | '))].join('\n');
    const block: Block =
      type === 'paragraph'
        ? { type, text }
        : type === 'callout'
          ? { type, variant: 'info', text }
          : { type: 'faq', items: [{ q: 'Can I copy this reference?', a: text }] };
    expect(obviousCanonicalDuplicateIssues([block], plan.objects)).toHaveLength(1);
  },
);

it('copied blank tracker cells can use underscores in a Markdown table', () => {
  const { plan } = designCases.tracker(),
    source = plan.objects[0]!.block;
  if (source.type !== 'table') throw Error('Fixture is a table.');
  const text = source.rows
    .map((row) => '| ' + row.map((cell) => cell || '____').join(' | ') + ' |')
    .join('\n');
  expect(
    obviousCanonicalDuplicateIssues([{ type: 'callout', variant: 'info', text }], plan.objects),
  ).toHaveLength(1);
});

it('bare copied actions remain detectable across numbered paragraphs', () => {
  const { plan } = designCases.steps(),
    source = plan.objects[0]!.block;
  if (source.type !== 'list') throw Error('Fixture is a list.');
  const blocks: Block[] = source.items.map((item, index) => ({
    type: 'paragraph',
    text: `${index + 1}. ${item}`,
  }));
  expect(obviousCanonicalDuplicateIssues(blocks, plan.objects)).toHaveLength(1);
});

it('explaining every named checklist item is allowed when each explanation adds context', () => {
  const { plan } = designCases.checklist(),
    source = plan.objects[0]!.block;
  if (source.type !== 'list') throw Error('Fixture is a list.');
  const blocks: Block[] = source.items.map((item) => ({
    type: 'paragraph',
    text:
      item + ' If the information is missing, check your own records before deciding what to do.',
  }));
  expect(obviousCanonicalDuplicateIssues(blocks, plan.objects)).toEqual([]);
});

it('short cost/category names are not a prose prohibition, but a bare repeated inventory still fails', () => {
  const objects = [
    { block: { type: 'list', ordered: false, items: ['Rent', 'Food', 'Utilities'] } as Block },
  ];
  expect(
    obviousCanonicalDuplicateIssues(
      [
        {
          type: 'paragraph',
          text: 'Rent, food and utilities may each need a different check against your own records.',
        },
      ],
      objects,
    ),
  ).toEqual([]);
  expect(
    obviousCanonicalDuplicateIssues(
      [{ type: 'callout', variant: 'info', text: 'Rent, Food, Utilities' }],
      objects,
    ),
  ).toHaveLength(1);
});

it('source-bound insertions are not duplicates, and incomplete fragments are not a copied whole object', () => {
  const { plan } = designCases.worksheet();
  expect(
    obviousCanonicalDuplicateIssues(
      plan.objects.map((object) => ({ ...object.block, sourceObjectId: object.id })),
      plan.objects,
    ),
  ).toEqual([]);
  expect(
    obviousCanonicalDuplicateIssues(
      [{ type: 'paragraph', text: 'Materials: ______' }],
      plan.objects,
    ),
  ).toEqual([]);
});

it('primary and secondary objects both have literal duplication protection', () => {
  const primary = designCases.categories().plan.objects,
    secondary = designCases.worksheet().plan.objects;
  const source = secondary[0]!.block;
  if (source.type !== 'table') throw Error('Fixture is a table.');
  const copied: Block[] = source.rows.map((row, index) => ({
    type: 'paragraph',
    text: `${index + 1}. ${row[0]}: ______`,
  }));
  expect(obviousCanonicalDuplicateIssues(copied, [...primary, ...secondary])).toHaveLength(1);
});
