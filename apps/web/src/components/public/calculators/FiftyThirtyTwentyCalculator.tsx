'use client';

import { useState } from 'react';
import { fiftyThirtyTwenty } from '@budgettrellis/finance';
import { CalculatorShell, NumberField, ResultRow, usd } from './shared';

export function FiftyThirtyTwentyCalculator({ title }: { title?: string }) {
  const [income, setIncome] = useState(3000);
  const b = fiftyThirtyTwenty(Math.max(0, income));
  return (
    <CalculatorShell
      title={title ?? '50/30/20 Budget Calculator'}
      subtitle="Split your take-home pay into needs, wants, and savings."
    >
      <>
        <NumberField
          id="ftt-income"
          label="Monthly take-home pay"
          value={income}
          onChange={setIncome}
          suffix="$"
          step={100}
        />
        <p className="text-xs leading-relaxed text-fg-muted">
          50% needs · 30% wants · 20% savings &amp; extra debt payoff. Adjust to your reality —
          it&apos;s a starting point, not a rule.
        </p>
      </>
      <>
        <ResultRow label="Needs (50%)" value={usd(b.needsDollars)} emphasis />
        <ResultRow label="Wants (30%)" value={usd(b.wantsDollars)} />
        <ResultRow label="Savings (20%)" value={usd(b.savingsDollars)} />
      </>
    </CalculatorShell>
  );
}
