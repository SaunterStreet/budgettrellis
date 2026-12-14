import { describe, expect, it } from 'vitest';
import { DEBT_FIXTURES } from './debt-facts';
import {
  assembleDebtBatch,
  mockedDebtDirectorPool,
  validateDebtDirections,
  type MockDebtDirection,
} from './debt-batch';

const two = DEBT_FIXTURES.find((f) => f.id === 'two-card-avalanche')!;
const single = DEBT_FIXTURES.find((f) => f.id === 'single-card')!;
const insufficient = DEBT_FIXTURES.find((f) => f.id === 'insufficient-payment')!;

describe('offline debt Director pool validation (Phases 27–28, 48)', () => {
  it('rejects every intentionally defective direction with the honest reason', () => {
    const { rejected } = validateDebtDirections(mockedDebtDirectorPool(), two.sheet);
    const byId = new Map(rejected.map((r) => [r.id, r.reason]));
    expect(byId.get('bad-invented-months')).toMatch(/^MATH_BLOCKED/);
    expect(byId.get('bad-guaranteed')).toMatch(/^UNSUPPORTED_CLAIM: guaranteed/);
    expect(byId.get('bad-false-equation')).toMatch(/^FALSE_EQUATION/);
    expect(byId.get('bad-duplicate-reference')).toMatch(/^EXACT_DUPLICATE/);
    expect(byId.get('bad-best-strategy')).toMatch(/^UNSUPPORTED_CLAIM: best-strategy/);
    expect(byId.get('bad-wrong-order')).toMatch(/^WRONG_PRIORITY_SEMANTICS/);
    expect(rejected).toHaveLength(6);
  });

  it('single-debt fixture cannot contradict an order, so wrong-order is N/A there', () => {
    const { rejected } = validateDebtDirections(mockedDebtDirectorPool(), single.sheet);
    expect(rejected.find((r) => r.id === 'bad-wrong-order')).toBeUndefined();
  });

  it('assembles one member per recipe for a fully payable fixture', () => {
    const { members, missing } = assembleDebtBatch(mockedDebtDirectorPool(), two.sheet);
    expect(missing).toEqual([]);
    expect(members.map((m) => m.direction.direction.recipe)).toHaveLength(6);
  });

  it('fail-closed: negative amortization yields five members and no roadmap', () => {
    const { members, missing } = assembleDebtBatch(mockedDebtDirectorPool(), insufficient.sheet);
    expect(missing).toContain('debt.payoff-roadmap');
    expect(members.map((m) => m.direction.direction.recipe)).not.toContain('debt.payoff-roadmap');
    expect(members).toHaveLength(5);
  });

  it('rejects a custom division-equals-done direction (false arithmetic)', () => {
    const bad: MockDebtDirection = {
      id: 'custom-false-equation',
      hookType: 'NUMBER',
      headlineTemplate: 'Your balance divided by your payment = done',
      recipe: 'debt.payment-split',
      cta: 'Do the math',
      promiseKind: 'EQUATION',
    };
    const { rejected } = validateDebtDirections([bad], single.sheet);
    expect(rejected[0]?.reason).toMatch(/^FALSE_EQUATION/);
  });

  it('rejects placeholders that are not in the debt fact dictionary', () => {
    const bad: MockDebtDirection = {
      id: 'custom-unknown-fact',
      hookType: 'NUMBER',
      headlineTemplate: 'Pay it off in {fact:debt_magic_months} months',
      recipe: 'debt.payoff-setup',
      cta: 'Start',
      promiseKind: 'PROCESS',
    };
    const { rejected } = validateDebtDirections([bad], single.sheet);
    expect(rejected[0]?.reason).toContain('unknown fact');
  });

  it('rejects an exact identity duplicate of an accepted direction', () => {
    const dup: MockDebtDirection = {
      id: 'custom-duplicate',
      hookType: 'QUESTION',
      headlineTemplate: 'Which debt do you pay first?',
      recipe: 'debt.priority-stack',
      cta: 'See the payoff order',
      promiseKind: 'REFERENCE',
    };
    const { accepted, rejected } = validateDebtDirections(
      [dup, { ...dup, id: 'custom-duplicate-2' }],
      single.sheet,
    );
    expect(accepted).toHaveLength(1);
    expect(rejected[0]?.reason).toMatch(/^EXACT_DUPLICATE/);
  });

  it('accepts a custom direction whose placeholders resolve from the dictionary only', () => {
    const good: MockDebtDirection = {
      id: 'custom-fact-headline',
      hookType: 'NUMBER',
      headlineTemplate: 'You carry {fact:debt_total_balance} of debt',
      recipe: 'debt.apr-reference',
      cta: 'See the ledger',
      promiseKind: 'REFERENCE',
    };
    const { accepted, rejected } = validateDebtDirections([good], single.sheet);
    expect(rejected).toEqual([]);
    expect(accepted[0]?.headline).toContain('$4,800');
  });
});
