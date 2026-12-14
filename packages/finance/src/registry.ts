/**
 * Calculator registry — metadata shared by the public calculator pages,
 * in-article calculator blocks, and the content engine (so generated
 * articles can only reference calculators that actually exist).
 */

export type CalculatorId =
  | 'savings-goal'
  | 'fifty-thirty-twenty'
  | 'emergency-fund'
  | 'weekly-savings'
  | 'debt-payoff'
  | 'compound-growth'
  | 'purchase-cost'
  | 'savings-rate'
  | 'skip-habit'
  | 'paycheck-planner';

export interface CalculatorMeta {
  id: CalculatorId;
  name: string;
  slug: string;
  description: string;
  /** Route of the standalone interactive page. */
  path: string;
}

export const CALCULATORS: CalculatorMeta[] = [
  {
    id: 'savings-goal',
    name: 'Savings Goal Calculator',
    slug: 'savings-goal-calculator',
    description: 'Break any savings goal into monthly, weekly, and daily amounts.',
    path: '/calculators/savings-goal-calculator',
  },
  {
    id: 'fifty-thirty-twenty',
    name: '50/30/20 Budget Calculator',
    slug: '50-30-20-budget-calculator',
    description: 'Split your take-home pay into needs, wants, and savings.',
    path: '/calculators/50-30-20-budget-calculator',
  },
  {
    id: 'emergency-fund',
    name: 'Emergency Fund Calculator',
    slug: 'emergency-fund-calculator',
    description: 'Find your emergency fund target and how long it takes to reach it.',
    path: '/calculators/emergency-fund-calculator',
  },
  {
    id: 'weekly-savings',
    name: 'Weekly Savings Calculator',
    slug: 'weekly-savings-calculator',
    description: 'See how a small weekly deposit adds up over time.',
    path: '/calculators/weekly-savings-calculator',
  },
  {
    id: 'debt-payoff',
    name: 'Debt Payoff Calculator',
    slug: 'debt-payoff-calculator',
    description: 'See your real payoff date and the true interest cost of a balance.',
    path: '/calculators/debt-payoff-calculator',
  },
  {
    id: 'compound-growth',
    name: 'Savings Growth Calculator',
    slug: 'savings-growth-calculator',
    description: 'Watch monthly deposits compound — what patience actually pays.',
    path: '/calculators/savings-growth-calculator',
  },
  {
    id: 'purchase-cost',
    name: 'True Cost of Credit Calculator',
    slug: 'true-cost-of-credit-calculator',
    description: 'What that financed purchase really costs after interest.',
    path: '/calculators/true-cost-of-credit-calculator',
  },
  {
    id: 'savings-rate',
    name: 'Savings Rate Calculator',
    slug: 'savings-rate-calculator',
    description: 'Your savings rate and the years it buys you toward freedom.',
    path: '/calculators/savings-rate-calculator',
  },
  {
    id: 'skip-habit',
    name: 'Skip-One-Habit Calculator',
    slug: 'skip-one-habit-calculator',
    description: 'What skipping one latte, delivery, or impulse buy is worth in 10 years.',
    path: '/calculators/skip-one-habit-calculator',
  },
  {
    id: 'paycheck-planner',
    name: 'Paycheck Planner',
    slug: 'paycheck-planner',
    description: 'After the bills due this period, how much can you safely spend a day?',
    path: '/calculators/paycheck-planner',
  },
];

export function calculatorById(id: string): CalculatorMeta | undefined {
  return CALCULATORS.find((c) => c.id === id);
}

export function isCalculatorId(id: string): id is CalculatorId {
  return CALCULATORS.some((c) => c.id === id);
}
