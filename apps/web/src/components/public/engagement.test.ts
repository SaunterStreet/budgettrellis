import { expect, it } from 'vitest';
import { engagementBucket } from './engagement';
it('never fabricates a ten-second visit and reports only reached lower-bound buckets', () => {
  for (const n of [0, 2000, 9999]) expect(engagementBucket(n)).toBeNull();
  expect(engagementBucket(10000)).toBe(10);
  expect(engagementBucket(29999)).toBe(10);
  expect(engagementBucket(30000)).toBe(30);
  expect(engagementBucket(60000)).toBe(60);
});
