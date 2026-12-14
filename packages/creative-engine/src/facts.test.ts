import { describe, expect, it } from 'vitest';
import {
  applyMathRepairs,
  buildFactSheet,
  validateCreativeMath,
  type ExampleCheckBlock,
} from './facts';

/**
 * Creative Fact Sheet + Math Guard.
 *
 * The canonical article: $5,000 over 12 months, with machine-checked example
 * blocks for 12/26/52 periods. Everything on a Pin must derive from these.
 */

const ARTICLE_BLOCKS: ExampleCheckBlock[] = [
  { type: 'heading' },
  { type: 'paragraph' },
  { type: 'example', check: { kind: 'savings-goal', inputs: { goalDollars: 5000, months: 12 } } },
  { type: 'example', check: { kind: 'savings-goal', inputs: { goalDollars: 5000, months: 26 } } },
  { type: 'example', check: { kind: 'savings-goal', inputs: { goalDollars: 5000, months: 52 } } },
];

const facts = buildFactSheet({ title: 'How to Save $5,000 in a Year', blocks: ARTICLE_BLOCKS })!;

describe('fact sheet', () => {
  it('derives canonical targets from example checks, not prose', () => {
    expect(facts.goalDollars).toBe(5000);
    const by = (cad: string) => facts.targets.find((t) => t.cadence === cad)!.amount;
    expect(by('MONTHLY')).toBe(416.67);
    expect(by('BIWEEKLY')).toBe(192.31);
    expect(by('WEEKLY')).toBe(96.15);
    expect(by('DAILY')).toBe(13.7); // canonical 5000/365 rounded, NOT the 30.4375-month 13.69
    expect(by('TWICE_MONTHLY')).toBe(208.33);
  });

  it('marks example-anchored cadences as verified and others as derived', () => {
    expect(facts.targets.find((t) => t.cadence === 'MONTHLY')!.source).toBe('example-check');
    expect(facts.targets.find((t) => t.cadence === 'BIWEEKLY')!.source).toBe('example-check');
    expect(facts.targets.find((t) => t.cadence === 'DAILY')!.source).toBe('derived');
  });

  it('falls back to title parsing only without structured checks', () => {
    const fromTitle = buildFactSheet({
      title: 'How to Save $5,000 in a Year',
      blocks: [{ type: 'paragraph' }],
    })!;
    expect(fromTitle?.goalDollars).toBe(5000);
    expect(fromTitle.targets.find((t) => t.cadence === 'MONTHLY')!.amount).toBe(416.67);
  });

  it('returns null for articles with no goal', () => {
    expect(buildFactSheet({ title: 'How to Budget', blocks: [] })).toBeNull();
  });
});

describe('math guard — canonical values pass', () => {
  it('requires explicit twice-monthly semantics even without annual framing', () => {
    expect(validateCreativeMath(['Save $208.33'], facts).status).toBe('BLOCKED');
    expect(validateCreativeMath(['Save $208.33 with 24 transfers'], facts).status).toBe('PASS');
    expect(validateCreativeMath(['Save $208.33 twice-monthly'], facts).status).toBe('PASS');
  });
  it('accepts all canonical targets and the goal total', () => {
    const result = validateCreativeMath(
      ['$5,000', '$416.67/month', '$192.31 per paycheck', '$96.15 a week', '$13.70 a day'],
      facts,
    );
    expect(result.status).toBe('PASS');
    expect(result.issues).toHaveLength(0);
    expect(result.assertions.map((a) => a.cadence)).toEqual([
      undefined,
      'MONTHLY',
      'BIWEEKLY',
      'WEEKLY',
      'DAILY',
    ]);
  });

  it('accepts consistent multiplication ($416.67 × 12 ≈ $5,000)', () => {
    const result = validateCreativeMath(['$416.67 × 12 months = about $5,000'], facts);
    expect(result.status).toBe('PASS');
  });
});

describe('math guard — rounding drift is repairable', () => {
  it('flags $13.69/day and repairs to $13.70', () => {
    const result = validateCreativeMath(['Can you save $13.69 a day?'], facts);
    expect(result.status).toBe('REPAIRABLE');
    expect(result.issues[0]?.repairTo).toBe(13.7);
    expect(applyMathRepairs('Can you save $13.69 a day?', result)).toBe(
      'Can you save $13.70 a day?',
    );
  });

  it('repairs formatted variants ($13.69 → $13.70 inside longer captions)', () => {
    const result = validateCreativeMath(['$13.69 daily · $416.67 monthly'], facts);
    expect(result.status).toBe('REPAIRABLE');
    expect(applyMathRepairs('$13.69 daily · $416.67 monthly', result)).toBe(
      '$13.70 daily · $416.67 monthly',
    );
  });
});

describe('math guard — ambiguity blocks', () => {
  it('blocks $208.33 framed as monthly/annual without twice-monthly semantics', () => {
    const result = validateCreativeMath(['$208.33 auto-transfers', '12 MO: $5,000'], facts);
    expect(result.status).toBe('BLOCKED');
    expect(result.issues[0]?.reason).toContain('twice');
  });

  it('accepts $208.33 when the frequency is explicit', () => {
    const result = validateCreativeMath(['$208.33 twice a month — 24 transfers to $5,000'], facts);
    expect(result.status).toBe('PASS');
  });

  it('blocks inconsistent multiplication ($208.33 × 12)', () => {
    const result = validateCreativeMath(['$208.33 × 12'], facts);
    expect(result.status).toBe('BLOCKED');
    expect(result.issues[0]?.reason).toMatch(/does not reach|twice/);
  });

  it('blocks unexplained amounts', () => {
    const result = validateCreativeMath(['Save $321.99 this year'], facts);
    expect(result.status).toBe('BLOCKED');
    expect(result.issues[0]?.reason).toContain('not a canonical amount');
  });

  it('accepts $208.33 × 24 as consistent', () => {
    const result = validateCreativeMath(['$208.33 × 24 = $5,000'], facts);
    expect(result.status).toBe('PASS');
  });

  it('blocks the twice-monthly amount labeled per paycheck (production case)', () => {
    const result = validateCreativeMath(
      ['Paid Twice a Month? Save $208.33 Per Paycheck', '26 paychecks later, done', 'Get the plan'],
      facts,
    );
    expect(result.status).toBe('BLOCKED');
    expect(result.issues.some((i) => i.reason.includes('per paycheck'))).toBe(true);
  });

  it('still accepts a correctly labeled twice-monthly line next to separate paycheck copy', () => {
    const result = validateCreativeMath(
      ['$208.33 twice a month', 'biweekly savers: $192.31 per paycheck', 'Read the plan'],
      facts,
    );
    expect(result.status).toBe('PASS');
  });
});
