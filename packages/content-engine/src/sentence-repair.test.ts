import { expect, it } from 'vitest';
import {
  quotedSentenceRepair,
  applySentenceRepair,
  removeRejectedSentence,
} from './sentence-repair';
import incident from './fixtures/development-plain32-context-qa.json';
it('a uniquely quoted defect changes only its unaccepted sentence, without changing neighboring text', () => {
  const c = incident.cases.find((c) => c.id === 'ar2-holdout-06')!,
    candidate = c.candidate['section-2']![0]!,
    reasons = c.failed['section-2']!.reasons;
  const repair = quotedSentenceRepair(candidate, reasons)!;
  expect(repair).toBeDefined();
  expect(repair.sentence).toContain('If the receipt bundles a hose with seeds');
  const result = applySentenceRepair(
    repair,
    'You could record which bed the equipment was intended for.',
  );
  expect(result).toBe(
    repair.before + 'You could record which bed the equipment was intended for.' + repair.after,
  );
  expect(candidate).toBe(c.candidate['section-2']![0]);
  // These helpers neither bind nor review this suggested sentence; normal QA must do that.
});
it('ambiguous, forged, incomplete and multi-sentence replacements cannot splice the draft', () => {
  for (const candidate of [
    'Check this item. Check this item.',
    'Ask Dr. Lee about this item.',
    'Check this item without punctuation',
    'The amount is 2.5. Check this item.',
    'Read "this item." before entering it.',
  ])
    expect(quotedSentenceRepair(candidate, ['Failure "this item"'])).toBeUndefined();
  expect(
    quotedSentenceRepair('Check your record. Keep the note.', ['Failure "foreign source"']),
  ).toBeUndefined();
  const r = quotedSentenceRepair('Check your record. Keep the note.', ['Failure "your record"'])!;
  for (const output of [
    '',
    'Check the record',
    'Check the record. Keep the note.',
    'New paragraph.\nAnother paragraph.',
  ])
    expect(applySentenceRepair(r, output)).toBeUndefined();
  expect(
    applySentenceRepair({ ...r, candidate: 'FORGED DRAFT' }, 'Check the wording.'),
  ).toBeUndefined();
  expect(applySentenceRepair(r, 'Check the wording.')).toBe('Check the wording. Keep the note.');
});

it('deletion is conservative about authority, scope, ambiguity and empty remaining copy', () => {
  const text = 'Read your record. An unsupported assertion follows. Keep your note.';
  expect(
    removeRejectedSentence(text, [
      'Source review UNSUPPORTED_CLAIM: "unsupported assertion" — Unowned assertion.',
    ]),
  ).toMatchObject({ after: 'Read your record. Keep your note.', reason: 'UNSUPPORTED_CLAIM' });
  for (const kind of [
    'SOURCE_SCOPE',
    'DECISION_SEMANTICS',
    'MISSING_PURPOSE',
    'CANONICAL_DUPLICATION',
  ])
    expect(
      removeRejectedSentence(text, [`Source review ${kind}: "unsupported assertion" — Failure.`]),
    ).toBeUndefined();
  expect(
    removeRejectedSentence('Unsupported assertion.', [
      'Source review UNSUPPORTED_CLAIM: "Unsupported assertion" — Failure.',
    ]),
  ).toBeUndefined();
  expect(
    removeRejectedSentence('Repeat this. Repeat this.', [
      'Source review REPETITION: "Repeat this" — Failure.',
    ]),
  ).toBeUndefined();
});
