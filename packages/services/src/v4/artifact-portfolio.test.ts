import { describe, expect, it } from 'vitest';
import {
  PlaywrightRenderer,
  certifiedPortfolioSiblings,
  evaluateCurrentBatch,
  portfolioIdentity,
  creativeHash,
  portfolioTopologies,
  certifiedPortfolioMember,
  compareCreativeSemantics,
} from '@budgettrellis/creative-engine';
import { designCases } from '../../../content-engine/src/fixtures/designed-package';
import { prepareArtifactSelection } from './artifact-batch';
import { extractVisualArtifacts } from '../../../creative-engine/src/artifact/model';
import { buildArtifactSpec } from '../../../creative-engine/src/artifact/spec';
import { compatibleTopologies } from '../../../creative-engine/src/artifact/presentation-diversity';
import { artifactSelectionSummarySchema } from './artifact-workflow';

describe('one sealed central utility, multiple material QA-clean candidates', () => {
  it('legacy nonportfolio checks do not read or rebuild the source; semantic history checks do not render geometry', () => {
    const opaqueSpec = new Proxy({} as never, {
      get: () => {
        throw Error('Legacy source read without portfolio opt-in');
      },
    });
    expect(
      certifiedPortfolioMember({ spec: opaqueSpec, generationMeta: { batchSeq: 1 } }),
    ).toBeNull();
    const f = designCases.worksheet(),
      a = extractVisualArtifacts(f.article)[0]!;
    const spec = buildArtifactSpec(a, f.article);
    const other = { ...spec };
    Object.defineProperty(other, 'layout', {
      get: () => {
        throw Error('Advisory geometry compiled by semantic-only gate');
      },
    });
    expect(
      compareCreativeSemantics(
        { headline: spec.headline, spec },
        { headline: other.headline, spec: other },
      ),
    ).toBe(1);
  });
  it('real Chromium produces the full compatible worksheet portfolio and preserves all source', async () => {
    const f = designCases.worksheet(),
      before = JSON.stringify(f.article);
    const renderer = new PlaywrightRenderer();
    try {
      const result = await prepareArtifactSelection(
        f.article,
        [],
        (html) => renderer.renderWithQA(html, { failOnQa: false }),
        [],
        undefined,
        { portfolio: true },
      );
      expect(result.accepted.length).toBeGreaterThanOrEqual(3);
      expect(result.accepted.length).toBeLessThanOrEqual(8);
      expect(
        result.accepted.every((c) => c.generationMeta.renderQa.passed && c.evidence.readableAt236),
      ).toBe(true);
      expect(new Set(result.accepted.map((c) => c.generationMeta.portfolio!.utilityId)).size).toBe(
        1,
      );
      expect(
        new Set(result.accepted.map((c) => c.generationMeta.portfolio!.materialKey)).size,
      ).toBe(result.accepted.length);
      expect(new Set(result.accepted.map((c) => creativeHash(c.spec))).size).toBe(
        result.accepted.length,
      );
      expect(evaluateCurrentBatch(result.accepted).passed).toBe(true);
      expect(result.portfolio?.centralObjectIds).toEqual(result.readerPromise.centralObjectIds);
      expect(JSON.stringify(f.article)).toBe(before);
      expect(
        artifactSelectionSummarySchema.safeParse({
          version: 'artifact-portfolio@1',
          portfolio: result.portfolio,
          outcome: 'SELECTED_FOR_REVIEW',
          considered: result.selection.considered,
          rendered: result.renderedCandidates,
          selected: result.accepted.length,
          maxFinals: 8,
          rejected: result.selection.rejected.map((r) => ({
            candidateId: r.id,
            reason: r.reasons.join('; ').slice(0, 400),
          })),
        }).success,
      ).toBe(true);
      const live = result.accepted.map((c) => ({
        id: c.id,
        articleId: f.article.id,
        ...c.spec,
        generationMeta: { ...c.generationMeta, batchId: 'batch' },
      })) as never;
      const repeat = await prepareArtifactSelection(
        f.article,
        live,
        async () => {
          throw Error('Occupied utility rendered');
        },
        [],
        undefined,
        { portfolio: true },
      );
      expect(repeat.accepted).toEqual([]);
      expect(repeat.renders).toBe(0);
    } finally {
      await renderer.close();
    }
  });
  it('certification rejects forged metadata, payload/source drift, same topology, different article and batch', () => {
    const f = designCases.worksheet(),
      a = extractVisualArtifacts(f.article)[0]!;
    const make = (topology: ReturnType<typeof compatibleTopologies>[number]) => {
      const spec = buildArtifactSpec(a, f.article, 'OBJECT', { topology });
      return {
        id: topology,
        spec,
        generationMeta: { portfolio: portfolioIdentity(spec), batchId: 'same-batch' },
      };
    };
    const [t0, t1] = compatibleTopologies(a),
      first = make(t0!),
      second = make(t1!);
    expect(certifiedPortfolioSiblings(first, second)).toBe(true);
    expect(certifiedPortfolioSiblings(first, first)).toBe(false);
    const forged = structuredClone(second);
    forged.generationMeta.portfolio!.utilityId = 'invented';
    expect(certifiedPortfolioSiblings(first, forged)).toBe(false);
    expect(evaluateCurrentBatch([first, forged]).passed).toBe(false);
    const payload = structuredClone(second);
    payload.spec.data.artifact!.payload.worksheet!.fields[0]!.label = 'Changed source';
    expect(certifiedPortfolioSiblings(first, payload)).toBe(false);
    const changed = structuredClone(second);
    changed.spec.data.artifactArticle!.content.blocks = [
      { type: 'paragraph', text: 'Changed article source' },
    ];
    expect(certifiedPortfolioSiblings(first, changed)).toBe(false);
    const cross = structuredClone(second);
    cross.spec.data.artifactArticle!.id = 'different-article';
    expect(certifiedPortfolioSiblings(first, cross)).toBe(false);
    expect(
      certifiedPortfolioSiblings(first, {
        ...second,
        generationMeta: { ...second.generationMeta, batchId: 'different-batch' },
      }),
    ).toBe(false);
  });
  it('recent topology orders candidates without blanket exclusion and an editorial topic stays an honest zero', async () => {
    const f = designCases.reference();
    const renderer = new PlaywrightRenderer();
    try {
      const history = portfolioTopologies(extractVisualArtifacts(f.article)[0]!).map(
        (topology) => ({ topology, rejected: false }),
      );
      const result = await prepareArtifactSelection(
        f.article,
        [],
        (html) => renderer.renderWithQA(html, { failOnQa: false }),
        history,
        undefined,
        { portfolio: true },
      );
      expect(result.accepted.length).toBeGreaterThan(0);
      expect(
        result.accepted.every(
          (c) => c.generationMeta.portfolio?.materiallyDistinctFromRecent === false,
        ),
      ).toBe(true);
      const empty = await prepareArtifactSelection(
        {
          id: 'editorial',
          title: 'My feelings about spending',
          content: { blocks: [{ type: 'paragraph', text: 'Personal reflections only.' }] },
        },
        [],
        async () => {
          throw Error('Peripheral rendered');
        },
        [],
        undefined,
        { portfolio: true },
      );
      expect(empty.accepted).toEqual([]);
    } finally {
      await renderer.close();
    }
  });
});
