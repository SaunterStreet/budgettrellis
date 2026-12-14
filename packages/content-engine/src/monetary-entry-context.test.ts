import { expect, it } from 'vitest';
import incidents from './fixtures/development-plain23-entry-context.json';
import { readContentPlan, compilePlanSelection } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { monetaryEntryContext, monetaryEntryIssues } from './monetary-entry-context';
import { readerCopyQualityIssues } from './reader-copy-quality';
import { compileArticleSkeleton } from './article-skeleton';
import { plainSlotNarrativePrompt } from './narrative-prompt';
import { readerTaskOutline } from './reader-task-outline';
import type { ContentPlan } from './content-plan';
function fresh(id: string): ContentPlan {
  const old = readContentPlan(incidents.cases.find((c) => c.id === id)!.plan);
  const brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@25';
  const context = {
    ...old.owner,
    topicTitle: old.topicTitle,
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
    brief: readerTaskOutline(brief as Parameters<typeof readerTaskOutline>[0], old.readerPromise!),
  };
  const catalog = buildPlanningCatalog(context, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
}
it('exact machine-clean purchase/contribution incidents fail without altering the sealed object or old contract', () => {
  for (const id of ['ar2-holdout-01', 'ar2-holdout-30']) {
    const incident = incidents.cases.find((c) => c.id === id)!;
    const old = readContentPlan(incident.plan),
      plan = fresh(id);
    const paragraphs = incident.article.blocks
      .filter((b) => b.type === 'paragraph')
      .map((b) => b.text!);
    expect(paragraphs.flatMap((text) => monetaryEntryIssues(text, plan))).not.toEqual([]);
    expect(paragraphs.flatMap((text) => monetaryEntryIssues(text, old))).toEqual([]);
    expect(plan.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
    expect(readContentPlan(plan)).toEqual(plan);
    expect(compileArticleSkeleton(plan).reviewContract?.promptVersion).toBe(
      'article-source-review@27',
    );
    expect(plainSlotNarrativePrompt(plan, 1)).toContain('Do not choose that timeline from a label');
  }
});
it('literal field roles preserve unspecified timing and exclude person roles rather than inferring paid money', () => {
  const plan = fresh('ar2-holdout-30');
  expect(
    monetaryEntryContext(plan).map(({ entry, temporalRole }) => ({ entry, temporalRole })),
  ).toEqual([
    { entry: 'Ticket cost', temporalRole: 'UNSPECIFIED' },
    { entry: 'Transport cost', temporalRole: 'UNSPECIFIED' },
  ]);
  for (const copy of [
    'Locate the record that shows what you paid for your ticket.',
    'If you are splitting the price, show what each side has already put toward shared costs.',
    'Check the cost of the ticket you actually bought.',
  ])
    expect(readerCopyQualityIssues(copy, plan).some((s) => s.includes('completed payment'))).toBe(
      true,
    );
  for (const copy of [
    'If you have already paid for the ticket, you can inspect that payment record.',
    'If you have a receipt, check what you paid against its ticket description.',
    'Check whether your figure is a quoted or paid ticket cost.',
    'What did you pay for your ticket?',
    'You can note what your own ticket figure covers.',
  ])
    expect(monetaryEntryIssues(copy, plan)).toEqual([]);
});
it('forged old-source edits and cross-article owners still fail verification', () => {
  const plan = fresh('ar2-holdout-30');
  const forged = structuredClone(plan);
  if (forged.objects[0]!.block.type === 'table')
    forged.objects[0]!.block.rows[0]![0] = 'Paid ticket cost';
  expect(() => readContentPlan(forged)).toThrow();
  const other = structuredClone(plan);
  other.owner.articleId = 'another-article';
  expect(() => readContentPlan(other)).toThrow();
});

it('normal writing carries exact timing evidence, complete critic sources and reusable paid receipts', async () => {
  const { generateSkeletonNarrative, readNarrativeCheckpoint } = await import('./narrative-writer');
  const { SOURCE_REVIEW_ENTRY_CONTEXT_PROMPT } = await import('./source-review-prompt');
  const plan = fresh('ar2-holdout-30');
  const skeleton = compileArticleSkeleton(plan);
  const incident = incidents.cases.find((c) => c.id === 'ar2-holdout-30')!;
  const guides = new Set([skeleton.opening, ...skeleton.sections.map((s) => s.readerIntroduction)]);
  const paragraphs = incident.article.blocks
    .filter((b) => b.type === 'paragraph' && !guides.has(b.text!))
    .map((b) => b.text!);
  expect(paragraphs).toHaveLength(3);
  paragraphs[0] = paragraphs[0]!
    .replace('what you paid for your own ticket', 'your chosen ticket cost')
    .replace('ticket you actually bought', 'ticket described in your entry');
  const requests: import('@budgettrellis/ai').TextGenerationRequest[] = [];
  const api = {
    name: 'fixture',
    configured: true,
    generateText: async (r: import('@budgettrellis/ai').TextGenerationRequest) => {
      requests.push(r);
      const payload = JSON.parse(r.prompt);
      expect(payload.requestedParagraph.sourceUseContext.monetaryEntries).toEqual(
        monetaryEntryContext(plan),
      );
      const i = Number(payload.requestedParagraph.id.at(-1));
      return {
        data: paragraphs[i]!,
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: r.promptVersion,
          timestamp: 'now',
        },
      };
    },
    generateStructured: async (r: import('@budgettrellis/ai').TextGenerationRequest) => {
      requests.push(r);
      expect(r.system).toBe(SOURCE_REVIEW_ENTRY_CONTEXT_PROMPT);
      expect(JSON.parse(r.prompt).canonicalSources[0].block).toEqual(plan.objects[0]!.block);
      return {
        data: { issues: [null] } as never,
        meta: {
          provider: 'fixture',
          model: 'fixture',
          promptVersion: r.promptVersion,
          timestamp: 'now',
        },
      };
    },
  } satisfies import('@budgettrellis/ai').TextGenerationProvider;
  const result = await generateSkeletonNarrative(api, plan);
  expect(requests).toHaveLength(6);
  expect(
    requests
      .filter((r) => r.task === 'article.from-plan')
      .every((r) => r.promptVersion === 'article-narrative-plain-slot@25'),
  ).toBe(true);
  expect(readNarrativeCheckpoint(result.checkpoint, plan)).toEqual(result.checkpoint);
  const resumed = await generateSkeletonNarrative(
    {
      ...api,
      generateText: async () => {
        throw Error('duplicate paid request');
      },
      generateStructured: async () => {
        throw Error('duplicate paid request');
      },
    },
    plan,
    { checkpoint: result.checkpoint },
  );
  expect(resumed.checkpoint.calls).toEqual(result.checkpoint.calls);
  const stale = structuredClone(result.checkpoint);
  stale.planIdentity = 'f'.repeat(64);
  expect(() => readNarrativeCheckpoint(stale, plan)).toThrow();
});
