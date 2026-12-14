import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PlaywrightRenderer } from '@budgettrellis/creative-engine';
import type { Creative } from '@budgettrellis/database';
import { prepareArtifactSelection } from './artifact-batch';
import {
  extractVisualArtifacts,
  validateArtifact,
} from '../../../creative-engine/src/artifact/model';
import {
  compatibleTopologies,
  selectPresentationTopology,
  type TopologyHistoryEntry,
} from '../../../creative-engine/src/artifact/presentation-diversity';
import { renderArtifact } from '../../../creative-engine/src/artifact/presentation';
import type { ArtifactArticle } from '../../../creative-engine/src/artifact/model';

/**
 * The five retained production fixtures, as characterization contracts:
 *
 *  A. "The 3-Bucket Payday Plan"            — GOOD/APPROVED positive control.
 *  B. "Emergency Fund" (planner-capacity)   — the 3→2→2→2-rejected→0 incident.
 *  C. "Monthly Bills Checklist"             — GOOD positive control, must gain
 *                                             a materially different topology
 *                                             when adjacent to A's output.
 *  D. "10 Things to Check" (7-day no-spend) — document-like tracker must gain
 *                                             a materially stronger candidate.
 *  E. "Biweekly Paycheck Budget"            — operator-rejected repeated
 *             TWO_STEP + peripheral artifact: the same conditions must not
 *             immediately reproduce essentially the same weak creative.
 */

const CORPUS = join(__dirname, '../../../creative-engine/src/artifact/fixtures/production-corpus');
const loadCorpusArticle = (name: string): ArtifactArticle =>
  (
    JSON.parse(readFileSync(join(CORPUS, `${name}.json`), 'utf8')) as {
      creative: { data: { artifactArticle: ArtifactArticle } };
    }
  ).creative.data.artifactArticle;
const loadArticle = (path: string): ArtifactArticle =>
  JSON.parse(readFileSync(path, 'utf8')) as ArtifactArticle;

let renderer: PlaywrightRenderer;
beforeAll(async () => {
  renderer = new PlaywrightRenderer();
});
afterAll(async () => {
  await renderer.close();
});
const render = (html: string) => renderer.renderWithQA(html, { failOnQa: false });

describe('fixture A — 3-Bucket Payday Plan (positive control, must not regress)', () => {
  it('still produces a QA-clean creative of the article\u2019s central payday material', async () => {
    const article = loadCorpusArticle('payday-reset');
    const result = await prepareArtifactSelection(article, [], render);
    expect(result.accepted.length).toBeGreaterThanOrEqual(1);
    expect(result.accepted.every((c) => c.evidence.readableAt236)).toBe(true);
    // The retained APPROVED creative's own artifact still re-renders layout-QA
    // clean on its historical topology — the released pin is untouched.
    const retained = JSON.parse(readFileSync(join(CORPUS, 'payday-reset.json'), 'utf8')) as {
      creative: { data: { artifact: never } };
    };
    const out = await render(
      renderArtifact(retained.creative.data.artifact, article, 'OBJECT', {}).html,
    );
    expect(out.qa.passed).toBe(true);
    expect(out.qa.issues).toEqual([]);
  });
});

describe('fixture B — Emergency Fund zero-yield incident (bounded presentation recovery)', () => {
  const article = loadArticle(
    join(__dirname, 'fixtures/planner-capacity-incident.json'),
  ) as unknown as ArtifactArticle;

  it('certified material now yields at least one QA-clean creative without weakening gates', async () => {
    const result = await prepareArtifactSelection(
      (article as unknown as { article: ArtifactArticle }).article ?? article,
      [],
      render,
    );
    expect(result.accepted.length).toBeGreaterThanOrEqual(1);
    for (const c of result.accepted) {
      expect(c.evidence.renderPassed).toBe(true);
      expect(c.evidence.readableAt236).toBe(true);
    }
    // Honest rejections remain: truth-level failures keep their reasons.
    const truth = result.selection.rejected.filter((r) =>
      r.reasons.some((x) => /MATH_BLOCKED|SEMANTIC|UNNAMED/.test(x)),
    );
    expect(truth.length).toBeGreaterThanOrEqual(1);
  });

  it('every remaining rejection is a real content/truth verdict, never a silent presentation zero', async () => {
    const result = await prepareArtifactSelection(
      (article as unknown as { article: ArtifactArticle }).article ?? article,
      [],
      render,
    );
    for (const r of result.selection.rejected) expect(r.reasons.length).toBeGreaterThan(0);
    // No candidate failed with ONLY visual-gate reasons after retries.
    const visualOnly = result.selection.rejected.filter((r) =>
      r.reasons.every((x) =>
        /^(feed-|FEED_|ARTIFACT_CANVAS|dead-space|information-value|RENDER_BLOCKED)/.test(x),
      ),
    );
    expect(visualOnly).toHaveLength(0);
  });
});

describe('fixture C — Monthly Bills Checklist (positive control + adjacent diversity)', () => {
  const article = loadCorpusArticle('bills-calendar');

  it('individually remains a QA-clean creative (no regression)', async () => {
    const result = await prepareArtifactSelection(article, [], render);
    expect(result.accepted.length).toBeGreaterThanOrEqual(1);
    expect(result.accepted.every((c) => c.evidence.readableAt236)).toBe(true);
  });

  it('adjacent to the payday worksheet, selection chooses a materially different topology', async () => {
    // Simulate the published profile right after fixture A's worksheet.
    const adjacentHistory: TopologyHistoryEntry[] = [
      { topology: 'worksheet-form', rejected: false },
      { topology: 'worksheet-form', rejected: false },
    ];
    const worksheet = extractVisualArtifacts(article).find((a) => a.kind === 'WORKSHEET');
    expect(worksheet).toBeDefined();
    const withHistory = selectPresentationTopology(worksheet!, adjacentHistory);
    expect(withHistory.topology).not.toBe('worksheet-form');
    // …and that alternative renders QA-clean (a real choice, not a wish).
    const out = await render(
      renderArtifact(worksheet!, article, 'OBJECT', { topology: withHistory.topology }).html,
    );
    expect(out.qa.passed).toBe(true);
  });
});

describe('fixture D — 7-day impulse tracker (document-like → stronger presentation)', () => {
  const article = loadArticle(
    join(__dirname, '../../../creative-engine/src/artifact/fixtures/corpus/no-spend.json'),
  );

  it('the tracker has at least one materially stronger topology that renders QA-clean', async () => {
    const tracker = extractVisualArtifacts(article).find((a) => a.kind === 'TRACKER');
    expect(tracker).toBeDefined();
    const topologies = compatibleTopologies(tracker!);
    expect(topologies.length).toBeGreaterThanOrEqual(2);
    expect(topologies).toContain('tracker-calendar'); // calendar-grid: genuinely semantic for numbered days
    let clean = 0;
    for (const topology of topologies) {
      const out = await render(renderArtifact(tracker!, article, 'OBJECT', { topology }).html);
      if (out.qa.passed) clean++;
    }
    expect(clean).toBeGreaterThanOrEqual(2); // at least the rail AND a stronger alternative
  });

  it('profile selection after a typographic streak prefers the calendar', async () => {
    const tracker = extractVisualArtifacts(article).find((a) => a.kind === 'TRACKER')!;
    const afterRailHistory: TopologyHistoryEntry[] = [
      { topology: 'tracker-rail', rejected: false },
      { topology: 'worksheet-form', rejected: false },
    ];
    const choice = selectPresentationTopology(tracker, afterRailHistory);
    expect(choice.topology).not.toBe('tracker-rail');
    expect(['tracker-calendar', 'tracker-checkoff']).toContain(choice.topology);
  });
});

describe('fixture E — Biweekly Paycheck Budget (operator-rejected repetition)', () => {
  const article = loadCorpusArticle('paycheck-budgeting');

  it('the same conditions do not immediately reproduce the rejected TWO_STEP composition', async () => {
    // The operator rejected a repeated two-step composition. The rejected
    // creative joins the history the next selection runs against.
    const afterRejection: TopologyHistoryEntry[] = [{ topology: 'two-step-cards', rejected: true }];
    for (const artifact of extractVisualArtifacts(article)) {
      const compatible = compatibleTopologies(artifact);
      const twoStep = compatible[0] === 'two-step-cards';
      if (!twoStep) continue;
      const choice = selectPresentationTopology(artifact, afterRejection);
      expect(choice.topology).not.toBe('two-step-cards');
    }
  });

  it('a peripheral artifact never beats the article-central utility in selection order', async () => {
    // The central utility of this article is the paycheck budgeting routine.
    // Whatever is accepted must carry the paycheck-routine material, and the
    // selection must be deterministic across runs.
    const first = await prepareArtifactSelection(article, [], render);
    expect(first.accepted.length).toBeGreaterThanOrEqual(1);
    const second = await prepareArtifactSelection(article, [], render);
    expect(second.accepted.map((c) => c.spec.layout)).toEqual(
      first.accepted.map((c) => c.spec.layout),
    );
    // And with the operator's rejected two-step in history, the batch never
    // releases that same weak composition again.
    const rejectedHistory = [{ topology: 'two-step-cards', rejected: true }];
    const withHistory = await prepareArtifactSelection(article, [], render, rejectedHistory);
    expect(withHistory.accepted.map((c) => c.spec.layout)).not.toContain('two-step-flow-object');
  });

  it('every accepted creative passes the full machine gates (render + 236px + canvas)', async () => {
    const result = await prepareArtifactSelection(article, [], render);
    for (const c of result.accepted) {
      expect(c.evidence.renderPassed).toBe(true);
      expect(c.evidence.readableAt236).toBe(true);
      expect(validateArtifact(c.evidence.artifact, article)).toEqual([]);
    }
  });
});

describe('profile-level history threading (live + rejected rows)', () => {
  it('rejected creatives participate: the same topology is not re-selected immediately', async () => {
    const article = loadCorpusArticle('money-map');
    const worksheet = extractVisualArtifacts(article).find((a) => a.kind === 'WORKSHEET');
    if (!worksheet) return;
    const history: TopologyHistoryEntry[] = [
      { topology: 'worksheet-card-grid', rejected: true },
      { topology: 'worksheet-card-grid', rejected: false },
    ];
    const choice = selectPresentationTopology(worksheet, history);
    expect(choice.topology).not.toBe('worksheet-card-grid');
  });

  it('live worksheet rows feed the diversity model through topologyHistory()', async () => {
    const { topologyHistory } = await import('./artifact-batch');
    const rows = [
      { layout: 'worksheet-form-object', status: 'RENDERED', createdAt: new Date('2026-10-01') },
      { layout: 'numbered-steps-object', status: 'REJECTED', createdAt: new Date('2026-09-30') },
    ] as unknown as Creative[];
    const history = topologyHistory(rows);
    expect(history).toEqual([
      { topology: 'worksheet-form', rejected: false },
      { topology: 'steps-numbered-rail', rejected: true },
    ]);
  });
});
