import { describe, expect, it } from 'vitest';
import article from './fixtures/sinking-fund.json';
import { extractVisualArtifacts, type VisualArtifact } from './model';
import { artifactUsefulValueIdentity, equivalentLiveArtifact } from './equivalence';
const artifacts = extractVisualArtifacts(article);
const calculation = artifacts.find((a) => a.kind === 'CALCULATION')!;
const clone = (): VisualArtifact => structuredClone(calculation);
describe('useful artifact live equivalence', () => {
  it('does not exhaust calculation family across all articles', () => {
    const next = clone();
    next.payload.facts!.goalDollars *= 2;
    expect(equivalentLiveArtifact(next, 'next', calculation, 'first')).toBe(false);
  });
  it('still rejects amount variants within one article', () => {
    const next = clone();
    next.payload.facts!.goalDollars *= 2;
    expect(equivalentLiveArtifact(next, 'same', calculation, 'same')).toBe(true);
  });
  it('does not count equivalent monthly/yearly/paycheck representations as fresh value', () => {
    const next = clone();
    next.payload.facts!.targets.reverse();
    next.id = 'other';
    next.articleIdentity = 'new revision';
    next.purpose = 'A different headline';
    expect(equivalentLiveArtifact(next, 'next', calculation, 'first')).toBe(true);
  });
  it('ignores article identity and cosmetic metadata when equivalent content is copied', () => {
    const comparison = artifacts.find((a) => a.kind === 'COMPARISON')!;
    const next = structuredClone(comparison);
    next.id = 'new';
    next.distinctnessKey = 'renamed';
    next.kind = 'CHECKLIST';
    next.sources = [];
    expect(artifactUsefulValueIdentity(next)).toBe(artifactUsefulValueIdentity(comparison));
  });
  it('does not exhaust different table information sharing a source and family key', () => {
    const comparison = artifacts.find((a) => a.kind === 'COMPARISON')!;
    const next = structuredClone(comparison);
    next.payload.rows![0]![1] = 'A genuinely different source-backed choice';
    expect(equivalentLiveArtifact(next, 'same', comparison, 'same')).toBe(false);
  });
  it('does not exhaust a different useful question from a shared source', () => {
    const comparison = artifacts.find((a) => a.kind === 'COMPARISON')!;
    const decision = {
      ...structuredClone(comparison),
      kind: 'DECISION',
      payload: {
        decision: {
          question: 'Does this qualify?',
          conditions: ['Unexpected', 'Necessary', 'Urgent'],
          yes: 'Qualifies',
          no: 'Does not qualify',
        },
      },
    } as VisualArtifact;
    expect(equivalentLiveArtifact(decision, 'same', comparison, 'same')).toBe(false);
  });
  it('keeps copied actions occupied when reordered across a mature history', () => {
    const checklist = {
      ...clone(),
      kind: 'ACTION_CHECKLIST',
      payload: {
        checklist: {
          items: [
            { label: 'Open', detail: 'Open a savings account' },
            { label: 'Save', detail: 'Transfer on payday' },
          ],
        },
      },
    } as VisualArtifact;
    const reordered = structuredClone(checklist);
    reordered.payload.checklist!.items.reverse();
    const history = Array.from({ length: 200 }, (_, index) => ({ ...clone(), id: String(index) }));
    history.push(checklist);
    expect(history.some((old) => equivalentLiveArtifact(reordered, 'new', old, 'old'))).toBe(true);
  });
  it('does not confuse equal table headings with different useful alternatives', () => {
    const comparison = artifacts.find((a) => a.kind === 'COMPARISON')!;
    const next = structuredClone(comparison);
    next.payload.rows![0]![1] = 'Different source-backed alternative';
    expect(equivalentLiveArtifact(next, 'next', comparison, 'first')).toBe(false);
  });
  it('canonicalizes incidental text spacing and object-key order', () => {
    const comparison = artifacts.find((a) => a.kind === 'COMPARISON')!;
    const next = structuredClone(comparison);
    next.payload.rows = next.payload.rows!.map((row) => row.map((s) => `  ${s.toUpperCase()}  `));
    expect(artifactUsefulValueIdentity(next)).toBe(artifactUsefulValueIdentity(comparison));
  });
  it('blocks differently named families that reuse one article source mechanism', () => {
    const next = structuredClone(artifacts[0]!);
    next.kind = 'CHECKLIST';
    next.distinctnessKey = 'different-family';
    expect(equivalentLiveArtifact(next, 'same', artifacts[0]!, 'same')).toBe(true);
  });
  it('does not treat a shared continuation paragraph alone as shared useful value', () => {
    const first = structuredClone(artifacts[0]!);
    const next = clone();
    first.sources = [{ blockIndex: 8, hash: 'shared-continuation' }];
    first.continuation.blockIndices = [8];
    next.sources = [{ blockIndex: 8, hash: 'shared-continuation' }];
    next.continuation.blockIndices = [8];
    expect(equivalentLiveArtifact(next, 'same', first, 'same')).toBe(false);
  });
  it('treats the same actions in schedule and process as equivalent across articles', () => {
    const schedule = {
      ...clone(),
      kind: 'SCHEDULE',
      payload: {
        schedule: {
          entries: [
            {
              trigger: 'After payday',
              action: 'Transfer the planned amount',
              sourceText: 'source',
            },
          ],
        },
      },
    } as unknown as VisualArtifact;
    const process = {
      ...clone(),
      kind: 'PROCESS',
      payload: {
        process: { steps: [{ label: 'After payday', detail: 'Transfer the planned amount' }] },
      },
    } as unknown as VisualArtifact;
    expect(equivalentLiveArtifact(schedule, 'next', process, 'first')).toBe(true);
  });
});
