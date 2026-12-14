'use client';

import { useState } from 'react';
import { compoundGrowth } from '@budgettrellis/finance';
import { CalculatorShell, NumberField, ResultRow, usd } from './shared';

export function CompoundGrowthCalculator({ title }: { title?: string }) {
  const [initial, setInitial] = useState(500);
  const [monthly, setMonthly] = useState(100);
  const [years, setYears] = useState(10);
  const [apy, setApy] = useState(4);
  const r = compoundGrowth({
    initialDollars: Math.max(0, initial),
    monthlyDollars: Math.max(0, monthly),
    years: Math.max(1, Math.min(100, Math.round(years) || 1)),
    apyPercent: Math.max(0, Math.min(25, apy || 0)),
  });
  return (
    <CalculatorShell
      title={title ?? 'Savings Growth Calculator'}
      subtitle="What patience actually pays: monthly deposits, compounded."
    >
      <>
        <NumberField
          id="cg-initial"
          label="Starting amount"
          value={initial}
          onChange={setInitial}
          suffix="$"
          step={100}
        />
        <NumberField
          id="cg-monthly"
          label="Monthly deposit"
          value={monthly}
          onChange={setMonthly}
          suffix="$"
          step={25}
        />
        <NumberField
          id="cg-years"
          label="Years"
          value={years}
          onChange={setYears}
          suffix="yr"
          min={1}
          max={100}
        />
        <NumberField
          id="cg-apy"
          label="APY (annual return)"
          value={apy}
          onChange={setApy}
          suffix="%"
          step={0.25}
          max={25}
        />
      </>
      <>
        <ResultRow label={`Balance in ${years} years`} value={usd(r.futureValueDollars)} emphasis />
        <ResultRow label="You put in" value={usd(r.totalContributionsDollars)} />
        <ResultRow label="Interest earned" value={usd(r.totalInterestDollars)} />
        {r.milestones.length > 1 ? (
          <div className="mt-3 space-y-1 border-t border-line-soft pt-3">
            {r.milestones.slice(0, -1).map((m) => (
              <ResultRow key={m.years} label={`Year ${m.years}`} value={usd(m.valueDollars)} />
            ))}
          </div>
        ) : null}
      </>
    </CalculatorShell>
  );
}
