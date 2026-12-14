import { expect, it } from 'vitest';
import { briefLifecycleLabel } from './authoring-lifecycle';
import { promisedSource } from '../../../../../packages/content-engine/src/fixtures/reader-promise/helpers';
import { designCases } from '../../../../../packages/content-engine/src/fixtures/designed-package';
import {
  derivePracticalReaderPromise,
  buildPlanningCatalog,
  compilePlanSelection,
} from '@budgettrellis/content-engine';
it('a retained incomplete central source is not displayed as plan ready', () => {
  const f = promisedSource(
    { title: 'A 7-Item Household Checklist', primaryKeyword: 'household checklist' },
    ['Review the bill record.', 'Check the household account.'],
  );
  expect(
    briefLifecycleLabel({ contentPlanCheckpoint: { plan: f.plan } }, f.promise.topicSnapshot),
  ).toContain('Planning blocked');
});
it('a verified source checkpoint distinguishes waiting for writing from authored output', () => {
  const f = promisedSource(
    { title: 'A 3-Item Household Checklist', primaryKeyword: 'household checklist' },
    ['Review the bill record.', 'Check the household account.', 'Mark missing bill information.'],
  );
  expect(briefLifecycleLabel({ contentPlanCheckpoint: { plan: f.plan } })).toBe(
    'Central utility verified; writing pending',
  );
  expect(
    briefLifecycleLabel({
      contentPlanCheckpoint: { plan: f.plan, written: { content: f.article.content } },
    }),
  ).toBe('Article authored; QA and human review required');
});
it('a forged checkpoint fails without a successful lifecycle label', () => {
  expect(
    briefLifecycleLabel({ contentPlanCheckpoint: { plan: { version: 'content-plan@2' } } }),
  ).toContain('provenance');
});

it('current Topic changes cannot inherit an old promise-ready label', () => {
  const f = promisedSource(
    { title: 'A 3-Item Household Checklist', primaryKeyword: 'household checklist' },
    ['Review the bill record.', 'Check the household account.', 'Mark missing bill information.'],
  );
  expect(
    briefLifecycleLabel(
      { contentPlanCheckpoint: { plan: f.plan } },
      { ...f.promise.topicSnapshot, title: 'A 7-Item Household Checklist' },
    ),
  ).toContain('Planning blocked');
});

it('a fresh central-role promise uses its sealed derivation when displaying readiness', () => {
  const f = designCases.categories();
  const promise = derivePracticalReaderPromise(f.promise.topicSnapshot);
  const context = structuredClone(f.context);
  context.readerPromise = promise;
  context.brief.utilityPlan!.promiseId = promise.id;
  context.brief.contentPackage!.promiseId = promise.id;
  context.brief.contentPackage!.topicInputHash = promise.inputHash;
  const catalog = buildPlanningCatalog(context, 7);
  const plan = compilePlanSelection(
    { objectIds: catalog.entries.map((object) => object.id) },
    context,
    { catalogSemantics: 7 },
  );
  expect(briefLifecycleLabel({ contentPlanCheckpoint: { plan } }, promise.topicSnapshot)).toBe(
    'Central utility verified; writing pending',
  );
  expect(
    briefLifecycleLabel(
      { contentPlanCheckpoint: { plan } },
      { ...promise.topicSnapshot, notes: 'A changed reader task' },
    ),
  ).toContain('Planning blocked');
});
