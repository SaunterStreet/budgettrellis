import Link from 'next/link';
import type { Block } from '@budgettrellis/content-engine';
import { SavingsGoalCalculator } from './calculators/SavingsGoalCalculator';
import { FiftyThirtyTwentyCalculator } from './calculators/FiftyThirtyTwentyCalculator';
import { EmergencyFundCalculator } from './calculators/EmergencyFundCalculator';
import { WeeklySavingsCalculator } from './calculators/WeeklySavingsCalculator';
import { DebtPayoffCalculator } from './calculators/DebtPayoffCalculator';
import { CompoundGrowthCalculator } from './calculators/CompoundGrowthCalculator';
import { PurchaseCostCalculator } from './calculators/PurchaseCostCalculator';
import { SavingsRateCalculator } from './calculators/SavingsRateCalculator';
import { SkipHabitCalculator } from './calculators/SkipHabitCalculator';
import { PaycheckPlannerCalculator } from './calculators/PaycheckPlannerCalculator';

/**
 * Typed renderer for article content blocks. The only "markup" allowed in
 * paragraph text is [label](/internal/path) links — rendered via this safe
 * transformer, never as raw HTML.
 */

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const re = /\[([^\]]+)\]\((\/[^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(
      <Link
        key={key++}
        href={m[2] ?? ''}
        className="font-medium text-brand underline decoration-moss/30 underline-offset-2 hover:decoration-moss"
      >
        {m[1]}
      </Link>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function Calculator({ id, title }: { id: string; title?: string }) {
  switch (id) {
    case 'savings-goal':
      return <SavingsGoalCalculator title={title} />;
    case 'fifty-thirty-twenty':
      return <FiftyThirtyTwentyCalculator title={title} />;
    case 'emergency-fund':
      return <EmergencyFundCalculator title={title} />;
    case 'weekly-savings':
      return <WeeklySavingsCalculator title={title} />;
    case 'debt-payoff':
      return <DebtPayoffCalculator title={title} />;
    case 'compound-growth':
      return <CompoundGrowthCalculator title={title} />;
    case 'purchase-cost':
      return <PurchaseCostCalculator title={title} />;
    case 'savings-rate':
      return <SavingsRateCalculator title={title} />;
    case 'skip-habit':
      return <SkipHabitCalculator title={title} />;
    case 'paycheck-planner':
      return <PaycheckPlannerCalculator title={title} />;
    default:
      return null;
  }
}

function AnchorLink({ id }: { id: string }) {
  return (
    <a href={`#${id}`} className="anchor" aria-label="Link to this section">
      #
    </a>
  );
}

const CALLOUT_ICONS: Record<string, { icon: React.ReactNode; label: string; className: string }> = {
  tip: {
    label: 'Tip',
    className: 'callout callout-tip',
    icon: (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 2v3m0 14v3M4.9 4.9l2.1 2.1m10 10 2.1 2.1M2 12h3m14 0h3M4.9 19.1l2.1-2.1m10-10 2.1-2.1" />
        <circle cx="12" cy="12" r="3.5" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  warning: {
    label: 'Watch out',
    className: 'callout callout-warning',
    icon: (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
      </svg>
    ),
  },
  info: {
    label: 'Good to know',
    className: 'callout callout-info',
    icon: (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4" />
        <path d="M12 8h.01" />
      </svg>
    ),
  },
  disclaimer: {
    label: 'Disclaimer',
    className: 'callout callout-info',
    icon: (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4" />
        <path d="M12 8h.01" />
      </svg>
    ),
  },
};

export function ArticleBlocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((block, i) => {
        const preceding = blocks[i - 1];
        const hasFaqHeading =
          preceding?.type === 'heading' &&
          preceding.level === 2 &&
          /^(?:faq|frequently asked questions)[.!?]?$/i.test(preceding.text.trim());
        switch (block.type) {
          case 'heading':
            return block.level === 2 ? (
              <h2
                key={i}
                id={headingId(block.text)}
                className="anchor-heading mt-12 mb-4 font-display text-2xl font-bold text-brand-strong sm:text-3xl"
              >
                <AnchorLink id={headingId(block.text)} />
                {block.text}
              </h2>
            ) : (
              <h3 key={i} className="mt-8 mb-3 font-display text-xl font-bold text-fg sm:text-2xl">
                {block.text}
              </h3>
            );
          case 'paragraph':
            return (
              <p key={i} className="mb-5 text-[1.0625rem] leading-[1.8] text-fg">
                {renderInline(block.text)}
              </p>
            );
          case 'list':
            return block.ordered ? (
              <ol
                key={i}
                className="mb-6 ml-5 list-decimal space-y-2.5 leading-[1.75] text-fg marker:font-semibold marker:text-brand"
              >
                {block.items.map((item, j) => (
                  <li key={j} className="pl-1">
                    {renderInline(item)}
                  </li>
                ))}
              </ol>
            ) : (
              <ul
                key={i}
                className="mb-6 ml-5 list-disc space-y-2.5 leading-[1.75] text-fg marker:text-brand"
              >
                {block.items.map((item, j) => (
                  <li key={j} className="pl-1">
                    {renderInline(item)}
                  </li>
                ))}
              </ul>
            );
          case 'table':
            return (
              <figure key={i} className="mb-8">
                <div className="overflow-x-auto rounded-xl border border-line-soft shadow-card">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="bg-surface-alt text-left">
                        {block.columns.map((c, j) => (
                          <th
                            key={j}
                            scope="col"
                            className="px-4 py-3 text-xs font-bold tracking-wider text-fg-muted uppercase"
                          >
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {block.rows.map((row, j) => (
                        <tr
                          key={j}
                          className="border-t border-line-soft transition-colors first:border-t-0 hover:bg-surface-alt/60"
                        >
                          {row.map((cell, k) => (
                            <td key={k} className="px-4 py-3 text-fg">
                              {renderInline(cell)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {block.caption ? (
                  <figcaption className="mt-2.5 text-center text-xs leading-relaxed text-fg-muted">
                    {block.caption}
                  </figcaption>
                ) : null}
              </figure>
            );
          case 'callout': {
            const style = CALLOUT_ICONS[block.variant] ?? CALLOUT_ICONS['info']!;
            return (
              <aside key={i} className={`mb-8 rounded-xl p-5 ${style.className}`}>
                <p className="mb-1.5 flex items-center gap-2 text-sm font-bold text-brand-strong">
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                    aria-hidden="true"
                  >
                    {style.icon}
                  </span>
                  {block.title ?? style.label}
                </p>
                <p className="pl-8 text-sm leading-relaxed text-fg">{renderInline(block.text)}</p>
              </aside>
            );
          }
          case 'calculator':
            return (
              <section key={i} className="mb-10">
                <Calculator id={block.calculatorId} title={block.title} />
              </section>
            );
          case 'example':
            return (
              <aside
                key={i}
                className="mb-8 rounded-xl border border-accent-warm/30 bg-accent-soft p-5"
              >
                <p className="mb-1.5 flex items-center gap-2 text-xs font-bold tracking-wider text-fg-muted uppercase">
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="4" y="2" width="16" height="20" rx="2" />
                    <path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h.01M16 19h.01" />
                  </svg>
                  Worked example — {block.title}
                </p>
                <p className="text-sm leading-relaxed text-fg">{renderInline(block.body)}</p>
                {block.result ? (
                  <p className="mt-2.5 inline-block rounded-lg bg-surface px-3 py-1.5 font-display text-lg font-bold text-brand-strong shadow-card">
                    {renderInline(block.result)}
                  </p>
                ) : null}
              </aside>
            );
          case 'image':
            return (
              <figure key={i} className="mb-8">
                <img
                  src={block.src}
                  alt={block.alt}
                  loading="lazy"
                  className="w-full rounded-xl shadow-card"
                />
                {block.caption ? (
                  <figcaption className="mt-2.5 text-center text-xs leading-relaxed text-fg-muted">
                    {block.caption}
                  </figcaption>
                ) : null}
              </figure>
            );
          case 'faq':
            return (
              <section
                key={i}
                id={hasFaqHeading && headingId(preceding.text) !== 'faq' ? 'faq' : undefined}
                className="mb-8"
              >
                {hasFaqHeading ? null : (
                  <h2
                    id="faq"
                    className="anchor-heading mt-12 mb-4 font-display text-2xl font-bold text-brand-strong sm:text-3xl"
                  >
                    <AnchorLink id="faq" />
                    Frequently asked questions
                  </h2>
                )}
                <div className="divide-y divide-line-soft rounded-xl border border-line-soft bg-surface shadow-card">
                  {block.items.map((item, j) => (
                    <details
                      key={j}
                      className="group px-5 py-4 first:rounded-t-xl last:rounded-b-xl"
                    >
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-fg marker:hidden">
                        {item.q}
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          className="shrink-0 text-brand transition-transform duration-200 group-open:rotate-45"
                          aria-hidden="true"
                        >
                          <path d="M12 5v14M5 12h14" />
                        </svg>
                      </summary>
                      <p className="mt-3 text-sm leading-relaxed text-fg-muted">
                        {renderInline(item.a)}
                      </p>
                    </details>
                  ))}
                </div>
              </section>
            );
          default:
            return null;
        }
      })}
    </>
  );
}

export function headingId(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function extractHeadings(blocks: Block[]): { id: string; text: string }[] {
  return blocks
    .filter((b): b is Extract<Block, { type: 'heading' }> => b.type === 'heading' && b.level === 2)
    .map((b) => ({ id: headingId(b.text), text: b.text }));
}
