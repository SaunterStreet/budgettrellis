import { afterEach, expect, it, vi } from 'vitest';
import { OpenAiCompatTextProvider } from '@budgettrellis/ai';
import { project } from '@budgettrellis/config';
import { CALCULATORS } from '@budgettrellis/finance';
import { generateArticle } from './index';
import { articleContentSchema, normalizeGeneratedBlocks } from './blocks';
import { articleOutputContract, briefOutputContract, generatedArticleSchema } from './contracts';
import { buildArticlePrompt, buildBriefPrompt, buildQaRepairPrompt } from './prompts';
import evidence from './fixtures/production-article-validation-evidence.json';

const topic = {
  topicTitle: 'Save $5,000 in a year',
  categoryName: 'Saving',
  primaryKeyword: 'save',
  secondaryKeywords: [],
  searchIntent: 'informational',
  pinterestIntent: 'save',
};
const input = {
  topic,
  brief: {
    angle: 'Practical savings plan',
    outline: [],
    keywords: [],
    wordTarget: 900,
    claims: [],
  },
  existingSlugs: new Set<string>(),
};
// Exact failing positions from the production error; prose is synthetic because original output was discarded.
const payload = {
  title: topic.topicTitle,
  slug: 'save',
  excerpt: 'A savings plan.',
  seoTitle: 'Save',
  seoDescription: 'A plan.',
  claims: [],
  blocks: Array.from({ length: 28 }, (_, i) =>
    evidence.attempts[2]!.noteBlocks!.includes(i)
      ? { type: 'callout', variant: 'note', text: `Informational note ${i}.` }
      : { type: 'paragraph', text: `Paragraph ${i}.` },
  ),
};
afterEach(() => vi.unstubAllGlobals());
function provider(data: unknown) {
  const fetchMock = vi.fn(async () =>
    Response.json({
      choices: [{ message: { content: JSON.stringify(data) }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1784, completion_tokens: 3649 },
    }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return {
    fetchMock,
    client: new OpenAiCompatTextProvider({
      providerName: 'zai',
      baseUrl: 'https://test.invalid',
      apiKey: 'test',
      model: 'glm-5.3-flash',
    }),
  };
}
it('reproduces the exact recorded paths and repairs only note -> info with ONE provider call', async () => {
  const original = structuredClone(payload);
  const before = generatedArticleSchema.safeParse(payload);
  expect(before.success).toBe(false);
  if (!before.success)
    expect(before.error.issues.map((i) => i.path.join('.'))).toEqual([
      'blocks.3.variant',
      'blocks.22.variant',
      'blocks.27.variant',
    ]);
  const { client, fetchMock } = provider(payload);
  const result = await generateArticle(client, project, input);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(result.article.blocks).toEqual(
    payload.blocks.map((b) => (b.type === 'callout' ? { ...b, variant: 'info' } : b)),
  );
  expect(payload).toEqual(original);
  expect(result.meta.outputTokens).toBe(3649);
  expect(articleContentSchema.safeParse(result.article).success).toBe(true);
  const request = JSON.parse(
    (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
  );
  expect(request.response_format).toEqual({ type: 'json_object' });
  expect(request.messages[1].content).toContain(JSON.stringify(articleOutputContract));
});
it.each(['encouragement', 'garbage', 'NOTE', ' note ', '', null, 7, {}, '__proto__'])(
  'V8 normalizes uncertified variant %j to info (bounded syntactic normalization)',
  (variant) => {
    const normalized = normalizeGeneratedBlocks([
      { type: 'callout', variant, text: 'Keep me.' },
    ]) as Record<string, unknown>[];
    expect(normalized[0]!['variant']).toBe('info');
    expect(normalized[0]!['text']).toBe('Keep me.');
  },
);
it.each([null, [], {}, 'bad'])('rejects malformed root %j without regeneration', async (raw) => {
  const { client, fetchMock } = provider(raw);
  await expect(generateArticle(client, project, input)).rejects.toThrow(
    /structured request|validation/,
  );
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it.each(['nonsense', '4', '1', 4, 0, null])(
  'V8 normalizes invalid heading level %j to 2 (bounded normalization)',
  (level) => {
    const normalized = normalizeGeneratedBlocks([
      { type: 'heading', level, text: 'Heading' },
    ]) as Record<string, unknown>[];
    expect(normalized[0]!['level']).toBe(2);
  },
);
it.each([
  { type: 'unknown', text: 'x' },
  { type: 'calculator', calculatorId: 'not-a-calculator' },
])('rejects other unknown block enum values %j', (block) => {
  expect(
    generatedArticleSchema.safeParse({ ...payload, blocks: normalizeGeneratedBlocks([block]) })
      .success,
  ).toBe(false);
});
it('V7: example blocks are normalized to callouts (invented checks stripped)', () => {
  const block = {
    type: 'example',
    title: 'T',
    body: 'B',
    check: { kind: 'invented', inputs: {}, expect: {} },
  };
  const result = generatedArticleSchema.safeParse({
    ...payload,
    blocks: normalizeGeneratedBlocks([block]),
  });
  expect(result.success).toBe(true); // normalized to a valid callout
});
it('does not normalize claims or other fields named variant', () => {
  expect(
    generatedArticleSchema.safeParse({
      ...payload,
      blocks: [{ type: 'paragraph', text: 'x' }],
      claims: [{ claimType: 'note', claim: 'x' }],
    }).success,
  ).toBe(false);
  expect(normalizeGeneratedBlocks([{ type: 'paragraph', text: 'x', variant: 'note' }])).toEqual([
    { type: 'paragraph', text: 'x', variant: 'note' },
  ]);
});
it('derives provider prompt enums from authoritative schemas including calculators, claims and brief block types', () => {
  const json = JSON.stringify(articleOutputContract);
  for (const value of [
    'tip',
    'warning',
    'info',
    'disclaimer',
    'CALCULATED_FACT',
    'SOURCE_REQUIRED_FACT',
    'EDITORIAL_ADVICE',
    'EXAMPLE',
    ...CALCULATORS.map((c) => c.id),
  ])
    expect(json).toContain(`"${value}"`);
  expect(json).not.toContain('"note"');
  expect(
    buildArticlePrompt(project, {
      topicTitle: 'T',
      categoryName: 'C',
      angle: 'A',
      outlineJson: '[]',
      keywordsJson: '[]',
      wordTarget: 900,
      calculatorsAvailable: [],
    }).prompt,
  ).toContain(json);
  expect(buildBriefPrompt(project, topic).prompt).toContain(JSON.stringify(briefOutputContract));
  expect(
    buildQaRepairPrompt(project, {
      articleTitle: 'T',
      issueId: 'x',
      issueMessage: 'x',
      sourceRequired: false,
      targetKind: 'block',
      targetJson: '{}',
      protectedNumbers: [],
      allowedOperations: ['replace_block'],
    }).prompt,
  ).toContain('"disclaimer"');
});
