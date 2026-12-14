'use client';

import { useState } from 'react';
import { emergencyFundPlan } from '@budgettrellis/finance';
import { CalculatorShell, NumberField, ResultRow, usd } from './shared';

export function EmergencyFundCalculator({ title }: { title?: string }) {
  const [expenses, setExpenses] = useState(2200);
  const [months, setMonths] = useState(3);
  const [contribution, setContribution] = useState(250);
  const plan = emergencyFundPlan(
    Math.max(0, expenses),
    Math.max(1, months || 1),
    Math.max(0, contribution),
  );
  return (
    <CalculatorShell
      title={title ?? 'Emergency Fund Calculator'}
      subtitle="Size your fund from real essential expenses."
    >
      <>
        <NumberField
          id="ef-expenses"
          label="Monthly essential expenses"
          value={expenses}
          onChange={setExpenses}
          suffix="$"
          step={50}
        />
        <NumberField
          id="ef-months"
          label="Target coverage (months)"
          value={months}
          onChange={setMonths}
          min={1}
          max={24}
          suffix="mo"
        />
        <NumberField
          id="ef-contrib"
          label="Monthly contribution"
          value={contribution}
          onChange={setContribution}
          suffix="$"
          step={25}
        />
      </>
      <>
        <ResultRow label="Full target" value={usd(plan.targetDollars)} emphasis />
        <ResultRow label="1-month starter" value={usd(plan.starterDollars)} />
        <ResultRow
          label="Months to starter"
          value={Number.isFinite(plan.monthsToStarter) ? String(plan.monthsToStarter) : '—'}
        />
        <ResultRow
          label="Months to full target"
          value={Number.isFinite(plan.monthsToTarget) ? String(plan.monthsToTarget) : '—'}
        />
      </>
    </CalculatorShell>
  );
}
