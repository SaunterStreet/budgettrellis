import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { prepareRetainedPlanRepair } from './retained-plan-repair';
import { readContentPlan, articlePlanIssues, compilePlanSelection, planHash } from './content-plan';
import type { Block } from './blocks';
import { extractVisualArtifacts, validateArtifact } from '../../creative-engine/src/artifact/model';
const load = (slug: string) =>
  JSON.parse(
    readFileSync(
      join(__dirname, '../../services/src/v4/fixtures/utility-promise', slug + '.json'),
      'utf8',
    ),
  );
const cases = [
  ['needs-vs-wants-a-simple-spending-filter-for-everyday-purchases', [10]],
  ['sinking-fund-categories-12-expenses-worth-planning-for-ahead-of-time', [23, 27, 31]],
] as const;
describe('exact retained-source plan revision', () => {
  for (const [slug, indices] of cases)
    it(`seals, rebuilds and preserves ${slug}`, () => {
      const a = load(slug);
      const old = readContentPlan(a.content.contentPlan);
      const before = structuredClone(a.content);
      const sources = indices.map((blockIndex) => ({
        blockIndex,
        block: a.content.blocks[blockIndex] as Block,
      }));
      const repaired = prepareRetainedPlanRepair(a, old.id, sources);
      const p = readContentPlan(repaired.content.contentPlan);
      expect(a.content).toEqual(before);
      expect(p.objects.length).toBe(old.objects.length + indices.length);
      expect(p.claims).toEqual(old.claims);
      expect(articlePlanIssues({ id: a.id, content: repaired.content })).toEqual([]);
      const rebuilt = compilePlanSelection(p.selection, {
        ...p.owner,
        topicTitle: p.topicTitle,
        brief: p.briefSnapshot,
        internalLinks: p.internalLinks,
      });
      expect(rebuilt).toEqual(p);
      const prose = (blocks: Record<string, unknown>[]) =>
        blocks.map(({ sourceObjectId: _s, quantitativeFactId: _q, ...b }) => b);
      expect(prose(repaired.content.blocks)).toEqual(prose(before.blocks));
      const central = extractVisualArtifacts({ ...a, content: repaired.content }).find(
        (x) => x.payload.utilityRole,
      );
      expect(central).toBeDefined();
      expect(central!.payload.items).toHaveLength(indices.length === 1 ? 3 : 12);
      if (indices.length === 3) expect(central!.sources.map((s) => s.blockIndex)).toEqual(indices);
    });
  it('rejects cross-article, forged source, changed source and stale plans', () => {
    const a = load(cases[0][0]);
    const old = readContentPlan(a.content.contentPlan);
    const sources = [{ blockIndex: 10, block: a.content.blocks[10] }];
    expect(() => prepareRetainedPlanRepair({ ...a, id: 'other' }, old.id, sources)).toThrow();
    expect(() => prepareRetainedPlanRepair(a, 'stale', sources)).toThrow();
    expect(() =>
      prepareRetainedPlanRepair(a, old.id, [
        {
          blockIndex: 10,
          block: { ...sources[0]!.block, items: ['Forged source', 'Other invented source'] },
        },
      ]),
    ).toThrow();
    const repaired = prepareRetainedPlanRepair(a, old.id, sources);
    const next = { ...a, content: repaired.content };
    const artifact = extractVisualArtifacts(next).find((x) => x.payload.utilityRole)!;
    const changed = structuredClone(next);
    changed.content.blocks[10].items[0] = 'Changed source';
    expect(articlePlanIssues(changed).length).toBeGreaterThan(0);
    expect(validateArtifact(artifact, changed)).not.toEqual([]);
    expect(validateArtifact(artifact, a)).toEqual(['STALE_ARTICLE']);
    const forged = structuredClone(next);
    forged.content.contentPlan.briefSnapshot.retainedSources![0]!.blockHash = planHash('forged');
    expect(() => readContentPlan(forged.content.contentPlan)).toThrow();
  });
});
