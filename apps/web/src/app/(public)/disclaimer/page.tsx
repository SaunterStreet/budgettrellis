import { publicMetadata } from '@/lib/public-metadata';
import type { Metadata } from 'next';
import Link from 'next/link';
import { project } from '@budgettrellis/config';
import { PageHero } from '@/components/public/PageHero';

export const metadata: Metadata = publicMetadata(
  'Financial disclaimer',
  `${project.brandName} provides educational information, not financial advice.`,
  '/disclaimer',
);

export default function DisclaimerPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">
      <PageHero eyebrow="Legal" title="Financial disclaimer" />
      <div className="prose prose-sm mt-10 max-w-none text-fg">
        <p className="rounded-xl border-l-4 border-warn bg-surface-alt p-4 not-prose">
          <strong>{project.brandName} provides educational information only.</strong> Nothing on
          this site is individualized financial, investment, tax, or legal advice.
        </p>
        <h2>What our content is</h2>
        <p>
          General educational material about budgeting and money habits. Examples and calculations
          are illustrative: they show the math for stated inputs, not predictions for your life. All
          calculator results depend entirely on the numbers you enter.
        </p>
        <h2>What our content is not</h2>
        <ul>
          <li>A recommendation to buy, sell, or hold any financial product.</li>
          <li>Tax or legal guidance for your jurisdiction or situation.</li>
          <li>A promise of any financial outcome.</li>
        </ul>
        <h2>Rules of thumb</h2>
        <p>
          Frameworks like the 50/30/20 split or three-to-six-month emergency fund targets are
          widely-taught starting points, not one-size-fits-all requirements. Your circumstances
          always beat a rule of thumb.
        </p>
        <h2>Verify what matters</h2>
        <p>
          Your circumstances differ from any example: income stability, taxes, benefits, family, and
          location all change the math. Before acting on a number that matters — a savings target, a
          payoff date, a withholding amount — redo it with your own figures, and treat results you
          can&apos;t reproduce as a signal to look closer. No financial result is guaranteed.
        </p>
        <h2>Professional advice</h2>
        <p>
          For decisions with significant consequences — taxes, investing, debt, legal matters —
          consult a qualified professional who can look at your actual situation.
        </p>
        <p>
          Questions about how we source and verify content? See{' '}
          <Link href="/about">how our content is made</Link>.
        </p>
      </div>
    </div>
  );
}
