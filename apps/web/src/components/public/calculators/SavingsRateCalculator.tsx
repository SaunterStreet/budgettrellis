'use client';

import { useState } from 'react';
import { savingsRateProjection } from '@budgettrellis/finance';
import { CalculatorShell, NumberField, ResultRow, usd } from './shared';

export function SavingsRateCalculator({ title }: { title?: string }) {
  const [income, setIncome] = useState(4000);
  const [saved, setSaved] = useState(800);
  const [current, setCurrent] = useState(5000);
  const saved2 = Math.max(0, Math.min(income, saved));
  const r = savingsRateProjection({
    monthlyIncomeDollars: Math.max(1, income),
    monthlySavingsDollars: saved2,
    currentSavedDollars: Math.max(0, current),
    realReturnPercent: 5, // stated assumption: 5% real (after-inflation) return
  });
  return (
    <CalculatorShell
      title={title ?? 'Savings Rate Calculator'}
      subtitle="One number predicts when work becomes optional."
    >
      <>
        <NumberField
          id="sr-income"
          label="Monthly take-home pay"
          value={income}
          onChange={setIncome}
          suffix="$"
          step={100}
        />
        <NumberField
          id="sr-saved"
          label="Amount you save monthly"
          value={saved}
          onChange={setSaved}
          suffix="$"
          step={50}
        />
        <NumberField
          id="sr-current"
          label="Already saved & invested"
          value={current}
          onChange={setCurrent}
          suffix="$"
          step={1000}
        />
        <p className="text-xs leading-relaxed text-fg-muted">
          Assumes a 5% real (after-inflation) return and the 4% rule — 25× annual expenses as your
          &ldquo;freedom number.&rdquo;
        </p>
      </>
      <>
        <ResultRow
          label="Your savings rate"
          value={`${(r.savingsRate * 100).toFixed(1)}%`}
          emphasis
        />
        <ResultRow label="Yearly savings" value={usd(r.annualSavingsDollars)} />
        <ResultRow label="Your freedom number" value={usd(r.fiNumberDollars)} />
        <ResultRow
          label="Years to freedom"
          value={r.yearsToFi === null ? '100+' : `${r.yearsToFi} yr`}
        />
      </>
    </CalculatorShell>
  );
}
