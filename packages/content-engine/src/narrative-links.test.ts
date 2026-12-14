import { expect, it } from 'vitest';
import { attachNarrativeLinks } from './narrative-links';
import type { Block } from './blocks';
const link = {
  title: 'Monthly Bills Checklist',
  slug: 'monthly-bills-checklist',
  path: '/article/monthly-bills-checklist',
};
it('only approved exact phrases are wrapped, preserving every original word and canonical object', () => {
  const blocks: Block[] = [
    {
      type: 'paragraph',
      text: 'Keep your monthly bills checklist beside the records you use for this review.',
    },
    {
      type: 'list',
      ordered: false,
      items: ['Keep the monthly bills checklist beside your records.'],
      sourceObjectId: 'sealed-object',
    },
  ];
  const original = JSON.stringify(blocks);
  const result = attachNarrativeLinks(blocks, [link], 'new-guide');
  expect(result.blocks[0]).toEqual({
    type: 'paragraph',
    text: 'Keep your [monthly bills checklist](/article/monthly-bills-checklist) beside the records you use for this review.',
  });
  expect(result.blocks[1]).toEqual(blocks[1]);
  expect(JSON.stringify(blocks)).toBe(original);
  expect(result.evidence).toEqual([
    { blockIndex: 0, label: 'monthly bills checklist', path: link.path },
  ]);
});
it('ambiguous targets, self-links, unrelated prose and forged paths remain plain', () => {
  const blocks: Block[] = [
    {
      type: 'paragraph',
      text: 'Read your monthly bills checklist before assigning household costs.',
    },
  ];
  for (const [links, self] of [
    [[link], link.slug],
    [[{ ...link, path: '/article/forged' }], 'new-guide'],
    [
      [
        link,
        {
          ...link,
          slug: 'another-monthly-bills-checklist',
          path: '/article/another-monthly-bills-checklist',
        },
      ],
      'new-guide',
    ],
    [
      [
        {
          title: 'Travel Reservations',
          slug: 'travel-reservations',
          path: '/article/travel-reservations',
        },
      ],
      'new-guide',
    ],
  ] as const)
    expect(attachNarrativeLinks(blocks, links, self).blocks).toEqual(blocks);
});

it('generic title fragments do not acquire misleading links', () => {
  const blocks: Block[] = [
    {
      type: 'paragraph',
      text: 'Check which bills are coming and record each due date before deciding.',
    },
  ];
  const targets = [
    {
      title: 'Sinking Fund Guide: Expenses That Are Coming',
      slug: 'sinking-guide',
      path: '/article/sinking-guide',
    },
    { title: 'Sinking Funds by Due Date', slug: 'sinking-dates', path: '/article/sinking-dates' },
  ];
  expect(attachNarrativeLinks(blocks, targets, 'current').blocks).toEqual(blocks);
});
