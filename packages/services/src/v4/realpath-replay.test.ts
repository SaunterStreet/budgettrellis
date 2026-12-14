import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PlaywrightRenderer } from '@budgettrellis/creative-engine';
import type { Creative } from '@budgettrellis/database';
import { prepareArtifactSelection, topologyHistory } from './artifact-batch';
import { artifactSelectionSummarySchema } from './artifact-workflow';
import { extractVisualArtifacts } from '../../../creative-engine/src/artifact/model';
import {
  compatibleTopologies,
  selectPresentationTopology,
} from '../../../creative-engine/src/artifact/presentation-diversity';
import type { ArtifactArticle } from '../../../creative-engine/src/artifact/model';

/**
 * REAL-PATH production replays — the four exact production articles from the
 * 2026-09-30 post-diversity incidents, run through the REAL
 * prepareArtifactSelection path (real Chromium render, real visual gates)
 * against the REAL retained creative history snapshot (103 rows), offline and
 * read-only: nothing is committed, no production content is touched.
 */
const DIR = join(__dirname, 'fixtures/realpath-replay');
const articleOf = (slug: string) =>
  JSON.parse(readFileSync(join(DIR, `article-${slug}.json`), 'utf8')) as ArtifactArticle;
const snapshotRows = JSON.parse(
  readFileSync(join(DIR, 'creatives-snapshot.json'), 'utf8'),
) as Creative[];
const HISTORY = ['REJECTED', 'ARCHIVED', 'SUPERSEDED'];
// Reject-and-rerun semantics: a supervised re-run of an article happens
// after its own previous creatives left live status, so the replay excludes
// the article's OWN live rows while keeping every other article's history.
const liveRows = (articleId?: string): Creative[] =>
  snapshotRows
    .filter((row) => !HISTORY.includes(row.status) && row.articleId !== articleId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
const rejectedRows = (): Creative[] =>
  snapshotRows
    .filter((row) => HISTORY.includes(row.status))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

let renderer: PlaywrightRenderer;
beforeAll(async () => {
  renderer = new PlaywrightRenderer();
});
afterAll(async () => {
  await renderer.close();
});
const render = (html: string) => renderer.renderWithQA(html, { failOnQa: false });

// The exact pre-incident history the 23:11 emergency-fund job saw: entries
// newer than the last worksheet, then the worksheet block (legacy names).
const incidentHistory = () => topologyHistory([...liveRows(), ...rejectedRows()]);

describe('replay 1 — Extra Money: no funnel schema crash (Zod incident)', () => {
  const article = articleOf('what-should-you-do-with-extra-money-a-simple-priority-plan');

  it('the exact production article produces a persisted-schema-valid funnel', async () => {
    const result = await prepareArtifactSelection(
      article,
      liveRows(article.id),
      render,
      incidentHistory(),
    );
    // Rebuild the report EXACTLY as generateArtifactBatch does and parse it
    // with the persisted schema — the exact operation that failed in production.
    const report = artifactSelectionSummarySchema.parse({
      version: 'artifact-selection@1',
      outcome: result.accepted.length ? 'SELECTED_FOR_REVIEW' : 'NO_QUALIFIED_OUTPUT',
      funnel: result.funnel,
      considered: result.selection.considered,
      rendered: result.renderedCandidates,
      selected: result.accepted.length,
      maxFinals: 3,
      rejected: result.selection.rejected.map((r) => ({
        candidateId: r.id,
        reason: r.reasons.join('; ').slice(0, 400),
      })),
    });
    const persistedFunnel = report.funnel;
    expect(persistedFunnel).toBeDefined();
    expect(persistedFunnel!.rendered).toBeLessThanOrEqual(report.considered);
    // Units are candidates; attempts (incl. retries) are modeled separately.
    expect(persistedFunnel!.presentationAttempts).toBeGreaterThanOrEqual(persistedFunnel!.rendered);
    if (result.funnel.presentationRetries > 0)
      expect(persistedFunnel!.presentationAttempts).toBeGreaterThan(persistedFunnel!.rendered);
  });
});

describe('replay 2 — Build Savings or Pay Debt: selection completes; commit stays minimal', () => {
  const article = articleOf('build-savings-or-pay-down-debt-first-a-practical-decision-guide');

  it('the exact production article runs the full selection path without infrastructure failure', async () => {
    const result = await prepareArtifactSelection(
      article,
      liveRows(article.id),
      render,
      incidentHistory(),
    );
    expect(result.funnel.rendered).toBeLessThanOrEqual(result.funnel.interpretations);
    expect(() =>
      artifactSelectionSummarySchema.parse({
        version: 'artifact-selection@1',
        outcome: result.accepted.length ? 'SELECTED_FOR_REVIEW' : 'NO_QUALIFIED_OUTPUT',
        funnel: result.funnel,
        considered: result.selection.considered,
        rendered: result.renderedCandidates,
        selected: result.accepted.length,
        maxFinals: 3,
        rejected: result.selection.rejected.map((r) => ({
          candidateId: r.id,
          reason: r.reasons.join('; ').slice(0, 400),
        })),
      }),
    ).not.toThrow();
  }, 60_000);
});

describe('replay 3 — Emergency Fund: no blind legacy worksheet-form repeat', () => {
  const article = articleOf(
    'how-much-emergency-fund-do-you-actually-need-build-your-target-se-by-step'.replace(
      'se-by-step',
      'step-by-step',
    ),
  );

  it('with the exact incident history and >1 compatible topology, worksheet-form is not re-selected', () => {
    const worksheet = extractVisualArtifacts(article).find((a) => a.kind === 'WORKSHEET');
    expect(worksheet).toBeDefined();
    const compatible = compatibleTopologies(worksheet!);
    expect(compatible.length).toBeGreaterThan(1);
    const choice = selectPresentationTopology(worksheet!, incidentHistory());
    expect(choice.topology).not.toBe('worksheet-form');
  });

  it('the full real selection path releases a QA-clean creative in a materially different topology', async () => {
    const result = await prepareArtifactSelection(
      article,
      liveRows(article.id),
      render,
      incidentHistory(),
    );
    expect(result.accepted.length).toBeGreaterThanOrEqual(1);
    const layouts = result.accepted.map((c) => c.spec.layout);
    expect(layouts).not.toContain('worksheet-form-object');
    for (const c of result.accepted) {
      expect(c.evidence.renderPassed).toBe(true);
      expect(c.evidence.readableAt236).toBe(true);
    }
  });
});

describe('replay 4 — Biweekly Paycheck: positive control holds', () => {
  const article = articleOf('biweekly-paycheck-budget-a-simple-plan-for-two-paycheck-months');

  it('keeps the central-utility selection and a materially different composition', async () => {
    const result = await prepareArtifactSelection(
      article,
      liveRows(article.id),
      render,
      incidentHistory(),
    );
    expect(result.accepted.length).toBeGreaterThanOrEqual(1);
    // Not the operator-rejected repeated composition.
    expect(result.accepted.map((c) => c.spec.layout)).not.toContain('two-step-flow-object');
    for (const c of result.accepted) {
      expect(c.evidence.renderPassed).toBe(true);
      expect(c.evidence.readableAt236).toBe(true);
    }
  });
});

describe('sequential real-path replay — 10+ articles, production history semantics', () => {
  const corpus = join(
    __dirname,
    '../../../creative-engine/src/artifact/fixtures/production-corpus',
  );
  const loadCorpusArticle = (name: string): ArtifactArticle =>
    (
      JSON.parse(readFileSync(join(corpus, `${name}.json`), 'utf8')) as {
        creative: { data: { artifactArticle: ArtifactArticle } };
      }
    ).creative.data.artifactArticle;

  it('accumulates history exactly like production and records the actual chosen topology sequence', async () => {
    const sequence: { article: string; topologies: string[] }[] = [];
    // Start from the REAL production history, then process articles in
    // sequence — each batch's released creatives join live history, exactly
    // like generateArtifactBatch's topologyHistory([...live, ...rejected]).
    const rows: Creative[] = [...snapshotRows];
    const articles: { name: string; article: ArtifactArticle }[] = [
      {
        name: 'prod:extra-money',
        article: articleOf('what-should-you-do-with-extra-money-a-simple-priority-plan'),
      },
      {
        name: 'prod:build-savings-or-pay-debt',
        article: articleOf('build-savings-or-pay-down-debt-first-a-practical-decision-guide'),
      },
      {
        name: 'prod:emergency-fund',
        article: articleOf(
          'how-much-emergency-fund-do-you-actually-need-build-your-target-step-by-step',
        ),
      },
      {
        name: 'prod:biweekly-paycheck',
        article: articleOf('biweekly-paycheck-budget-a-simple-plan-for-two-paycheck-months'),
      },
      { name: 'corpus:payday-reset', article: loadCorpusArticle('payday-reset') },
      { name: 'corpus:bills-calendar', article: loadCorpusArticle('bills-calendar') },
      { name: 'corpus:money-map', article: loadCorpusArticle('money-map') },
      { name: 'corpus:paycheck-budgeting', article: loadCorpusArticle('paycheck-budgeting') },
      { name: 'corpus:expense-groups', article: loadCorpusArticle('expense-groups') },
      {
        name: 'corpus:no-spend',
        article: JSON.parse(
          readFileSync(
            join(__dirname, '../../../creative-engine/src/artifact/fixtures/corpus/no-spend.json'),
            'utf8',
          ),
        ) as ArtifactArticle,
      },
      {
        name: 'corpus:savings-challenge',
        article: JSON.parse(
          readFileSync(
            join(
              __dirname,
              '../../../creative-engine/src/artifact/fixtures/corpus/savings-challenge.json',
            ),
            'utf8',
          ),
        ) as ArtifactArticle,
      },
      {
        name: 'corpus:spending-swaps',
        article: JSON.parse(
          readFileSync(
            join(
              __dirname,
              '../../../creative-engine/src/artifact/fixtures/corpus/spending-swaps.json',
            ),
            'utf8',
          ),
        ) as ArtifactArticle,
      },
      {
        name: 'corpus:emergency-sizing',
        article: JSON.parse(
          readFileSync(
            join(
              __dirname,
              '../../../creative-engine/src/artifact/fixtures/corpus/emergency-sizing.json',
            ),
            'utf8',
          ),
        ) as ArtifactArticle,
      },
      {
        name: 'fixture:nospend-plan',
        article: JSON.parse(
          readFileSync(
            join(
              __dirname,
              '../../../creative-engine/src/artifact/fixtures/production-nospend-plan.json',
            ),
            'utf8',
          ),
        ) as ArtifactArticle,
      },
      {
        name: 'fixture:expenses-plan',
        article: JSON.parse(
          readFileSync(
            join(
              __dirname,
              '../../../creative-engine/src/artifact/fixtures/production-expenses-plan.json',
            ),
            'utf8',
          ),
        ) as ArtifactArticle,
      },
      {
        name: 'fixture:paycheck-plan',
        article: JSON.parse(
          readFileSync(
            join(
              __dirname,
              '../../../creative-engine/src/artifact/fixtures/production-paycheck-plan.json',
            ),
            'utf8',
          ),
        ) as ArtifactArticle,
      },
      {
        name: 'fixture:sinking-fund',
        article: JSON.parse(
          readFileSync(
            join(__dirname, '../../../creative-engine/src/artifact/fixtures/sinking-fund.json'),
            'utf8',
          ),
        ) as ArtifactArticle,
      },
    ];
    const released: string[] = [];
    let zeroYield = 0;
    // Reject-and-rerun semantics, exactly as production: an article's
    // supervised re-run happens after ITS OWN creatives left live status
    // (operator reject) — so each production article's own rows are
    // tombstoned by articleId before its re-run. Tombstones never block a
    // supervised re-run; OTHER articles' values stay live and blocking.
    for (const { article } of articles) {
      for (const row of rows)
        if (row.articleId === article.id && row.status !== 'REJECTED') row.status = 'REJECTED';
    }
    for (const { name, article } of articles) {
      const live = rows
        .filter((row) => !HISTORY.includes(row.status))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const rejected = rows
        .filter((row) => HISTORY.includes(row.status))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const history = topologyHistory([...live.slice(0, 301), ...rejected.slice(0, 12)]);
      const result = await prepareArtifactSelection(article, live, render, history);
      const topologies = result.accepted.map((c) => {
        const layout = c.spec.layout;
        return layout.replace(/-object$/, '');
      });
      sequence.push({ article: name, topologies });
      released.push(...topologies);
      if (!result.accepted.length) zeroYield++;
      // Join production-shaped rows so the NEXT batch sees them (createdAt now).
      const stamp = new Date();
      result.accepted.forEach((c, i) =>
        rows.push({
          id: `replay-${name}-${i}`,
          articleId: article.id,
          status: 'RENDERED',
          layout: c.spec.layout,
          headline: c.spec.headline,
          subtitle: c.spec.subtitle,
          family: c.spec.family,
          hookType: c.spec.hookType,
          templateKey: c.spec.templateKey,
          data: c.spec.data,
          generationMeta: c.generationMeta,
          createdAt: new Date(stamp.getTime() + i),
        } as unknown as Creative),
      );
    }
    // The reusable production benchmark writes evidence outside source fixtures.
    // Unit tests must never rewrite retained characterization data.

    // Acceptance measurements on what production selection ACTUALLY chose.
    const unique = new Set(released).size;
    let streak = 1,
      longest = 1;
    for (let i = 1; i < released.length; i++) {
      if (released[i] === released[i - 1]) {
        streak++;
        longest = Math.max(longest, streak);
      } else streak = 1;
    }
    expect(articles.length).toBeGreaterThanOrEqual(14);
    expect(released.length).toBeGreaterThanOrEqual(10);
    expect(unique).toBeGreaterThanOrEqual(6);
    expect(longest).toBeLessThanOrEqual(2); // ≤ 2 consecutive same material topology
    expect(zeroYield).toBeLessThanOrEqual(articles.length / 2); // honest zeros, not the norm
  }, 600_000);
});
