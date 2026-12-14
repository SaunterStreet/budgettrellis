import { expect, it } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import {
  StructuredOutputError,
  ProviderResponseError,
  RoutedTextProvider,
} from '@budgettrellis/ai';
import { designCases } from './fixtures/designed-package';
import {
  compilePlanSelection,
  writeArticleFromPlan,
  articlePlanIssues,
  readContentPlan,
} from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import {
  generateSkeletonNarrative,
  readNarrativeCheckpoint,
  type NarrativeCheckpoint,
} from './narrative-writer';

const opening = 'Work from your own records before deciding what information needs another check.';
const section =
  'Keep the reference beside your records while you review them. Write down anything you need to clarify before treating an unfinished entry as settled.';
function provider(reply: (req: TextGenerationRequest, n: number) => unknown | Promise<unknown>) {
  const requests: TextGenerationRequest[] = [];
  const api: TextGenerationProvider = {
    name: 'fixture',
    configured: true,
    generateText: async () => {
      throw Error('Not used');
    },
    async generateStructured<T>(req: TextGenerationRequest) {
      requests.push(req);
      return {
        data: (await reply(req, requests.length)) as T,
        meta: {
          provider: 'fixture',
          model: 'fixture',
          timestamp: '2026-10-03T00:00:00Z',
          promptVersion: req.promptVersion,
        },
      };
    },
  };
  return { api, requests };
}
const response = (id: string, text: string) => ({ id, paragraphs: [text] });

it('repairs only the failed slot and preserves successful paragraphs byte-for-byte', async () => {
  const f = designCases.worksheet();
  const p = provider((_req, n) => ({
    slots:
      n === 1
        ? [
            response('opening', opening),
            { id: 'section-0', paragraphs: [{ type: 'list', items: ['injected'] }] },
          ]
        : [response('section-0', section)],
  }));
  const saved: NarrativeCheckpoint[] = [];
  const result = await generateSkeletonNarrative(p.api, f.plan, {
    onCheckpoint: async (cp) => {
      saved.push(cp);
    },
  });
  expect(p.requests).toHaveLength(2);
  expect(p.requests[1]!.variables!.slots).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: 'section-0' })]),
  );
  expect(p.requests[1]!.variables!.slots as unknown[]).toHaveLength(1);
  expect(result.narrative.opening).toEqual([opening]);
  expect(saved.map((c) => c.calls.at(-1)!.status)).toEqual([
    'IN_FLIGHT',
    'RETURNED',
    'IN_FLIGHT',
    'RETURNED',
  ]);
  expect(saved[1]!.valid.opening).toEqual([opening]);
  expect(result.checkpoint.attempts).toEqual({ opening: 1, 'section-0': 2 });
});

it('resumes a completed checkpoint with no new provider call or changed canonical plan', async () => {
  const f = designCases.reference();
  const p = provider(() => ({
    slots: [response('opening', opening), response('section-0', section)],
  }));
  const before = JSON.stringify(f.plan);
  const first = await generateSkeletonNarrative(p.api, f.plan);
  const second = await generateSkeletonNarrative(p.api, f.plan, { checkpoint: first.checkpoint });
  expect(p.requests).toHaveLength(1);
  expect(second.narrative).toEqual(first.narrative);
  expect(JSON.stringify(f.plan)).toBe(before);
});

it('a completed malformed JSON response consumes one schema attempt and retains its paid usage', async () => {
  const f = designCases.reference();
  const p = provider((_req, n) => {
    if (n === 1)
      throw new StructuredOutputError('fixture', {
        data: '{"slots":[',
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: 'article-narrative-slots@1',
          timestamp: 'now',
          inputTokens: 120,
          outputTokens: 80,
        },
      });
    return { slots: [response('opening', opening), response('section-0', section)] };
  });
  const result = await generateSkeletonNarrative(p.api, f.plan);
  expect(p.requests).toHaveLength(2);
  expect(result.checkpoint.calls[0]).toMatchObject({
    status: 'FAILED',
    jsonParsed: false,
    meta: { inputTokens: 120, outputTokens: 80 },
  });
  expect(result.checkpoint.calls[0]!.failures!.opening!.boundary).toBe('SCHEMA');
  expect(result.checkpoint.calls[1]).toMatchObject({
    status: 'RETURNED',
    jsonParsed: true,
    failures: {},
  });
  expect(readNarrativeCheckpoint(result.checkpoint, f.plan)).toEqual(result.checkpoint);
});

it('configured transient fallback works without changing the skeleton or creating an extra narrative attempt', async () => {
  const f = designCases.reference();
  const failed = provider(() => {
    throw new ProviderResponseError('fixture', 'network failure', 503);
  });
  const good = provider(() => ({
    slots: [response('opening', opening), response('section-0', section)],
  }));
  const routed = new RoutedTextProvider(
    'ARTICLE_GENERATION',
    [
      { label: 'primary', model: 'fixture', provider: failed.api },
      { label: 'configured-fallback', model: 'fixture', provider: good.api },
    ],
    { check: async () => null, recordSuccess: async () => {}, recordFailure: async () => {} },
    { record: async () => {} },
  );
  const before = JSON.stringify(f.plan);
  const result = await generateSkeletonNarrative(routed, f.plan);
  expect(result.checkpoint.calls).toHaveLength(1);
  expect(failed.requests).toHaveLength(1);
  expect(good.requests).toHaveLength(1);
  expect(JSON.stringify(f.plan)).toBe(before);
});

it('a failed-slot provider timeout retains successful slots and consumes the lifetime bound', async () => {
  const f = designCases.checklist();
  const p = provider((_req, n) => {
    if (n === 2) throw Error('timeout');
    return { slots: [response('opening', opening), response('section-0', 'short')] };
  });
  let saved: NarrativeCheckpoint | undefined;
  await expect(
    generateSkeletonNarrative(p.api, f.plan, {
      onCheckpoint: async (cp) => {
        saved = cp;
      },
    }),
  ).rejects.toThrow('timeout');
  expect(saved!.valid.opening).toEqual([opening]);
  expect(saved!.calls.at(-1)!.status).toBe('FAILED');
  await expect(generateSkeletonNarrative(p.api, f.plan, { checkpoint: saved })).rejects.toThrow(
    'exhausted',
  );
  expect(p.requests).toHaveLength(2);
});

it('an interrupted in-flight call cannot repeat paid work on restart', async () => {
  const f = designCases.worksheet();
  const p = provider(() => {
    throw Error('Must not run');
  });
  let saved: NarrativeCheckpoint | undefined;
  await expect(
    generateSkeletonNarrative(p.api, f.plan, {
      onCheckpoint: async (cp) => {
        saved = cp;
        throw Error('checkpoint interruption');
      },
    }),
  ).rejects.toThrow('checkpoint interruption');
  expect(p.requests).toHaveLength(0);
  await expect(generateSkeletonNarrative(p.api, f.plan, { checkpoint: saved })).rejects.toThrow(
    'unresolved',
  );
  expect(p.requests).toHaveLength(0);
});

it('stale-state checkpoint rejection stops provider work before it starts', async () => {
  const f = designCases.worksheet();
  const p = provider(() => {
    throw Error('Must not run');
  });
  await expect(
    generateSkeletonNarrative(p.api, f.plan, {
      onCheckpoint: async () => {
        throw Error('STALE_STATE');
      },
    }),
  ).rejects.toThrow('STALE_STATE');
  expect(p.requests).toHaveLength(0);
});

it('cross-slot repetition is repaired without regenerating the accepted opening', async () => {
  const f = designCases.reference();
  const repeated =
    'Keep the reference beside your records while you review them carefully before deciding which information needs clarification.';
  const p = provider((_req, n) => ({
    slots:
      n === 1
        ? [response('opening', repeated), response('section-0', repeated)]
        : [response('section-0', section)],
  }));
  const r = await generateSkeletonNarrative(p.api, f.plan);
  expect(p.requests).toHaveLength(2);
  expect(r.narrative.opening).toEqual([repeated]);
});

it('checkpoint binding, narrative and attempt evidence are all reverified', async () => {
  const f = designCases.reference();
  const p = provider(() => ({
    slots: [response('opening', opening), response('section-0', section)],
  }));
  const { checkpoint } = await generateSkeletonNarrative(p.api, f.plan);
  for (const mutate of [
    (c: NarrativeCheckpoint) => {
      c.planIdentity = 'forged';
    },
    (c: NarrativeCheckpoint) => {
      c.attempts.opening = 0;
    },
    (c: NarrativeCheckpoint) => {
      c.valid.opening = [
        'Invent a new $83 budget allowance and move that amount into your account.',
      ];
    },
    (c: NarrativeCheckpoint) => {
      c.valid['forged-slot'] = [opening];
    },
    (c: NarrativeCheckpoint) => {
      c.calls[0]!.meta = undefined;
    },
  ]) {
    const changed = structuredClone(checkpoint);
    mutate(changed);
    expect(() => readNarrativeCheckpoint(changed, f.plan)).toThrow();
  }
  expect(() => readNarrativeCheckpoint(checkpoint, designCases.worksheet().plan)).toThrow(
    'another sealed plan',
  );
});

it('calculation operands and results are not offered to the narrative model', async () => {
  const f = designCases.calculation();
  const p = provider(() => ({
    slots: [response('opening', opening), response('section-0', section)],
  }));
  await generateSkeletonNarrative(p.api, f.plan);
  expect(p.requests[0]!.prompt).not.toContain('480');
  expect(p.requests[0]!.prompt).not.toContain('"months":6');
  expect(p.requests[0]!.prompt).not.toContain('$80');
});

it('numeric heading and prose-goal context cannot leak checked operands into the narrative prompt', async () => {
  const f = designCases.calculation();
  f.context.brief.outline[0]!.heading = 'Using a $480 savings goal across 6 months';
  f.context.brief.outline.push({ heading: 'Reading the $480 result', points: [], blockTypes: [] });
  f.context.brief.contentPackage!.articleSections.push({
    sectionIndex: 1,
    role: 'EXPLANATION',
    explanationGoal: 'Read the calculation using $480 across 6 months without changing the source.',
  });
  const catalog = buildPlanningCatalog(f.context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
  const before = JSON.stringify(plan);
  const p = provider(() => ({
    slots: [
      response('opening', opening),
      response('section-0', section),
      response(
        'section-1',
        'Compare the displayed result with your own records before using it for a different goal. Keep the assumptions beside the result so you can tell what it applies to.',
      ),
    ],
  }));
  await generateSkeletonNarrative(p.api, plan);
  expect(p.requests[0]!.prompt).not.toContain('480');
  expect(p.requests[0]!.prompt).not.toContain('6 months');
  expect(JSON.stringify(plan)).toBe(before);
  expect(p.requests[0]!.prompt).toContain('[code-owned quantity]');
  expect(JSON.parse(p.requests[0]!.prompt)).not.toHaveProperty('contract');
});

it('a source-display goal belongs to code insertion rather than model member repetition', async () => {
  const f = designCases.checklist();
  f.context.brief.contentPackage!.articleSections[0]!.explanationGoal =
    'Present the complete checklist and walk through every member.';
  const catalog = buildPlanningCatalog(f.context, 7);
  const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, f.context, {
    catalogSemantics: 7,
  });
  const p = provider(() => ({
    slots: [response('opening', opening), response('section-0', section)],
  }));
  const result = await generateSkeletonNarrative(p.api, plan);
  expect(result.skeleton.slots[1]!.purpose).toContain('complete source displayed');
  expect(p.requests[0]!.prompt).not.toContain('walk through every member');
  expect(plan.briefSnapshot.contentPackage!.articleSections[0]!.explanationGoal).toContain(
    'walk through every member',
  );
});

it('the versioned real writer assembles every utility family through existing provenance and quantitative gates', async () => {
  for (const fixture of Object.values(designCases)) {
    const f = fixture();
    f.context.brief.contentPackage!.authoringVersion = 'article-skeleton@1';
    const catalog = buildPlanningCatalog(f.context, 7);
    const plan = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, f.context, {
      catalogSemantics: 7,
    });
    const sealed = JSON.stringify(plan);
    const p = provider(() => ({
      slots: [response('opening', opening), response('section-0', section)],
    }));
    const result = await writeArticleFromPlan(p.api, plan);
    expect(readContentPlan(plan)).toEqual(plan);
    expect(result.article.title).toBe(plan.topicTitle);
    expect(result.article.seoTitle).toBe(plan.topicTitle);
    expect(result.qaBlockers).toEqual([]);
    expect(articlePlanIssues({ id: plan.owner.articleId, content: result.content })).toEqual([]);
    expect(result.article.blocks.filter((b) => b.sourceObjectId)).toEqual(
      plan.objects.map((o) => ({ ...o.block, sourceObjectId: o.id })),
    );
    expect(JSON.stringify(plan)).toBe(sealed);
    expect(p.requests[0]!.promptVersion).toBe('article-narrative-slots@1');
    expect(result.packageRetry.used).toBe(false);
    expect(result.narrativeCheckpoint!.calls).toHaveLength(1);
  }
});

it('local repairs retain the same canonical factual context as the original batch', async () => {
  const plan = designCases.checklist().plan;
  let attempt = 0;
  const p = provider(() =>
    ++attempt === 1
      ? {
          slots: [
            response('opening', opening),
            response(
              'section-0',
              'Check a newly invented numerical threshold of 99 before acting.',
            ),
          ],
        }
      : { slots: [response('section-0', section)] },
  );
  await generateSkeletonNarrative(p.api, plan);
  const first = JSON.parse(p.requests[0]!.prompt);
  const repair = JSON.parse(p.requests[1]!.prompt);
  expect(repair.canonicalSources).toEqual(first.canonicalSources);
  expect(repair.canonicalSources[0].objectId).toBe(plan.objects[0]!.id);
  expect(repair.canonicalSources[0].block).toEqual(plan.objects[0]!.block);
  expect(repair.requestedSlots.map((s: { id: string }) => s.id)).toEqual(['section-0']);
});
