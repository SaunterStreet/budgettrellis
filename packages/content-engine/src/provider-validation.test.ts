import { afterEach, expect, it, vi } from 'vitest';
import { GeminiTextProvider } from '@budgettrellis/ai';
import { project } from '@budgettrellis/config';
import { generateBrief } from './index';
const vars = {
  topicTitle: 'Test',
  categoryName: 'Budgeting',
  primaryKeyword: 'budget',
  secondaryKeywords: [],
  searchIntent: 'informational',
  pinterestIntent: 'save',
};
afterEach(() => vi.unstubAllGlobals());
it('validates a mocked Gemini structured response through the real content engine', async () => {
  const data = {
    angle: 'A practical household plan',
    outline: [{ heading: 'Start small', points: ['Choose a goal'], blockTypes: ['paragraph'] }],
    keywords: ['budget'],
    wordTarget: 900,
    claims: [],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        candidates: [
          { content: { parts: [{ text: JSON.stringify(data) }] }, finishReason: 'STOP' },
        ],
      }),
    ),
  );
  const result = await generateBrief(new GeminiTextProvider('test'), project, vars);
  expect(result.brief).toEqual(data);
});
it.each([null, {}, { angle: 'short', outline: [], keywords: [], wordTarget: -1, claims: [] }])(
  'rejects valid JSON with an invalid content schema: %j',
  async (data) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          candidates: [
            { content: { parts: [{ text: JSON.stringify(data) }] }, finishReason: 'STOP' },
          ],
        }),
      ),
    );
    await expect(generateBrief(new GeminiTextProvider('test'), project, vars)).rejects.toThrow(
      /validation/,
    );
  },
);

import { articleContentSchema, normalizeGeneratedBlocks } from './blocks';

it('normalizes Gemini-style omissions: headerless tables and untyped lists', () => {
  const normalized = normalizeGeneratedBlocks([
    {
      type: 'table',
      rows: [
        ['Month', 'Save'],
        ['Jan', '$417'],
        ['Feb', '$417'],
      ],
    }, // no columns
    { type: 'list', items: ['a', 'b'] }, // no ordered
    { type: 'list', text: 'line one\nline two' }, // items as text
    { type: 'heading', level: '3', text: 'H3' }, // level as string
    { type: 'paragraph', text: 'ok' },
    null,
  ]) as Record<string, unknown>[];
  const table = normalized.find((b) => b['type'] === 'table') as {
    columns: string[];
    rows: string[][];
  };
  expect(table.columns).toEqual(['Month', 'Save']);
  expect(table.rows).toEqual([
    ['Jan', '$417'],
    ['Feb', '$417'],
  ]);
  const list = normalized.find((b) => b['type'] === 'list') as { ordered: boolean };
  expect(list.ordered).toBe(false);
  const fromText = normalized.filter((b) => b['type'] === 'list')[1] as { items: string[] };
  expect(fromText.items).toEqual(['line one', 'line two']);
  const heading = normalized.find((b) => b['type'] === 'heading') as { level: number };
  expect(heading.level).toBe(3);
  expect(normalized).toHaveLength(5); // null dropped
});

it('normalization feeds the strict article schema (invalid shapes still rejected)', () => {
  const blocks = normalizeGeneratedBlocks([
    {
      type: 'table',
      rows: [
        ['A', 'B'],
        ['1', '2'],
      ],
    },
    { type: 'paragraph', text: 'Intro.' },
  ]);
  expect(() =>
    articleContentSchema.parse({
      title: 'T',
      slug: 't',
      excerpt: 'e',
      seoTitle: 'T',
      seoDescription: 'd',
      blocks,
    }),
  ).not.toThrow();
  expect(() =>
    articleContentSchema.parse({ blocks: normalizeGeneratedBlocks([{ type: 'table', rows: [] }]) }),
  ).toThrow();
});

// ---------------------------------------------------------------------------
// Production regression: Z.AI FAQ items arrived as {question, answer}
// ---------------------------------------------------------------------------

it('normalizes Z.AI-style FAQ {question, answer} items to canonical {q, a}', () => {
  const normalized = normalizeGeneratedBlocks([
    {
      type: 'faq',
      items: [
        { question: 'How much per month?', answer: 'About $417.' },
        { question: '  What about weekly?  ', answer: '  Roughly $96.  ' },
      ],
    },
  ]) as { type: string; items: { q: string; a: string }[] }[];
  expect(normalized[0]!.items).toEqual([
    { q: 'How much per month?', a: 'About $417.' },
    { q: 'What about weekly?', a: 'Roughly $96.' },
  ]);
});

it('canonical {q, a} FAQ items pass through unchanged', () => {
  const normalized = normalizeGeneratedBlocks([{ type: 'faq', items: [{ q: 'Q?', a: 'A.' }] }]) as {
    items: { q: string; a: string }[];
  }[];
  expect(normalized[0]!.items).toEqual([{ q: 'Q?', a: 'A.' }]);
});

it('FAQ missing a real question still fails STRICT validation after normalization', () => {
  const blocks = normalizeGeneratedBlocks([
    { type: 'faq', items: [{ answer: 'An answer with no question.' }] },
  ]);
  expect(() =>
    articleContentSchema.parse({
      title: 'T',
      slug: 't',
      excerpt: 'e',
      seoTitle: 'T',
      seoDescription: 'd',
      blocks,
    }),
  ).toThrow();
});

it('FAQ missing a real answer still fails STRICT validation after normalization', () => {
  const blocks = normalizeGeneratedBlocks([
    { type: 'faq', items: [{ question: 'A question with no answer?' }] },
  ]);
  expect(() =>
    articleContentSchema.parse({
      title: 'T',
      slug: 't',
      excerpt: 'e',
      seoTitle: 'T',
      seoDescription: 'd',
      blocks,
    }),
  ).toThrow();
});

it('unrelated list items are never converted into FAQ pairs', () => {
  const normalized = normalizeGeneratedBlocks([
    { type: 'list', ordered: false, items: ['question: one', 'answer: two'] },
  ]) as { type: string; items: unknown[] }[];
  expect(normalized[0]!.items).toEqual(['question: one', 'answer: two']); // untouched strings
  expect(() =>
    articleContentSchema.parse({
      title: 'T',
      slug: 't',
      excerpt: 'e',
      seoTitle: 'T',
      seoDescription: 'd',
      blocks: normalized,
    }),
  ).not.toThrow();
});
