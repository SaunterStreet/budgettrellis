import { expect, it } from 'vitest';
import type { TextGenerationProvider, TextGenerationRequest } from '@budgettrellis/ai';
import incident from './fixtures/development-plain15-standalone-voice.json';
import delivery from './fixtures/development-plain11-delivery.json';
import { plainProsePartCopy } from './fixtures/plain-prose-parts';
import { readContentPlan, compilePlanSelection, writeArticleFromPlan } from './content-plan';
import { buildPlanningCatalog } from './plan-catalog';
import { readerTaskOutline } from './reader-task-outline';
import { assembleArticleSkeleton, compileArticleSkeleton } from './article-skeleton';
import { generateSkeletonNarrative, readNarrativeCheckpoint } from './narrative-writer';
import { centralOpening } from './narrative-guidance';
import { narrativeQualityIssues } from './narrative-quality';
import { readerCopyQualityIssues, standaloneArticleVoiceIssues } from './reader-copy-quality';
import { packageArticleIssues } from './content-package';
import { blocksToPlainText } from './blocks';
import { planHash } from './plan-contract';

function fresh(old = readContentPlan(delivery.cases[0]!.plan), articleId?: string) {
  const brief = structuredClone(old.briefSnapshot);
  brief.contentPackage!.narrativeOutput = 'plain-slot@16';
  const context = {
    ...old.owner,
    ...(articleId ? { articleId } : {}),
    topicTitle: old.topicTitle,
    brief: readerTaskOutline(brief as Parameters<typeof readerTaskOutline>[0], old.readerPromise!),
    internalLinks: old.internalLinks,
    readerPromise: old.readerPromise,
  };
  const catalog = buildPlanningCatalog(context, 7);
  return compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
    catalogSemantics: 7,
  });
}
it('retains the exact machine-pass/human-fail incident and catches all three general standalone defects', () => {
  const old = readContentPlan(incident.plan),
    hash = planHash(old),
    plan = fresh(old);
  const paragraphs = incident.article.blocks
    .filter((b) => b.type === 'paragraph')
    .map((b) => b.text!);
  const issues = paragraphs.flatMap((p) => readerCopyQualityIssues(p, plan));
  expect(issues.some((x) => x.includes('reply to an assistant'))).toBe(true);
  expect(issues.some((x) => x.includes('consistency or accuracy'))).toBe(true);
  expect(issues.some((x) => x.includes('static guide'))).toBe(true);
  expect(narrativeQualityIssues(incident.article.blocks as never, plan)).toEqual(
    expect.arrayContaining(issues),
  );
  expect(planHash(readContentPlan(old))).toBe(hash);
  expect(plan.objects.map((o) => o.block)).toEqual(old.objects.map((o) => o.block));
});
it.each([
  'Tell me which person will review your record.',
  'Let me know the amount you have available.',
  'Send me your records and I can help you.',
  'Once you have the entry, tell me what it covers.',
])('rejects assistant-turn leakage: %s', (text) => {
  expect(standaloneArticleVoiceIssues(text, fresh())).not.toEqual([]);
});
it.each([
  'Ask the recipient, “Tell me which entry you need explained.”',
  'What information does your recipient need to use this entry?',
  'Recording this note does not guarantee accurate classifications.',
  'You can keep a personal note beside the record.',
])('preserves actual recipient questions and qualified recording advice: %s', (text) => {
  expect(standaloneArticleVoiceIssues(text, fresh())).toEqual([]);
});
it('code owns only the verified utility opening; paid prose, full source and publication floor remain guarded', async () => {
  const p = fresh(),
    skeleton = compileArticleSkeleton(p),
    writes: TextGenerationRequest[] = [],
    reviews: TextGenerationRequest[] = [];
  expect(skeleton.opening).toBe(centralOpening(p));
  expect(skeleton.opening).toContain(p.briefSnapshot.contentPackage!.centralUtilityName);
  expect(skeleton.minimumWords).toBe(300);
  expect(skeleton.slots.map((s) => s.id)).toEqual([
    'section-0.main',
    'section-0.context',
    'section-2.main',
    'section-2.context',
  ]);
  for (const s of skeleton.slots)
    expect(s.maxCharacters).toBeGreaterThanOrEqual(s.targetWords! * 7);
  const meta = (r: TextGenerationRequest) => ({
    provider: 'fixture',
    model: 'fixture',
    promptVersion: r.promptVersion,
    timestamp: 'now',
  });
  const provider: TextGenerationProvider = {
    name: 'fixture',
    configured: true,
    generateText: async (r) => {
      writes.push(r);
      const slot = JSON.parse(r.prompt).requestedParagraph;
      return { data: plainProsePartCopy[slot.id]!, meta: meta(r) };
    },
    generateStructured: async (r) => {
      reviews.push(r);
      return { data: { issues: [null] } as never, meta: meta(r) };
    },
  };
  const result = await generateSkeletonNarrative(provider, p);
  expect(writes).toHaveLength(4);
  expect(reviews).toHaveLength(4);
  expect(writes.every((r) => r.promptVersion === 'article-narrative-plain-slot@16')).toBe(true);
  expect(reviews.every((r) => r.promptVersion === 'article-source-review@18')).toBe(true);
  const article = await writeArticleFromPlan(provider, p, { checkpoint: result.checkpoint });
  expect(article.article.excerpt.length).toBeGreaterThan(0);
  expect(article.article.seoDescription.length).toBeGreaterThan(0);
  expect(centralOpening(p)).toContain(article.article.excerpt);
  expect(writes).toHaveLength(4);
  const blocks = assembleArticleSkeleton(skeleton, p, result.narrative);
  expect(blocks[0]).toEqual({ type: 'paragraph', text: centralOpening(p) });
  expect(blocksToPlainText(blocks).split(/\s+/).length).toBeGreaterThanOrEqual(300);
  expect(packageArticleIssues(blocks, p)).toEqual([]);
  expect(readNarrativeCheckpoint(result.checkpoint, p)).toEqual(result.checkpoint);
  expect(() =>
    readNarrativeCheckpoint(result.checkpoint, fresh(undefined, 'another-owner')),
  ).toThrow();
  const changed = structuredClone(skeleton);
  changed.opening += ' It guarantees accuracy.';
  expect(() => assembleArticleSkeleton(changed, p, result.narrative)).toThrow();
  const extra = structuredClone(result.narrative);
  extra.opening = ['An unowned paid opening.'];
  expect(() => assembleArticleSkeleton(skeleton, p, extra)).toThrow();
  expect(() =>
    readNarrativeCheckpoint(result.checkpoint, readContentPlan(delivery.cases[0]!.plan)),
  ).toThrow();
});
