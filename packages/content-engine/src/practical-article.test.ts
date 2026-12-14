import { describe, expect, it } from 'vitest';
import {
  ProviderAccountingError,
  ProviderResponseError,
  StructuredOutputError,
  type TextGenerationProvider,
  type TextGenerationRequest,
} from '@budgettrellis/ai';
import { designCases } from './fixtures/designed-package';
import { buildPlanningCatalog } from './plan-catalog';
import {
  articlePlanIssues,
  compilePlanSelection,
  readContentPlan,
  writeArticleFromPlan,
  type ContentPlan,
} from './content-plan';
import { planHash } from './plan-contract';
import { allowedQuantitativeFacts } from './plan-quantities';
import {
  generatePracticalArticle,
  readPracticalCheckpoint,
  PRACTICAL_DRAFT_PROMPT,
  PRACTICAL_REVIEW_PROMPT,
  type PracticalArticleCheckpoint,
} from './practical-article';

function fresh(make = designCases.reference) {
  const f = make(),
    context = structuredClone(f.context);
  context.brief.contentPackage!.articleWriting = 'WHOLE_ARTICLE';
  const catalog = buildPlanningCatalog(context, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
}
function draft(
  plan: ContentPlan,
  ending = 'Leave uncertain information open and check your records before deciding what to do.',
) {
  return {
    excerpt: 'Use this household reference to review the information in your own records.',
    blocks: [
      {
        type: 'paragraph',
        text: 'When a household detail is unclear, begin with the records you already have available.',
      },
      { type: 'heading', level: 2, text: plan.briefSnapshot.outline[0]!.heading },
      { type: 'paragraph', text: ending },
    ],
  };
}
const pass = { passed: true, feedback: [] };

it('negated numeric zero and nonfinancial percentages pass without spending the rewrite; a positive neighbor still blocks', async () => {
  const plan = fresh();
  const good = draft(
    plan,
    'An unknown cost is not $0. Phone battery is 3%; download progress is 20%. Check the missing evidence.',
  );
  const { api, requests } = fixture((r) =>
    r.promptVersion === PRACTICAL_DRAFT_PROMPT ? good : pass,
  );
  await expect(generatePracticalArticle(api, plan)).resolves.toBeDefined();
  expect(requests).toHaveLength(2);
  const bad = draft(plan, 'An unknown cost is not $0, but record the unknown cost as $0.');
  const provider = fixture((r) => (r.promptVersion === PRACTICAL_DRAFT_PROMPT ? bad : pass));
  await expect(generatePracticalArticle(provider.api, plan)).rejects.toThrow('rewrite exhausted');
});
const fail = {
  passed: false,
  feedback: [
    'Develop the practical application so the reader can use the reference with a concrete household record.',
  ],
};
function fixture(
  answer: (request: TextGenerationRequest, index: number) => unknown | Promise<unknown>,
) {
  const requests: TextGenerationRequest[] = [];
  const api = {
    name: 'offline-fixture',
    configured: true,
    generateText: async () => {
      throw Error('Unexpected prose micro-slot call.');
    },
    generateStructured: async (request: TextGenerationRequest) => {
      requests.push(request);
      return { data: await answer(request, requests.length), meta: meta(request.promptVersion) };
    },
  } as TextGenerationProvider;
  return { api, requests };
}
function meta(promptVersion: string) {
  return {
    provider: 'offline-fixture',
    model: 'fixture',
    promptVersion,
    timestamp: '2026-10-08T00:00:00.000Z',
    inputTokens: 100,
    outputTokens: 200,
    estimatedCostUsd: 0.001,
  };
}
async function accepted(plan = fresh()) {
  const { api, requests } = fixture((r) =>
    r.promptVersion === PRACTICAL_DRAFT_PROMPT ? draft(plan) : pass,
  );
  return { plan, requests, result: await generatePracticalArticle(api, plan) };
}

describe('whole-article authoring safety and bounded lifecycle', () => {
  it('asks for one flexible narrative while code owns canonical captions, quantities and branches', async () => {
    const { plan, requests } = await accepted();
    const request = requests[0]!;
    const input = JSON.parse(request.prompt);
    expect(input.canonicalObjects.map((o: { block: unknown }) => o.block)).toEqual(
      plan.objects.map((o) => o.block),
    );
    expect(input.ownership.immutable).toContain('captions');
    expect(input.ownership.flexible).toContain('ordinary explanation');
    const schema = request.schemaHint as {
      properties: { claims?: unknown; blocks: { items: unknown } };
    };
    expect(schema.properties.claims).toBeUndefined();
    const items = JSON.stringify(schema.properties.blocks.items);
    for (const kind of ['list', 'table', 'calculator', 'example'])
      expect(items).not.toContain(`"const":"${kind}"`);
    expect(input.financialRecordRules).toContain('INCLUDED');
    expect(JSON.parse(requests[1]!.prompt).financialRecordRules).toBe(input.financialRecordRules);
  });
  it.each(Object.keys(designCases) as (keyof typeof designCases)[])(
    'inserts %s canonical objects exactly once with their unchanged seal, without sentence proofs',
    async (kind) => {
      const plan = fresh(designCases[kind]),
        before = JSON.stringify(plan);
      const { api, requests } = fixture((r) =>
        r.promptVersion === PRACTICAL_DRAFT_PROMPT ? draft(plan) : pass,
      );
      const result = await writeArticleFromPlan(api, plan);
      expect(requests.map((r) => r.promptVersion)).toEqual([
        PRACTICAL_DRAFT_PROMPT,
        PRACTICAL_REVIEW_PROMPT,
      ]);
      expect(result.content.contentPlan).toEqual(plan);
      for (const object of plan.objects)
        expect(result.article.blocks.filter((b) => b.sourceObjectId === object.id)).toEqual([
          { ...object.block, sourceObjectId: object.id },
        ]);
      expect(
        articlePlanIssues({
          id: plan.owner.articleId,
          title: result.article.title,
          content: result.content,
        }),
      ).toEqual([]);
      expect(JSON.stringify(plan)).toBe(before);
      expect(result.narrativeCheckpoint).toBeUndefined();
      expect(
        JSON.parse(requests[0]!.prompt).canonicalObjects.map((o: { block: unknown }) => o.block),
      ).toEqual(plan.objects.map((o) => o.block));
    },
  );

  it('one failed whole-article review allows exactly one complete rewrite and one fresh review, even for identical prose', async () => {
    const plan = fresh(),
      { api, requests } = fixture((r, index) =>
        r.promptVersion === PRACTICAL_DRAFT_PROMPT ? draft(plan) : index === 2 ? fail : pass,
      );
    const result = await generatePracticalArticle(api, plan);
    expect(requests.map((r) => r.promptVersion)).toEqual([
      PRACTICAL_DRAFT_PROMPT,
      PRACTICAL_REVIEW_PROMPT,
      PRACTICAL_DRAFT_PROMPT,
      PRACTICAL_REVIEW_PROMPT,
    ]);
    expect(JSON.parse(requests[2]!.prompt).wholeArticleRewriteFeedback).toEqual(fail.feedback);
    expect(result.packageRetry).toEqual({ used: true, reasons: fail.feedback });
    expect(result.practicalCheckpoint.calls).toHaveLength(4);
    expect(new Set(result.practicalCheckpoint.calls.map((c) => c.id)).size).toBe(4);
  });

  it('two rejected full articles fail honestly after four calls without another repair or changed plan', async () => {
    const plan = fresh(),
      { api, requests } = fixture((r) =>
        r.promptVersion === PRACTICAL_DRAFT_PROMPT ? draft(plan) : fail,
      );
    await expect(generatePracticalArticle(api, plan)).rejects.toThrow('rewrite exhausted');
    expect(requests).toHaveLength(4);
  });

  it.each([
    'numeric prose',
    'numeric excerpt',
    'spelled currency',
    'spelled FAQ question',
    'utility duplication',
    'source ID injection',
    'structured source injection',
  ])('hard gate refuses %s despite a passing editorial verdict', async (mutation) => {
    const plan = fresh(designCases.checklist);
    const raw = draft(plan);
    if (mutation === 'numeric prose') raw.blocks[2]!.text = 'Move $50 to your household account.';
    if (mutation === 'numeric excerpt')
      raw.excerpt = 'Move $50 to your household account before reviewing records.';
    if (mutation === 'spelled currency')
      raw.blocks[2]!.text = 'Move fifty dollars to your household account.';
    if (mutation === 'spelled FAQ question')
      (raw.blocks as unknown[]).push({
        type: 'faq',
        items: [
          { q: 'Should I move fifty dollars?', a: 'Check your own records before deciding.' },
        ],
      });
    if (mutation === 'utility duplication')
      raw.blocks[2]!.text = plan.objects
        .map((o) => (o.block.type === 'list' ? o.block.items.join(' ') : ''))
        .join(' ');
    if (mutation === 'source ID injection')
      Object.assign(raw.blocks[2]!, { sourceObjectId: plan.objects[0]!.id });
    if (mutation === 'structured source injection')
      (raw.blocks as unknown[]).push({
        type: 'list',
        ordered: false,
        items: ['An unplanned new instruction.'],
      });
    const { api, requests } = fixture((r) =>
      r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass,
    );
    await expect(generatePracticalArticle(api, plan)).rejects.toThrow('rewrite exhausted');
    expect(requests.filter((r) => r.promptVersion === PRACTICAL_DRAFT_PROMPT)).toHaveLength(2);
    expect(requests.length).toBeLessThanOrEqual(4);
    if (requests.some((r) => r.promptVersion === PRACTICAL_REVIEW_PROMPT))
      expect(
        JSON.parse(requests.find((r) => r.promptVersion === PRACTICAL_REVIEW_PROMPT)!.prompt)
          .hardCorrectnessFailures.length,
      ).toBeGreaterThan(0);
  });

  it('changed calculation results remain hard failures', async () => {
    const plan = fresh(designCases.calculation),
      { api } = fixture((r) =>
        r.promptVersion === PRACTICAL_DRAFT_PROMPT
          ? draft(plan, 'The monthly amount is $90 per month.')
          : pass,
      );
    await expect(generatePracticalArticle(api, plan)).rejects.toThrow('rewrite exhausted');
  });

  it('a canonical decision echo cannot change any condition or outcome', async () => {
    const plan = fresh(designCases.decision),
      raw = draft(plan),
      source = structuredClone(plan.objects[0]!.block);
    if (source.type !== 'table') throw Error('Fixture decision must be a table.');
    source.rows[0]![1] = 'Sell';
    (raw.blocks as unknown[]).push(source);
    const { api } = fixture((r) => (r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass));
    await expect(generatePracticalArticle(api, plan)).rejects.toThrow('rewrite exhausted');
  });

  it.each(Object.keys(designCases) as (keyof typeof designCases)[])(
    'verifies one exact %s echo without consuming the bounded rewrite',
    async (kind) => {
      const plan = fresh(designCases[kind]),
        raw = draft(plan),
        before = JSON.stringify(plan);
      (raw.blocks as unknown[]).push(...plan.objects.map((o) => structuredClone(o.block)));
      const { api, requests } = fixture((r) =>
        r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass,
      );
      const result = await generatePracticalArticle(api, plan);
      expect(requests).toHaveLength(2);
      expect(result.packageRetry.used).toBe(false);
      for (const object of plan.objects)
        expect(result.article.blocks.filter((b) => b.sourceObjectId === object.id)).toEqual([
          { ...object.block, sourceObjectId: object.id },
        ]);
      expect(JSON.stringify(plan)).toBe(before);
      expect(readPracticalCheckpoint(result.practicalCheckpoint, plan)).toEqual(
        result.practicalCheckpoint,
      );
    },
  );

  it('multiple exact echoes remain a hard duplicate, and forged provenance IDs are not normalized away', async () => {
    const plan = fresh(designCases.worksheet);
    for (const copies of [
      [plan.objects[0]!.block, plan.objects[0]!.block],
      [{ ...plan.objects[0]!.block, sourceObjectId: plan.objects[0]!.id }],
    ]) {
      const raw = draft(plan);
      (raw.blocks as unknown[]).push(...copies);
      const { api } = fixture((r) => (r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass));
      await expect(generatePracticalArticle(api, plan)).rejects.toThrow('rewrite exhausted');
    }
  });

  it('nested forged provenance cannot be stripped to turn an altered calculation echo into an exact copy', async () => {
    const plan = fresh(designCases.calculation),
      raw = draft(plan),
      source = structuredClone(plan.objects[0]!.block);
    if (source.type !== 'example') throw Error('Fixture has a checked example.');
    Object.assign(source.check!, { sourceObjectId: 'f'.repeat(64) });
    (raw.blocks as unknown[]).push(source);
    const { api } = fixture((r) => (r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass));
    await expect(generatePracticalArticle(api, plan)).rejects.toThrow('rewrite exhausted');
  });

  it('ordinary source-name explanations and familiar article metadata do not require formal sentence proofs', async () => {
    const plan = fresh(designCases.decision),
      raw = {
        ...draft(
          plan,
          'If you choose Keep, consider where you would store the item before moving it.',
        ),
        title: plan.topicTitle,
        slug: 'a-reader-friendly-slug',
        seoTitle: plan.topicTitle,
        seoDescription: 'A practical guide for a household choice.',
        claims: plan.claims,
      };
    const { api } = fixture((r) => (r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass));
    const result = await generatePracticalArticle(api, plan);
    expect(result.article.title).toBe(plan.topicTitle);
    expect(result.article.seoDescription).toBe(raw.excerpt);
  });

  it('supplied metadata cannot change the sealed title or introduce claim assertions', async () => {
    const plan = fresh();
    for (const extra of [
      { title: 'A different promise entirely' },
      { claims: [{ claimType: 'SOURCE_REQUIRED_FACT', claim: 'Guaranteed money.' }] },
    ]) {
      const raw = { ...draft(plan), ...extra },
        { api } = fixture((r) => (r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass));
      await expect(generatePracticalArticle(api, plan)).rejects.toThrow('rewrite exhausted');
    }
  });

  it('ordinary editorial metadata reaches review once without changing or extending the sealed claims', async () => {
    const plan = fresh(),
      before = planHash(plan),
      advice = {
        claimType: 'EDITORIAL_ADVICE',
        claim: 'Check your own records before deciding how to use the reference.',
      },
      raw = { ...draft(plan), claims: [advice] },
      { api, requests } = fixture((r) => (r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass));
    const result = await generatePracticalArticle(api, plan);
    expect(requests.map((r) => r.promptVersion)).toEqual([
      PRACTICAL_DRAFT_PROMPT,
      PRACTICAL_REVIEW_PROMPT,
    ]);
    expect(result.packageRetry.used).toBe(false);
    expect(result.article.claims).toEqual(plan.claims);
    expect(JSON.parse(requests[1]!.prompt).article.claims).toEqual(plan.claims);
    expect(result.practicalCheckpoint.calls[0]!.data).toEqual(raw);
    expect(planHash(plan)).toBe(before);
    expect(readPracticalCheckpoint(result.practicalCheckpoint, plan)).toEqual(
      result.practicalCheckpoint,
    );
    const reuse = fixture(() => {
      throw Error('Completed advice receipt must not spend again.');
    });
    expect(
      (await generatePracticalArticle(reuse.api, plan, { checkpoint: result.practicalCheckpoint }))
        .article,
    ).toEqual(result.article);
    expect(reuse.requests).toHaveLength(0);
  });

  it('writer advice can accompany exact verified facts but cannot become quantitative ownership', async () => {
    const plan = fresh(designCases.calculation),
      advice = {
        claimType: 'EDITORIAL_ADVICE',
        claim: 'Use your own records when applying this worked example.',
      },
      raw = { ...draft(plan), claims: [...plan.claims, advice] },
      { api } = fixture((r) => (r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass));
    const result = await generatePracticalArticle(api, plan);
    expect(result.article.claims).toEqual(plan.claims);
    expect(result.article.claims).not.toContainEqual(advice);
    const falseOwnership = {
      ...draft(plan, 'Move $73 to your account each month.'),
      claims: [{ claimType: 'EDITORIAL_ADVICE', claim: 'Move $73 to your account each month.' }],
    };
    const unsafe = fixture((r) =>
      r.promptVersion === PRACTICAL_DRAFT_PROMPT ? falseOwnership : pass,
    );
    await expect(generatePracticalArticle(unsafe.api, plan)).rejects.toThrow('rewrite exhausted');
    expect(planHash(readContentPlan(plan))).toBe(planHash(plan));
  });

  it.each(['SOURCE_REQUIRED_FACT', 'CALCULATED_FACT', 'EXAMPLE'])(
    'an unowned %s claim is still blocked even alongside ordinary advice',
    async (claimType) => {
      const plan = fresh(),
        raw = {
          ...draft(plan),
          claims: [
            {
              claimType: 'EDITORIAL_ADVICE',
              claim: 'Read the reference before choosing what to do.',
            },
            { claimType, claim: 'A new financial assertion outside the sealed ledger.' },
          ],
        };
      const { api } = fixture((r) => (r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass));
      await expect(generatePracticalArticle(api, plan)).rejects.toThrow('rewrite exhausted');
    },
  );

  it('advice metadata cannot hide forged provenance or excuse changed members, counts or outcomes', async () => {
    for (const make of [designCases.checklist, designCases.decision]) {
      const plan = fresh(make),
        source = structuredClone(plan.objects[0]!.block);
      if (source.type === 'list') source.items.pop();
      if (source.type === 'table') source.rows[0]![1] = 'An invented outcome';
      const raw = {
        ...draft(plan),
        claims: [{ claimType: 'EDITORIAL_ADVICE', claim: 'Use this clearer presentation.' }],
        blocks: [...draft(plan).blocks, source],
      };
      const { api } = fixture((r) => (r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass));
      await expect(generatePracticalArticle(api, plan)).rejects.toThrow('rewrite exhausted');
    }
    const plan = fresh(),
      raw = {
        ...draft(plan),
        claims: [
          {
            claimType: 'EDITORIAL_ADVICE',
            claim: 'Use the reference.',
            sourceObjectId: plan.objects[0]!.id,
          },
        ],
      };
    const { api } = fixture((r) => (r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass));
    await expect(generatePracticalArticle(api, plan)).rejects.toThrow('rewrite exhausted');
  });

  it('advice cannot excuse an altered checked calculation or a changed member at the same count', async () => {
    for (const make of [designCases.calculation, designCases.checklist]) {
      const plan = fresh(make),
        source = structuredClone(plan.objects[0]!.block);
      if (source.type === 'list') source.items[0] = 'An invented replacement at the original count';
      if (source.type === 'example' && source.check) {
        const key = Object.keys(source.check.expect)[0]!;
        source.check.expect[key] = source.check.expect[key]! + 1;
      }
      const raw = {
        ...draft(plan),
        claims: [
          {
            claimType: 'EDITORIAL_ADVICE',
            claim: 'Use these clearer figures and member descriptions.',
          },
        ],
        blocks: [...draft(plan).blocks, source],
      };
      const { api } = fixture((r) => (r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass));
      await expect(generatePracticalArticle(api, plan)).rejects.toThrow('rewrite exhausted');
    }
  });

  it.each([false, true])(
    'code inserts the primary object with its exact heading when the writer supplies a renamed heading (echo=%s)',
    async (echo) => {
      const plan = fresh(),
        raw = draft(plan),
        before = planHash(plan);
      raw.blocks[1]!.text = 'Read your household information';
      if (echo) (raw.blocks as unknown[]).push(plan.objects[0]!.block);
      const { api, requests } = fixture((r) =>
        r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass,
      );
      const result = await generatePracticalArticle(api, plan);
      expect(requests).toHaveLength(2);
      expect(result.packageRetry.used).toBe(false);
      expect(JSON.parse(requests[1]!.prompt).article.blocks).toEqual(result.article.blocks);
      expect(result.article.blocks.filter((b) => b.sourceObjectId === plan.objects[0]!.id)).toEqual(
        [{ ...plan.objects[0]!.block, sourceObjectId: plan.objects[0]!.id }],
      );
      expect(articlePlanIssues({ id: plan.owner.articleId, content: result.content })).toEqual([]);
      expect(planHash(plan)).toBe(before);
    },
  );

  it('code adds the primary source early when headings and canonical echoes are both omitted', async () => {
    const plan = fresh(),
      raw = { ...draft(plan), blocks: draft(plan).blocks.filter((b) => b.type !== 'heading') },
      { api } = fixture((r) => (r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass));
    const result = await generatePracticalArticle(api, plan);
    const sourceIndex = result.article.blocks.findIndex(
      (b) => b.sourceObjectId === plan.objects[0]!.id,
    );
    expect(sourceIndex).toBeLessThanOrEqual(3);
    expect(
      result.article.blocks
        .slice(0, sourceIndex)
        .some((b) => b.type === 'heading' && b.text === plan.briefSnapshot.outline[0]!.heading),
    ).toBe(true);
    expect(articlePlanIssues({ id: plan.owner.articleId, content: result.content })).toEqual([]);
  });

  it.each([false, true])(
    'renamed secondary headings do not lose an immutable supporting object (echo=%s)',
    async (echo) => {
      const make = () => {
        const f = designCases.categories();
        f.context.brief.outline.push({
          heading: 'Your household planning card',
          points: [],
          blockTypes: [],
        });
        f.context.brief.contentPackage!.articleSections.push({
          sectionIndex: 1,
          role: 'SECONDARY',
          explanationGoal: 'Record your own information for one planned cost.',
        });
        f.context.brief.contentPackage!.secondarySources = [
          {
            sectionIndex: 1,
            block: {
              type: 'table',
              columns: ['Field', 'Your entry'],
              rows: [
                ['Cost to check', ''],
                ['Open question', ''],
              ],
            },
          },
        ];
        return f;
      };
      const plan = fresh(make),
        raw = draft(plan),
        before = planHash(plan);
      (raw.blocks as unknown[]).push(
        { type: 'heading', level: 2, text: 'Keep your supporting information together' },
        {
          type: 'paragraph',
          text: 'Keep an open question with the cost you are planning so you can confirm it later.',
        },
        ...(echo ? [plan.objects[1]!.block] : []),
      );
      const { api, requests } = fixture((r) =>
        r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass,
      );
      const result = await generatePracticalArticle(api, plan);
      expect(requests).toHaveLength(2);
      expect(JSON.parse(requests[1]!.prompt).article.blocks).toEqual(result.article.blocks);
      for (const object of plan.objects)
        expect(result.article.blocks.filter((b) => b.sourceObjectId === object.id)).toEqual([
          { ...object.block, sourceObjectId: object.id },
        ]);
      expect(
        result.article.blocks.filter(
          (b) => b.type === 'paragraph' && b.text.startsWith('Keep an open question'),
        ),
      ).toHaveLength(1);
      expect(articlePlanIssues({ id: plan.owner.articleId, content: result.content })).toEqual([]);
      expect(planHash(plan)).toBe(before);
    },
  );

  it('the independent whole-article review has bounded reasoning and actual total/component scope checks, without formal prose gates', async () => {
    const plan = fresh(),
      { api, requests } = fixture((r) =>
        r.promptVersion === PRACTICAL_DRAFT_PROMPT ? draft(plan) : pass,
      );
    await generatePracticalArticle(api, plan);
    const request = requests.find((r) => r.promptVersion === PRACTICAL_REVIEW_PROMPT)!;
    expect(request.thinkingBudget).toBeGreaterThan(0);
    expect(request.maxOutputTokens).toBeLessThanOrEqual(4500);
    expect(request.system).toContain('a combined total counted again as a component');
    expect(request.system).toContain('a whole budget');
    expect(JSON.parse(request.prompt).article.title).toBe(plan.topicTitle);
  });

  it('one coherent draft includes every sealed primary and secondary object in its planned section', async () => {
    const make = () => {
      const f = designCases.categories();
      f.context.brief.outline.push({
        heading: 'Use your separate household planning card',
        points: ['Record your own cost information before choosing what to do.'],
        blockTypes: [],
      });
      f.context.brief.contentPackage!.articleSections.push({
        sectionIndex: 1,
        role: 'SECONDARY',
        explanationGoal: 'Use the blank personal card to record information for a chosen cost.',
      });
      f.context.brief.contentPackage!.secondarySources = [
        {
          sectionIndex: 1,
          block: {
            type: 'table',
            columns: ['Field', 'Your entry'],
            rows: [
              ['Cost name', ''],
              ['Information to confirm', ''],
            ],
          },
        },
      ];
      return f;
    };
    const plan = fresh(make),
      raw = draft(plan),
      before = JSON.stringify(plan);
    (raw.blocks as unknown[]).push(
      { type: 'heading', level: 2, text: plan.briefSnapshot.outline[1]!.heading },
      {
        type: 'paragraph',
        text: 'Use this separate card for one chosen cost, leaving any information you still need to confirm open.',
      },
      ...plan.objects.map((object) => object.block),
    );
    const { api, requests } = fixture((r) =>
      r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass,
    );
    const result = await generatePracticalArticle(api, plan);
    expect(plan.objects).toHaveLength(2);
    expect(JSON.parse(requests[0]!.prompt).canonicalObjects).toHaveLength(2);
    expect(JSON.parse(requests[1]!.prompt).canonicalObjects).toHaveLength(2);
    for (const object of plan.objects)
      expect(result.article.blocks.filter((block) => block.sourceObjectId === object.id)).toEqual([
        { ...object.block, sourceObjectId: object.id },
      ]);
    expect(articlePlanIssues({ id: plan.owner.articleId, content: result.content })).toEqual([]);
    expect(JSON.stringify(plan)).toBe(before);
  });

  it.each([
    ['paragraph', 'Spend fifty percent of your income on household repairs.'],
    ['excerpt', 'Your savings rate should rise by fifty basis points.'],
    ['heading', 'Set aside one and a half per cent of income'],
    ['FAQ question', 'Should I set aside one point five percentage points of income?'],
    ['FAQ answer', 'Set aside seventeen percent of your income.'],
    ['callout title', 'Set aside twenty-seven bps'],
  ])(
    'spelled percentages remain unowned in %s without relying on an editorial rejection',
    async (field, text) => {
      const plan = fresh(),
        raw = draft(plan);
      if (field === 'paragraph') raw.blocks[2]!.text = text;
      if (field === 'excerpt') raw.excerpt = text;
      if (field === 'heading') (raw.blocks as unknown[]).push({ type: 'heading', level: 3, text });
      if (field === 'FAQ question')
        (raw.blocks as unknown[]).push({
          type: 'faq',
          items: [{ q: text, a: 'Check your records before deciding.' }],
        });
      if (field === 'FAQ answer')
        (raw.blocks as unknown[]).push({
          type: 'faq',
          items: [{ q: 'What should I do next?', a: text }],
        });
      if (field === 'callout title')
        (raw.blocks as unknown[]).push({
          type: 'callout',
          variant: 'tip',
          title: text,
          text: 'Check your records before deciding.',
        });
      const { api } = fixture((r) => (r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass));
      await expect(generatePracticalArticle(api, plan)).rejects.toThrow('rewrite exhausted');
    },
  );

  it('ordinary structural counts and nonfinancial fractions do not require formal prose proofs', async () => {
    const plan = fresh(),
      raw = draft(
        plan,
        'You could separate the records into two groups, leaving half the page available for questions you still need to check.',
      );
    const { api } = fixture((r) => (r.promptVersion === PRACTICAL_DRAFT_PROMPT ? raw : pass));
    expect((await generatePracticalArticle(api, plan)).article.blocks).toContainEqual(
      raw.blocks[2],
    );
  });

  it('allows exact code-owned quantitative facts while refusing invented restatements', async () => {
    const plan = fresh(designCases.calculation),
      fact = allowedQuantitativeFacts(plan)[0]!;
    const { api } = fixture((r) =>
      r.promptVersion === PRACTICAL_DRAFT_PROMPT ? draft(plan, fact.text) : pass,
    );
    const result = await generatePracticalArticle(api, plan);
    expect(result.article.blocks.some((b) => b.type === 'paragraph' && b.text === fact.text)).toBe(
      true,
    );
  });

  it('retains the first malformed paid draft and usage, then performs only the permitted whole rewrite', async () => {
    const plan = fresh();
    const { api, requests } = fixture((r, index) => {
      if (index === 1)
        throw new StructuredOutputError('fixture', {
          data: '{broken',
          meta: meta(r.promptVersion),
        });
      return r.promptVersion === PRACTICAL_DRAFT_PROMPT ? draft(plan) : pass;
    });
    const result = await generatePracticalArticle(api, plan);
    expect(requests).toHaveLength(3);
    expect(result.practicalCheckpoint.calls[0]).toMatchObject({
      status: 'FAILED',
      failure: 'SCHEMA',
      data: '{broken',
      meta: { estimatedCostUsd: 0.001 },
    });
    expect(readPracticalCheckpoint(result.practicalCheckpoint, plan)).toEqual(
      result.practicalCheckpoint,
    );
  });

  it('a malformed editorial verdict fails after its paid receipt instead of causing another review', async () => {
    const plan = fresh(),
      { api, requests } = fixture((r) =>
        r.promptVersion === PRACTICAL_DRAFT_PROMPT
          ? draft(plan)
          : { passed: true, feedback: ['Actually not publication-ready.'] },
      );
    await expect(generatePracticalArticle(api, plan)).rejects.toThrow(
      'Editorial review schema failed',
    );
    expect(requests).toHaveLength(2);
  });

  it('persists IN_FLIGHT before each paid call and RETURNED before a failed CAS, then resumes without paying for the draft again', async () => {
    const plan = fresh();
    let saved: PracticalArticleCheckpoint | undefined;
    const { api, requests } = fixture((r) => {
      expect(saved?.calls.at(-1)?.status).toBe('IN_FLIGHT');
      expect(r.accountingKey).toBe(
        `article-practical:project:topic:${plan.id}:${saved!.calls.at(-1)!.id}`,
      );
      return r.promptVersion === PRACTICAL_DRAFT_PROMPT ? draft(plan) : pass;
    });
    await expect(
      generatePracticalArticle(api, plan, {
        accountingKeyPrefix: 'article-practical:project:topic',
        onCheckpoint: async (cp) => {
          saved = cp;
          if (cp.calls.at(-1)?.status === 'RETURNED')
            throw Error('CAS refused after returned response');
        },
      }),
    ).rejects.toThrow('CAS refused');
    expect(requests).toHaveLength(1);
    expect(saved!.calls[0]!.status).toBe('RETURNED');
    const result = await generatePracticalArticle(api, plan, {
      checkpoint: saved,
      accountingKeyPrefix: 'article-practical:project:topic',
      onCheckpoint: async (cp) => {
        saved = cp;
      },
    });
    expect(requests.map((r) => r.promptVersion)).toEqual([
      PRACTICAL_DRAFT_PROMPT,
      PRACTICAL_REVIEW_PROMPT,
    ]);
    expect(result.practicalCheckpoint.acceptedArticleHash).toBeTruthy();
  });

  it('completed receipt reuse is read-only and invokes neither the provider nor checkpoint callback', async () => {
    const { plan, result } = await accepted();
    let writes = 0;
    const { api, requests } = fixture(() => {
      throw Error('Unexpected paid replay');
    });
    const reused = await generatePracticalArticle(api, plan, {
      checkpoint: result.practicalCheckpoint,
      onCheckpoint: async () => {
        writes++;
      },
    });
    expect(reused.article).toEqual(result.article);
    expect(requests).toHaveLength(0);
    expect(writes).toBe(0);
  });

  it.each(['unknown transport', 'unknown provider response', 'accounting unconfirmed'])(
    '%s leaves an unresolved call and prevents automatic duplicate spending',
    async (kind) => {
      const plan = fresh();
      let saved: PracticalArticleCheckpoint | undefined;
      const error =
        kind === 'unknown transport'
          ? Error('Transport timed out')
          : kind === 'unknown provider response'
            ? new ProviderResponseError('fixture', 'Timed out')
            : new ProviderAccountingError([], meta(PRACTICAL_DRAFT_PROMPT));
      const { api, requests } = fixture(() => {
        throw error;
      });
      await expect(
        generatePracticalArticle(api, plan, {
          onCheckpoint: async (cp) => {
            saved = cp;
          },
        }),
      ).rejects.toBe(error);
      expect(saved!.calls[0]!.status).toBe('IN_FLIGHT');
      await expect(generatePracticalArticle(api, plan, { checkpoint: saved })).rejects.toThrow(
        'refuse duplicate spend',
      );
      expect(requests).toHaveLength(1);
    },
  );

  it('a confirmed paid provider failure retains its metadata and cannot automatically respend', async () => {
    const plan = fresh();
    let saved: PracticalArticleCheckpoint | undefined;
    const error = new ProviderResponseError(
      'fixture',
      'confirmed terminal response',
      400,
      undefined,
      meta(PRACTICAL_DRAFT_PROMPT),
    );
    const { api, requests } = fixture(() => {
      throw error;
    });
    await expect(
      generatePracticalArticle(api, plan, {
        onCheckpoint: async (cp) => {
          saved = cp;
        },
      }),
    ).rejects.toBe(error);
    expect(saved!.calls[0]).toMatchObject({
      status: 'FAILED',
      failure: 'PROVIDER',
      meta: { estimatedCostUsd: 0.001 },
    });
    await expect(generatePracticalArticle(api, plan, { checkpoint: saved })).rejects.toThrow(
      'no automatic',
    );
    expect(requests).toHaveLength(1);
  });

  it('stale/cross-plan/raw-response/review-contract corruption cannot acquire accepted authority', async () => {
    const { plan, result } = await accepted();
    for (const mutate of [
      (cp: PracticalArticleCheckpoint) => {
        cp.planIdentity = 'f'.repeat(64);
      },
      (cp: PracticalArticleCheckpoint) => {
        cp.calls[0]!.id = 'f'.repeat(64);
      },
      (cp: PracticalArticleCheckpoint) => {
        cp.calls[1]!.reviewedArticleHash = 'f'.repeat(64);
      },
      (cp: PracticalArticleCheckpoint) => {
        cp.calls[1]!.meta!.promptVersion = 'a different editorial review';
      },
      (cp: PracticalArticleCheckpoint) => {
        cp.calls[0]!.failure = 'ACCOUNTING';
      },
      (cp: PracticalArticleCheckpoint) => {
        cp.calls[0]!.failure = 'SCHEMA';
        cp.calls[0]!.status = 'FAILED';
      },
      (cp: PracticalArticleCheckpoint) => {
        cp.calls[0]!.data = draft(plan, 'Changed retained article copy.');
      },
      (cp: PracticalArticleCheckpoint) => {
        cp.calls[1]!.data = fail;
      },
      (cp: PracticalArticleCheckpoint) => {
        cp.acceptedArticleHash = 'f'.repeat(64);
      },
    ]) {
      const cp = structuredClone(result.practicalCheckpoint);
      mutate(cp);
      expect(() => readPracticalCheckpoint(cp, plan)).toThrow();
    }
    expect(() =>
      readPracticalCheckpoint(result.practicalCheckpoint, fresh(designCases.worksheet)),
    ).toThrow('cross-plan');
    const changedPlan = structuredClone(plan);
    changedPlan.objects[0]!.name = 'Changed source';
    const { api, requests } = fixture(() => pass);
    await expect(generatePracticalArticle(api, changedPlan)).rejects.toThrow();
    expect(requests).toHaveLength(0);
  });

  it('a successful editorial verdict cannot be followed by an extra draft, and two valid drafts cannot bypass independent review', async () => {
    const { plan, result } = await accepted();
    const cp = structuredClone(result.practicalCheckpoint);
    delete cp.acceptedArticleHash;
    cp.calls.push({
      ...cp.calls[0]!,
      id: planHash({ planIdentity: cp.planIdentity, ordinal: 2, kind: 'DRAFT' }),
    });
    expect(() => readPracticalCheckpoint(cp, plan)).toThrow('accepted editorial review');
    const consecutive = structuredClone(result.practicalCheckpoint);
    delete consecutive.acceptedArticleHash;
    consecutive.calls = [
      consecutive.calls[0]!,
      {
        ...consecutive.calls[0]!,
        id: planHash({ planIdentity: consecutive.planIdentity, ordinal: 1, kind: 'DRAFT' }),
      },
    ];
    expect(() => readPracticalCheckpoint(consecutive, plan)).toThrow(
      'independent editorial review',
    );
  });

  it('historical seals remain readable and cannot be relabeled in place to choose the new writer', async () => {
    const old = designCases.reference().plan,
      before = JSON.stringify(old);
    expect(readContentPlan(old)).toEqual(old);
    expect(() => readPracticalCheckpoint({ planIdentity: planHash(old), calls: [] }, old)).toThrow(
      'code-owned plan marker',
    );
    const changed = structuredClone(old);
    changed.briefSnapshot.contentPackage!.articleWriting = 'WHOLE_ARTICLE';
    const { api, requests } = fixture(() => pass);
    await expect(generatePracticalArticle(api, changed)).rejects.toThrow();
    expect(requests).toHaveLength(0);
    expect(JSON.stringify(old)).toBe(before);
  });
});
