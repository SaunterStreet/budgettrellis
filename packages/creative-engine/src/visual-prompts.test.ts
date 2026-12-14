import { describe, expect, it } from 'vitest';
import { buildVisualPromptWithScene } from './visual-prompts';

/**
 * Scene diversity window (Phase 14 / regression item 17): the deterministic
 * scene picker must not repeat a recently used environment+framing+props
 * combo, and must stay deterministic for identical inputs.
 */
describe('buildVisualPromptWithScene recent-scene avoidance', () => {
  const input = {
    articleTitle: 'How to Save $5,000 in a Year',
    headline: 'Paid Every 2 Weeks? Save $192.31 Per Paycheck',
    angle: 'paycheck-math',
    strategy: 'RUNWAY_LIFESTYLE',
  };

  it('is deterministic for identical input and window', () => {
    const a = buildVisualPromptWithScene(input);
    const b = buildVisualPromptWithScene(input, { recentScenes: [a.sceneMeta] });
    expect(buildVisualPromptWithScene(input).prompt).toBe(a.prompt);
    expect(buildVisualPromptWithScene(input, { recentScenes: [a.sceneMeta] }).prompt).toBe(
      b.prompt,
    );
  });

  it('avoids a recently used scene combo (the woman+calculator+desk failure mode)', () => {
    const first = buildVisualPromptWithScene(input);
    const second = buildVisualPromptWithScene(
      { ...input, headline: 'Stop Saving Whatever Is Left Over', angle: 'automation' },
      { recentScenes: [first.sceneMeta] },
    );
    const combo = (s: { environment: string; framing: string; props: string }) =>
      `${s.environment}|${s.framing}|${s.props}`;
    expect(combo(second.sceneMeta)).not.toBe(combo(first.sceneMeta));
  });

  it('still yields a scene when the whole recent window is exhausted', () => {
    const many = Array.from(
      { length: 12 },
      (_, i) => buildVisualPromptWithScene({ ...input, headline: `h${i}` }).sceneMeta,
    );
    const next = buildVisualPromptWithScene(
      { ...input, headline: 'brand new headline' },
      { recentScenes: many },
    );
    expect(next.sceneMeta.environment).toBeTruthy();
    expect(next.prompt).toContain('no text');
  });

  it('keeps the F5 negative constraints (no text/numbers/charts) in every prompt', () => {
    const { prompt } = buildVisualPromptWithScene(input, { recentScenes: [] });
    expect(prompt).toMatch(/no text.*no numbers.*no charts/s);
  });
});
