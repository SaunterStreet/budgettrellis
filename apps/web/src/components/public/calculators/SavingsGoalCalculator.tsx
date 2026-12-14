'use client';

import { useState } from 'react';
import { savingsGoalBreakdown } from '@budgettrellis/finance';
import { CalculatorShell, NumberField, ResultRow, usd } from './shared';

export function SavingsGoalCalculator({ title }: { title?: string }) {
  const [goal, setGoal] = useState(5000);
  const [months, setMonths] = useState(12);
  const b = savingsGoalBreakdown(Math.max(0, goal), Math.max(1, Math.min(120, months || 1)));
  return (
    <CalculatorShell
      title={title ?? 'Savings Goal Calculator'}
      subtitle="Break your goal into monthly, weekly, and daily amounts."
    >
      <>
        <NumberField
          id="sg-goal"
          label="Savings goal"
          value={goal}
          onChange={setGoal}
          suffix="$"
          step={100}
        />
        <NumberField
          id="sg-months"
          label="Timeline (months)"
          value={months}
          onChange={setMonths}
          min={1}
          max={120}
          suffix="mo"
        />
      </>
      <>
        <ResultRow label="Per month" value={usd(b.monthlyDollars)} emphasis />
        <ResultRow label="Per paycheck (2×/mo)" value={usd(b.paycheckDollars)} />
        <ResultRow label="Per week" value={usd(b.weeklyDollars)} />
        <ResultRow label="Per day" value={usd(b.dailyDollars)} />
      </>
    </CalculatorShell>
  );
}
