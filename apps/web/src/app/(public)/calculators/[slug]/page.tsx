import { publicMetadata } from '@/lib/public-metadata';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { CALCULATORS } from '@budgettrellis/finance';
import { SavingsGoalCalculator } from '@/components/public/calculators/SavingsGoalCalculator';
import { FiftyThirtyTwentyCalculator } from '@/components/public/calculators/FiftyThirtyTwentyCalculator';
import { EmergencyFundCalculator } from '@/components/public/calculators/EmergencyFundCalculator';
import { WeeklySavingsCalculator } from '@/components/public/calculators/WeeklySavingsCalculator';
import { DebtPayoffCalculator } from '@/components/public/calculators/DebtPayoffCalculator';
import { CompoundGrowthCalculator } from '@/components/public/calculators/CompoundGrowthCalculator';
import { PurchaseCostCalculator } from '@/components/public/calculators/PurchaseCostCalculator';
import { SavingsRateCalculator } from '@/components/public/calculators/SavingsRateCalculator';
import { SkipHabitCalculator } from '@/components/public/calculators/SkipHabitCalculator';
import { PaycheckPlannerCalculator } from '@/components/public/calculators/PaycheckPlannerCalculator';
import { Breadcrumb } from '@/components/public/Breadcrumb';

export function generateStaticParams() {
  return CALCULATORS.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const calc = CALCULATORS.find((c) => c.slug === slug);
  if (!calc) return {};
  return publicMetadata(calc.name, calc.description, `/calculators/${calc.slug}`);
}

export default async function CalculatorPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const calc = CALCULATORS.find((c) => c.slug === slug);
  if (!calc) notFound();
  const others = CALCULATORS.filter((c) => c.id !== calc.id);

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">
      <Breadcrumb
        items={[
          { href: '/', label: 'Home' },
          { href: '/calculators', label: 'Calculators' },
          { label: calc.name },
        ]}
      />
      <h1 className="font-display text-3xl font-bold text-balance text-brand-strong sm:text-4xl">
        {calc.name}
      </h1>
      <p className="mt-3 max-w-xl text-lg leading-relaxed text-fg-muted">{calc.description}</p>
      <div className="mt-8">
        {calc.id === 'savings-goal' && <SavingsGoalCalculator />}
        {calc.id === 'fifty-thirty-twenty' && <FiftyThirtyTwentyCalculator />}
        {calc.id === 'emergency-fund' && <EmergencyFundCalculator />}
        {calc.id === 'weekly-savings' && <WeeklySavingsCalculator />}
        {calc.id === 'debt-payoff' && <DebtPayoffCalculator />}
        {calc.id === 'compound-growth' && <CompoundGrowthCalculator />}
        {calc.id === 'purchase-cost' && <PurchaseCostCalculator />}
        {calc.id === 'savings-rate' && <SavingsRateCalculator />}
        {calc.id === 'skip-habit' && <SkipHabitCalculator />}
        {calc.id === 'paycheck-planner' && <PaycheckPlannerCalculator />}
      </div>
      <p className="mt-6 text-xs leading-relaxed text-fg-muted">
        Results are illustrative estimates computed from your inputs. Educational information only —
        not financial advice.
      </p>

      {others.length > 0 ? (
        <section aria-label="Other calculators" className="mt-12 border-t border-line-soft pt-8">
          <p className="eyebrow mb-4 text-fg-muted">More free calculators</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {others.map((o) => (
              <Link
                key={o.id}
                href={o.path}
                className="group rounded-card border border-line-soft bg-surface px-4 py-3.5 text-sm font-semibold text-brand-strong shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift hover:text-brand"
              >
                {o.name}
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
