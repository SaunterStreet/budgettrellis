import { describe, expect, it, vi } from 'vitest';
import * as artifactModel from './model';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractVisualArtifacts, type ArtifactArticle } from './model';
import { renderArtifact } from './presentation';
import { compatibleTopologies } from './presentation-diversity';
import { articleHook } from './grammar';
import { decomposeActionSet } from './presentation-copy';
const articleOf = (slug: string): ArtifactArticle =>
  JSON.parse(
    readFileSync(
      join(__dirname, '../../..', 'services/src/v4/fixtures/utility-promise', `${slug}.json`),
      'utf8',
    ),
  );
describe('retained production copy contracts', () => {
  it('matches decision language to all visible conditions in every compatible topology', () => {
    // Isolate the presentation contract. Retained-production provenance is
    // checked without mocks by the exact-source debt regression below.
    const validation = vi.spyOn(artifactModel, 'validateArtifact').mockReturnValue([]);
    try {
      const a = articleOf('build-savings-or-pay-down-debt-first-a-practical-decision-guide');
      const original = extractVisualArtifacts(a).find((x) => x.kind === 'DECISION')!;
      for (const count of [1, 2]) {
        const artifact = structuredClone(original);
        const d = artifact.payload.decision!;
        const conditions = [...d.conditions, ...d.noConditions!].slice(0, count);
        d.conditions = conditions;
        delete d.noConditions;
        for (const topology of compatibleTopologies(artifact)) {
          const nodes = renderArtifact(artifact, a, 'OBJECT', { topology }).plan.nodes;
          expect(nodes.some((n) => n.text === '?')).toBe(false);
          for (const condition of conditions)
            expect(nodes.some((n) => n.text === condition)).toBe(true);
          const labels = nodes
            .map((n) => n.text)
            .filter(Boolean)
            .join(' ');
          if (count === 1) expect(labels).not.toMatch(/YES TO ALL|ALL YES|ANY NO/);
          else expect(labels).toMatch(/YES TO ALL|ALL YES/);
        }
      }
    } finally {
      validation.mockRestore();
    }
  });
  it('fails closed rather than dropping decision conditions beyond topology capacity', () => {
    const validation = vi.spyOn(artifactModel, 'validateArtifact').mockReturnValue([]);
    try {
      const a = articleOf('build-savings-or-pay-down-debt-first-a-practical-decision-guide');
      const artifact = structuredClone(
        extractVisualArtifacts(a).find((x) => x.kind === 'DECISION')!,
      );
      delete artifact.payload.decision!.noConditions;
      artifact.payload.decision!.conditions = Array(5).fill(
        artifact.payload.decision!.conditions[0],
      );
      expect(() =>
        renderArtifact(artifact, a, 'OBJECT', { topology: 'decision-condition-cards' }),
      ).toThrow('all decision conditions must be visible');
    } finally {
      validation.mockRestore();
    }
  });
  it('uses one decomposition mode for every comparable sibling', () => {
    const rows = [
      { label: 'List every bill', detail: 'due in the next seven days.' },
      { label: 'Mark each one', detail: "as 'already covered' or 'needs money moved'." },
      { label: 'Check for anything', detail: 'that auto-pays from an account you just looked at.' },
    ];
    const parts = decomposeActionSet(rows);
    expect(parts.every((x) => x === null) || parts.every((x) => x !== null)).toBe(true);
    expect(decomposeActionSet(rows, () => false)).toEqual([null, null, null]);
  });
  for (const slug of [
    'the-5-minute-weekly-money-reset-what-to-check-every-sunday',
    'biweekly-paycheck-budget-a-simple-plan-for-two-paycheck-months',
  ]) {
    it(`keeps ${slug} sibling typography coherent in all compatible presentations`, () => {
      const a = articleOf(slug);
      for (const artifact of extractVisualArtifacts(a).filter((x) => x.kind === 'ACTION_CHECKLIST'))
        for (const topology of compatibleTopologies(artifact)) {
          const render = renderArtifact(artifact, a, 'OBJECT', { topology });
          const details = render.plan.nodes.filter((n) =>
            /^(?:stepdetail|itemdetail)\d+$/.test(n.id),
          );
          expect([0, artifact.payload.items!.length]).toContain(details.length);
        }
    });
  }
  it('keeps BOTH source rows of the rejected debt decision visible', () => {
    const a = articleOf('build-savings-or-pay-down-debt-first-a-practical-decision-guide');
    const artifact = extractVisualArtifacts(a).find((x) => x.kind === 'DECISION')!;
    expect(artifact.payload.decision!.noConditions).toEqual([
      'Your savings buffer covers at least one month of essential expenses and you carry only low-interest or no debt',
    ]);
    const r = renderArtifact(artifact, a);
    expect(r.plan.nodes.some((n) => n.text === '?')).toBe(false);
    expect(r.plan.nodes.some((n) => n.text === 'OTHERWISE')).toBe(false);
    expect(r.plan.nodes.find((n) => n.id === 'noCondition0')?.text).toContain(
      'low-interest or no debt',
    );
  });
  it('keeps a timing prefix as context while sibling primaries remain actions', () => {
    const items = [
      {
        label: 'On deposit day',
        detail: 'confirm the amount landed, then open your paycheck template.',
        sourceText: 'On deposit day: confirm the amount landed, then open your paycheck template.',
      },
      { label: 'Pay or schedule the bills due', detail: 'before your next check.' },
      { label: 'Move the savings amount to a', detail: 'separate account immediately.' },
    ];
    const parts = decomposeActionSet(items);
    if (parts[0]) expect(parts[0].primary).not.toMatch(/^On deposit day/i);
    expect(parts.every((x) => x === null) || parts.every((x) => x !== null)).toBe(true);
  });

  it('keeps the numeric Monthly Bills instruction as full wrapping source prose', () => {
    const a = articleOf('monthly-bills-checklist-what-to-pay-review-and-plan-for');
    const artifact = extractVisualArtifacts(a).find((x) =>
      JSON.stringify(x.payload).includes('12-month view'),
    )!;
    const r = renderArtifact(artifact, a, 'OBJECT', { topology: 'steps-numbered-rail' });
    const node = r.plan.nodes.find((n) => n.text?.includes('12-month view'));
    expect(node?.kind).toBe('TEXT');
    expect(node?.text).toContain('set aside money for non-monthly bills.');
  });
  it('never leaves the observed title hooks on a connective or an objectless verb', () => {
    expect(articleHook('10 Things to Check Before You Buy Something You Didn’t Plan For')).toBe(
      '10 Things to Check',
    );
    expect(
      articleHook('10 Spending Swaps That Help You Spend Less Without Feeling Deprived'),
    ).not.toMatch(/\bthat$/i);
    expect(
      articleHook('How Much Emergency Fund Do You Actually Need? Build Your Target Step by Step'),
    ).toBe('Emergency Fund');
  });
});
