import { expect, it } from 'vitest';
import { project } from '@budgettrellis/config';
import { planDailyPins, type PlannableCreative } from './variation';
import { CREATIVE_FAMILIES } from './types';
import { deriveConcepts } from './concepts';
import { renderCreative } from './templates';
import { dateKeyInZone } from '@budgettrellis/shared';
const pool: PlannableCreative[] = CREATIVE_FAMILIES.flatMap((family, i) =>
  Array.from({ length: 5 }, (_, j) => ({
    id: `${i}-${j}`,
    articleId: `article-${j}`,
    family,
    hookType: `hook-${i % 5}`,
    templateKey: `${i}`,
  })),
);
it.each(['2026-03-08', '2026-11-01'])('plans within caps across DST %s', (key) => {
  const slots = planDailyPins(pool, project.planner, new Date(`${key}T12:00:00Z`));
  expect(slots).toHaveLength(10);
  expect(new Set(slots.map((s) => s.creativeId)).size).toBe(10);
  for (const field of ['articleId', 'family', 'hookType'] as const) {
    const counts = new Map<string, number>();
    for (const slot of slots) {
      const c = pool.find((c) => c.id === slot.creativeId)!;
      counts.set(c[field], (counts.get(c[field]) ?? 0) + 1);
    }
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(field === 'family' ? 2 : 3);
  }
  expect(slots.filter((s) => s.experimental)).toHaveLength(3);
  expect(slots.every((s) => dateKeyInZone(s.scheduledFor, project.planner.timezone) === key)).toBe(
    true,
  );
});
it('does not duplicate candidates to fill a small pool', () =>
  expect(planDailyPins([pool[0]!, { ...pool[0]! }], project.planner, new Date())).toHaveLength(1));
it('rejects absurd headlines instead of shrinking to 14px', () => {
  const spec = deriveConcepts({
    title: 'Savings guide',
    slug: 'guide',
    categoryName: 'Saving Money',
  })[0]!;
  expect(() =>
    renderCreative({
      ...spec,
      family: 'EDITORIAL',
      layout: 'magazine',
      headline: 'Extremely long headline '.repeat(50),
    }),
  ).toThrow(/fit/);
});
it('does not invent a list count or goal timeframe', () => {
  const specs = deriveConcepts({
    title: 'A $3,000 savings challenge',
    slug: 'challenge',
    categoryName: 'Saving Money',
  });
  expect(specs.some((s) => s.family === 'NUMBER_HOOK' || s.family === 'CALCULATOR')).toBe(false);
});
