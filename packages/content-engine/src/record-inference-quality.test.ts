import { expect, it } from 'vitest';
import incident from './fixtures/development-record-inferences.json';
import { readContentPlan } from './content-plan';
import { readerCopyQualityIssues } from './reader-copy-quality';
it('retained payer and budget-pattern inferences fail only the new prose contract', () => {
  for (const c of incident.cases) {
    const old = readContentPlan(c.plan),
      current = structuredClone(old);
    current.briefSnapshot.contentPackage!.narrativeOutput = 'plain-slot@32'; // Dispatch probe only.
    const reason = c.id === 'ar2-holdout-06' ? 'Payer status' : 'priorities or values';
    expect(readerCopyQualityIssues(c.text, current).join(' ')).toContain(reason);
    expect(readerCopyQualityIssues(c.text, old).join(' ')).not.toContain(reason);
  }
});
it('questions and explicit reader scope choices do not infer scope from the payer', () => {
  const old = readContentPlan(incident.cases[0]!.plan),
    p = structuredClone(old);
  p.briefSnapshot.contentPackage!.narrativeOutput = 'plain-slot@32';
  for (const text of [
    'If you choose to track your personal share, describe that scope in your own record.',
    'When you paid for the whole group, does the record describe project expense or your personal share?',
    'Check whether the recorded amount concerns the project or your own costs.',
  ])
    expect(readerCopyQualityIssues(text, p).join(' ')).not.toContain('Payer status');
});
