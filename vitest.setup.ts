import { afterEach, beforeEach, vi } from 'vitest';

// Evidence fixtures carry real expiry dates. Pin "now" so the suite gives the same
// result on any day; tests that need another moment still call vi.setSystemTime().
const FIXED_NOW = new Date('2026-10-09T12:00:00.000Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(FIXED_NOW);
});

afterEach(() => {
  vi.useRealTimers();
});
