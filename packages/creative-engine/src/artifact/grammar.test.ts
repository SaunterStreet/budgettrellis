import { describe, expect, it } from 'vitest';
import {
  canvasBalance,
  CANVAS_BALANCE_LIMITS,
  parseCategoryChips,
  presentationGrammar,
  articleHook,
} from './grammar';
import { extractVisualArtifacts, validateArtifact, type VisualArtifact } from './model';
import { renderArtifact } from './presentation';

import paycheck from './fixtures/production-paycheck-plan.json';

const twoStep = (() => {
  const found = extractVisualArtifacts(paycheck).find(
    (a) => a.kind === 'ACTION_CHECKLIST' && a.payload.items?.length === 2,
  );
  if (!found) throw new Error('paycheck fixture must contain the 2-step production artifact');
  return found;
})();

const items = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    label: `Prepare step number ${i + 1}`,
    detail: `with the article detail for step ${i + 1} included here`,
  }));

const artifactOf = (
  kind: VisualArtifact['kind'],
  payloadItems: { label: string; detail: string }[],
): VisualArtifact =>
  ({
    version: 'article-artifact@1',
    kind,
    purpose: 'test',
    articleIdentity: 'x',
    sources: [{ blockIndex: 0, hash: 'x' }],
    distinctnessKey: 'test',
    payload: { items: payloadItems },
    continuation: { kind: 'INSTRUCTIONS', blockIndices: [0], label: 'x' },
    id: 'test',
  }) as unknown as VisualArtifact;

describe('adaptive presentation grammar selection', () => {
  it('a two-step action list is a flow, not a shrunken checklist', () => {
    expect(presentationGrammar(twoStep).id).toBe('TWO_STEP_FLOW');
    expect(presentationGrammar(artifactOf('ACTION_CHECKLIST', items(2))).id).toBe('TWO_STEP_FLOW');
  });
  it('source-stated bucket categories become chips; guessed ones never do', () => {
    const chips = parseCategoryChips(twoStep.payload.items![1]!);
    expect(chips).toEqual([
      { name: 'fixed bills', examples: 'rent, insurance' },
      { name: 'variable essentials', examples: 'groceries, gas, utilities' },
      { name: 'everything else' },
    ]);
    // Count disagreement: "three buckets" over four parts must not parse.
    expect(
      parseCategoryChips({
        label: 'Group into three buckets',
        detail: 'one (a), two (b), three (c), four (d)',
      }),
    ).toBeNull();
    // No container word in the label: never chip-ify plain prose.
    expect(
      parseCategoryChips({ label: 'Write down the list', detail: 'one (a), two (b)' }),
    ).toBeNull();
  });
  it('3–5 ordered actions stay a numbered sequence; 6–8 become compact rows', () => {
    expect(presentationGrammar(artifactOf('ACTION_CHECKLIST', items(4))).id).toBe('NUMBERED_STEPS');
    expect(presentationGrammar(artifactOf('ACTION_CHECKLIST', items(5))).id).toBe('NUMBERED_STEPS');
    expect(presentationGrammar(artifactOf('ACTION_CHECKLIST', items(6))).id).toBe('CHECKLIST_ROWS');
    expect(presentationGrammar(artifactOf('ACTION_CHECKLIST', items(8))).id).toBe('CHECKLIST_ROWS');
  });
  it('short-label category payloads use category cards', () => {
    const groups = ['A', 'B', 'C', 'D'].map((g) => ({
      label: `Group ${g}`,
      detail: 'Recurring annual expenses (subscriptions, insurance, taxes)',
    }));
    expect(presentationGrammar(artifactOf('CHECKLIST', groups)).id).toBe('CATEGORY_CARDS');
    const longLabels = groups.map((g) => ({
      label: 'A very long label that no card grid should attempt',
      detail: g.detail,
    }));
    expect(presentationGrammar(artifactOf('CHECKLIST', longLabels)).id).toBe('IDEAS_LIST');
  });
  it('the production two-step render keeps every canonical character and passes plan-level 236px floors', () => {
    const rendered = renderArtifact(twoStep, paycheck);
    for (const item of twoStep.payload.items!) {
      // Compression splits each statement across a primary and a secondary
      // node; every word of the canonical sentence must still be rendered.
      const wordsIn = (text: string) =>
        new Set(
          text
            .toLowerCase()
            .replace(/[^a-z0-9]/g, ' ')
            .split(/\s+/)
            .filter((w) => w.length > 3),
        );
      const source = wordsIn(`${item.label} ${item.detail}`);
      const plain = rendered.html.replace(/<[^>]+>/g, ' ').replace(/&[^;]+;/g, ' ');
      for (const word of source) expect(plain.toLowerCase()).toContain(word);
    }
    expect(rendered.html).toContain('Fixed Bills');
    expect(rendered.html).toContain('Variable Essentials');
    expect(rendered.html).toContain('Everything Else');
    expect(validateArtifact(twoStep, paycheck)).toEqual([]);
    // Feed-size floors on the composed plan: every claim autofits no lower
    // than the 26px feed minimum, and at least two claims stay at 34px+.
    const claimNodes = rendered.plan.nodes.filter((n) =>
      ['step0', 'step1', 'chipname0', 'chipname1', 'chipname2', 'groupname0'].includes(n.id),
    );
    const steps = rendered.plan.nodes.filter((n) => n.id === 'step0' || n.id === 'step1');
    for (const node of claimNodes) expect(node.fitMin ?? 0).toBeGreaterThanOrEqual(26);
    expect(steps.filter((n) => (n.fitMax ?? 0) >= 34)).toHaveLength(2);
  });
  it('a partial artifact never claims completeness; full coverage may', () => {
    const html = renderArtifact(twoStep, paycheck).html;
    expect(html).toContain('Use the full routine in the article');
    expect(html).not.toContain('Read the full steps in the article');
    expect(twoStep.purpose).toBe('Start the article’s routine with these steps');
  });
});

describe('canvas balance separates intentional whitespace from dead canvas', () => {
  // Geometry of the measured production control: generic headline + two
  // checkbox rows with the lower 32% of the canvas inert.
  const controlGeometry = [
    { id: 'headline', box: { x: 0.08, y: 160 / 1500, w: 0.84, h: 250 / 1500 } },
    { id: 'item0', box: { x: 0.165, y: 445 / 1500, w: 0.725, h: 80 / 1500 } },
    { id: 'detail0', box: { x: 0.165, y: 530 / 1500, w: 0.725, h: 95 / 1500 } },
    { id: 'item1', box: { x: 0.165, y: 640 / 1500, w: 0.725, h: 80 / 1500 } },
    { id: 'detail1', box: { x: 0.165, y: 725 / 1500, w: 0.725, h: 95 / 1500 } },
    { id: 'cta', box: { x: 0.08, y: 1300 / 1500, w: 0.84, h: 70 / 1500 } },
    { id: 'url', box: { x: 0.08, y: 1390 / 1500, w: 0.84, h: 35 / 1500 } },
    { id: 'brand', box: { x: 0.08, y: 80 / 1500, w: 0.84, h: 40 / 1500 } },
  ];
  it('the production control geometry fails: packed top, inert bottom', () => {
    const verdict = canvasBalance(controlGeometry);
    expect(verdict.passed).toBe(false);
    expect(verdict.deadGap).toBeGreaterThan(CANVAS_BALANCE_LIMITS.maxDeadGap);
  });
  it('distributed content passes even when coverage is quiet', () => {
    const verdict = canvasBalance([
      { id: 'headline', box: { x: 0.08, y: 0.11, w: 0.84, h: 0.13 } },
      { id: 'card0', box: { x: 0.08, y: 0.3, w: 0.84, h: 0.19 } },
      { id: 'card1', box: { x: 0.08, y: 0.52, w: 0.84, h: 0.19 } },
      { id: 'chips', box: { x: 0.08, y: 0.74, w: 0.84, h: 0.1 } },
      { id: 'cta', box: { x: 0.08, y: 0.867, w: 0.84, h: 0.047 } },
    ]);
    expect(verdict.passed).toBe(true);
    expect(verdict.detail).toContain('content span');
  });
  it('a large intentional mid-canvas gap still fails as accidental dead canvas', () => {
    const verdict = canvasBalance([
      { id: 'headline', box: { x: 0.08, y: 0.1, w: 0.84, h: 0.2 } },
      { id: 'answer', box: { x: 0.08, y: 0.8, w: 0.84, h: 0.08 } },
      { id: 'cta', box: { x: 0.08, y: 0.867, w: 0.84, h: 0.047 } },
    ]);
    expect(verdict.passed).toBe(false);
  });
});

describe('hook derivation stays honest', () => {
  it('uses the article title pre-colon segment when short enough', () => {
    expect(articleHook('Paycheck Budgeting: How to Split Your Paycheck')).toBe(
      'Paycheck Budgeting',
    );
  });
  it('refuses pure numerics; long titles derive a hook from their own words', () => {
    // Long titles no longer fall through to shared generic copy (which read as
    // a live semantic duplicate across articles); a source-derived hook wins.
    expect(
      articleHook('A very long title segment that nobody should set at display size here'),
    ).toBe('A very long title');
    expect(articleHook('15 Expenses You Should Plan for Before They Become Emergencies')).toBe(
      '15 Expenses',
    );
    expect(articleHook('250: save more')).toBeNull();
  });
});
