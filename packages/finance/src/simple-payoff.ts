import { simulatePayoffPlan, type DebtPayoffResult } from './debt-payoff';

/**
 * Single-debt convenience wrapper over the full payoff engine, so the public
 * calculator and the Creative Engine share ONE authority for debt math.
 * Dollars-in/dollars-out; the engine stays cents/bps-exact underneath.
 */
export interface SimplePayoff {
  status: DebtPayoffResult['status'];
  months?: number;
  yearsLabel?: string;
  totalInterestDollars?: number;
  principalDollars: number;
  firstMonthInterestDollars: number;
}

export function simpleDebtPayoff(
  balanceDollars: number,
  aprPercent: number,
  monthlyPaymentDollars: number,
): SimplePayoff {
  if (!Number.isFinite(balanceDollars) || balanceDollars <= 0)
    throw new RangeError('balance must be positive');
  if (!Number.isFinite(aprPercent) || aprPercent < 0 || aprPercent > 60)
    throw new RangeError('aprPercent must be 0..60');
  if (!Number.isFinite(monthlyPaymentDollars) || monthlyPaymentDollars <= 0)
    throw new RangeError('payment must be positive');

  const result = simulatePayoffPlan({
    debts: [
      {
        label: 'Your debt',
        balanceCents: Math.round(balanceDollars * 100),
        aprBps: Math.round(aprPercent * 100),
        minPaymentCents: Math.round(monthlyPaymentDollars * 100),
      },
    ],
    extraPaymentCents: 0,
    strategy: 'AVALANCHE',
  });

  const dollars = (cents: number) => Math.round(cents) / 100;
  return {
    status: result.status,
    ...(result.payoffMonths !== undefined
      ? {
          months: result.payoffMonths,
          yearsLabel:
            result.payoffMonths < 12
              ? `${result.payoffMonths} month${result.payoffMonths === 1 ? '' : 's'}`
              : `${(result.payoffMonths / 12).toFixed(1)} years`,
        }
      : {}),
    ...(result.totalInterestCents !== undefined
      ? { totalInterestDollars: dollars(result.totalInterestCents) }
      : {}),
    principalDollars: balanceDollars,
    firstMonthInterestDollars: dollars(result.monthlyInterestFirstMonthCents),
  };
}
