/**
 * Topic archetypes.
 *
 * The deterministic mock generators key off these; real LLM prompts can use
 * them as hints too. Money figures are parsed from the topic title so all
 * numbers in generated content come from the finance package, never invented.
 */

export type Archetype =
  'savings-goal' | 'challenge' | 'paycheck' | 'emergency-fund' | 'listicle' | 'evergreen';

export interface ParsedGoal {
  goalDollars: number;
  months: number;
}

export function detectArchetype(title: string): Archetype {
  const t = title.toLowerCase();
  if (/challenge/.test(t)) return 'challenge';
  if (/emergency fund/.test(t)) return 'emergency-fund';
  if (/paid every two weeks|biweekly|bi-weekly|paycheck/.test(t)) return 'paycheck';
  if (/save \$?\d|saving \$?\d|\$\d[\d,.]*\s*(in|by|challenge)/.test(t)) return 'savings-goal';
  if (/^\d+\s+(things|ways|expenses|ideas|rules|steps|mistakes|hacks|habits)/.test(t))
    return 'listicle';
  return 'evergreen';
}

/** Parse "$5,000 in a year" / "$3,000" style goals from a title. */
export function parseGoal(title: string): ParsedGoal | null {
  const money = /\$([\d,]+(?:\.\d{2})?)/.exec(title);
  if (!money) return null;
  const goal = Number(money[1]?.replace(/,/g, ''));
  if (!Number.isFinite(goal) || goal <= 0) return null;

  const t = title.toLowerCase();
  let months = 12;
  if (/a year|per year|12 month|one year/.test(t)) months = 12;
  else if (/(\d+)\s*month/.test(t)) {
    months = Number(/(\d+)\s*month/.exec(t)?.[1]) || 12;
  } else if (/(\d+)\s*week/.test(t)) {
    months = Math.max(1, Math.round((Number(/(\d+)\s*week/.exec(t)?.[1]) || 52) / 4.345));
  } else if (/a month|per month|monthly/.test(t)) {
    months = 1;
  }
  return { goalDollars: goal, months };
}
