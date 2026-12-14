'use client';

import { useState } from 'react';
import { skipHabitValue } from '@budgettrellis/finance';
import { CalculatorShell, NumberField, ResultRow, usd } from './shared';

export function SkipHabitCalculator({ title }: { title?: string }) {
  const [cost, setCost] = useState(6);
  const [everyWeeks, setEveryWeeks] = useState(1);
  const r = skipHabitValue(Math.max(0, cost), Math.max(0.1, everyWeeks), 4);
  const frequency =
    everyWeeks <= 0.51
      ? 'about twice a week'
      : everyWeeks === 1
        ? 'once a week'
        : `every ${Math.round(everyWeeks)} weeks`;
  return (
    <CalculatorShell
      title={title ?? 'Skip-One-Habit Calculator'}
      subtitle="The 10-year price tag of one small habit."
    >
      <>
        <NumberField
          id="sh-cost"
          label="Cost each time"
          value={cost}
          onChange={setCost}
          suffix="$"
          step={0.5}
        />
        <div>
          <label htmlFor="sh-freq" className="mb-1.5 block text-sm font-medium text-fg">
            How often
          </label>
          <select
            id="sh-freq"
            value={everyWeeks}
            onChange={(e) => setEveryWeeks(Number(e.target.value))}
            className="admin-input"
          >
            <option value={0.5}>Twice a week</option>
            <option value={1}>Once a week</option>
            <option value={2}>Every 2 weeks</option>
            <option value={4}>Once a month</option>
          </select>
          <p className="mt-1.5 text-xs text-fg-subtle">
            Skipped {frequency} and invested at 4% APY instead.
          </p>
        </div>
      </>
      <>
        <ResultRow label="Saved in one year" value={usd(r.yearlySavedDollars)} emphasis />
        <ResultRow label="10 years of deposits" value={usd(r.tenYearContributionsDollars)} />
        <ResultRow label="Worth after 10 years" value={usd(r.tenYearValueDollars)} />
        <ResultRow label="Free money (interest)" value={usd(r.tenYearInterestDollars)} />
      </>
    </CalculatorShell>
  );
}
