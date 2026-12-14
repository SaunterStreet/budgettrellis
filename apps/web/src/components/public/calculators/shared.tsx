'use client';

import type { ReactNode } from 'react';

export function CalculatorShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  /** Two JSX children: inputs (left) and results (right). */
  children: [ReactNode, ReactNode];
}) {
  const [inputs, results] = children;
  return (
    <section className="not-prose overflow-hidden rounded-2xl border border-line-soft bg-surface shadow-lift">
      <div className="relative bg-brand-strong px-6 py-5">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgb(255 255 255 / 0.5) 1px, transparent 1px), linear-gradient(to bottom, rgb(255 255 255 / 0.5) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
        <h2 className="relative font-display text-xl font-bold tracking-tight text-page">
          {title}
        </h2>
        {subtitle ? <p className="relative mt-1 text-sm text-on-brand-muted">{subtitle}</p> : null}
      </div>
      <div className="grid gap-0 md:grid-cols-2">
        <div className="space-y-4 p-6">
          <p className="eyebrow text-fg-subtle">Your numbers</p>
          {inputs}
        </div>
        <div className="relative border-t border-line-soft bg-surface-alt/50 p-6 md:border-t-0 md:border-l">
          <p className="eyebrow mb-1 text-fg-subtle">Your results</p>
          {results}
        </div>
      </div>
    </section>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  min = 0,
  max = 10_000_000,
  step = 1,
  suffix,
  id,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  id: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-fg">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          value={Number.isFinite(value) ? value : ''}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const n = Number(e.target.value);
            onChange(
              Number.isFinite(n)
                ? Math.max(
                    min,
                    Math.min(max, suffix === 'mo' || suffix === 'wk' ? Math.round(n) : n),
                  )
                : min,
            );
          }}
          className="w-full rounded-lg border border-line-soft bg-surface px-3.5 py-2.5 font-display text-base font-semibold tracking-tight text-fg shadow-[inset_0_1px_2px_rgb(26_38_32/0.04)] transition-shadow focus:border-brand focus:outline-none focus:ring-[3px] focus:ring-brand/15"
        />
        {suffix ? (
          <span className="w-9 shrink-0 text-center text-xs font-bold text-fg-subtle uppercase">
            {suffix}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function ResultRow({
  label,
  value,
  emphasis = false,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-4 py-2 ${emphasis ? 'border-t-2 border-brand pt-3' : ''}`}
    >
      <span className={`text-sm ${emphasis ? 'font-bold text-brand-strong' : 'text-fg-muted'}`}>
        {label}
      </span>
      <span
        className={`font-display font-bold tabular-nums tracking-tight ${emphasis ? 'text-2xl text-brand-strong' : 'text-lg text-fg'}`}
      >
        {value}
      </span>
    </div>
  );
}

export function usd(n: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n);
}
