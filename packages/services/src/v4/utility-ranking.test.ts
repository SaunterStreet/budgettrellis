import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rankArtifactUtility } from './utility-ranking';
import savingsChallenge from '../../../creative-engine/src/artifact/fixtures/production-savings-challenge-source.json';
import {
  extractVisualArtifacts,
  type ArtifactArticle,
  type VisualArtifact,
} from '../../../creative-engine/src/artifact/model';
const articleOf = (slug: string): ArtifactArticle =>
  JSON.parse(readFileSync(join(__dirname, 'fixtures/utility-promise', `${slug}.json`), 'utf8'));
const candidate = (
  kind: VisualArtifact['kind'],
  payload: VisualArtifact['payload'],
): VisualArtifact => ({
  version: 'article-artifact@1',
  id: 'test',
  kind,
  purpose: '',
  articleIdentity: '',
  distinctnessKey: 'test',
  sources: [{ blockIndex: 2, hash: '' }],
  payload,
  continuation: { kind: 'EXPLANATION', blockIndices: [2], label: '' },
});
describe('auditable promise ranking', () => {
  it('keeps the canonical tracker above a worksheet derived from an illustrative calculation', () => {
    const article = savingsChallenge as ArtifactArticle;
    const artifacts = extractVisualArtifacts(article, { sourceOperations: true });
    const tracker = artifacts.find((a) => a.payload.worksheet?.fields[0]?.label === 'Month')!;
    const illustrative = artifacts.find(
      (a) =>
        a.kind === 'WORKSHEET' &&
        a.payload.worksheet?.fields[0]?.hint === 'Illustrative calculation',
    )!;
    expect(rankArtifactUtility(illustrative, article).components.illustrative).toBe(-3);
    expect(rankArtifactUtility(tracker, article).components.illustrative).toBe(0);
    expect(rankArtifactUtility(tracker, article).score).toBeGreaterThan(
      rankArtifactUtility(illustrative, article).score,
    );
  });
  it('ranks the complete named category set above maintenance across titles', () => {
    const categories = candidate('CHECKLIST', {
      items: Array.from({ length: 12 }, (_, i) => ({
        label: `Expense ${i}`,
        detail: 'Annual insurance and car repairs',
      })),
    });
    const maintenance = candidate('ACTION_CHECKLIST', {
      items: [
        { label: "Add a 'Not Sure Yet' row", detail: 'and revisit it at your next payday.' },
        { label: 'Set a monthly review date', detail: 'to update the Months Until Due column.' },
      ],
    });
    for (const title of [
      '12 Expenses to Plan Ahead For',
      'Sinking Fund Categories: 12 Expenses Worth Planning For',
      'Twelve useful categories for planned expenses',
    ]) {
      const a = { id: 'test', title, content: { blocks: [] } };
      expect(rankArtifactUtility(categories, a).score).toBeGreaterThan(
        rankArtifactUtility(maintenance, a).score,
      );
    }
  });
  it('reads decision branches and comparison cells rather than only action items', () => {
    const decision = candidate('DECISION', {
      decision: {
        question: 'Needs vs wants spending filter',
        conditions: ['Essential for housing, health or work'],
        yes: 'Need',
        no: 'Want',
      },
    });
    const meta = candidate('ACTION_CHECKLIST', {
      items: [
        { label: 'Mark the genuinely gray rows', detail: 'and add a note column to the table.' },
        { label: 'Add a row', detail: 'and set a monthly review date.' },
      ],
    });
    const a = { id: 'test', title: 'Needs vs Wants: A Spending Filter', content: { blocks: [] } };
    expect(rankArtifactUtility(decision, a).score).toBeGreaterThan(
      rankArtifactUtility(meta, a).score,
    );
    expect(rankArtifactUtility(decision, a)).toEqual(rankArtifactUtility(decision, a));
  });
  it('does not fabricate utilities absent from retained canonical plans', () => {
    for (const slug of [
      'needs-vs-wants-a-simple-spending-filter-for-everyday-purchases',
      'sinking-fund-categories-12-expenses-worth-planning-for-ahead-of-time',
    ]) {
      const a = articleOf(slug),
        artifacts = extractVisualArtifacts(a, { sourceOperations: true });
      expect(artifacts.some((x) => ['DECISION', 'COMPARISON', 'CHECKLIST'].includes(x.kind))).toBe(
        false,
      );
    }
  });
  it('keeps the substantive payday routine above planner maintenance', () => {
    const a = articleOf('biweekly-paycheck-budget-a-simple-plan-for-two-paycheck-months');
    const ranked = extractVisualArtifacts(a).sort(
      (x, y) => rankArtifactUtility(y, a).score - rankArtifactUtility(x, a).score,
    );
    expect(JSON.stringify(ranked[0]!.payload)).toContain('confirm');
  });
});
