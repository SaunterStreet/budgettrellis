import { describe, expect, it } from 'vitest';
import expenses from '../../../creative-engine/src/artifact/fixtures/production-expenses-plan.json';
import legacyPaycheck from '../../../creative-engine/src/artifact/fixtures/production-legacy-paycheck-creative.json';
import { prepareArtifactSelection } from './artifact-batch';
import { extractVisualArtifacts } from '../../../creative-engine/src/artifact/model';
import { structuralSignature } from '../../../creative-engine/src/composition';
import { compareCreatives } from '../../../creative-engine/src/similarity';
import type { Creative } from '@budgettrellis/database';

/**
 * Production incident regression — job cmumyf6vk0001q701s3msbcg7 (ARTIFACT_BATCH,
 * article 8f93095f, 2026-09-29 17:32 UTC) failed "Error: UNBOUND_CONTENT_PLAN"
 * with 0/12 candidates processed, six minutes after a read-only shadow of the
 * same article produced clean candidates.
 *
 * The article's plan bound perfectly. The throw came from LIVE HISTORY
 * comparison: compareCreatives -> structuralSignature re-renders every live
 * row's persisted artifact spec, and the paycheck creative rendered under the
 * pre-revision extraction no longer matched a fresh canonical extraction of
 * its own article — validateArtifact correctly returned UNBOUND_CONTENT_PLAN
 * and the advisory structural layer threw through the whole selection job.
 *
 * The shadow never ran live-history comparison, so it could not see this.
 */

const legacyRow = {
  id: legacyPaycheck.id,
  articleId: '80a796f3-728a-4c29-ada7-078e5d528155',
  headline: legacyPaycheck.headline,
  subtitle: '',
  family: 'CHECKLIST',
  templateKey: 'artifact@1',
  layout: legacyPaycheck.layout,
  hookType: 'LIST',
  data: legacyPaycheck.data,
} as unknown as Creative;

const stubRender = async () => ({
  png: Buffer.alloc(0),
  qa: {
    passed: false,
    issues: [],
    metrics: {
      minFontPx: 0,
      headlineFontPx: null,
      bodyFontPx: null,
      contentCoveragePct: 0,
    } as never,
    perceptual: {
      dHash: '',
      layoutFingerprint: { grid: '', textAreaRatio: 0, imageAreaRatio: 0, occupancyRatio: 0 },
    },
  },
});

describe('artifact selection survives legacy live history (production incident)', () => {
  it('a live row whose persisted artifact predates the current extraction never crashes selection', async () => {
    const result = await prepareArtifactSelection(expenses as never, [legacyRow], stubRender);
    expect(result.selection.considered).toBeGreaterThanOrEqual(2);
    // The job that failed with 0/12 now processes every candidate; rejection
    // or acceptance is decided by the normal gates, not by a thrown render.
    expect(result.renders).toBeGreaterThanOrEqual(2);
  });

  it('the legacy snapshot degrades to a persisted-identity structural signature instead of throwing', () => {
    const signature = structuralSignature({
      templateKey: 'artifact@1',
      layout: legacyPaycheck.layout,
      headline: legacyPaycheck.headline,
      data: legacyPaycheck.data,
    } as never);
    expect(signature.layoutGrammar).toBe('artifact/legacy:action_checklist-object');
    expect(signature.compositionArchetype).toBe('ARTIFACT_ACTION_CHECKLIST');
    expect(signature.recipeRegions).toBeUndefined();
  });

  it('degradation stays advisory: semantic blocking and artifact equivalence still govern live rejection', async () => {
    // Identical headline + equivalent artifact -> the authoritative gates
    // reject the candidate even though the legacy row cannot re-render.
    const twinRow = (() => {
      const row = structuredClone(legacyRow) as unknown as Creative & {
        headline: string;
        articleId: string;
      };
      row.articleId = 'another-article';
      return row;
    })();
    const checklist = extractVisualArtifacts(expenses as never).find(
      (a) => a.kind === 'CHECKLIST',
    )!;
    const sameHeadlineRow = {
      ...twinRow,
      headline: 'Four expense groups',
    } as Creative;
    const result = await prepareArtifactSelection(expenses as never, [sameHeadlineRow], stubRender);
    const rejected = result.selection.rejected.find((r) => r.id === checklist.id);
    expect(rejected?.reasons.some((x) => x.startsWith('LIVE_SEMANTIC_DUPLICATE'))).toBe(true);
  });

  it('a legacy row compares structurally without reaching any similarity block', () => {
    const candidate = extractVisualArtifacts(expenses as never).find(
      (a) => a.kind === 'CHECKLIST',
    )!;
    const layers = compareCreatives(
      {
        headline: 'Four expense groups',
        subtitle: '',
        spec: {
          templateKey: 'artifact@1',
          layout: 'category-cards-object',
          data: { artifact: candidate, artifactArticle: expenses, presentation: 'OBJECT' },
        } as never,
      },
      {
        headline: legacyPaycheck.headline,
        subtitle: '',
        spec: {
          templateKey: 'artifact@1',
          layout: legacyPaycheck.layout,
          data: legacyPaycheck.data,
        } as never,
      },
    );
    expect(layers.structural).toBeLessThan(0.99);
    expect(Number.isFinite(layers.structural)).toBe(true);
  });
});
