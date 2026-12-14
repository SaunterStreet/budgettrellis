import { describe, expect, it, vi } from 'vitest';
import type { TextGenerationProvider } from '@budgettrellis/ai';
import { promisedSource } from './fixtures/reader-promise/helpers';
import {
  contentPackageSchema,
  compatibleRepresentations,
  packageContractIssues,
  packageNarrativeIssues,
} from './content-package';
import { buildPlanningCatalog } from './plan-catalog';
import {
  compilePlanSelection,
  readContentPlan,
  articlePlanIssues,
  writeArticleFromPlan,
} from './content-plan';
import { assessArticlePromise } from './reader-promise';
import type { Block } from './blocks';
function fixture(n = 7) {
  const f = promisedSource(
    { title: `A ${n}-Item Household Checklist`, primaryKeyword: 'household checklist' },
    Array.from(
      { length: n },
      (_, i) =>
        `Review household record ${String.fromCharCode(65 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26))} and mark whether it needs attention.`,
    ),
  );
  f.context.brief.contentPackage = {
    version: 'content-package@1',
    promiseId: f.promise.id,
    topicInputHash: f.promise.inputHash,
    readerIntent: 'Review the complete household records before assigning money.',
    centralUtilityName: 'The complete household checklist',
    articleSections: [
      {
        sectionIndex: 0,
        role: 'CENTRAL',
        explanationGoal:
          'Explain how to review these household records and act on missing information.',
      },
    ],
    creativeRepresentations: compatibleRepresentations(f.promise),
  };
  const c = buildPlanningCatalog(f.context, 5);
  f.plan = compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 5,
  });
  return f;
}
const meta = {
  provider: 'fixture',
  model: 'fixture',
  promptVersion: 'fixture',
  timestamp: '2026-10-02',
};
function narrative(f: ReturnType<typeof fixture>, blocks: Block[]) {
  return {
    title: f.context.topicTitle,
    slug: 'household-checklist',
    excerpt:
      'Review your household records and decide which information needs attention before assigning money.',
    seoTitle: 'Household Checklist',
    seoDescription:
      'Use the complete household checklist to review records and decide where information needs attention.',
    claims: [],
    blocks,
  };
}
const explanation: Block = {
  type: 'paragraph',
  text: 'Use this checklist with the records you already have. Mark anything you cannot verify and return to it before committing money, rather than guessing what it means.',
};
describe('source-owned article + utility package', () => {
  for (const n of [2, 3, 7, 12, 20, 30])
    it(`retains all ${n} canonical members through seal, writing and article verification`, async () => {
      const f = fixture(n),
        before = JSON.stringify(f.plan);
      const provider = {
        generateStructured: vi.fn(async () => ({
          data: narrative(f, [
            { type: 'heading', level: 2, text: f.context.brief.outline[0]!.heading },
            explanation,
          ]),
          meta,
        })),
      } as unknown as TextGenerationProvider;
      const written = await writeArticleFromPlan(provider, f.plan);
      expect(written.packageRetry.used).toBe(false);
      expect(readContentPlan(f.plan)).toEqual(f.plan);
      expect(JSON.stringify(f.plan)).toBe(before);
      expect(assessArticlePromise(f.plan, written.article.blocks).state).toBe('FULFILLED');
      expect(articlePlanIssues({ id: f.plan.owner.articleId, content: written.content })).toEqual(
        [],
      );
    });
  it('replaces a missing central placement once using the same sealed plan', async () => {
    const f = fixture(),
      before = JSON.stringify(f.plan),
      generateStructured = vi
        .fn()
        .mockResolvedValueOnce({ data: narrative(f, [explanation]), meta })
        .mockResolvedValueOnce({
          data: narrative(f, [
            { type: 'heading', level: 2, text: f.context.brief.outline[0]!.heading },
            explanation,
          ]),
          meta,
        });
    const written = await writeArticleFromPlan(
      { generateStructured } as unknown as TextGenerationProvider,
      f.plan,
    );
    expect(generateStructured).toHaveBeenCalledTimes(2);
    expect(written.packageRetry.used).toBe(true);
    expect(JSON.stringify(f.plan)).toBe(before);
    expect(generateStructured.mock.calls[1]![0].prompt).toContain('SAME sealed plan');
  });
  it('fails closed after its bounded placement retry', async () => {
    const f = fixture(),
      generateStructured = vi.fn(async () => ({ data: narrative(f, [explanation]), meta }));
    await expect(
      writeArticleFromPlan({ generateStructured } as unknown as TextGenerationProvider, f.plan),
    ).rejects.toMatchObject({ retryable: false });
    expect(generateStructured).toHaveBeenCalledTimes(2);
  });
  it('cannot introduce a competing unowned list', () => {
    const f = fixture();
    expect(
      packageNarrativeIssues(
        [
          { type: 'heading', level: 2, text: f.context.brief.outline[0]!.heading },
          explanation,
          { type: 'list', ordered: true, items: ['Use a different checklist instead.'] },
        ],
        f.plan,
      ).join(' '),
    ).toContain('unowned');
  });
  it('requires distinct exact section bindings and compatible complete representations', () => {
    const f = fixture(),
      p = f.context.brief.contentPackage!;
    expect(packageContractIssues(f.context.brief, f.promise)).toEqual([]);
    p.articleSections.push({ ...p.articleSections[0]! });
    expect(packageContractIssues(f.context.brief, f.promise).join(' ')).toContain('exactly one');
    p.articleSections.pop();
    p.creativeRepresentations = ['FILL_IN_FIELDS'];
    expect(() => buildPlanningCatalog(f.context, 5)).toThrow('representations');
  });
  it('rejects cross-promise and changed package seals', () => {
    const f = fixture();
    f.context.brief.contentPackage!.promiseId = 'f'.repeat(64);
    expect(() => buildPlanningCatalog(f.context, 5)).toThrow('original topic');
    const g = fixture();
    g.plan.briefSnapshot.contentPackage!.readerIntent += ' changed';
    expect(() => readContentPlan(g.plan)).toThrow();
  });
  it('does not fabricate fields or broaden its bounded schema', () => {
    expect(
      contentPackageSchema.safeParse({
        ...fixture().context.brief.contentPackage,
        manufacturedWorksheet: true,
      }).success,
    ).toBe(false);
  });
  it('preserves the historical source-placement behavior for an old sealed plan', async () => {
    const old = promisedSource(
      { title: 'A 3-Item Household Checklist', primaryKeyword: 'household checklist' },
      ['Review the bill record.', 'Mark missing information.', 'Check the account record.'],
    );
    const provider = {
      generateStructured: vi.fn(async () => ({ data: narrative(old, [explanation]), meta })),
    } as unknown as TextGenerationProvider;
    expect((await writeArticleFromPlan(provider, old.plan)).packageRetry.used).toBe(false);
  });
});

it('post-write edits cannot detach or hide an otherwise byte-exact central object', async () => {
  const f = fixture();
  const provider = {
    generateStructured: vi.fn(async () => ({
      data: narrative(f, [
        { type: 'heading', level: 2, text: f.context.brief.outline[0]!.heading },
        explanation,
        { type: 'heading', level: 2, text: 'Next action' },
        explanation,
      ]),
      meta,
    })),
  } as unknown as TextGenerationProvider;
  const written = await writeArticleFromPlan(provider, f.plan);
  const source = written.article.blocks.find((b) => b.sourceObjectId)!;
  const moved = [...written.article.blocks.filter((b) => !b.sourceObjectId), source];
  expect(
    articlePlanIssues({
      id: f.plan.owner.articleId,
      content: { ...written.content, blocks: moved },
    }).join(' '),
  ).toContain('outside its planned');
  const renamed = written.article.blocks.map((b) =>
    b.type === 'heading' && b.text === f.context.brief.outline[0]!.heading
      ? { ...b, text: 'A different useful object' }
      : b,
  );
  expect(
    articlePlanIssues({
      id: f.plan.owner.articleId,
      content: { ...written.content, blocks: renamed },
    }).join(' '),
  ).toContain('exactly once');
});

it('a duplicate central heading cannot be disguised by exact source completeness', () => {
  const f = fixture();
  const head: Block = { type: 'heading', level: 2, text: f.context.brief.outline[0]!.heading };
  expect(
    packageNarrativeIssues([head, explanation, head, explanation], f.plan).join(' '),
  ).toContain('exactly once');
});

it('secondary representation preferences cannot change a source-owned central utility', async () => {
  const { certifyPackageRepresentations } = await import('./content-package');
  const f = fixture();
  const source = JSON.stringify(f.context.brief.outline);
  f.context.brief.contentPackage!.creativeRepresentations = [
    'COMPLETE_LIST',
    'CHECKED_CALCULATION',
  ];
  const certification = certifyPackageRepresentations(f.context.brief, f.promise);
  expect(certification?.suggested).toEqual(['COMPLETE_LIST', 'CHECKED_CALCULATION']);
  expect(certification?.certified).toEqual(['COMPLETE_LIST']);
  expect(JSON.stringify(f.context.brief.outline)).toBe(source);
  expect(packageContractIssues(f.context.brief, f.promise)).toEqual([]);
});

it('a different headline cardinality cannot hide a complete but mismatched source utility', async () => {
  const f = fixture();
  const head: Block = { type: 'heading', level: 2, text: f.context.brief.outline[0]!.heading };
  const output = narrative(f, [head, explanation]);
  output.title = 'A 3-Item Household Checklist';
  const generateStructured = vi.fn(async () => ({ data: output, meta }));
  await expect(
    writeArticleFromPlan({ generateStructured } as unknown as TextGenerationProvider, f.plan),
  ).rejects.toMatchObject({ retryable: false });
  expect(generateStructured).toHaveBeenCalledTimes(2);
});

function explicitFixture() {
  const f = fixture(7);
  const items = [...f.context.brief.outline[0]!.points];
  f.context.brief.outline[0]!.points = [
    'Explain how to use the checklist without repeating its members.',
  ];
  f.context.brief.contentPackage!.centralSource = {
    sectionIndex: 0,
    block: { type: 'list', ordered: true, items },
  };
  const c = buildPlanningCatalog(f.context, 6);
  f.plan = compilePlanSelection({ objectIds: c.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 6,
  });
  return f;
}
it('v6 reconstructs exact canonical members independently of outline instructions', async () => {
  const f = explicitFixture();
  expect(f.plan.objects).toHaveLength(1);
  expect(f.plan.objects[0]!.block).toEqual(f.context.brief.contentPackage!.centralSource!.block);
  expect(JSON.stringify(f.plan.objects)).not.toContain('Explain how to use');
  expect(readContentPlan(f.plan)).toEqual(f.plan);
  const generateStructured = vi.fn(async () => ({
    data: narrative(f, [
      { type: 'heading', level: 2, text: f.context.brief.outline[0]!.heading },
      explanation,
    ]),
    meta,
  }));
  const written = await writeArticleFromPlan(
    { generateStructured } as unknown as TextGenerationProvider,
    f.plan,
  );
  expect(assessArticlePromise(f.plan, written.article.blocks).state).toBe('FULFILLED');
  expect(articlePlanIssues({ id: f.plan.owner.articleId, content: written.content })).toEqual([]);
});
it('v6 rejects changed, foreign and stale sealed canonical source', () => {
  for (const change of ['member', 'binding', 'owner'] as const) {
    const f = explicitFixture();
    if (change === 'member')
      (f.plan.briefSnapshot.contentPackage!.centralSource!.block as { items: string[] }).items[0] =
        'Review a different record.';
    if (change === 'binding') f.plan.briefSnapshot.contentPackage!.centralSource!.sectionIndex = 9;
    if (change === 'owner') f.plan.owner.articleId = 'another-article';
    expect(() => readContentPlan(f.plan)).toThrow();
  }
  const f = explicitFixture();
  const wrong = { ...f.context, brief: structuredClone(f.context.brief) };
  (wrong.brief.contentPackage!.centralSource!.block as { items: string[] }).items.pop();
  const changed = buildPlanningCatalog(wrong, 6);
  expect(changed.entries).toHaveLength(0);
  expect(readContentPlan(f.plan)).toEqual(f.plan);
});
it('v6 does not certify an unsupported quantitative claim or incomplete counted source', () => {
  const f = explicitFixture();
  const b = f.context.brief.contentPackage!.centralSource!.block as { items: string[] };
  b.items[0] = 'Save $500 each month for guaranteed returns.';
  expect(() => buildPlanningCatalog(f.context, 6)).toThrow('unsupported quantitative');
  b.items.pop();
  b.items[0] = 'Review the record.';
  expect(buildPlanningCatalog(f.context, 6).entries).toHaveLength(0);
});

it('canonical member duplication cannot bypass ownership by masquerading as paragraphs', async () => {
  const f = explicitFixture();
  const head: Block = { type: 'heading', level: 2, text: f.context.brief.outline[0]!.heading };
  const copied: Block = {
    type: 'paragraph',
    text: (f.plan.objects[0]!.block as { items: string[] }).items
      .map((m, i) => `${i + 1}. ${m}`)
      .join('\n'),
  };
  expect(packageNarrativeIssues([head, explanation, copied], f.plan).join(' ')).toContain(
    'repeats the canonical member set',
  );
  const generateStructured = vi
    .fn()
    .mockResolvedValueOnce({ data: narrative(f, [head, explanation, copied]), meta })
    .mockResolvedValueOnce({ data: narrative(f, [head, explanation]), meta });
  const written = await writeArticleFromPlan(
    { generateStructured } as unknown as TextGenerationProvider,
    f.plan,
  );
  expect(written.packageRetry.used).toBe(true);
  expect(generateStructured).toHaveBeenCalledTimes(2);
  expect(assessArticlePromise(f.plan, written.article.blocks).state).toBe('FULFILLED');
});

it('v7 keeps writer instructions out of canonical objects and seals only explicit reader sources', () => {
  const f = explicitFixture();
  f.context.brief.outline.push({
    heading: 'Apply the checklist',
    blockTypes: ['paragraph'],
    points: ['Open with a clear introduction.', 'Keep the section short.'],
  });
  f.context.brief.contentPackage!.articleSections.push({
    sectionIndex: 1,
    role: 'SECONDARY',
    explanationGoal: 'Explain how to apply the checklist without adding another utility.',
  });
  const c6 = buildPlanningCatalog(f.context, 6);
  expect(c6.entries.length).toBeGreaterThan(1);
  const c7 = buildPlanningCatalog(f.context, 7);
  expect(c7.entries).toHaveLength(1);
  f.context.brief.contentPackage!.secondarySources = [
    {
      sectionIndex: 1,
      block: {
        type: 'list',
        ordered: true,
        items: ['Keep missing records in one place.', 'Review the flagged household records.'],
      },
    },
  ];
  const explicit = buildPlanningCatalog(f.context, 7);
  expect(explicit.entries).toHaveLength(2);
  const plan = compilePlanSelection({ objectIds: explicit.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
  expect(readContentPlan(plan)).toEqual(plan);
  expect(JSON.stringify(plan.objects)).not.toContain('Open with a clear introduction');
  f.context.brief.contentPackage!.secondarySources![0]!.sectionIndex = 0;
  expect(() => buildPlanningCatalog(f.context, 7)).toThrow('secondary article');
});

it('blocks the exact first live holdout money-ownership incident without changing its sealed source', async () => {
  const { default: incident } =
    await import('./fixtures/authoring-package/live-holdout-unowned-money.json');
  const plan = readContentPlan(incident.plan),
    before = JSON.stringify(plan);
  expect(
    incident.article.blocks.some((b) => 'text' in b && b.text?.includes('forty-five dollars')),
  ).toBe(true);
  expect(
    articlePlanIssues({
      id: plan.owner.articleId,
      content: { blocks: incident.article.blocks, contentPlan: plan },
    }).join(' '),
  ).toContain('spelled-out currency');
  expect(JSON.stringify(readContentPlan(plan))).toBe(before);
});
it('uses the same bounded writer retry for unowned word amounts and retains legacy advisory classification', async () => {
  const { scanPropositions } = await import('./proposition-scanner');
  const f = fixture(),
    before = JSON.stringify(f.plan);
  const head: Block = { type: 'heading', level: 2, text: f.context.brief.outline[0]!.heading };
  const amount: Block = {
    type: 'paragraph',
    text: 'Imagine a reader who spends forty-five dollars a month on a hobby subscription and thirty dollars on supplies.',
  };
  expect(scanPropositions(amount.text).every((p) => p.confidence === 'soft')).toBe(true);
  const generateStructured = vi
    .fn()
    .mockResolvedValueOnce({ data: narrative(f, [head, explanation, amount]), meta })
    .mockResolvedValueOnce({ data: narrative(f, [head, explanation]), meta });
  const written = await writeArticleFromPlan(
    { generateStructured } as unknown as TextGenerationProvider,
    f.plan,
  );
  expect(written.packageRetry.used).toBe(true);
  expect(generateStructured).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(f.plan)).toBe(before);
  expect(articlePlanIssues({ id: f.plan.owner.articleId, content: written.content })).toEqual([]);
});

it('does not mistake an advisory arithmetic relation for a spelled currency amount', () => {
  const f = fixture();
  const head: Block = { type: 'heading', level: 2, text: f.context.brief.outline[0]!.heading };
  expect(
    packageNarrativeIssues(
      [
        head,
        explanation,
        {
          type: 'paragraph',
          text: 'Divide that yearly estimate by the number of months until the expense.',
        },
      ],
      f.plan,
    ),
  ).toEqual([]);
});

it('refuses incomplete canonical utility names before they can become new package headlines', () => {
  for (const name of ['?????', 'Decide whether to', 'A list of']) {
    const f = fixture();
    f.context.brief.contentPackage!.centralUtilityName = name;
    expect(packageContractIssues(f.context.brief, f.promise).join(' ')).toContain(
      'complete reader-facing phrase',
    );
  }
});

it('refuses monetary assumptions spelled in canonical package source before sealing', () => {
  const f = explicitFixture();
  (f.context.brief.contentPackage!.centralSource!.block as { items: string[] }).items[0] =
    'Set aside forty-five dollars for household supplies.';
  expect(() => buildPlanningCatalog(f.context, 7)).toThrow('spelled-out monetary assumptions');
});

it('blocks the exact live holdout half-price rule introduced outside the sealed decision source', async () => {
  const { default: incident } =
    await import('./fixtures/authoring-package/live-holdout-unowned-threshold.json');
  const plan = readContentPlan(incident.plan),
    before = JSON.stringify(plan);
  expect(
    articlePlanIssues({
      id: plan.owner.articleId,
      content: { blocks: incident.article.blocks, contentPlan: plan },
    }).join(' '),
  ).toContain('financial fraction');
  expect(JSON.stringify(readContentPlan(plan))).toBe(before);
});

it.each([
  'half the price',
  'half your income',
  'twice the replacement cost',
  'one-third of your savings',
  'a quarter of the total budget',
])('requires owned numeric notation for financial fractions: %s', (quantity) => {
  const f = fixture();
  expect(
    packageNarrativeIssues(
      [{ type: 'paragraph', text: `If the payment exceeds ${quantity}, change the decision.` }],
      f.plan,
    ).join(' '),
  ).toContain('financial fraction');
});

it('keeps structural fractions and ordinary checking free, and refuses source thresholds before sealing', () => {
  const f = fixture();
  const head: Block = { type: 'heading', level: 2, text: f.context.brief.outline[0]!.heading };
  expect(
    packageNarrativeIssues(
      [
        head,
        explanation,
        {
          type: 'paragraph',
          text: 'Use half a page for notes and double-check the replacement price.',
        },
      ],
      f.plan,
    ),
  ).toEqual([]);
  const explicit = explicitFixture();
  (explicit.context.brief.contentPackage!.centralSource!.block as { items: string[] }).items[0] =
    'Replace when repair exceeds half the replacement price.';
  expect(() => buildPlanningCatalog(explicit.context, 7)).toThrow(
    'spelled-out monetary assumptions',
  );
});

it('reports an invalid writer block as schema failure after the bounded replacement', async () => {
  const f = fixture();
  const bad = narrative(f, [
    { type: 'table', columns: ['Field', 'Entry'], rows: [['Something', '']] },
  ]);
  const generateStructured = vi.fn(async () => ({ data: bad, meta }));
  try {
    await writeArticleFromPlan({ generateStructured } as unknown as TextGenerationProvider, f.plan);
    throw Error('Expected schema rejection');
  } catch (error) {
    const { GenerationContractError } = await import('./validation-error');
    expect(error).toBeInstanceOf(GenerationContractError);
    expect(
      (error as InstanceType<typeof GenerationContractError>).issues.some(
        (i) => i.code !== 'custom',
      ),
    ).toBe(true);
  }
  expect(generateStructured).toHaveBeenCalledTimes(2);
});
