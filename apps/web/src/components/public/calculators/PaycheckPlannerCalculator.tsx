'use client';

import { useState } from 'react';
import { paycheckPlanner } from '@budgettrellis/finance';
import { CalculatorShell, NumberField, ResultRow, usd } from './shared';

export function PaycheckPlannerCalculator({ title }: { title?: string }) {
  const [paycheck, setPaycheck] = useState(1800);
  const [bills, setBills] = useState(1100);
  const [days, setDays] = useState(14);
  const r = paycheckPlanner(
    Math.max(1, paycheck),
    Math.max(0, bills),
    Math.max(1, Math.min(31, Math.round(days) || 14)),
  );
  return (
    <CalculatorShell
      title={title ?? 'Paycheck Planner'}
      subtitle="Bills first, then a safe number for daily spending."
    >
      <>
        <NumberField
          id="pp-paycheck"
          label="Take-home paycheck"
          value={paycheck}
          onChange={setPaycheck}
          suffix="$"
          step={50}
        />
        <NumberField
          id="pp-bills"
          label="Bills due before next paycheck"
          value={bills}
          onChange={setBills}
          suffix="$"
          step={50}
        />
        <NumberField
          id="pp-days"
          label="Days until next paycheck"
          value={days}
          onChange={setDays}
          suffix="d"
          min={1}
          max={31}
        />
      </>
      <>
        <ResultRow label="Left after bills" value={usd(r.afterBillsDollars)} emphasis />
        <ResultRow label="Safe to spend per day" value={usd(r.dailySpendableDollars)} />
        <ResultRow label="Safe to spend per week" value={usd(r.weeklySpendableDollars)} />
        <p className="mt-2 border-t border-line-soft pt-2 text-xs leading-relaxed text-fg-muted">
          Bills eat {Math.round(r.billsShare * 100)}% of this paycheck.
        </p>
      </>
    </CalculatorShell>
  );
}
