'use client';

import { useState } from 'react';
import { financedPurchase } from '@budgettrellis/finance';
import { CalculatorShell, NumberField, ResultRow, usd } from './shared';

export function PurchaseCostCalculator({ title }: { title?: string }) {
  const [price, setPrice] = useState(1200);
  const [down, setDown] = useState(0);
  const [apr, setApr] = useState(18);
  const [months, setMonths] = useState(12);
  const down2 = Math.max(0, Math.min(price, down));
  let error: string | null = null;
  let r: ReturnType<typeof financedPurchase> | null = null;
  try {
    r = financedPurchase({
      priceDollars: Math.max(1, price),
      downPaymentDollars: down2,
      aprPercent: Math.max(0, Math.min(60, apr || 0)),
      months: Math.max(1, Math.min(120, Math.round(months) || 1)),
    });
  } catch (e) {
    error = e instanceof RangeError ? e.message : 'invalid input';
  }
  return (
    <CalculatorShell
      title={title ?? 'True Cost of Credit Calculator'}
      subtitle="What that financed purchase really costs after interest."
    >
      <>
        <NumberField
          id="pc-price"
          label="Purchase price"
          value={price}
          onChange={setPrice}
          suffix="$"
          step={100}
        />
        <NumberField
          id="pc-down"
          label="Down payment"
          value={down}
          onChange={setDown}
          suffix="$"
          step={50}
        />
        <NumberField
          id="pc-apr"
          label="APR (interest rate)"
          value={apr}
          onChange={setApr}
          suffix="%"
          step={0.5}
          max={60}
        />
        <NumberField
          id="pc-months"
          label="Term (months)"
          value={months}
          onChange={setMonths}
          suffix="mo"
          min={1}
          max={120}
        />
      </>
      <>
        {r ? (
          <>
            <ResultRow label="Monthly payment" value={usd(r.monthlyPaymentDollars)} emphasis />
            <ResultRow label="Amount financed" value={usd(r.financedDollars)} />
            <ResultRow label="Interest you'll pay" value={usd(r.totalInterestDollars)} />
            <ResultRow label="True cost (price + interest)" value={usd(r.totalCostDollars)} />
            {r.totalInterestDollars > 0 ? (
              <p className="mt-2 border-t border-line-soft pt-2 text-xs leading-relaxed text-fg-muted">
                Interest adds {Math.round(r.interestShareOfPrice * 100)}% on top of the sticker
                price.
              </p>
            ) : null}
          </>
        ) : (
          <p className="py-2 text-sm text-fg-muted">
            {error ?? 'Adjust the numbers to see the true cost.'}
          </p>
        )}
      </>
    </CalculatorShell>
  );
}
