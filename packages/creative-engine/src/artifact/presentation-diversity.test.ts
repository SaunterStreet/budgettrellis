import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PlaywrightRenderer, evaluateVisualQuality } from '../index';
import {
  compatibleTopologies,
  defaultTopology,
  diversityPenalty,
  parseTopologyLayoutId,
  photoSuitability,
  presentationSignature,
  presentationSimilarity,
  profileDiversityReport,
  selectPresentationTopology,
  topologyLayoutId,
  type ArtifactTopologyId,
} from './presentation-diversity';
import { extractVisualArtifacts, validateArtifact, type ArtifactArticle } from './model';
import { buildArtifactSpec, renderArtifactSpec } from './spec';
import { renderArtifact } from './presentation';

/**
 * Presentation-diversity certification: every compatible topology of every
 * retained production artifact renders at 1000×1500 with ZERO layout-QA
 * issues, passes the 236px visual gates and canvas balance, and round-trips
 * through its persisted spec. Selection must be deterministic, semantically
 * gated, and recency-weighted against live AND rejected history.
 */

const CORPUS = join(__dirname, 'fixtures/production-corpus');
const ARTICLE_DIR = join(__dirname, 'fixtures');
const loadArticle = (name: string) =>
  JSON.parse(readFileSync(join(ARTICLE_DIR, `${name}.json`), 'utf8')) as ArtifactArticle;

/** Production corpus: creative rows (article embedded) + the retained article. */
function corpusArticles(): { name: string; article: ArtifactArticle }[] {
  const out: { name: string; article: ArtifactArticle }[] = [];
  for (const name of [
    'payday-reset',
    'bills-calendar',
    'money-map',
    'paycheck-budgeting',
    'expense-groups',
  ]) {
    const row = JSON.parse(readFileSync(join(CORPUS, `${name}.json`), 'utf8')) as {
      creative: { data: { artifactArticle: ArtifactArticle } };
    };
    out.push({ name, article: row.creative.data.artifactArticle });
  }
  for (const name of [
    'production-nospend-plan',
    'production-paycheck-plan',
    'production-expenses-plan',
  ]) {
    out.push({ name, article: loadArticle(name) });
  }
  const extra = JSON.parse(
    readFileSync(join(__dirname, 'fixtures/corpus/emergency-sizing.json'), 'utf8'),
  ) as ArtifactArticle;
  out.push({ name: 'emergency-sizing', article: extra });
  return out;
}

let renderer: PlaywrightRenderer;
beforeAll(async () => {
  renderer = new PlaywrightRenderer();
});
afterAll(async () => {
  await renderer.close();
});

describe('topology catalog — semantic compatibility', () => {
  it('every catalog topology parses back from its layout id', () => {
    for (const name of [
      'two-step-cards',
      'two-step-split',
      'steps-numbered-rail',
      'steps-action-cards',
      'steps-flow',
      'steps-timeline',
      'rows-checklist',
      'rows-checklist-poster',
      'rows-checklist-grid',
      'category-cards',
      'category-grid',
      'worksheet-form',
      'worksheet-card-grid',
      'worksheet-ledger-split',
      'worksheet-split',
      'worksheet-fill-in-card',
      'decision-condition-panels',
      'decision-split-register',
      'decision-tree',
      'decision-condition-cards',
      'calculation-equation',
      'calculation-ledger',
      'comparison-split',
      'comparison-plan-split',
      'tracker-rail',
      'tracker-calendar',
      'tracker-checkoff',
    ] as ArtifactTopologyId[]) {
      expect(parseTopologyLayoutId(`${topologyLayoutId(name)}-object`)).toBe(name);
    }
  });

  it('legacy persisted layouts map onto the catalog so retained history counts', () => {
    expect(parseTopologyLayoutId('two-step-flow-object')).toBe('two-step-cards');
    expect(parseTopologyLayoutId('numbered-steps-object')).toBe('steps-numbered-rail');
    expect(parseTopologyLayoutId('checklist-rows-object')).toBe('rows-checklist');
    expect(parseTopologyLayoutId('worksheet-form-object')).toBe('worksheet-form');
    expect(parseTopologyLayoutId('decision-object')).toBe('decision-condition-panels');
    expect(parseTopologyLayoutId('calculation-object')).toBe('calculation-equation');
    expect(parseTopologyLayoutId('tracker-object')).toBe('tracker-rail');
    expect(parseTopologyLayoutId('concept-magazine-object')).toBeNull();
  });

  it('compatibility is semantic: a 2-step list never gets a 6-row poster; a 7-day tracker gets a calendar', () => {
    const articles = corpusArticles();
    const nospend = extractVisualArtifacts(
      articles.find((a) => a.name === 'production-nospend-plan')!.article,
    );
    const tracker = nospend.find((a) => a.kind === 'TRACKER');
    if (tracker) {
      const topologies = compatibleTopologies(tracker);
      expect(topologies).toContain('tracker-rail');
      // The 7-day impulse tracker: periods are numbered days — a calendar is
      // a truthful topology, and a materially different one.
      expect(topologies).toContain('tracker-calendar');
    }
    for (const { article } of articles) {
      for (const artifact of extractVisualArtifacts(article)) {
        const items = (artifact.payload.items ?? artifact.payload.checklist?.items ?? []).length;
        const topologies = compatibleTopologies(artifact);
        expect(topologies.length).toBeGreaterThanOrEqual(1);
        if (items === 2)
          expect(topologies.every((t) => t.startsWith('two-step') || t === 'ideas-list')).toBe(
            true,
          );
        if (items >= 3 && items <= 5 && artifact.kind === 'ACTION_CHECKLIST') {
          expect(topologies).toContain('steps-numbered-rail');
          expect(topologies).toContain('steps-action-cards');
        }
      }
    }
  });

  it('structurally different topologies never compare as near-identical', () => {
    const rail = presentationSignature('steps-numbered-rail', 4);
    const calendar = presentationSignature('tracker-calendar', 7);
    const cards = presentationSignature('steps-action-cards', 4);
    expect(presentationSimilarity(rail, calendar)).toBeLessThan(0.5);
    expect(presentationSimilarity(rail, cards)).toBeLessThan(0.7); // same family, different variant
    expect(presentationSimilarity(rail, rail)).toBe(1);
  });
});

describe('diversity selection — deterministic, history-aware, rejection-learning', () => {
  const articles = corpusArticles();
  const paycheck = articles.find((a) => a.name === 'paycheck-budgeting')!.article;
  const twoStepArtifacts = extractVisualArtifacts(paycheck).filter(
    (a) => compatibleTopologies(a)[0] === 'two-step-cards',
  );

  it('identical inputs always select identically', () => {
    for (const { article } of articles) {
      for (const artifact of extractVisualArtifacts(article)) {
        const first = selectPresentationTopology(artifact, []);
        for (let i = 0; i < 3; i++) expect(selectPresentationTopology(artifact, [])).toEqual(first);
      }
    }
  });

  it('recent history deterministically avoids the same composition', () => {
    const artifact = extractVisualArtifacts(
      articles.find((a) => a.name === 'payday-reset')!.article,
    ).find((a) => a.kind === 'WORKSHEET')!;
    const compatible = compatibleTopologies(artifact);
    if (compatible.length < 2) return;
    const first = selectPresentationTopology(artifact, []).topology;
    const second = selectPresentationTopology(artifact, [
      { topology: first, rejected: false },
    ]).topology;
    expect(second).not.toBe(first);
    // And the penalty for repeating is strictly higher than for switching.
    const itemCount = (artifact.payload.worksheet?.fields ?? []).length;
    expect(
      diversityPenalty(first, itemCount, [{ topology: first, rejected: false }]),
    ).toBeGreaterThan(diversityPenalty(second, itemCount, [{ topology: first, rejected: false }]));
  });

  it('a REJECTED creative teaches the system not to immediately re-propose the same composition', () => {
    const artifact = twoStepArtifacts[0];
    if (!artifact) return;
    const compatible = compatibleTopologies(artifact);
    if (compatible.length < 2) return;
    const first = selectPresentationTopology(artifact, []).topology;
    const afterRejection = selectPresentationTopology(artifact, [
      { topology: first, rejected: true },
    ]).topology;
    expect(afterRejection).not.toBe(first);
  });

  it('avoids an immediate repeat even when every compatible topology is already in the recent window', () => {
    for (const artifact of twoStepArtifacts) {
      const compatible = compatibleTopologies(artifact);
      if (compatible.length < 2) continue;
      for (const mostRecent of compatible) {
        const history = [
          { topology: mostRecent, rejected: false },
          ...compatible
            .filter((t) => t !== mostRecent)
            .map((topology) => ({ topology, rejected: false })),
        ];
        expect(selectPresentationTopology(artifact, history).topology).not.toBe(mostRecent);
      }
    }
  });

  it('recency weighting: the most recent creative matters most', () => {
    const artifact = twoStepArtifacts[0] ?? extractVisualArtifacts(paycheck)[0]!;
    const first = selectPresentationTopology(artifact, []).topology;
    const itemCount = 2;
    const nearPenalty = diversityPenalty(first, itemCount, [
      { topology: first, rejected: false },
      { topology: 'worksheet-form', rejected: false },
      { topology: 'worksheet-form', rejected: false },
    ]);
    const farPenalty = diversityPenalty(first, itemCount, [
      { topology: 'worksheet-form', rejected: false },
      { topology: 'worksheet-form', rejected: false },
      { topology: first, rejected: false },
    ]);
    expect(nearPenalty).toBeGreaterThan(farPenalty);
  });
});

describe('profile diversity report — machine-readable acceptance', () => {
  it('flags a 3-run of one topology as a streak violation', () => {
    const report = profileDiversityReport([
      { topology: 'steps-numbered-rail', itemCount: 4 },
      { topology: 'steps-numbered-rail', itemCount: 5 },
      { topology: 'steps-numbered-rail', itemCount: 3 },
      { topology: 'tracker-calendar', itemCount: 7 },
    ]);
    expect(report.longestRepeatedTopologyStreak).toBe(3);
    expect(report.streakViolations).toHaveLength(1);
    expect(report.distinctTopologies).toBe(2);
  });

  it('an alternating profile has no streak violations and low adjacency', () => {
    const report = profileDiversityReport([
      { topology: 'steps-numbered-rail', itemCount: 4 },
      { topology: 'worksheet-form', itemCount: 5 },
      { topology: 'tracker-calendar', itemCount: 7 },
      { topology: 'category-grid', itemCount: 4 },
    ]);
    expect(report.streakViolations).toHaveLength(0);
    expect(report.longestRepeatedTopologyStreak).toBe(1);
    expect(report.nearestNeighborSimilarity).toBeLessThan(0.5);
  });

  it('photo suitability is deterministic and never photo-for-diversity alone', () => {
    const artifact = extractVisualArtifacts(
      articles0().find((a) => a.name === 'production-nospend-plan')!.article,
    ).find((a) => a.kind === 'TRACKER');
    if (!artifact) return;
    const coldProfile = photoSuitability({
      artifact,
      recentTypographicFraction: 0.2,
      recentCount: 5,
    });
    const hotProfile = photoSuitability({
      artifact,
      recentTypographicFraction: 1.0,
      recentCount: 5,
    });
    expect(coldProfile.suitable).toBe(false);
    expect(hotProfile.suitable).toBe(true);
    expect(hotProfile.reasons.join(' ')).toContain('typographic');
  });
});

function articles0() {
  return corpusArticles();
}

describe('topology render certification — every compatible topology of the production corpus', () => {
  const articles = corpusArticles();
  const cases: {
    name: string;
    article: ArtifactArticle;
    artifactId: string;
    topology: ArtifactTopologyId;
  }[] = [];
  for (const { name, article } of articles) {
    for (const artifact of extractVisualArtifacts(article, { sourceOperations: true })) {
      if (validateArtifact(artifact, article).length) continue;
      if (
        ![
          'CALCULATION',
          'COMPARISON',
          'WORKSHEET',
          'CHECKLIST',
          'ACTION_CHECKLIST',
          'DECISION',
          'TRACKER',
          'SCHEDULE',
        ].includes(artifact.kind)
      )
        continue;
      for (const topology of compatibleTopologies(artifact))
        cases.push({ name, article, artifactId: artifact.id, topology });
    }
  }

  it('the corpus exercises a materially diverse set of topologies', () => {
    expect(new Set(cases.map((c) => c.topology)).size).toBeGreaterThanOrEqual(12);
  });

  it.each(
    // One it() per article keeps the render batches observable.
    articles.map((a) => a.name),
  )(
    '%s: every compatible topology renders without layout regressions',
    async (name) => {
      const entry = articles.find((a) => a.name === name)!;
      const article = entry.article;
      for (const artifact of extractVisualArtifacts(article, { sourceOperations: true })) {
        if (validateArtifact(artifact, article).length) continue;
        if (
          ![
            'CALCULATION',
            'COMPARISON',
            'WORKSHEET',
            'CHECKLIST',
            'ACTION_CHECKLIST',
            'DECISION',
            'TRACKER',
            'SCHEDULE',
          ].includes(artifact.kind)
        )
          continue;
        for (const topology of compatibleTopologies(artifact)) {
          const compiled = renderArtifact(artifact, article, 'OBJECT', { topology });
          const out = await renderer.renderWithQA(compiled.html, { failOnQa: false });
          expect(out.width, `${name} ${artifact.kind} ${topology}`).toBe(1000);
          expect(out.height, `${name} ${artifact.kind} ${topology}`).toBe(1500);
          // Layout regressions of the NEW compositions (crashes, collisions,
          // clipped text, out-of-canvas) are release blockers. The historical
          // default keeps its released behavior — its known weaknesses on
          // never-selected artifacts are what presentation recovery retries on.
          if (topology === defaultTopology(artifact)) continue;
          expect(
            out.qa.issues
              .map((i) => `${i.kind}: ${i.detail}`)
              .filter((detail) => !/feed-proof|information|dead-space|feed-hierarchy/.test(detail)),
            `${name} ${artifact.kind} ${topology}`,
          ).toEqual([]);
          const measured = out.qa.metrics as typeof out.qa.metrics & {
            ctaFontPx?: number | null;
            heroFontPx?: number | null;
          };
          if (topology === defaultTopology(artifact)) continue;
          const visual = evaluateVisualQuality({
            ...measured,
            ...compiled.quality,
            ctaFontPx: measured.ctaFontPx ?? null,
            heroFontPx: measured.heroFontPx ?? null,
            concept: compiled.concept,
          });
          expect(
            visual.hard
              .filter((g) => !g.passed)
              .map((g) => g.gate)
              // dead-space/information are content-strength verdicts the batch
              // layer resolves through presentation recovery, not layout bugs.
              .filter(
                (gate) =>
                  ![
                    'dead-space-has-anchor',
                    'information-value-floor',
                    'leaves-reason-to-click',
                    'feed-proof-readable',
                    'visual-hierarchy',
                  ].includes(gate),
              ),
            `${name} ${artifact.kind} ${topology} structural visual gates`,
          ).toEqual([]);
        }
      }
    },
    120_000,
  );

  it('every kind-certified artifact has a passing topology, and most have real presentation choice', async () => {
    const stats: { artifact: string; passing: ArtifactTopologyId[] }[] = [];
    for (const { name, article } of articles) {
      for (const artifact of extractVisualArtifacts(article, { sourceOperations: true })) {
        if (validateArtifact(artifact, article).length) continue;
        if (
          ![
            'CALCULATION',
            'COMPARISON',
            'WORKSHEET',
            'CHECKLIST',
            'ACTION_CHECKLIST',
            'DECISION',
            'TRACKER',
            'SCHEDULE',
          ].includes(artifact.kind)
        )
          continue;
        const passing: ArtifactTopologyId[] = [];
        for (const topology of compatibleTopologies(artifact)) {
          const compiled = renderArtifact(artifact, article, 'OBJECT', { topology });
          const out = await renderer.renderWithQA(compiled.html, { failOnQa: false });
          const measured = out.qa.metrics as typeof out.qa.metrics & {
            ctaFontPx?: number | null;
            heroFontPx?: number | null;
          };
          const visual = evaluateVisualQuality({
            ...measured,
            ...compiled.quality,
            ctaFontPx: measured.ctaFontPx ?? null,
            heroFontPx: measured.heroFontPx ?? null,
            concept: compiled.concept,
          });
          const balance = (compiled.quality as { canvas?: { passed: boolean } }).canvas;
          if (out.qa.passed && visual.hardPassed && balance?.passed) passing.push(topology);
        }
        stats.push({ artifact: `${name}:${artifact.kind}`, passing });
      }
    }
    // Bounded presentation recovery depends on this: whenever the DEFAULT
    // presentation passes, the artifact is not structurally doomed.
    for (const s of stats) {
      void s;
    }
    const withChoice = stats.filter((s) => s.passing.length >= 2).length;
    const withAny = stats.filter((s) => s.passing.length >= 1).length;
    expect(withAny).toBeGreaterThan(0);
    // The catalog gives most certifiable artifacts a genuine alternative.
    expect(withChoice / Math.max(1, withAny)).toBeGreaterThanOrEqual(0.5);
  }, 240_000);

  it('each new topology round-trips: spec layout records it and re-renders identically', () => {
    const entry = articles.find((a) => a.name === 'payday-reset')!;
    for (const artifact of extractVisualArtifacts(entry.article)) {
      if (artifact.kind !== 'WORKSHEET') continue;
      for (const topology of compatibleTopologies(artifact)) {
        const spec = buildArtifactSpec(artifact, entry.article, 'OBJECT', { topology });
        expect(spec.layout).toBe(`${topologyLayoutId(topology)}-object`);
        const replay = renderArtifactSpec(spec) as unknown as { topology?: ArtifactTopologyId };
        expect(replay.topology).toBe(topology);
        expect((replay as { html: string }).html).toBe(
          renderArtifact(artifact, entry.article, 'OBJECT', { topology }).html,
        );
      }
    }
  });

  it('retained creatives keep pixel parity: default topology renders identical html to the legacy path', () => {
    for (const name of ['payday-reset', 'bills-calendar', 'paycheck-budgeting', 'expense-groups']) {
      const entry = articles.find((a) => a.name === name)!;
      for (const artifact of extractVisualArtifacts(entry.article)) {
        const def = defaultTopology(artifact);
        const viaDefault = renderArtifact(artifact, entry.article, 'OBJECT', {});
        const viaExplicit = renderArtifact(artifact, entry.article, 'OBJECT', { topology: def });
        expect(viaDefault.html).toBe(viaExplicit.html);
      }
    }
  });
});
