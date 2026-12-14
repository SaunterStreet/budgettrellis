import { describe, expect, it } from 'vitest';
import { PlaywrightRenderer } from '@budgettrellis/creative-engine';
import {
  extractVisualArtifacts,
  validateArtifact,
} from '../../../creative-engine/src/artifact/model';
import {
  planFixture,
  incidentSource,
} from '../../../content-engine/src/fixtures/content-plan-test-helpers';
import { prepareArtifactSelection } from './artifact-batch';
import sinking from '../../../creative-engine/src/artifact/fixtures/sinking-fund.json';
import emergency from '../../../creative-engine/src/artifact/fixtures/corpus/emergency-sizing.json';
import paycheck from '../../../creative-engine/src/artifact/fixtures/corpus/paycheck.json';
import spending from '../../../creative-engine/src/artifact/fixtures/corpus/spending-swaps.json';
import decision from '../../../creative-engine/src/artifact/fixtures/production-jsonb-incident.json';
import tracker from '../../../creative-engine/src/artifact/fixtures/corpus/no-spend.json';

const bounded = (source: {
  id: string;
  title: string;
  content: { blocks: Record<string, unknown>[] };
}) => {
  const indices = [
    ...new Set(
      extractVisualArtifacts(source, { sourceOperations: true }).flatMap((a) =>
        a.sources.map((s) => s.blockIndex),
      ),
    ),
  ].sort((a, b) => a - b);
  return {
    ...source,
    content: {
      blocks: indices.length
        ? indices.map((i) => source.content.blocks[i]!)
        : source.content.blocks,
    },
  };
};

describe('V8 consumes canonical plan objects through existing certification gates', () => {
  it.each([sinking, emergency, paycheck, spending, tracker, decision.article].map(bounded))(
    'preserves released family contracts for $id',
    async (source) => {
      const { article } = planFixture(source);
      const legacy = extractVisualArtifacts(source, { sourceOperations: true });
      const planned = extractVisualArtifacts(article);
      // Plan-source extraction is a strict superset of the legacy prose
      // recognizers: every released opportunity is preserved, and certified
      // plan-object lists (action steps, category groups) may add kinds that
      // prose continuation rules alone could never recognize.
      expect(planned.map((a) => a.kind)).toEqual(expect.arrayContaining(legacy.map((a) => a.kind)));
      expect(planned.length).toBeGreaterThanOrEqual(legacy.length);
      for (const extra of planned.filter((a) => !legacy.some((l) => l.kind === a.kind)))
        expect(['ACTION_CHECKLIST', 'CHECKLIST', 'WORKSHEET', 'TRACKER']).toContain(extra.kind);
      expect(
        planned.every((a) => a.payload.planSource && validateArtifact(a, article).length === 0),
      ).toBe(true);
      const rekey = (v: unknown): unknown =>
        Array.isArray(v)
          ? v.map(rekey)
          : v && typeof v === 'object'
            ? Object.fromEntries(
                Object.entries(v)
                  .reverse()
                  .map(([k, x]) => [k, rekey(x)]),
              )
            : v;
      expect(extractVisualArtifacts(rekey(article) as typeof article).map((a) => a.id)).toEqual(
        planned.map((a) => a.id),
      );
      expect(validateArtifact(planned[0]!, rekey(article) as typeof article)).toEqual([]);
      const changed = structuredClone(article);
      changed.content.blocks.reverse();
      changed.content.blocks.push({
        type: 'paragraph',
        text: 'Use this guidance in a way that fits your circumstances.',
      });
      expect(extractVisualArtifacts(changed).map((a) => a.payload.planSource!.objectIds)).toEqual(
        planned.map((a) => a.payload.planSource!.objectIds),
      );
      expect(validateArtifact(planned[0]!, changed)).toEqual(['STALE_ARTICLE']);
      const renderer = new PlaywrightRenderer();
      try {
        const result = await prepareArtifactSelection(article, [], (html) =>
          renderer.renderWithQA(html, { failOnQa: false }),
        );
        expect(result.accepted.length).toBeLessThanOrEqual(3);
        expect(result.selection.approved).toBe(false);
      } finally {
        await renderer.close();
      }
    },
  );
  it('retains all six released artifact families', () => {
    const kinds = new Set(
      [sinking, paycheck, spending, tracker, decision.article]
        .map(bounded)
        .flatMap((s) => extractVisualArtifacts(planFixture(s).article).map((a) => a.kind)),
    );
    for (const kind of [
      'COMPARISON',
      'WORKSHEET',
      'ACTION_CHECKLIST',
      'DECISION',
      'TRACKER',
      'SCHEDULE',
    ])
      expect(kinds.has(kind as never)).toBe(true);
  });
  it('reconstructs the exact incident offline: three bound cadences, normal gates select one', async () => {
    const { article } = planFixture(incidentSource);
    const candidates = extractVisualArtifacts(article);
    expect(
      candidates
        .filter((c) => c.kind === 'CALCULATION')
        .map((c) => c.payload.sourceOperation?.cadence),
    ).toEqual(['MONTHLY', 'BIWEEKLY', 'WEEKLY']);
    const renderer = new PlaywrightRenderer();
    try {
      const result = await prepareArtifactSelection(article, [], (html) =>
        renderer.renderWithQA(html, { failOnQa: false }),
      );
      expect(result.selection.considered).toBeGreaterThanOrEqual(6);
      expect(result.accepted).toHaveLength(1);
      // Either the equation or its fill-in worksheet interpretation may win
      // the render gates; both present the same verified operation.
      expect(['CALCULATION', 'WORKSHEET']).toContain(result.accepted[0]!.evidence.artifact.kind);
      expect(
        result.selection.rejected.every((r) => !r.reasons.includes('UNNAMED_SOURCE_OPERATION')),
      ).toBe(true);
    } finally {
      await renderer.close();
    }
  });
  it('keeps zero recommendations valid and does not fall back to prose for broken plans', async () => {
    const { article } = planFixture({
      id: 'no-opportunity',
      title: 'Reflect on your priorities',
      content: { blocks: [] },
    });
    const render = async () => {
      throw Error('unexpected render');
    };
    expect((await prepareArtifactSelection(article, [], render)).accepted).toEqual([]);
    article.content.contentPlan.id = 'stale';
    await expect(prepareArtifactSelection(article, [], render)).rejects.toThrow('CONTENT_PLAN');
  });
});

it('future checked calculations traverse actual selection and Chromium without unnamed-operation zeros', async () => {
  const { designCases } = await import('../../../content-engine/src/fixtures/designed-package');
  const f = designCases.calculation();
  const before = JSON.stringify(f.plan);
  const renderer = new PlaywrightRenderer();
  try {
    const result = await prepareArtifactSelection(f.article, [], (html) =>
      renderer.renderWithQA(html, { failOnQa: false }),
    );
    expect(result.accepted).toHaveLength(1);
    expect(result.accepted[0]!.evidence.artifact.payload.checkedCalculation).toBeDefined();
    expect(result.accepted[0]!.generationMeta.renderQa.passed).toBe(true);
    expect(JSON.stringify(f.plan)).toBe(before);
    const forged = structuredClone(f.article);
    const b = forged.content.contentPlan.objects[0]!.block;
    if (b.type !== 'example' || !b.check) throw Error('Expected calculation');
    b.check.expect = { monthlyDollars: 999 };
    expect(extractVisualArtifacts(forged)).toEqual([]);
  } finally {
    await renderer.close();
  }
}, 30000);
