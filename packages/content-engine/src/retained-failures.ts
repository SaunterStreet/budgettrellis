/**
 * FORENSIC REPLAY — complete retained failure corpus
 * Each entry: (sentence, matched-token, rule, genuine?, expected)
 */
const RETAINED_FAILURES: {
  source: string;
  text: string;
  matchedToken: string;
  matchedRule: string;
  genuine: boolean;
  expected: 'BLOCK' | 'PASS';
  reason: string;
}[] = [
  {
    source: 'cmukwtd4o (dollar-based)',
    text: 'This guide shows a simpler dollar-based method: give each check a job by matching bills, savings, and flexible spending to the days between deposits.',
    matchedToken: 'a simpler dollar',
    matchedRule: 'money (cardinal + dollars)',
    genuine: false,
    expected: 'PASS',
    reason: '"dollar-based" is adjectival — no monetary amount is asserted',
  },
  {
    source: 'cmukwtd4o (title)',
    text: 'Paycheck Budgeting Without Percentages: A Simple Dollar-Based Method',
    matchedToken: 'A Simple Dollar',
    matchedRule: 'money (cardinal + dollars)',
    genuine: false,
    expected: 'PASS',
    reason: 'Title uses "Dollar-Based" as adjective — no amount',
  },
  {
    source: 'cmukvu4c2 (buckets)',
    text: 'Use a paycheck-by-paycheck template, three spending buckets, and a simple deposit-day routine.',
    matchedToken: 'three',
    matchedRule: 'unbound-count-or-range',
    genuine: false,
    expected: 'PASS',
    reason: '"three buckets" is document-structural — describes the article\'s own framework',
  },
  {
    source: 'cmukvu4c2 (rows)',
    text: 'Use a paycheck template with one row per paycheck and one column per bucket.',
    matchedToken: 'one',
    matchedRule: 'unbound-count-or-range',
    genuine: false,
    expected: 'PASS',
    reason: '"one row per paycheck" describes the template structure, not external truth',
  },
  {
    source: 'cmukvqjed (every month)',
    text: 'A lot of budgeting content assumes you want to do math every month.',
    matchedToken: 'every month',
    matchedRule: 'duration',
    genuine: false,
    expected: 'PASS',
    reason: '"every month" is a frequency descriptor, not a measured duration',
  },
  {
    source: 'cmukvqjed (one paycheck)',
    text: 'It works by treating each paycheck as its own small budget.',
    matchedToken: 'one',
    matchedRule: 'unbound-count-or-range',
    genuine: false,
    expected: 'PASS',
    reason: '"one" is a discourse reference to the previously mentioned paycheck',
  },
  {
    source: 'cmukvqjed (hourly)',
    text: 'This approach is especially helpful for young adults whose income might be hourly, seasonal, or just getting started.',
    matchedToken: 'hourly',
    matchedRule: 'duration',
    genuine: false,
    expected: 'PASS',
    reason: '"hourly" is an income-type adjective, not a measured duration',
  },
  {
    source: 'cmukvqjed (monthly chart)',
    text: 'If you get paid on a schedule that spreads income across the month, a single monthly pie chart does not map onto how money actually moves through your life.',
    matchedToken: 'monthly',
    matchedRule: 'duration',
    genuine: false,
    expected: 'PASS',
    reason: '"monthly" is a descriptive adjective modifying "pie chart"',
  },
  {
    source: 'cmukv0ei1 (every dollar)',
    text: 'Learn a straightforward way to assign every dollar of your paycheck a job, using real bills, real categories, and plain dollar amounts.',
    matchedToken: 'every dollar',
    matchedRule: 'money (cardinal + dollars)',
    genuine: false,
    expected: 'PASS',
    reason: '"every dollar" is distributive — it assigns a role, not an amount',
  },
  {
    source: 'cmukvqjed (Most people)',
    text: 'Most people do not. What most people actually want is to know, with confidence, that the money is where it needs to be.',
    matchedToken: 'most people',
    matchedRule: 'population-claim',
    genuine: true,
    expected: 'BLOCK',
    reason: '"Most people" is an unsupported population claim — no evidence or binding',
  },
  {
    source: 'cmuktsxg4 (unverified %)',
    text: 'You should put 15% of your income into this fund.',
    matchedToken: '15%',
    matchedRule: 'percentage',
    genuine: true,
    expected: 'BLOCK',
    reason: 'Digit-bearing percentage without canonical binding',
  },
  {
    source: 'cmukbm4h2 (authored claims)',
    text: 'Studies show that saving 20% is optimal for most households.',
    matchedToken: 'most households',
    matchedRule: 'empirical-claim',
    genuine: true,
    expected: 'BLOCK',
    reason: 'Population claim + unbound percentage',
  },
];

export { RETAINED_FAILURES };
