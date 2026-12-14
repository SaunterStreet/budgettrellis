import { describe, it, expect } from 'vitest';
import {
  PlaywrightRenderer,
  certifiedPortfolioMember,
  certifiedPortfolioPackage,
  sealedArtifactUtility,
  portfolioIdentity,
  portfolioTopologies,
  evaluateCurrentBatch,
} from '@budgettrellis/creative-engine';
import { packagePortfolioFixture } from '../../../creative-engine/src/artifact/fixtures/package-portfolio';
import { extractVisualArtifacts } from '../../../creative-engine/src/artifact/model';
import { buildArtifactSpec, renderArtifactSpec } from '../../../creative-engine/src/artifact/spec';
import { artifactPromiseTier } from './reader-promise-selection';
import { prepareArtifactSelection, prepareSingleArtifactSelection } from './artifact-batch';
import { artifactSelectionSummarySchema } from './artifact-workflow';

describe('primary-first sealed package portfolios', () => {
  it('secondary role requires the exact complete sealed object and does not pass the central promise tier', () => {
    const f = packagePortfolioFixture();
    const artifacts = extractVisualArtifacts(f.article);
    const secondary = artifacts.filter(
      (a) => sealedArtifactUtility(a, f.article)?.role === 'SECONDARY',
    );
    expect(secondary).toHaveLength(2);
    for (const artifact of secondary) {
      expect(artifactPromiseTier(artifact, f.article, f.promise).central).toBe(false);
      const spec = buildArtifactSpec(artifact, f.article, 'OBJECT', {
        topology: portfolioTopologies(artifact)[0]!,
      });
      expect(spec.headline).toBe(sealedArtifactUtility(artifact, f.article)!.label);
      expect(renderArtifactSpec(spec).texts.join(' ')).not.toContain('4 Household Record Checks');
      const identity = portfolioIdentity(spec)!;
      expect(
        certifiedPortfolioMember({ spec, generationMeta: { portfolio: identity } })?.utilityRole,
      ).toBe('SECONDARY');
      expect(
        certifiedPortfolioMember({
          spec,
          generationMeta: { portfolio: { ...identity, utilityRole: 'PRIMARY' } },
        }),
      ).toBeNull();
      expect(
        certifiedPortfolioMember({
          spec,
          generationMeta: { portfolio: { ...identity, sourceObjectIds: [] } },
        }),
      ).toBeNull();
      const changed = structuredClone(f.article);
      changed.content.blocks[0] = { type: 'paragraph', text: 'Changed source revision.' };
      expect(sealedArtifactUtility(artifact, changed)).toBeNull();
      const foreign = structuredClone(f.article);
      foreign.id = 'cross-article';
      expect(sealedArtifactUtility(artifact, foreign)).toBeNull();
      const forgedSource = structuredClone(f.article);
      forgedSource.content.contentPlan.briefSnapshot.contentPackage!.secondarySources![0]!.block = {
        type: 'list',
        ordered: false,
        items: ['Invented source', 'Unsealed source', 'Changed source'],
      };
      expect(sealedArtifactUtility(artifact, forgedSource)).toBeNull();
      const partial = structuredClone(artifact);
      if (partial.payload.worksheet) partial.payload.worksheet.fields.pop();
      else partial.payload.items!.pop();
      expect(sealedArtifactUtility(partial, f.article)).toBeNull();
      expect(certifiedPortfolioPackage([{ spec, generationMeta: { portfolio: identity } }])).toBe(
        false,
      );
    }
  });
  it('renders useful complete companions only after a QA-clean primary, with bounded pre-QA opportunities', async () => {
    const f = packagePortfolioFixture(),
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
      expect(result.accepted.length).toBeLessThanOrEqual(6);
      expect(result.accepted[0]!.generationMeta.portfolio!.utilityRole).toBe('PRIMARY');
      expect(result.portfolio!.primaryCandidates).toBeGreaterThanOrEqual(1);
      expect(result.portfolio!.secondaryCandidates).toBeGreaterThanOrEqual(1);
      expect(result.portfolio!.opportunities?.map((o) => o.utilityRole)).toEqual([
        'PRIMARY',
        'SECONDARY',
        'SECONDARY',
      ]);
      expect(result.portfolio!.opportunities?.every((o) => o.presentations.length > 0)).toBe(true);
      expect(
        result.accepted.every((c) => c.generationMeta.renderQa.passed && c.evidence.readableAt236),
      ).toBe(true);
      expect(certifiedPortfolioPackage(result.accepted)).toBe(true);
      expect(evaluateCurrentBatch(result.accepted).passed).toBe(true);
      expect(result.selection.considered).toBeLessThanOrEqual(12);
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
      const primary = result.accepted.find(
        (c) => c.generationMeta.portfolio!.utilityRole === 'PRIMARY',
      )!;
      const secondary = result.accepted.find(
        (c) => c.generationMeta.portfolio!.utilityRole === 'SECONDARY',
      )!;
      const forged = structuredClone(secondary);
      forged.generationMeta.portfolio!.sourceSeal = 'changed';
      expect(certifiedPortfolioPackage([primary, forged])).toBe(false);
      const legacy = await prepareSingleArtifactSelection(
        f.article,
        [],
        async () => {
          throw Error('Secondary rendered without primary permit');
        },
        [],
        undefined,
        { artifactId: secondary.evidence.artifact.id },
      );
      expect(legacy.accepted).toEqual([]);
      expect(legacy.renders).toBe(0);
      const stale = structuredClone(primary);
      stale.generationMeta.portfolio!.articleIdentity = 'stale';
      const blocked = await prepareSingleArtifactSelection(
        f.article,
        [],
        async () => {
          throw Error('Stale primary unlocked secondary');
        },
        [],
        undefined,
        { artifactId: secondary.evidence.artifact.id, packageSecondary: { primary: stale } },
      );
      expect(blocked.accepted).toEqual([]);
      expect(blocked.renders).toBe(0);
    } finally {
      await renderer.close();
    }
  });
  it('a primary visual zero never renders a secondary and retains the same pre-QA denominator', async () => {
    const f = packagePortfolioFixture(),
      renderer = new PlaywrightRenderer();
    const rendered: string[] = [];
    try {
      const result = await prepareArtifactSelection(
        f.article,
        [],
        async (html) => {
          rendered.push(html);
          const r = await renderer.renderWithQA(html, { failOnQa: false });
          return { ...r, qa: { ...r.qa, passed: false } };
        },
        [],
        undefined,
        { portfolio: true },
      );
      expect(result.accepted).toEqual([]);
      expect(result.portfolio!.primaryCandidates).toBe(0);
      expect(result.portfolio!.secondaryCandidates).toBe(0);
      expect(result.portfolio!.opportunities?.map((o) => o.utilityRole)).toEqual([
        'PRIMARY',
        'SECONDARY',
        'SECONDARY',
      ]);
      expect(
        rendered.every(
          (html) =>
            !html.includes('Household review worksheet') && !html.includes('Prepare your records'),
        ),
      ).toBe(true);
      expect(result.selection.outcome).toBe('NO_QUALIFIED_OUTPUT');
    } finally {
      await renderer.close();
    }
  });
});
