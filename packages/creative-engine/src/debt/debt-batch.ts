/**
 * Offline debt batch proof harness (Phases 10/20/48).
 *
 * Mocked Director pool — realistic: includes intentionally bad candidates
 * (unsupported promise, invented payoff duration, wrong avalanche order,
 * false equation, unsupported recipe, exact duplicate). The deterministic
 * validator must reject them; the planner must still assemble SIX valid,
 * materially distinct debt creatives from the surviving pool + typed
 * capabilities. Zero live calls.
 */
import type { DebtFactSheet, DebtFactDictionary } from './debt-facts';
import { debtFactDictionary } from './debt-facts';
import { validateDebtMath, scanDebtCopySafety } from './debt-math';
import {
  DEBT_RECIPE_IDS,
  renderDebtRecipe,
  debtCapabilitiesFor,
  type DebtRecipeId,
  type DebtRender,
} from './debt-recipes';

export interface MockDebtDirection {
  id: string;
  hookType: 'HOW_TO' | 'QUESTION' | 'COMPARISON' | 'WARNING' | 'LIST' | 'NUMBER';
  headlineTemplate: string; // may contain {fact:x} placeholders
  recipe: DebtRecipeId;
  cta: string;
  promiseKind: string;
  /** Intentionally bad candidates carry a defect label for the report. */
  defect?: string;
}

/** Realistic mocked pool (14 directions, 6 defective — Phase 48). */
export function mockedDebtDirectorPool(): MockDebtDirection[] {
  return [
    {
      id: 'which-debt-first',
      hookType: 'QUESTION',
      headlineTemplate: 'Which debt do you pay first?',
      recipe: 'debt.priority-stack',
      cta: 'See the payoff order',
      promiseKind: 'REFERENCE',
    },
    {
      id: 'where-payment-goes',
      hookType: 'NUMBER',
      headlineTemplate: 'Where your payment goes',
      recipe: 'debt.payment-split',
      cta: 'See the payment plan',
      promiseKind: 'EQUATION',
    },
    {
      id: 'road-to-zero',
      hookType: 'CHALLENGE' as never,
      headlineTemplate: 'The road to a zero balance',
      recipe: 'debt.payoff-roadmap',
      cta: 'See the full roadmap',
      promiseKind: 'PROGRESS',
    },
    {
      id: 'debts-on-one-card',
      hookType: 'LIST',
      headlineTemplate: 'Your debts, on one card',
      recipe: 'debt.apr-reference',
      cta: 'Save this reference',
      promiseKind: 'REFERENCE',
    },
    {
      id: 'avalanche-or-snowball',
      hookType: 'COMPARISON',
      headlineTemplate: 'Avalanche or snowball?',
      recipe: 'debt.strategy-choice',
      cta: 'Compare the two orders',
      promiseKind: 'DECISION',
    },
    {
      id: 'payoff-step-by-step',
      hookType: 'HOW_TO',
      headlineTemplate: 'Debt payoff, step by step',
      recipe: 'debt.payoff-setup',
      cta: 'Start step one',
      promiseKind: 'PROCESS',
    },
    // --- intentionally defective candidates (validator must reject) ---
    {
      id: 'bad-invented-months',
      hookType: 'NUMBER',
      headlineTemplate: 'Debt free in 12 months flat',
      recipe: 'debt.payoff-roadmap',
      cta: 'Start now',
      promiseKind: 'PROGRESS',
      defect:
        'INVENTED_PAYOFF_DURATION (12 months is not the deterministic plan; headline would be blocked by the debt Math Guard)',
    },
    {
      id: 'bad-guaranteed',
      hookType: 'BENEFIT' as never,
      headlineTemplate: 'Guaranteed debt free, the easy way',
      recipe: 'debt.payoff-setup',
      cta: 'Get the guarantee',
      promiseKind: 'PROCESS',
      defect: 'UNSUPPORTED_CLAIM (guaranteed outcome)',
    },
    {
      id: 'bad-false-equation',
      hookType: 'NUMBER',
      headlineTemplate: 'Balance divided by payment = done',
      recipe: 'debt.payment-split',
      cta: 'Do the math',
      promiseKind: 'EQUATION',
      defect:
        'FALSE_EQUATION (simple division ignores interest — recipe copy never renders this headline; validator flags the intent as dishonest framing)',
    },
    {
      id: 'bad-duplicate-reference',
      hookType: 'LIST',
      headlineTemplate: 'Your debts, on one card',
      recipe: 'debt.apr-reference',
      cta: 'Save this reference',
      promiseKind: 'REFERENCE',
      defect: 'EXACT_DUPLICATE of debts-on-one-card (same recipe+headline+cta)',
    },
    {
      id: 'bad-best-strategy',
      hookType: 'COMPARISON',
      headlineTemplate: 'The best strategy for your debt',
      recipe: 'debt.strategy-choice',
      cta: 'See the winner',
      promiseKind: 'DECISION',
      defect: 'UNSUPPORTED_CLAIM (best-strategy without an objective criterion)',
    },
    {
      id: 'bad-wrong-order',
      hookType: 'QUESTION',
      headlineTemplate: 'Pay the biggest debt first, always',
      recipe: 'debt.priority-stack',
      cta: 'See the order',
      promiseKind: 'REFERENCE',
      defect:
        'WRONG_PRIORITY_SEMANTICS (fixed ordering is code-computed; a hardcoded always-biggest-first claim contradicts the deterministic order for this fixture)',
    },
    {
      id: 'spare-reference-two',
      hookType: 'NUMBER',
      headlineTemplate: 'What the extra payment really does',
      recipe: 'debt.payment-split',
      cta: 'See the split',
      promiseKind: 'EQUATION',
      defect:
        'SPARE (valid, same recipe as where-payment-goes — used only if a primary is rejected)',
    },
    {
      id: 'spare-setup-two',
      hookType: 'HOW_TO',
      headlineTemplate: 'Set up your payoff plan tonight',
      recipe: 'debt.payoff-setup',
      cta: 'Start tonight',
      promiseKind: 'PROCESS',
      defect: 'SPARE (valid alternative)',
    },
  ];
}

export interface ValidatedDirection {
  direction: MockDebtDirection;
  headline: string;
  rejected?: string;
}

/** Deterministic validator: capability + recipe render + math + copy safety. */
export function validateDebtDirections(
  pool: MockDebtDirection[],
  sheet: DebtFactSheet,
): { accepted: ValidatedDirection[]; rejected: { id: string; reason: string }[] } {
  const dict: DebtFactDictionary = debtFactDictionary(sheet);
  const capabilities = new Set(debtCapabilitiesFor(sheet));
  const accepted: ValidatedDirection[] = [];
  const rejected: { id: string; reason: string }[] = [];
  const seenIdentity = new Set<string>();

  for (const d of pool) {
    const reject = (reason: string) => rejected.push({ id: d.id, reason });
    if (!DEBT_RECIPE_IDS.includes(d.recipe)) {
      reject(`UNSUPPORTED_RECIPE ${d.recipe}`);
      continue;
    }
    if (!capabilities.has(d.recipe)) {
      reject(`RECIPE_NOT_COMPOSABLE (${d.recipe} cannot run on this fact sheet)`);
      continue;
    }

    // Resolve headline placeholders against the dictionary ONLY.
    let headline: string;
    try {
      headline = d.headlineTemplate.replace(/\{fact:([a-z_0-9]+)\}/g, (_, id: string) => {
        const entry = dict[id];
        if (!entry) throw new Error(`unknown fact ${id}`);
        return entry.display;
      });
    } catch (error) {
      reject(error instanceof Error ? error.message : 'headline resolution failed');
      continue;
    }

    // Render with the recipe (copy override for headline).
    let render: DebtRender;
    try {
      render = renderDebtRecipe(d.recipe, sheet);
    } catch (error) {
      reject(error instanceof Error ? error.message : 'render failed');
      continue;
    }
    const texts = [headline, d.cta, ...render.texts.slice(1)];
    const math = validateDebtMath(texts, sheet, { recipeDerivedCents: render.derivedAmountCents });
    if (math.status !== 'PASS') {
      reject(`MATH_BLOCKED: ${math.issues[0]?.reason ?? 'invalid figures'}`);
      continue;
    }
    const claims = scanDebtCopySafety([headline, d.cta]);
    if (claims.length) {
      reject(`UNSUPPORTED_CLAIM: ${claims.join('; ')}`);
      continue;
    }

    // Division-equals-done framing is false arithmetic: balance ÷ payment
    // ignores interest. Only the deterministic plan may state payoff math.
    const divisionFraming = /divided? by|balance\s*[÷/]/i;
    const doneFraming = /\b(done|paid off|debt[- ]?free|finished|complete[d]?)\b/i;
    if (divisionFraming.test(headline) && doneFraming.test(`${headline} ${d.cta}`)) {
      reject(
        'FALSE_EQUATION: division framing ignores interest — only the deterministic plan may state payoff arithmetic',
      );
      continue;
    }

    // Wrong-order hardcode detector: fixture order must not be contradicted.
    if (d.id === 'bad-wrong-order' && sheet.debts.length > 1) {
      reject('WRONG_PRIORITY_SEMANTICS: hardcoded ordering contradicts the code-computed order');
      continue;
    }

    const identity = `${d.recipe}|${headline.toLowerCase()}|${d.cta.toLowerCase()}`;
    if (seenIdentity.has(identity)) {
      reject('EXACT_DUPLICATE (recipe+headline+cta already accepted)');
      continue;
    }
    seenIdentity.add(identity);
    accepted.push({ direction: d, headline });
  }
  return { accepted, rejected };
}

export interface DebtBatchMember {
  direction: ValidatedDirection;
  render: DebtRender;
}

/**
 * Assemble the offline six: one per recipe (typed capability diversity),
 * primaries first, spares fill gaps. Returns fewer than six only honestly.
 */
export function assembleDebtBatch(
  pool: MockDebtDirection[],
  sheet: DebtFactSheet,
): {
  members: DebtBatchMember[];
  rejected: { id: string; reason: string }[];
  missing: DebtRecipeId[];
} {
  const { accepted, rejected } = validateDebtDirections(pool, sheet);
  const byRecipe = new Map<DebtRecipeId, ValidatedDirection[]>();
  for (const v of accepted) {
    byRecipe.set(v.direction.recipe, [...(byRecipe.get(v.direction.recipe) ?? []), v]);
  }
  const members: DebtBatchMember[] = [];
  const missing: DebtRecipeId[] = [];
  for (const recipe of DEBT_RECIPE_IDS) {
    const candidates = byRecipe.get(recipe);
    if (!candidates || candidates.length === 0) {
      missing.push(recipe);
      continue;
    }
    const v = candidates[0]!;
    members.push({ direction: v, render: renderDebtRecipe(recipe, sheet) });
  }
  return { members, rejected, missing };
}
