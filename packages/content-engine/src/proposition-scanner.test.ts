import { describe, it, expect } from 'vitest';
import { scanPropositions } from './proposition-scanner';
import { RETAINED_FAILURES } from './retained-failures';

const scan = (text: string) => scanPropositions(text);

describe('V6 proposition scanner — retained failure replay', () => {
  for (const failure of RETAINED_FAILURES) {
    const should = failure.expected === 'PASS' ? 'not flag' : 'flag';
    it(`${should}: "${failure.matchedToken}" — ${failure.reason}`, () => {
      const props = scan(failure.text);
      if (failure.expected === 'PASS') {
        expect(props).toEqual([]);
      } else {
        expect(props.length).toBeGreaterThan(0);
      }
    });
  }
});

describe('V6 proposition scanner — false positive elimination', () => {
  it('dollar-based as adjective is free', () => {
    expect(scan('A Simple Dollar-Based Method')).toEqual([]);
    expect(scan('a simpler dollar-based approach')).toEqual([]);
    expect(scan('dollar-based budgeting works')).toEqual([]);
  });

  it('structural counts are free', () => {
    expect(scan('three spending buckets')).toEqual([]);
    expect(scan('one row per paycheck and one column per bucket')).toEqual([]);
    expect(scan('five steps to get started')).toEqual([]);
    expect(scan('two questions to ask yourself')).toEqual([]);
    expect(scan('a three-part checklist')).toEqual([]);
    expect(scan('one goal at a time')).toEqual([]);
  });

  it('cadence adjectives are free', () => {
    expect(scan('a monthly budget')).toEqual([]);
    expect(scan('an hourly worker')).toEqual([]);
    expect(scan('a yearly review')).toEqual([]);
    expect(scan('a weekly transfer')).toEqual([]);
    expect(scan('paycheck-by-paycheck budgeting')).toEqual([]);
  });

  it('distributive quantifiers are free', () => {
    expect(scan('assign every dollar of your paycheck a job')).toEqual([]);
    expect(scan('every paycheck gets a purpose')).toEqual([]);
    expect(scan('each category has a role')).toEqual([]);
    expect(scan('all of your income is assigned')).toEqual([]);
  });

  it('idioms are free', () => {
    expect(scan('double-check your numbers')).toEqual([]);
    expect(scan('a one-size-fits-all approach')).toEqual([]);
    expect(scan('second-guess yourself')).toEqual([]);
    expect(scan('a few ideas to get started')).toEqual([]);
  });

  it('ordinals are free', () => {
    expect(scan('the first step')).toEqual([]);
    expect(scan('the second paycheck of the month')).toEqual([]);
    expect(scan('first, gather your bills')).toEqual([]);
  });

  it('descriptive income types are free', () => {
    expect(scan('income might be hourly, seasonal, or just getting started')).toEqual([]);
    expect(scan('whether you are salaried or hourly')).toEqual([]);
  });

  it('cadence descriptors are free', () => {
    expect(scan('you want to do math every month')).toEqual([]);
    expect(scan('once a month, sit down and review')).toEqual([]);
    expect(scan('a single monthly pie chart')).toEqual([]);
  });
});

describe('V6 proposition scanner — genuine propositions still blocked', () => {
  it('flags digit-bearing currency amounts', () => {
    expect(scan('Save $50 from each paycheck').length).toBeGreaterThan(0);
    expect(scan('The goal is $1,200.').length).toBeGreaterThan(0);
    expect(scan('Rent costs $1,800 per month.').length).toBeGreaterThan(0);
  });

  it('flags digit-bearing percentages', () => {
    expect(scan('Put 30% into savings.').length).toBeGreaterThan(0);
    expect(scan('Rent is 45% of income.').length).toBeGreaterThan(0);
  });

  it('flags population claims', () => {
    expect(scan('Most people do not enjoy budgeting.').length).toBeGreaterThan(0);
    expect(scan('The average household spends $5,000 on food.').length).toBeGreaterThan(0);
  });

  it('flags measured durations', () => {
    expect(scan('This takes only 15 minutes.').length).toBeGreaterThan(0);
    expect(scan('It requires 3 months to build the habit.').length).toBeGreaterThan(0);
  });

  it('flags digit-quantified financial counts', () => {
    expect(scan('You will make 26 paychecks per year.').length).toBeGreaterThan(0);
  });

  it('flags comparative arithmetic', () => {
    expect(scan('Your savings will double in 5 years.').length).toBeGreaterThan(0);
    expect(scan('Save half of your bonus.').length).toBeGreaterThan(0);
  });

  it('flags mixed safe + unsafe clauses correctly', () => {
    // "three buckets" is free, "30%" must bind
    const props = scan('Use three buckets and put 30% in the first one.');
    expect(props.length).toBeGreaterThan(0);
    expect(props[0]!.token).toContain('30%');
  });

  it('flags $ amounts in paycheck context', () => {
    const props = scan('Save $50 from each paycheck.');
    expect(props.length).toBeGreaterThan(0);
  });

  it('flags unsupported empirical claims without explicit numbers', () => {
    expect(scan('Most workers are paid biweekly.').length).toBeGreaterThan(0);
  });
});

describe('V6 proposition scanner — mixed sentences decompose correctly', () => {
  it('structural count free, percentage bound', () => {
    const props = scan('Use three buckets and put 30% in the first one.');
    expect(props.length).toBe(1);
    expect(props[0]!.category).toBe('percentage');
  });

  it('row structure free, dollar amount bound', () => {
    const props = scan('Create one row per paycheck and save $50 from each paycheck.');
    expect(props.length).toBe(1);
    expect(props[0]!.category).toBe('financial-amount');
  });

  it('monthly descriptive free, 20% bound', () => {
    const props = scan('Use a monthly budget because it saves 20%.');
    expect(props.length).toBe(1);
    expect(props[0]!.category).toBe('percentage');
  });

  it('hourly descriptive free, comparative bound', () => {
    const props = scan('Hourly workers should save twice as much.');
    expect(props.length).toBe(1);
    expect(props[0]!.category).toBe('comparative-quantity');
  });

  it('dollar-based adjective free, $500 bound', () => {
    const props = scan('Save every dollar of your $500 bonus.');
    expect(props.length).toBe(1);
    expect(props[0]!.category).toBe('financial-amount');
    expect(props[0]!.token).toContain('$500');
  });
});

describe('V6 proposition scanner — adversarial edge cases', () => {
  it('punctuation boundaries respected', () => {
    expect(scan('This is free. Save $100. This is also free.')).toHaveLength(1);
  });

  it('clause boundaries respected', () => {
    const props = scan('If you want to save, put 30% in savings; the rest is spending.');
    expect(props.length).toBe(1);
    expect(props[0]!.token).toContain('30%');
  });

  it('numbered list markers are free', () => {
    expect(scan('1. Open a savings account')).toEqual([]);
    expect(scan('2. Set up automatic transfers')).toEqual([]);
  });

  it('dates as labels are free', () => {
    expect(scan('January 2025')).toEqual([]);
    expect(scan('2025-01-15')).toEqual([]);
  });

  it('spelled numbers in headings are free', () => {
    expect(scan('Step 1: Assess Your Income')).toEqual([]);
    expect(scan('Part 2: Building the Budget')).toEqual([]);
  });

  it('hyphenated compounds are free', () => {
    expect(scan('a zero-based budget')).toEqual([]);
    expect(scan('a long-term plan')).toEqual([]);
    expect(scan('a short-term goal')).toEqual([]);
  });

  it('template dimensions are free', () => {
    expect(scan('one row per category')).toEqual([]);
    expect(scan('a two-column layout')).toEqual([]);
  });

  it('prose rewrites preserving canonical math still flag', () => {
    // Same math, different wording — still requires binding
    expect(scan('You will need to set aside $100 monthly.').length).toBeGreaterThan(0);
    expect(scan('Monthly savings of $100 gets you there.').length).toBeGreaterThan(0);
  });

  it('wrong operands still flagged', () => {
    expect(scan('Save $99 per month.').length).toBeGreaterThan(0);
  });

  it('unsupported claims without numbers still flagged', () => {
    expect(
      scan('The average household spends more on housing than on food.').length,
    ).toBeGreaterThan(0);
  });

  it('Unicode fractions and special characters', () => {
    expect(scan('Save ½ of your bonus.').length).toBeGreaterThan(0);
  });

  it('basis points flagged', () => {
    expect(scan('The rate went up 50 basis points.').length).toBeGreaterThan(0);
  });

  it('month names as headings are free', () => {
    expect(scan('January: Build your emergency fund')).toEqual([]);
  });

  it('spelled percentages are flagged', () => {
    expect(scan('Save 20 percent of your income.').length).toBeGreaterThan(0);
  });

  it('multiple propositions in one sentence all detected', () => {
    const props = scan('Save $50 from each paycheck and cut spending by 10%.');
    expect(props.length).toBe(2);
  });
});
