import { describe, expect, it } from 'vitest';
import { PlaywrightRenderer, evaluateCurrentBatch } from '@budgettrellis/creative-engine';
import type { Creative } from '@budgettrellis/database';
import article from '../../../creative-engine/src/artifact/fixtures/sinking-fund.json';
import noSpend from '../../../creative-engine/src/artifact/fixtures/corpus/no-spend.json';
import paycheck from '../../../creative-engine/src/artifact/fixtures/corpus/paycheck.json';
import { prepareArtifactSelection } from './artifact-batch';
import {
  artifactClaimsNumbers,
  extractVisualArtifacts,
} from '../../../creative-engine/src/artifact/model';
import { renderArtifact } from '../../../creative-engine/src/artifact/presentation';
import { buildArtifactSpec } from '../../../creative-engine/src/artifact/spec';

describe('artifact finalist selection does not inherit a six-final quota', () => {
  it('real Chromium admits only distinct certified useful objects, with no synthetic filler', async () => {
    const renderer = new PlaywrightRenderer();
    try {
      const result = await prepareArtifactSelection(article, [], (html) =>
        renderer.renderWithQA(html, { failOnQa: false }),
      );
      expect(result.accepted).toHaveLength(3);
      expect(result.selection.outcome).toBe('RECOMMENDED_FOR_HUMAN_REVIEW');
      expect(result.selection.approved).toBe(false);
      expect(result.accepted.map((c) => c.evidence.artifact.kind).sort()).toEqual([
        'CHECKLIST',
        'COMPARISON',
        'WORKSHEET',
      ]);
      expect(
        result.selection.rejected.some((c) => c.reasons.includes('SAME_UNDERLYING_ARTIFACT')),
      ).toBe(true);
      expect(new Set(result.accepted.map((c) => c.evidence.artifact.distinctnessKey)).size).toBe(3);
      expect(evaluateCurrentBatch(result.accepted).passed).toBe(true);
      expect(result.renders).toBeLessThanOrEqual(12);
      expect(
        result.selection.rejected.some((c) => c.reasons.includes('PRESENTATION_NOT_CERTIFIED')),
      ).toBe(true);
      const rows = result.accepted.map((c) => ({
        id: c.id,
        articleId: article.id,
        ...c.spec,
        data: c.spec.data,
        generationMeta: c.generationMeta,
      })) as unknown as Creative[];
      let rerenders = 0;
      const repeat = await prepareArtifactSelection(article, rows, async () => {
        rerenders++;
        throw new Error('known occupied artifacts should fail before Chromium');
      });
      expect(repeat.accepted).toHaveLength(0);
      expect(repeat.selection.outcome).toBe('NO_QUALIFIED_OUTPUT');
      expect(rerenders).toBe(0);
    } finally {
      await renderer.close();
    }
  });

  it('fails closed before rendering when live occupancy exceeds the bounded context', async () => {
    const live = Array.from({ length: 301 }, (_, i) => ({ id: `live-${i}` })) as Creative[];
    const result = await prepareArtifactSelection(article, live, async () => {
      throw Error('over-capacity history rendered');
    });
    expect(result.accepted).toEqual([]);
    expect(result.renders).toBe(0);
    expect(result.selection.rejected.some((r) => r.reasons.includes('LIVE_CONTEXT_CAPACITY'))).toBe(
      true,
    );
  });

  it('selects three distinct source mechanisms through the shared artifact adapter', async () => {
    const source = {
      id: 'three-mechanisms',
      title: 'Plan future costs and track savings',
      content: {
        blocks: [...article.content.blocks, ...noSpend.content.blocks, ...paycheck.content.blocks],
      },
    };
    const renderer = new PlaywrightRenderer();
    try {
      const result = await prepareArtifactSelection(source, [], (html) =>
        renderer.renderWithQA(html, { failOnQa: false }),
      );
      // Structural-evidence ranking picks three DISTINCT mechanisms — the
      // exact kinds follow deterministically from the ranking model.
      const kinds = result.accepted.map((c) => c.evidence.artifact.kind);
      expect(new Set(kinds).size).toBe(3);
      expect(kinds).toContain('WORKSHEET');
      expect(evaluateCurrentBatch(result.accepted)).toMatchObject({ passed: true, violations: [] });
      expect(
        result.selection.rejected.some((r) => r.reasons.includes('BOUNDED_SELECTION_FULL')),
      ).toBe(true);
      // Ranking is deterministic: the same source selects the same order.
      const repeat = await prepareArtifactSelection(source, [], (html) =>
        renderer.renderWithQA(html, { failOnQa: false }),
      );
      expect(repeat.accepted.map((c) => c.spec.layout)).toEqual(
        result.accepted.map((c) => c.spec.layout),
      );
    } finally {
      await renderer.close();
    }
  });

  it('retains a named expense calculation when no reusable worksheet is available', async () => {
    const source = {
      ...article,
      content: {
        blocks: article.content.blocks.filter(
          (b) => !('text' in b && /^For each expense, write down/i.test(b.text ?? '')),
        ),
      },
    };
    const renderer = new PlaywrightRenderer();
    try {
      const result = await prepareArtifactSelection(source, [], (html) =>
        renderer.renderWithQA(html, { failOnQa: false }),
      );
      const calculation = result.accepted.find((c) => c.evidence.artifact.kind === 'CALCULATION');
      // Any SOURCE-NAMED expense operation qualifies: the assertion is that a
      // named calculation is retained, never an unnamed invented one.
      expect(typeof calculation?.evidence.artifact.payload.expenseLabel).toBe('string');
      expect(calculation!.evidence.artifact.payload.expenseLabel!.length).toBeGreaterThan(3);
      expect(calculation?.evidence.artifact.payload.facts?.goalDollars).toBeGreaterThan(0);
    } finally {
      await renderer.close();
    }
  });

  it('rejects unnamed contribution examples without inventing an expense operation', async () => {
    const source = {
      id: 'unnamed-contribution',
      title: 'Build an emergency reserve',
      content: {
        blocks: [
          {
            type: 'example',
            title: 'Save for an emergency',
            check: {
              kind: 'savings-goal',
              inputs: { goalDollars: 1200, months: 12 },
              expect: { monthlyDollars: 100 },
            },
          },
          { type: 'calculator', calculatorId: 'savings-goal' },
        ],
      },
    };
    const result = await prepareArtifactSelection(source, [], async () => {
      throw Error('unnamed operation rendered');
    });
    expect(result.accepted).toEqual([]);
    expect(result.renders).toBe(0);
    expect(result.selection.rejected).toEqual([
      expect.objectContaining({ reasons: ['UNNAMED_SOURCE_OPERATION'] }),
    ]);
  });

  it('renderer infrastructure failure is not misreported as successful empty quality selection', async () => {
    await expect(
      prepareArtifactSelection(article, [], async () => {
        throw new Error('Chromium unavailable');
      }),
    ).rejects.toThrow('Chromium unavailable');
  });

  it('a live semantic equivalent stays blocked even for the newly certified checklist kind', async () => {
    const checklist = extractVisualArtifacts(article).find((a) => a.kind === 'CHECKLIST')!;
    expect(checklist).toBeDefined();
    // The live row is a different article carrying the same useful artifact;
    // it must remain renderable and still block this article's twin.
    const liveSpec = buildArtifactSpec(checklist, article, 'OBJECT');
    const live = [
      {
        id: 'live-1',
        articleId: 'another-article',
        headline: liveSpec.headline,
        subtitle: liveSpec.subtitle,
        family: liveSpec.family,
        templateKey: liveSpec.templateKey,
        layout: liveSpec.layout,
        hookType: liveSpec.hookType,
        data: liveSpec.data,
      },
    ] as unknown as Creative[];
    // Benign failing-render stub: sibling candidates may render and fail the
    // visual gates; the checklist must additionally carry the live duplicate
    // rejection and can never be accepted.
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
          hierarchyRatio: null,
          headlineChars: 0,
          headlineLines: 0,
        } as never,
        perceptual: {
          dHash: '',
          layoutFingerprint: { grid: '', textAreaRatio: 0, imageAreaRatio: 0, occupancyRatio: 0 },
        },
      },
    });
    const result = await prepareArtifactSelection(article, live, stubRender);
    expect(result.accepted).toEqual([]);
    expect(
      result.selection.rejected
        .find((r) => r.id === checklist.id)
        ?.reasons.some((x) => x.startsWith('LIVE_SEMANTIC_DUPLICATE')),
    ).toBe(true);
  });

  it('digit-free artifacts render without any fact sheet; extraction never emits unchecked number claims', () => {
    const noFacts = {
      ...article,
      title: 'Choose the right fund',
      content: {
        blocks: article.content.blocks.filter(
          (b) =>
            !['example', 'calculator', 'list', 'steps'].includes(b.type) &&
            !('text' in b && /^For each expense, write down/i.test(b.text ?? '')),
        ),
      },
    };
    const candidates = extractVisualArtifacts(noFacts);
    // Extraction guarantees the inverse for article-artifact@1: without its own
    // fact sheet the presentation copy never carries a digit or {fact:} token.
    // (Expanded v2 artifacts are source-bound prose; their safety contract is
    // the recognizer pattern bans, not a fact sheet.)
    for (const a of candidates)
      if (a.version === 'article-artifact@1' && !a.payload.facts)
        expect(artifactClaimsNumbers(a)).toBe(false);
    const comparison = candidates.find((a) => a.kind === 'COMPARISON')!;
    const rendered = renderArtifact(comparison, noFacts);
    expect(rendered.html.length).toBeGreaterThan(500);
  });

  it('no article value is a successful empty selection, never a generation failure or invented content', async () => {
    let calls = 0;
    const result = await prepareArtifactSelection(
      {
        id: 'empty',
        title: 'Budget wisely',
        content: { blocks: [{ type: 'paragraph', text: 'Generic advice only.' }] },
      },
      [],
      async () => {
        calls++;
        throw new Error('unexpected render');
      },
    );
    expect(result.accepted).toEqual([]);
    expect(result.selection.outcome).toBe('NO_QUALIFIED_OUTPUT');
    expect(calls).toBe(0);
  });
});

describe('source-bound family admission', () => {
  it.each([
    { source: noSpend, kind: 'TRACKER' },
    { source: paycheck, kind: 'SCHEDULE' },
  ] as const)(
    'admits complete nonnumeric mechanisms without a synthetic financial example ($kind)',
    async ({ source, kind }) => {
      const renderer = new PlaywrightRenderer();
      try {
        const result = await prepareArtifactSelection(source, [], (html) =>
          renderer.renderWithQA(html, { failOnQa: false }),
        );
        expect(result.accepted.map((c) => c.evidence.artifact.kind)).toContain(kind);
        expect(result.accepted.every((c) => c.spec.data.presentation === 'OBJECT')).toBe(true);
        const live = result.accepted.map((c) => ({
          id: c.id,
          articleId: source.id,
          ...c.spec,
          generationMeta: c.generationMeta,
        })) as unknown as Creative[];
        const repeat = await prepareArtifactSelection(source, live, async () => {
          throw Error('occupied value rendered');
        });
        expect(repeat.accepted).toEqual([]);
        expect(repeat.selection.outcome).toBe('NO_QUALIFIED_OUTPUT');
      } finally {
        await renderer.close();
      }
    },
  );
});
