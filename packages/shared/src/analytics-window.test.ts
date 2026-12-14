import { expect, it } from 'vitest';
import { analyticsDateWindow } from './dates';
it('uses exactly N UTC calendar days including today without dropping midnight rows', () => {
  const w = analyticsDateWindow(7, new Date('2026-10-01T23:59:59Z'));
  expect(w.gte.toISOString()).toBe('2026-09-25T00:00:00.000Z');
  expect(w.lt.toISOString()).toBe('2026-10-02T00:00:00.000Z');
  expect(w).toEqual(analyticsDateWindow(7, new Date('2026-10-01T00:00:00Z')));
  expect(() => analyticsDateWindow(0)).toThrow();
  expect(() => analyticsDateWindow(1.2)).toThrow();
});
