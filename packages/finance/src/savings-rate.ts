import { toCents, fromCents } from './cents';

/**
 * Savings-rate math: the single number that predicts how fast work becomes
 * optional. Savings rate = saved / income. FI horizon uses the 4% rule
 * (25× annual expenses) with growth at a real (after-inflation) APY — both
 * stated assumptions, not predictions.
 */

export interface SavingsRateInput {
  monthlyIncomeDollars: number;
  monthlySavingsDollars: number;
  /** Current invested savings (emergency fund + retirement + brokerage). */
  currentSavedDollars: number;
  /** Real annual return assumption, e.g. 5 = 5% after inflation. 0..12. */
  realReturnPercent: number;
}

export interface SavingsRateResult {
  savingsRate: number;
  monthlyExpensesDollars: number;
  annualSavingsDollars: number;
  fiNumberDollars: number;
  /** Years to reach the FI number at this savings rate (null = never / >100y). */
  yearsToFi: number | null;
  /** Savings-rate checkpoints for context (from the 4% rule math). */
  checkpoint: { rate: number; years: number }[];
}

function roundCents(value: number): number {
  return fromCents(toCents(value));
}

export function savingsRateProjection(input: SavingsRateInput): SavingsRateResult {
  const { monthlyIncomeDollars, monthlySavingsDollars, currentSavedDollars, realReturnPercent } =
    input;
  if (!Number.isFinite(monthlyIncomeDollars) || monthlyIncomeDollars <= 0)
    throw new RangeError('income must be positive');
  if (
    !Number.isFinite(monthlySavingsDollars) ||
    monthlySavingsDollars < 0 ||
    monthlySavingsDollars > monthlyIncomeDollars
  )
    throw new RangeError('savings must be in [0, income]');
  if (!Number.isFinite(currentSavedDollars) || currentSavedDollars < 0)
    throw new RangeError('currentSaved must be non-negative');
  if (!Number.isFinite(realReturnPercent) || realReturnPercent < 0 || realReturnPercent > 12)
    throw new RangeError('realReturnPercent must be 0..12');

  const incomeCents = toCents(monthlyIncomeDollars);
  const savingsCents = toCents(monthlySavingsDollars);
  const rate = savingsCents / incomeCents;
  const monthlyExpenses = fromCents(incomeCents - savingsCents);
  const fiNumber = monthlyExpenses * 12 * 25;

  // Monthly simulation at real return until balance >= FI number, cap 100y.
  const monthlyRate = realReturnPercent / 100 / 12;
  let balance = toCents(currentSavedDollars);
  const fiCents = toCents(fiNumber);
  let yearsToFi: number | null = null;
  for (let month = 1; month <= 100 * 12; month++) {
    balance = Math.round(balance * (1 + monthlyRate) + Number.EPSILON) + savingsCents;
    if (balance >= fiCents) {
      yearsToFi = Math.round((month / 12) * 10) / 10;
      break;
    }
  }

  // Classic savings-rate → working-years checkpoints (4% rule, from 0 saved).
  const checkpointTable: { rate: number; years: number }[] = [
    { rate: 0.1, years: 51.4 },
    { rate: 0.2, years: 37 },
    { rate: 0.3, years: 28 },
    { rate: 0.4, years: 21.6 },
    { rate: 0.5, years: 17 },
    { rate: 0.6, years: 12.5 },
  ];

  return {
    savingsRate: Math.round(rate * 1000) / 1000,
    monthlyExpensesDollars: roundCents(monthlyExpenses),
    annualSavingsDollars: roundCents(fromCents(savingsCents * 12)),
    fiNumberDollars: roundCents(fiNumber),
    yearsToFi,
    checkpoint: checkpointTable,
  };
}

/**
 * Paycheck planner: after bills due before the next paycheck, how much can
 * you spend per day (and per week) without touching what's earmarked?
 */
export interface PaycheckPlanResult {
  afterBillsDollars: number;
  dailySpendableDollars: number;
  weeklySpendableDollars: number;
  billsShare: number;
}

export function paycheckPlanner(
  paycheckDollars: number,
  billsBeforeNextPaycheckDollars: number,
  daysBetweenPaychecks: number,
): PaycheckPlanResult {
  if (!Number.isFinite(paycheckDollars) || paycheckDollars <= 0)
    throw new RangeError('paycheck must be positive');
  if (!Number.isFinite(billsBeforeNextPaycheckDollars) || billsBeforeNextPaycheckDollars < 0)
    throw new RangeError('bills must be non-negative');
  if (
    !Number.isSafeInteger(daysBetweenPaychecks) ||
    daysBetweenPaychecks < 1 ||
    daysBetweenPaychecks > 31
  )
    throw new RangeError('days must be 1..31');

  const payCents = toCents(paycheckDollars);
  const billsCents = toCents(billsBeforeNextPaycheckDollars);
  const afterBillsCents = Math.max(0, payCents - billsCents);
  return {
    afterBillsDollars: roundCents(fromCents(afterBillsCents)),
    dailySpendableDollars: roundCents(fromCents(afterBillsCents) / daysBetweenPaychecks),
    weeklySpendableDollars: roundCents((fromCents(afterBillsCents) / daysBetweenPaychecks) * 7),
    billsShare: Math.round((billsCents / payCents) * 1000) / 1000,
  };
}
