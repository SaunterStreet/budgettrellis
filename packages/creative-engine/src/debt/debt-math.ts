/**
 * Debt Math Guard — the DEBT_PAYOFF counterpart of the savings Math Guard.
 *
 * Every $ amount and every APR/percentage in a debt creative must match a
 * canonical or derived fact from the DebtFactSheet. No orphan numerals, no
 * invented payoff horizons, no APR displayed without its unit. AI never
 * judges debt math; this code does.
 */
import type { DebtFactSheet } from './debt-facts';
import { debtFactValues } from './debt-facts';

export interface DebtMathIssue {
  text: string;
  reason: string;
}

export interface DebtMathResult {
  status: 'PASS' | 'REPAIRABLE' | 'BLOCKED';
  issues: DebtMathIssue[];
  /** Dollar amounts found with no fact provenance (all BLOCKED). */
  orphanAmounts: string[];
}

const MONEY_RE = /\$\s?([\d,]+(?:\.\d{1,2})?)\s?([KkMm])?\b/g;
const PCT_RE = /(\d{1,2}(?:\.\d{1,2})?)\s?%/g;
const MONTHS_RE = /\b(\d{1,3})\s+(months?|mos?\b)/gi;

function parseMoney(raw: string, suffix?: string): number {
  const base = Number(raw.replace(/,/g, ''));
  if (!Number.isFinite(base)) return NaN;
  if (suffix === 'K' || suffix === 'k') return base * 1000 * 100;
  if (suffix === 'M' || suffix === 'm') return base * 1_000_000 * 100;
  return Math.round(base * 100);
}

export function validateDebtMath(
  texts: string[],
  sheet: DebtFactSheet,
  opts: { recipeDerivedCents?: readonly number[] } = {},
): DebtMathResult {
  const values = debtFactValues(sheet);
  const centsSet = new Set<number>();
  for (const [key, value] of Object.entries(values)) {
    if (key.startsWith('debt_apr_bps')) continue;
    centsSet.add(value);
  }
  const aprSet = new Set(sheet.debts.map((d) => d.aprBps / 100));
  const monthsValue = values['debt_payoff_months'];

  const issues: DebtMathIssue[] = [];
  const orphanAmounts: string[] = [];
  let blocked = false;

  for (const raw of texts) {
    if (!raw) continue;
    const text = String(raw);

    // Dollar amounts must match a known canonical/derived cents value, or a
    // deterministic recipe-declared derived value (e.g. exact amortization
    // milestones computed by the finance layer, never linear guesses).
    const recipeDerived = new Set(opts.recipeDerivedCents ?? []);
    MONEY_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = MONEY_RE.exec(text))) {
      const cents = parseMoney(m[1]!, m[2]);
      if (!Number.isFinite(cents) || cents === 0) continue; // narrative $0 is not a claim
      if (centsSet.has(cents) || recipeDerived.has(cents)) continue;
      // A rounded display of an exact value (e.g. $4,800 for $4,800.00) is fine;
      // also allow whole-dollar rounding of known cents.
      if (centsSet.has(Math.round(cents / 100) * 100) && cents % 100 === 0) continue;
      orphanAmounts.push(m[0]);
      issues.push({
        text: text.slice(0, 90),
        reason: `$${(cents / 100).toFixed(2)} is not a canonical or derived debt fact`,
      });
      blocked = true;
    }

    // Percentages must be a known APR with the APR unit — never a bare rate.
    PCT_RE.lastIndex = 0;
    while ((m = PCT_RE.exec(text))) {
      const pct = Number(m[1]);
      const rest = text.slice(m.index + m[0].length, m.index + m[0].length + 8);
      if (!aprSet.has(pct)) {
        issues.push({ text: text.slice(0, 90), reason: `${m[1]}% is not a canonical APR` });
        blocked = true;
      } else if (
        !/^\s?(%?\s*APR|APR)/i.test(rest) &&
        !/APR/i.test(text.slice(Math.max(0, m.index - 4), m.index))
      ) {
        issues.push({
          text: text.slice(0, 90),
          reason: `APR ${m[1]}% must be displayed with the APR unit (e.g. "24.99% APR")`,
        });
        blocked = true;
      }
    }

    // Payoff months: only claimable when the deterministic plan returned PAYOFF.
    MONTHS_RE.lastIndex = 0;
    while ((m = MONTHS_RE.exec(text))) {
      const claimed = Number(m[1]);
      if (monthsValue !== undefined) {
        if (claimed === monthsValue) continue;
        // Rounded horizon displays (e.g. "about 24 months" vs 27) are BLOCKED:
        // the creative must state the deterministic result, not a prettier one.
        issues.push({
          text: text.slice(0, 90),
          reason: `claims payoff in ${claimed} months but the deterministic plan says ${monthsValue}`,
        });
        blocked = true;
      } else {
        issues.push({
          text: text.slice(0, 90),
          reason:
            'payoff-month claims require a deterministic PAYOFF plan (this plan never pays off or is uncertain)',
        });
        blocked = true;
      }
    }
  }

  return { status: blocked ? 'BLOCKED' : 'PASS', issues, orphanAmounts };
}

/** Promise-level forbidden-claim scan (debt copy safety, Phase 34). */
const UNSUPPORTED_CLAIMS: [RegExp, string][] = [
  [/\bguaranteed\b/i, 'guaranteed outcome'],
  [
    /\bdebt[- ]free in\b/i,
    'unsupported debt-free timing phrasing (use the deterministic payoff months fact)',
  ],
  [/\bsave exactly\b/i, 'false precision about savings'],
  [/\bbest strategy\b/i, 'best-strategy claim without an objective criterion'],
  [/\beliminate debt in\b/i, 'unsupported elimination timing'],
  [/\byou'?re?\s+\d+% debt free\b/i, 'claims actual personal progress without user data'],
];

export function scanDebtCopySafety(texts: string[]): string[] {
  const joined = texts.filter(Boolean).join(' | ');
  return UNSUPPORTED_CLAIMS.filter(([re]) => re.test(joined)).map(([, reason]) => reason);
}
