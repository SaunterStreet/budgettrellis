import { expect, it } from 'vitest';
import { compileDecisionMap, decisionMapSourceIssues, type DecisionMap } from './decision-map';

const map: DecisionMap = {
  version: 'decision-map@2',
  inputs: ['Pass covers every planned visit', 'Pass has the lower confirmed cost'],
  cases: [
    { answers: [true, true], choice: 'Choose the pass' },
    { answers: [true, false], choice: 'Pay per visit' },
    { answers: [false, true], choice: 'Pay per visit' },
    { answers: [false, false], choice: 'Pay per visit' },
  ],
  unknownOutcome: 'Confirm coverage and prices before deciding',
};
it('owns all three outcomes and prioritizes unknown inputs before confirmed branches', () => {
  const table = compileDecisionMap(map);
  expect(table.rows[0]).toEqual([
    'Any required input is unknown',
    map.version === 'decision-map@2' ? map.unknownOutcome : '',
  ]);
  expect(new Set(table.rows.map((r) => r[1])).size).toBe(3);
  expect(decisionMapSourceIssues(map, table)).toEqual([]);
  expect(decisionMapSourceIssues(map, { ...table, rows: table.rows.slice(1) })).not.toEqual([]);
  expect(
    decisionMapSourceIssues(map, {
      ...table,
      rows: table.rows.map((r, i) => (i ? r : [r[0], 'Choose the pass'])),
    }),
  ).not.toEqual([]);
});
it('preserves historical maps without an unknown action byte-for-byte', () => {
  const { unknownOutcome: _, ...legacy } = map as Extract<
    DecisionMap,
    { version: 'decision-map@2' }
  >;
  expect(compileDecisionMap(legacy)).toEqual({
    type: 'table',
    columns: ['If', 'Choose'],
    caption: 'First match; else unresolved.',
    rows: [
      [
        'Pass covers every planned visit: Yes AND Pass has the lower confirmed cost: Yes',
        'Choose the pass',
      ],
      [
        '(Pass has the lower confirmed cost: No) OR (Pass covers every planned visit: No)',
        'Pay per visit',
      ],
    ],
  });
});
it.each(['Confirm coverage and', 'Choose the pass'])(
  'rejects incomplete or undifferentiated unknown action %s',
  (unknownOutcome) => {
    expect(() => compileDecisionMap({ ...map, unknownOutcome })).toThrow();
  },
);
