'use client';

import { useState } from 'react';
import { simpleDebtPayoff } from '@budgettrellis/finance';
import { CalculatorShell, NumberField, ResultRow, usd } from './shared';

export function DebtPayoffCalculator({ title }: { title?: string }) {
  const [balance, setBalance] = useState(5000);
  const [apr, setApr] = useState(24);
  const [payment, setPayment] = useState(200);
  const r = simpleDebtPayoff(
    Math.max(1, balance),
    Math.max(0, Math.min(60, apr || 0)),
    Math.max(1, payment),
  );
  return (
    <CalculatorShell
      title={title ?? 'Debt Payoff Calculator'}
      subtitle="Your real payoff date and the true cost of this balance."
    >
      <>
        <NumberField
          id="dp-balance"
          label="Current balance"
          value={balance}
          onChange={setBalance}
          suffix="$"
          step={100}
        />
        <NumberField
          id="dp-apr"
          label="APR (interest rate)"
          value={apr}
          onChange={setApr}
          suffix="%"
          step={0.5}
          max={60}
        />
        <NumberField
          id="dp-payment"
          label="Monthly payment"
          value={payment}
          onChange={setPayment}
          suffix="$"
          step={25}
        />
      </>
      <>
        {r.status === 'PAYOFF' && r.months !== undefined ? (
          <>
            <ResultRow label="Debt-free in" value={r.yearsLabel ?? `${r.months} months`} emphasis />
            <ResultRow label="Months" value={String(r.months)} />
            <ResultRow label="Interest you'll pay" value={usd(r.totalInterestDollars ?? 0)} />
            <ResultRow
              label="True cost of this balance"
              value={usd((r.totalInterestDollars ?? 0) + r.principalDollars)}
            />
          </>
        ) : r.status === 'NEGATIVE_AMORTIZATION' ? (
          <div className="py-2">
            <p className="font-display text-lg font-bold text-danger-warm">Payment too low</p>
            <p className="mt-2 text-sm leading-relaxed text-fg-muted">
              Interest alone is about {usd(r.firstMonthInterestDollars)} a month — more than
              you&apos;re paying. The balance would grow forever. Raise the payment above that line
              first.
            </p>
          </div>
        ) : (
          <p className="py-2 text-sm text-fg-muted">
            This payoff takes longer than 100 years at this payment.
          </p>
        )}
      </>
    </CalculatorShell>
  );
}
