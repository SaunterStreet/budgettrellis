import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildPlanningCatalog,
  compilePlanSelection,
  deriveReaderPromise,
  readContentPlan,
  assessPlanPromise,
  assessArticlePromise,
} from '@budgettrellis/content-engine';
import { promisedSource } from '../../../content-engine/src/fixtures/reader-promise/helpers';
import { extractVisualArtifacts } from '../../../creative-engine/src/artifact/model';
import {
  artifactPromiseTier,
  assertArtifactSelectionForPromisedPlan,
} from './reader-promise-selection';
import { prepareArtifactSelection } from './artifact-batch';

describe('central fulfillment cannot be exchanged for an easier peripheral presentation', () => {
  for (let n = 3; n <= 20; n++) {
    it(`allows only complete central coverage of ${n} source members`, async () => {
      const f = promisedSource(
        { title: `${n} household members to retain`, primaryKeyword: 'household records' },
        Array.from({ length: n }, (_, i) => `Household record ${String.fromCharCode(65 + i)}`),
        [
          {
            heading: 'Household notes',
            points: ['Provide a table template with columns for name, review note, and due date.'],
            blockTypes: ['table'],
          },
        ],
      );
      const artifacts = extractVisualArtifacts(f.article, { sourceOperations: true });
      expect(artifacts.some((a) => a.kind === 'WORKSHEET')).toBe(true);
      for (const a of artifacts.filter((a) => a.kind === 'WORKSHEET'))
        expect(artifactPromiseTier(a, f.article).central).toBe(false);
      for (const a of artifacts.filter((a) => artifactPromiseTier(a, f.article).central)) {
        expect(a.payload.items).toHaveLength(n);
        const truncated = structuredClone(a);
        truncated.payload.items!.pop();
        expect(artifactPromiseTier(truncated, f.article).central).toBe(false);
      }
      let calls = 0;
      const result = await prepareArtifactSelection(f.article, [], async () => {
        calls++;
        return {
          png: Buffer.alloc(0),
          qa: {
            passed: false,
            issues: [],
            metrics: {
              minFontPx: 8,
              headlineFontPx: 8,
              bodyFontPx: 8,
              hierarchyRatio: 1,
              contentCoveragePct: 10,
              headlineChars: 20,
              headlineLines: 1,
            },
          },
        };
      });
      expect(result.accepted).toEqual([]);
      expect(result.readerPromise.zeroReason).toBe('PRESENTATION_ZERO');
      if (n > 12) expect(calls).toBe(0);
      expect(
        result.selection.rejected.some((r) => r.reasons.includes('READER_PROMISE_NOT_FULFILLED')),
      ).toBe(true);
    });
  }
  it('future sealed promises cannot bypass central selection through an exact-count generator', () => {
    const f = promisedSource(
      { title: '3 household checks', primaryKeyword: 'household checklist' },
      [
        'Check the household deposit.',
        'List the household bills.',
        'Record the household balance.',
      ],
    );
    expect(() => assertArtifactSelectionForPromisedPlan(f.article)).toThrow(
      'source-bound Artifact selection',
    );
    const legacy = structuredClone(f.article);
    delete (legacy.content.contentPlan as { readerPromise?: unknown }).readerPromise;
    expect(() => assertArtifactSelectionForPromisedPlan(legacy)).toThrow();
    const context = { ...f.context, readerPromise: undefined };
    const catalog = buildPlanningCatalog(context, 4);
    const legacyPlan = compilePlanSelection(
      { objectIds: catalog.entries.map((e) => e.id) },
      context,
      { catalogSemantics: 4 },
    );
    expect(() =>
      assertArtifactSelectionForPromisedPlan({ content: { contentPlan: legacyPlan } }),
    ).not.toThrow();
    expect(() => assertArtifactSelectionForPromisedPlan({ content: { blocks: [] } })).not.toThrow();
  });
  it('preserves source ordinals and every action; mismatched ordinals cannot be hidden', () => {
    const f = promisedSource({ title: '3 household steps', primaryKeyword: 'household routine' }, [
      'Step 1: Open household records.',
      'Step 2: Review household records.',
      'Step 3: Save household records.',
    ]);
    const artifacts = extractVisualArtifacts(f.article);
    expect(artifacts.some((a) => artifactPromiseTier(a, f.article).central)).toBe(true);
    const a = artifacts.find((a) => artifactPromiseTier(a, f.article).central)!;
    a.payload.items!.pop();
    expect(artifactPromiseTier(a, f.article).central).toBe(false);
    const bad = promisedSource(
      { title: '3 household steps', primaryKeyword: 'household routine' },
      [
        'Step 1: Open household records.',
        'Step 2: Review household records.',
        'Step 9: Save household records.',
      ],
    );
    expect(
      extractVisualArtifacts(bad.article).some((a) => artifactPromiseTier(a, bad.article).central),
    ).toBe(false);
  });
  it('a lost central count never renders a peripheral worksheet as success', async () => {
    const f = promisedSource(
      { title: '8 household checks', primaryKeyword: 'household checklist' },
      ['Check the household deposit.', 'List the household bills.'],
      [
        {
          heading: 'Household notes',
          points: ['Provide a table template with columns for name, review note, and due date.'],
          blockTypes: ['table'],
        },
      ],
    );
    const result = await prepareArtifactSelection(f.article, [], async () => {
      throw Error('must not render');
    });
    expect(result.renders).toBe(0);
    expect(result.accepted).toEqual([]);
    expect(result.readerPromise.zeroReason).toBe('PROMISE_BLOCKER');
  });
  it('optional editorial and ambiguous contracts return explicit honest zeros', async () => {
    for (const topic of [
      { title: 'A household story', pinterestIntent: 'editorial essay; artifact optional' },
      { title: 'A household idea', notes: 'Either a worksheet or a checklist; not yet chosen.' },
    ]) {
      const f = promisedSource(topic, [
        'Check the household deposit.',
        'List the household bills.',
      ]);
      const result = await prepareArtifactSelection(f.article, [], async () => {
        throw Error('must not render');
      });
      expect(result.accepted).toEqual([]);
      expect(result.renders).toBe(0);
      expect(result.readerPromise.zeroReason).toBe(
        f.promise.kind === 'ARTIFACT_OPTIONAL' ? 'ARTIFACT_OPTIONAL' : 'PROMISE_BLOCKER',
      );
    }
  });
});

// Exact retained sealed source snapshots. These are evidence of missing
// canonical fulfillment, never a source for mutating production revisions.
describe('retained operator incidents use the same general semantic gate', () => {
  const incidents = JSON.parse(
    readFileSync(join(__dirname, 'fixtures/reader-promise-production-incidents.json'), 'utf8'),
  );
  for (const { article, topic } of incidents) {
    it(`${article.title}: blocks peripheral success without changing the historical seal`, async () => {
      const original = JSON.stringify(article);
      const plan = readContentPlan(article.content.contentPlan);
      const promise = deriveReaderPromise(topic);
      expect(assessPlanPromise(plan, promise).state).not.toBe('FULFILLED');
      expect(assessArticlePromise(plan, article.content.blocks, promise).state).not.toBe(
        'FULFILLED',
      );
      const result = await prepareArtifactSelection(
        article,
        [],
        async () => {
          throw Error('Peripheral render reached');
        },
        [],
        promise,
      );
      expect(result.accepted).toEqual([]);
      expect(result.readerPromise.zeroReason).toMatch(/UTILITY|PROMISE/);
      expect(JSON.stringify(article)).toBe(original);
      expect(readContentPlan(plan)).toEqual(plan);
    });
  }
});
