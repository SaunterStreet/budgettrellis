'use client';

import { useState } from 'react';
import { projectSavings } from '@budgettrellis/finance';
import { CalculatorShell, NumberField, ResultRow, usd } from './shared';

export function WeeklySavingsCalculator({ title }: { title?: string }) {
  const [weekly, setWeekly] = useState(25);
  const [weeks, setWeeks] = useState(52);
  const total = projectSavings(Math.max(0, weekly), Math.max(1, weeks || 1));
  return (
    <CalculatorShell
      title={title ?? 'Weekly Savings Calculator'}
      subtitle="See how a small weekly deposit adds up."
    >
      <>
        <NumberField
          id="ws-weekly"
          label="Amount per week"
          value={weekly}
          onChange={setWeekly}
          suffix="$"
          step={5}
        />
        <NumberField
          id="ws-weeks"
          label="Number of weeks"
          value={weeks}
          onChange={setWeeks}
          min={1}
          max={520}
          suffix="wk"
        />
      </>
      <>
        <ResultRow label="Total saved" value={usd(total)} emphasis />
        <ResultRow
          label="Per month (avg)"
          value={usd(Math.round((total / Math.max(1, weeks)) * 4.345 * 100) / 100)}
        />
      </>
    </CalculatorShell>
  );
}
