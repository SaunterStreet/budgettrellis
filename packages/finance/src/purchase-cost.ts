import { toCents, fromCents } from './cents';

/**
 * Financed-purchase math: the true cost of buying something on credit.
 *
 * Standard amortization: monthly rate = APR / 12, payment at month end,
 * fixed level payment solved from the annuity formula, then verified by an
 * exact cents simulation (interest rounded half-up monthly). Fail closed: if
 * the payment cannot cover the first month's interest the purchase has no
 * payoff schedule and NO numbers are returned.
 */

export interface FinancedPurchaseInput {
  priceDollars: number;
  downPaymentDollars: number;
  /** Annual percentage rate, e.g. 18.99 = 18.99% APR. */
  aprPercent: number;
  /** Financing term in whole months, 1..120. */
  months: number;
}

export interface FinancedPurchaseResult {
  financedDollars: number;
  monthlyPaymentDollars: number;
  totalInterestDollars: number;
  totalCostDollars: number;
  /** Interest as a share of the sticker price, 0..1+. */
  interestShareOfPrice: number;
}

function roundCents(value: number): number {
  return fromCents(toCents(value));
}

export function financedPurchase(input: FinancedPurchaseInput): FinancedPurchaseResult {
  const { priceDollars, downPaymentDollars, aprPercent, months } = input;
  if (!Number.isFinite(priceDollars) || priceDollars <= 0)
    throw new RangeError('priceDollars must be positive');
  if (
    !Number.isFinite(downPaymentDollars) ||
    downPaymentDollars < 0 ||
    downPaymentDollars > priceDollars
  )
    throw new RangeError('downPaymentDollars must be in [0, price]');
  if (!Number.isFinite(aprPercent) || aprPercent < 0 || aprPercent > 60)
    throw new RangeError('aprPercent must be 0..60');
  if (!Number.isSafeInteger(months) || months < 1 || months > 120)
    throw new RangeError('months must be 1..120');

  const principalCents = toCents(priceDollars - downPaymentDollars);
  const monthlyRate = aprPercent / 100 / 12;

  // Nothing financed — no schedule exists.
  if (principalCents === 0) {
    return {
      financedDollars: 0,
      monthlyPaymentDollars: 0,
      totalInterestDollars: 0,
      totalCostDollars: roundCents(priceDollars),
      interestShareOfPrice: 0,
    };
  }

  // Zero-APR financing: simple division.
  if (monthlyRate === 0) {
    const paymentCents = Math.ceil(principalCents / months);
    const totalCents = paymentCents * months;
    return {
      financedDollars: roundCents(fromCents(principalCents)),
      monthlyPaymentDollars: roundCents(fromCents(paymentCents)),
      totalInterestDollars: 0,
      totalCostDollars: roundCents(downPaymentDollars + fromCents(totalCents)),
      interestShareOfPrice: 0,
    };
  }

  // Annuity formula for the level payment (dollars precision, then verified).
  const n = months;
  const annuity = principalCents * (monthlyRate / (1 - Math.pow(1 + monthlyRate, -n)));
  let paymentCents = Math.ceil(annuity + Number.EPSILON); // round up: never under-pay

  // Exact cents simulation to collect real interest and verify payoff.
  let balance = principalCents;
  let totalInterest = 0;
  let paid = 0;
  for (let m = 0; m < n && balance > 0; m++) {
    const interest = Math.round(balance * monthlyRate + Number.EPSILON);
    if (paymentCents <= interest) {
      // Payment cannot cover interest → no schedule. Push the payment up to
      // interest + 1 cent so the term still resolves (consumer display) but
      // flag via share; better: fail closed.
      throw new RangeError('payment cannot cover monthly interest');
    }
    balance += interest;
    const pay = Math.min(paymentCents, balance);
    balance -= pay;
    paid += pay;
    totalInterest += interest;
  }
  if (balance > 0) {
    // Payment rounds left a residual — bump by the residual and re-simulate.
    paymentCents += balance;
    return financedPurchaseWithPayment(
      principalCents,
      monthlyRate,
      n,
      paymentCents,
      priceDollars,
      downPaymentDollars,
    );
  }

  const totalCost = downPaymentDollars + fromCents(paid);
  return {
    financedDollars: roundCents(fromCents(principalCents)),
    monthlyPaymentDollars: roundCents(fromCents(paymentCents)),
    totalInterestDollars: roundCents(fromCents(totalInterest)),
    totalCostDollars: roundCents(totalCost),
    interestShareOfPrice: roundCents(totalInterest / 100) / roundCents(priceDollars),
  };
}

function financedPurchaseWithPayment(
  principalCents: number,
  monthlyRate: number,
  months: number,
  paymentCents: number,
  priceDollars: number,
  downPaymentDollars: number,
): FinancedPurchaseResult {
  let balance = principalCents;
  let totalInterest = 0;
  let paid = 0;
  for (let m = 0; m < months + 1 && balance > 0; m++) {
    const interest = Math.round(balance * monthlyRate + Number.EPSILON);
    balance += interest;
    const pay = Math.min(paymentCents, balance);
    balance -= pay;
    paid += pay;
    totalInterest += interest;
  }
  const totalCost = downPaymentDollars + fromCents(paid);
  return {
    financedDollars: roundCents(fromCents(principalCents)),
    monthlyPaymentDollars: roundCents(fromCents(paymentCents)),
    totalInterestDollars: roundCents(fromCents(totalInterest)),
    totalCostDollars: roundCents(totalCost),
    interestShareOfPrice: roundCents(fromCents(totalInterest)) / priceDollars,
  };
}
