import { expect, it } from 'vitest';
import captured from './fixtures/critic-format-annotation.json';
import { criticSchemaV2, criticVerdict, creativeQuality } from './contracts';
it('accepts only the fixed JSON-mode annotation without altering the captured verdict', () => {
  const parsed = criticSchemaV2.parse(captured);
  expect(parsed).toEqual(captured);
  expect(criticVerdict(parsed)).toBe('PASS');
  expect(parsed.scrollStop).toBe('ADEQUATE');
  expect(
    creativeQuality({
      math: true,
      render: true,
      distinct: true,
      fresh: true,
      semantic: false,
      humanApproved: false,
      critic: { ...parsed, scrollStop: 'STRONG' },
    }),
  ).toBe('SEMANTIC_FIDELITY_BLOCKED');
  expect(() => criticSchemaV2.parse({ ...captured, type: 'publish' })).toThrow();
  expect(() => criticSchemaV2.parse({ ...captured, publish: true })).toThrow();
  expect(() => criticSchemaV2.parse({ ...captured, problems: ['UNKNOWN'] })).toThrow();
});

import reasonEvidence from './fixtures/critic-reason-evidence.json';
it('preserves issue-specific evidence and weak editorial findings without accepting arbitrary labels', () => {
  const parsed = criticSchemaV2.parse(reasonEvidence);
  expect(parsed).toEqual(reasonEvidence);
  expect(parsed.informationValue).toBe('LOW');
  expect(parsed.problems).toContain('GENERIC_LAYOUT');
  expect(criticVerdict(parsed)).toBe('REPAIR_RECOMMENDED');
  for (const dimension of ['UNKNOWN', 'FINANCIAL_CORRECTION', 'PUBLISH']) {
    expect(() =>
      criticSchemaV2.parse({
        ...reasonEvidence,
        evidence: [{ dimension, observation: 'Must remain a strict failure.' }],
      }),
    ).toThrow();
  }
});
