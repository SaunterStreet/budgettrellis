import { expect, it } from 'vitest';
import incident from './fixtures/development-source-review-receipt-wrapper.json';
import { assembleSourceBrief } from './source-planning';
import { readerTaskOutline } from './reader-task-outline';
import { buildPlanningCatalog } from './plan-catalog';
import { compilePlanSelection, readContentPlan } from './content-plan';
import { compileArticleSkeleton } from './article-skeleton';
import { focusedWritingSource } from './narrative-writer';
import { plainSlotNarrativePrompt } from './narrative-prompt';
import { planHash } from './plan-contract';
import type { BriefVariables } from './prompts';
it('reference preparation has actual term labels; application receives its exact bound definition rather than an empty source', () => {
  const vars = {
    readerPromise: incident.promise,
    authoringVersion: 'article-skeleton@3',
    categoryName: 'Budgeting',
    searchIntent: incident.topic.searchIntent,
    pinterestIntent: incident.topic.pinterestIntent,
    topicTitle: incident.topic.title,
    primaryKeyword: incident.topic.primaryKeyword,
    secondaryKeywords: [],
    notes: incident.topic.notes,
    internalLinks: [],
    requireContentPackage: true,
  } as BriefVariables;
  const raw = assembleSourceBrief(incident.sourceResponse.data, vars) as Parameters<
    typeof readerTaskOutline
  >[0];
  raw.contentPackage!.authoringVersion = 'article-skeleton@3';
  raw.contentPackage!.narrativeOutput = 'plain-slot@20';
  delete raw.contentPackage!.narrativeComposition;
  const brief = readerTaskOutline(raw, incident.promise as Parameters<typeof readerTaskOutline>[1]);
  const context = {
    projectId: 'p',
    articleId: 'a',
    topicId: 't',
    briefId: 'b',
    topicTitle: incident.topic.title,
    brief,
    readerPromise: incident.promise as Parameters<typeof readerTaskOutline>[1],
    internalLinks: [],
  };
  const catalog = buildPlanningCatalog(context, 7),
    p = compilePlanSelection({ objectIds: catalog.entries.map((e) => e.id) }, context, {
      catalogSemantics: 7,
    }),
    before = planHash(p),
    s = compileArticleSkeleton(p),
    o = p.objects[0]!;
  const prep = s.slots.find((s) => s.sectionIndex === 0)!,
    app = s.slots.find((s) => s.sectionIndex === 2)!;
  const prepView = focusedWritingSource(o, prep, 'REFERENCE', true),
    appView = focusedWritingSource(o, app, 'REFERENCE', true);
  expect(prepView.block).toEqual({
    termLabels: incident.sourceResponse.data.centralSource.rows.map((r) => r[0]),
  });
  expect(appView.block).toMatchObject({
    columns: incident.sourceResponse.data.centralSource.columns,
    rows: incident.sourceResponse.data.centralSource.rows.filter(
      (r) => r.filter(Boolean).join(' — ') === app.sourceFocus!.entry,
    ),
  });
  expect((appView.block as { rows: unknown[] }).rows).toHaveLength(1);
  expect((focusedWritingSource(o, app, 'REFERENCE').block as { rows: unknown[] }).rows).toEqual([]);
  expect(plainSlotNarrativePrompt(p, 2)).toContain('normally no more than 35 words');
  expect(app.readerOperation).toContain('literal retained definition');
  expect(planHash(readContentPlan(p))).toBe(before);
  expect(o.block).toEqual(incident.sourceResponse.data.centralSource);
});
