import type { MockTextProvider } from '@budgettrellis/ai';
import {
  fiftyThirtyTwenty,
  savingsGoalBreakdown,
  emergencyFundPlan,
  fixedAmountForTarget,
  fixedDailyChallenge,
  paycheckBreakdown,
  roundCents,
} from '@budgettrellis/finance';
import { formatUsd, slugify } from '@budgettrellis/shared';
import { seededRandom } from '@budgettrellis/shared';
import { detectArchetype, parseGoal, type Archetype } from './archetypes';
import type { ArticleClaim, Block } from './blocks';

/**
 * Deterministic mock builders for the text provider.
 *
 * These produce genuinely publishable educational content where every number
 * is computed by @budgettrellis/finance — the same safety contract a real
 * provider must follow. Used when no AI credentials are configured and by
 * tests/seeds, so the entire pipeline (QA, revisions, costs, approval) runs
 * identically with or without a live LLM.
 */

interface BriefVars {
  topicTitle: string;
  categoryName: string;
  primaryKeyword?: string;
  secondaryKeywords?: string[];
  readerPromise?: import('./reader-promise').ReaderPromise;
}

interface ArticleVars extends BriefVars {
  angle?: string;
  wordTarget?: number;
  keywords?: string[];
}

// ---------------------------------------------------------------------------
// Brief
// ---------------------------------------------------------------------------

function buildBrief(vars: Record<string, unknown>) {
  const v = vars as unknown as BriefVars;
  const archetype = detectArchetype(v.topicTitle);
  const outline = briefOutline(archetype);
  return {
    angle: briefAngle(archetype, v.topicTitle),
    ...(v.readerPromise
      ? {
          utilityPlan: {
            promiseId: v.readerPromise.id,
            sourceSections: [],
            missingReasons: ['Mock source does not certify the requested canonical utility.'],
          },
        }
      : {}),
    outline,
    keywords: [v.primaryKeyword ?? v.topicTitle.toLowerCase(), ...(v.secondaryKeywords ?? [])]
      .filter(Boolean)
      .slice(0, 6),
    wordTarget: (1100 + seededRandom(v.topicTitle)() * 400) | 0,
    claims: [
      { claimType: 'EXAMPLE', claim: 'Numerical examples illustrate the goal math.' },
      {
        claimType: 'EDITORIAL_ADVICE',
        claim: 'Budgeting suggestions are general educational guidance.',
      },
    ],
  };
}

function briefAngle(archetype: Archetype, title: string): string {
  switch (archetype) {
    case 'savings-goal':
      return `Break the number down to a daily habit, then rebuild motivation with milestone checkpoints.`;
    case 'challenge':
      return `Turn saving into a short, finishable game with a visible tracker.`;
    case 'paycheck':
      return `Budget around paydays, not calendar months — and give every "extra" paycheck a job.`;
    case 'emergency-fund':
      return `Size the fund from your real essential expenses, then build it in starter milestones.`;
    case 'listicle':
      return `A scannable, specific list where every item saves real money without feeling deprived.`;
    default:
      return `A calm, step-by-step system for ${title.toLowerCase()} that a beginner can start this week.`;
  }
}

function briefOutline(archetype: Archetype) {
  const h = (heading: string, points: string[], blockTypes: string[]) => ({
    heading,
    points,
    blockTypes,
  });
  switch (archetype) {
    case 'savings-goal':
      return [
        h(
          'What the goal takes per month, week, and day',
          ['computed breakdown', 'why small periods matter'],
          ['table', 'calculator', 'paragraph'],
        ),
        h(
          'A milestone plan you can actually follow',
          ['quarterly checkpoints', 'front-load when possible'],
          ['table', 'paragraph'],
        ),
        h('Where the money can come from', ['expense swaps', 'windfalls'], ['list']),
        h('Make it stick', ['automation', 'visible progress'], ['callout', 'list']),
      ];
    case 'challenge':
      return [
        h(
          'How the challenge works',
          ['rules', 'duration', 'deposit schedule'],
          ['paragraph', 'table'],
        ),
        h('Your week-by-week tracker', ['cumulative totals'], ['table', 'calculator']),
        h('Tips to finish strong', ['pre-commitment', 'account setup'], ['list', 'callout']),
      ];
    case 'paycheck':
      return [
        h(
          'Why calendar months fight biweekly pay',
          ['two vs three paycheck months'],
          ['paragraph'],
        ),
        h(
          'Your per-paycheck numbers',
          ['computed from annual pay'],
          ['table', 'calculator', 'example'],
        ),
        h('Give every paycheck a job', ['needs/wants/savings split'], ['list', 'callout']),
        h('The two bonus paychecks', ['route to goals'], ['paragraph', 'list']),
      ];
    case 'emergency-fund':
      return [
        h(
          'How big should yours be?',
          ['based on essential expenses', 'starter milestone first'],
          ['paragraph', 'calculator', 'example'],
        ),
        h('What counts as an emergency', ['clear rules prevent leaks'], ['list']),
        h(
          'How to build it without misery',
          ['automated transfers', 'windfall routing'],
          ['list', 'callout'],
        ),
      ];
    case 'listicle':
      return [
        h(`The full list`, ['each item with a concrete swap'], ['list', 'table']),
        h(
          'How to actually keep the savings',
          ['route money to a goal'],
          ['paragraph', 'callout', 'calculator'],
        ),
      ];
    default:
      return [
        h('Start simple', ['first 15 minutes'], ['paragraph', 'list']),
        h('The system, step by step', ['numbered steps'], ['list', 'table']),
        h('Troubleshooting', ['common failure modes'], ['callout', 'faq']),
      ];
  }
}

// ---------------------------------------------------------------------------
// Article
// ---------------------------------------------------------------------------

function buildArticle(vars: Record<string, unknown>) {
  const v = vars as unknown as ArticleVars;
  const archetype = detectArchetype(v.topicTitle);
  const rng = seededRandom(v.topicTitle);
  const n = (v.topicTitle.match(/^(\d+)/)?.[1] ?? null) as string | null;

  switch (archetype) {
    case 'savings-goal':
      return savingsGoalArticle(v, rng);
    case 'challenge':
      return challengeArticle(v, rng);
    case 'paycheck':
      return paycheckArticle(v, rng);
    case 'emergency-fund':
      return emergencyFundArticle(v, rng);
    case 'listicle':
      return listicleArticle(v, rng, n ? Number(n) : 10);
    default:
      return evergreenArticle(v, rng);
  }
}

type Rng = () => number;

function savingsGoalArticle(v: ArticleVars, rng: Rng): GeneratedArticle {
  const goal = parseGoal(v.topicTitle) ?? { goalDollars: 5000, months: 12 };
  const b = savingsGoalBreakdown(goal.goalDollars, goal.months);
  const title = v.topicTitle;
  const blocks: Block[] = [
    {
      type: 'paragraph',
      text: `${formatUsd(goal.goalDollars)} sounds like a lot until you divide it by ${goal.months === 12 ? 'a year' : `${goal.months} months`}. Suddenly it's ${formatUsd(b.monthlyDollars)} a month, ${formatUsd(b.weeklyDollars)} a week, or ${formatUsd(b.dailyDollars)} a day — the price of one takeaway lunch. That reframing is the whole trick: pick the period that feels smallest to you, automate it, and let the math do the saving.`,
    },
    { type: 'heading', level: 2, text: 'What the goal actually takes' },
    {
      type: 'paragraph',
      text: `Here is the full breakdown computed for a ${formatUsd(goal.goalDollars)} goal over ${goal.months} months. Nothing here is an estimate — change the numbers in the calculator below and every figure updates.`,
    },
    {
      type: 'table',
      caption: `${formatUsd(goal.goalDollars)} in ${goal.months} months — the math`,
      columns: ['Save every...', 'Amount', 'Times per year'],
      rows: [
        ['Day', formatUsd(b.dailyDollars), '365'],
        ['Week', formatUsd(b.weeklyDollars), '52'],
        ['Paycheck (biweekly)', formatUsd(b.biweeklyDollars), '26'],
        ['Month', formatUsd(b.monthlyDollars), '12'],
      ],
    },
    {
      type: 'example',
      title: 'Check the math yourself',
      body: `${formatUsd(goal.goalDollars)} ÷ ${goal.months} months = ${formatUsd(b.monthlyDollars)} per month.`,
      result: `${formatUsd(b.monthlyDollars)} × ${goal.months} = ${formatUsd(roundCents(b.monthlyDollars * goal.months))} (small rounding differences are normal when cents are involved).`,
      check: {
        kind: 'savings-goal',
        inputs: { goalDollars: goal.goalDollars, months: goal.months },
        expect: {
          monthlyDollars: b.monthlyDollars,
          weeklyDollars: b.weeklyDollars,
          dailyDollars: b.dailyDollars,
        },
      },
    },
    { type: 'calculator', calculatorId: 'savings-goal', title: 'Plan your own number' },
    { type: 'heading', level: 2, text: 'A milestone plan you can actually follow' },
    {
      type: 'paragraph',
      text: `Big goals fail because progress feels invisible. Split yours into checkpoints and celebrate passing each one — cheaply. Mark the dates on your calendar now, before motivation dips.`,
    },
    {
      type: 'table',
      caption: 'Milestones',
      columns: ['Checkpoint', 'You have saved', 'That is...'],
      rows: [25, 50, 75, 100].map((p) => [
        `${p}%`,
        formatUsd(roundCents(goal.goalDollars * (p / 100))),
        p === 100
          ? 'goal complete 🎉'
          : `${goal.months * (p / 100) > 1 ? Math.round(goal.months * (p / 100)) : 1} months in`,
      ]),
    },
    { type: 'heading', level: 2, text: 'Where the money can come from' },
    {
      type: 'list',
      ordered: false,
      items: pickN(
        rng,
        [
          "Cancel or rotate one streaming service you barely open — rotate, don't hoard.",
          'Cook two more meals at home per week and move the takeout difference on payday.',
          'Sell one unused item per month from a closet or shelf you never touch.',
          'Move any cashback or rebate straight into savings — treat it as invisible money.',
          "Pause one subscription for 90 days; most people don't miss it.",
          'Set a 24-hour rule for non-essential purchases over $50.',
        ],
        5,
      ),
    },
    {
      type: 'callout',
      variant: 'tip',
      title: 'Automate the transfer',
      text: `Set an automatic transfer of ${formatUsd(b.paycheckDollars)} for every payday, right after your paycheck lands. Money you never see is money you never spend.`,
    },
    { type: 'heading', level: 2, text: 'Make it stick' },
    {
      type: 'list',
      ordered: true,
      items: [
        'Open a separate high-interest savings account just for this goal — mixing pools kills progress.',
        'Name the account after the goal ("Iceland trip", "first car"). Named accounts get funded.',
        'Track progress somewhere visible: a wall tracker, a spreadsheet, or a checklist.',
        "If you miss a week, don't quit — resume the schedule and add a small catch-up.",
      ],
    },
    {
      type: 'faq',
      items: [
        {
          q: "What if I can't spare the monthly amount?",
          a: `Halve the timeline: ${formatUsd(roundCents(goal.goalDollars / (goal.months * 2)))} per month gets you there in ${goal.months * 2} months. A slower finish beats an abandoned plan.`,
        },
        {
          q: 'Should this money be invested instead?',
          a: 'For goals under about five years away, savings accounts keep the money safe and available. This article is educational, not personalized investment advice.',
        },
        {
          q: 'Where should I keep the fund?',
          a: "A separate savings account you can't accidentally spend from — ideally one that pays interest. The separation matters more than the rate.",
        },
      ],
    },
  ];
  return finalize(title, blocks, [
    {
      claimType: 'CALCULATED_FACT',
      claim: `All savings breakdown figures for ${formatUsd(goal.goalDollars)} over ${goal.months} months are computed by the BudgetTrellis calculator code.`,
    },
    {
      claimType: 'EDITORIAL_ADVICE',
      claim:
        'Suggestions for finding the money and automating transfers are general educational guidance.',
    },
  ]);
}

function challengeArticle(v: ArticleVars, rng: Rng): GeneratedArticle {
  const title = v.topicTitle;
  const t = title.toLowerCase();
  const goal = parseGoal(title);

  if (/no-spend/.test(t)) {
    const blocks: Block[] = [
      {
        type: 'paragraph',
        text: `A no-spend challenge is beautifully simple: for 30 days, you buy only true essentials — rent, groceries, transport, bills. Everything else waits. It's a spending reset that shows you exactly where your money leaks, and it works because it has an end date.`,
      },
      { type: 'heading', level: 2, text: 'The rules (keep them simple)' },
      {
        type: 'list',
        ordered: true,
        items: [
          'Define "essential" before day one. Groceries, rent, utilities, transport, medicine — write the list and stick it on the fridge.',
          "Decide what happens to the money you don't spend: it goes to a named savings goal the day you save it.",
          'Allow one cheap "free pass" per week (a coffee, a snack) so one slip doesn\'t end the challenge.',
          'Track every urge you resisted. The list becomes your personal map of impulse triggers.',
        ],
      },
      { type: 'heading', level: 2, text: 'Your 30-day tracker' },
      {
        type: 'table',
        caption: 'Print this or copy it into a note',
        columns: ['Week', 'Focus', 'Money moved to savings'],
        rows: [
          ['1', 'Observation — buy essentials only, log every urge', '$ ______'],
          ['2', 'Use up pantry and leftovers before buying new', '$ ______'],
          ['3', 'Free fun only — library, walks, borrowed, nature', '$ ______'],
          ['4', 'Finish strong and write down your top 3 leaks', '$ ______'],
        ],
      },
      {
        type: 'callout',
        variant: 'tip',
        title: 'The real prize',
        text: 'The savings are nice; the self-knowledge is the jackpot. Most people find 2–3 recurring purchases they simply stop making afterwards.',
      },
      {
        type: 'calculator',
        calculatorId: 'weekly-savings',
        title: 'See what your no-spend savings become',
      },
      {
        type: 'faq',
        items: [
          {
            q: 'What counts as an emergency purchase?',
            a: 'Anything for health, safety, or keeping your job (car repair to get to work). The challenge is about wants, not neglecting needs.',
          },
          {
            q: 'Can I do a shorter version?',
            a: 'Absolutely — one no-spend week per month is a popular easier mode.',
          },
        ],
      },
    ];
    return finalize(title, blocks, [
      {
        claimType: 'EDITORIAL_ADVICE',
        claim: 'Challenge structure and rules are educational suggestions.',
      },
    ]);
  }

  const total = goal?.goalDollars ?? 3000;
  const daily = fixedAmountForTarget(total, 30);
  const plan = fixedDailyChallenge(30, daily);
  const weeklyRows = [7, 14, 21, 30].map((d) => {
    const row = plan.schedule[d - 1];
    return [`Day ${d}`, formatUsd(plan.depositStepDollars), formatUsd(row?.cumulativeDollars ?? 0)];
  });
  const blocks: Block[] = [
    {
      type: 'paragraph',
      text: `A ${formatUsd(total)} savings challenge works because it turns a intimidating number into a daily habit: ${formatUsd(daily)} a day for 30 days. You can literally watch the finish line approach one day at a time.`,
    },
    { type: 'heading', level: 2, text: 'The daily math' },
    {
      type: 'example',
      title: `${formatUsd(total)} in 30 days`,
      body: `${formatUsd(total)} ÷ 30 days = ${formatUsd(daily)} per day.`,
      result: `Save ${formatUsd(daily)} every single day and on day 30 you have exactly ${formatUsd(plan.totalDollars)}.`,
      check: {
        kind: 'challenge-total',
        inputs: { days: 30, dailyDollars: daily },
        expect: { totalDollars: plan.totalDollars },
      },
    },
    {
      type: 'table',
      caption: 'Your progress checkpoints',
      columns: ['Checkpoint', 'Daily deposit', 'Total saved'],
      rows: weeklyRows,
    },
    { type: 'heading', level: 2, text: 'Prefer weekly check-ins?' },
    {
      type: 'paragraph',
      text: `Daily transfers annoy some people. The weekly equivalent is ${formatUsd(roundCents(daily * 7))} — set one automatic weekly transfer and you get identical results with 26 fewer decisions.`,
    },
    { type: 'calculator', calculatorId: 'weekly-savings', title: 'Run your own numbers' },
    { type: 'heading', level: 2, text: 'Tips to finish the challenge' },
    {
      type: 'list',
      ordered: false,
      items: pickN(
        rng,
        [
          'Move the money every morning with your coffee — attach the habit to something you already do.',
          'Keep a visible tracker on the fridge; cross off each day.',
          'Tell one friend. Gentle accountability doubles finish rates.',
          'If you miss a day, double up the next day — never "restart Monday".',
          "Put the money where it's slightly annoying to withdraw.",
        ],
        4,
      ),
    },
    { type: 'heading', level: 2, text: 'What if you fall behind?' },
    {
      type: 'paragraph',
      text: `Missing a day is data, not failure. The simplest recovery rule: double the next day's deposit once, then continue as normal. If you miss three or more days, switch to the weekly equivalent (${formatUsd(roundCents(daily * 7))}) instead of chasing a backlog — momentum matters more than perfection, and a finished-slightly-late challenge still beats an abandoned one.`,
    },
    {
      type: 'callout',
      variant: 'warning',
      title: "Don't fund it with debt",
      text: 'The challenge only works with money you actually have. Skip days rather than carrying a credit card balance to keep the streak alive.',
    },
    {
      type: 'faq',
      items: [
        {
          q: "What if payday doesn't line up with the challenge?",
          a: `Save the equivalent lump on payday instead: ${formatUsd(roundCents(daily * 14))} every two weeks keeps you on pace.`,
        },
        {
          q: 'Can I scale it up or down?',
          a: 'Yes — the calculator above works for any target and any timeline.',
        },
      ],
    },
  ];
  return finalize(title, blocks, [
    {
      claimType: 'CALCULATED_FACT',
      claim: `Daily, weekly, and cumulative challenge figures for ${formatUsd(total)} over 30 days are computed by the challenge math code.`,
    },
    { claimType: 'EDITORIAL_ADVICE', claim: 'Challenge tips are general educational guidance.' },
  ]);
}

function paycheckArticle(v: ArticleVars, _rng: Rng): GeneratedArticle {
  const title = v.topicTitle;
  const annual = 39000; // a plain, clearly-labeled worked example
  const p = paycheckBreakdown(annual);
  const b = fiftyThirtyTwenty(p.perPaycheckDollars);
  const blocks: Block[] = [
    {
      type: 'paragraph',
      text: `Biweekly pay is a budget trap: twice a year you get a "magic" third paycheck in a month, and twice a year your bills stack up awkwardly against only two. The fix is to stop budgeting by calendar month and start budgeting by payday.`,
    },
    { type: 'heading', level: 2, text: 'Why months lie' },
    {
      type: 'paragraph',
      text: `A year has 26 biweekly paychecks but only 24 "two-paycheck months". Those 2 extra paychecks are exactly why some months feel rich and others feel broke. Plan for them on purpose and they become your savings engine.`,
    },
    { type: 'heading', level: 2, text: 'A worked example' },
    {
      type: 'paragraph',
      text: `Take a ${formatUsd(annual)} take-home salary — a deliberately round worked example, not a claim about typical income:`,
    },
    {
      type: 'example',
      title: 'Per-paycheck budget',
      body: `${formatUsd(annual)} ÷ 26 paychecks = ${formatUsd(p.perPaycheckDollars)} per paycheck.`,
      result: `Average per month: ${formatUsd(p.perMonthAverageDollars)} (2.17 paychecks).`,
      check: {
        kind: 'savings-goal',
        inputs: { goalDollars: annual, months: 12 },
        expect: { monthlyDollars: p.perMonthAverageDollars },
      },
    },
    {
      type: 'table',
      caption: '50/30/20 applied per paycheck',
      columns: ['Bucket', 'Share', 'Per paycheck'],
      rows: [
        ['Needs', '50%', formatUsd(b.needsDollars)],
        ['Wants', '30%', formatUsd(b.wantsDollars)],
        ['Savings & goals', '20%', formatUsd(b.savingsDollars)],
      ],
    },
    { type: 'calculator', calculatorId: 'fifty-thirty-twenty', title: 'Split your own paycheck' },
    { type: 'heading', level: 2, text: 'Give every paycheck a job' },
    {
      type: 'list',
      ordered: true,
      items: [
        'Pay fixed bills (rent, insurance, subscriptions) from the first paycheck of each month.',
        'Pay variable bills (groceries, transport, fun) from the second.',
        'Transfer savings the day pay lands — not "what\'s left at month end".',
        'In three-paycheck months, send the entire third check to a goal before lifestyle finds it.',
      ],
    },
    {
      type: 'callout',
      variant: 'tip',
      title: 'The two bonus checks',
      text: 'Two months per year you\'re paid three times. Decide now what those checks fund — an emergency fund starter, a sinking fund, one planned splurge — and you\'ll never "accidentally" spend them.',
    },
    { type: 'heading', level: 2, text: 'A simple starting template' },
    {
      type: 'paragraph',
      text: `On payday one, pay the fixed bills and transfer savings (${formatUsd(b.savingsDollars)} in this example). On payday two, cover groceries, transport, and fun — and move anything left to the same goal. Three-paycheck months follow the identical script with one addition: the entire extra check goes to the goal you named in advance. Review the plan on the last day of each month for five minutes; adjust the numbers, never the habit.`,
    },
    {
      type: 'faq',
      items: [
        {
          q: "My bills aren't split evenly across paydays. Now what?",
          a: "Keep one small buffer (half a paycheck) in checking so either payday can cover whichever bills arrive. You're smoothing timing, not changing totals.",
        },
        {
          q: 'Does this work for weekly pay?',
          a: 'Yes — the same idea scales: budget per payday, and expect four months per year with a fifth check.',
        },
      ],
    },
  ];
  return finalize(title, blocks, [
    {
      claimType: 'CALCULATED_FACT',
      claim:
        'Paycheck math (26 paychecks/year, 50/30/20 splits) computed from the worked example by calculator code.',
    },
    {
      claimType: 'EXAMPLE',
      claim: 'The $39,000 salary figure is a labeled worked example, not a statistic.',
    },
    {
      claimType: 'EDITORIAL_ADVICE',
      claim: 'Payday budgeting workflow is general educational guidance.',
    },
  ]);
}

function emergencyFundArticle(v: ArticleVars, _rng: Rng): GeneratedArticle {
  const title = v.topicTitle;
  const essentials = 2200; // labeled worked example
  const starter = emergencyFundPlan(essentials, 3, 250);
  const blocks: Block[] = [
    {
      type: 'paragraph',
      text: `An emergency fund is money that exists for exactly one reason: so a flat tire, a broken phone, or a short work week doesn't become credit card debt. The size question has a boring, liberating answer — it's your essential monthly expenses times a number of months you choose.`,
    },
    { type: 'heading', level: 2, text: 'Size it from your real numbers' },
    {
      type: 'paragraph',
      text: `Ignore generic targets. Multiply the expenses you'd still owe in a bad month — housing, food, utilities, transport, insurance, minimum debt payments — by how many months of cushion you want. Common guidance lands between three and six months; more adds safety, less is still infinitely better than zero.`,
    },
    {
      type: 'example',
      title: 'Worked example',
      body: `With ${formatUsd(essentials)} of monthly essentials (a labeled example, not an average), a 3-month target is ${formatUsd(starter.targetDollars)}.`,
      result: `Saving ${formatUsd(250)}/month reaches the 1-month starter (${formatUsd(starter.starterDollars)}) in ${starter.monthsToStarter} months and the full target in ${starter.monthsToTarget} months.`,
      check: {
        kind: 'emergency-fund',
        inputs: { monthlyEssentials: essentials, months: 3 },
        expect: { targetDollars: starter.targetDollars },
      },
    },
    { type: 'calculator', calculatorId: 'emergency-fund', title: 'Find your number' },
    { type: 'heading', level: 2, text: 'What counts as an emergency' },
    {
      type: 'list',
      ordered: false,
      items: [
        'Unexpected medical or dental costs not covered by insurance.',
        'Car repairs you need to keep working.',
        'Essential appliance or home repairs (the fridge, a leaking pipe).',
        'A gap in income — reduced hours, layoff, first month of a job search.',
        'NOT: concerts, gifts, vacations, or a phone upgrade. Those are sinking-fund jobs.',
      ],
    },
    {
      type: 'callout',
      variant: 'info',
      title: 'Starter fund first',
      text: `If ${formatUsd(starter.targetDollars)} feels out of reach, aim for one month of essentials first (${formatUsd(starter.starterDollars)} in this example). Small and finished beats big and abandoned.`,
    },
    { type: 'heading', level: 2, text: 'How to build it without misery' },
    {
      type: 'list',
      ordered: true,
      items: [
        'Open a separate savings account — distance prevents raids.',
        'Automate a transfer the day after each payday.',
        'Route every windfall (refund, cashback, gift) at least 50% to the fund.',
        'Pause extra debt payoff briefly if it means finishing a starter fund faster.',
        'When you use it, rebuild before any new optional saving.',
      ],
    },
    {
      type: 'faq',
      items: [
        {
          q: 'Where should the money sit?',
          a: "Somewhat boring and somewhat liquid: a savings account you can reach in a day or two, ideally earning interest. Not invested — emergency money shouldn't be able to drop 20% the week you need it.",
        },
        {
          q: 'What if I have debt?',
          a: 'A common educational approach: build a small starter fund, then direct extra cash to high-interest debt, then grow the fund to three-plus months.',
        },
      ],
    },
  ];
  return finalize(title, blocks, [
    {
      claimType: 'CALCULATED_FACT',
      claim: 'Emergency fund targets computed from the labeled worked example.',
    },
    {
      claimType: 'EDITORIAL_ADVICE',
      claim:
        'Three-to-six months framing and build order are general educational guidance, not personalized advice.',
    },
  ]);
}

function listicleArticle(v: ArticleVars, rng: Rng, count: number): GeneratedArticle {
  const title = v.topicTitle;
  const bank: { item: string; swap: string }[] = [
    {
      item: 'Brand-name over-the-counter medicine',
      swap: 'Compare the active ingredients label with the store generic — same dose, often a third of the price.',
    },
    {
      item: 'Unused subscriptions',
      swap: "Open your app-store subscriptions page and cancel anything you haven't opened in 30 days.",
    },
    {
      item: 'Default insurance rates',
      swap: 'Re-shop car or renters insurance once a year; loyalty is rarely rewarded.',
    },
    { item: 'Bottled water', swap: 'A filtered bottle pays for itself within a couple of weeks.' },
    {
      item: 'Food delivery fees',
      swap: 'Pick up instead — fees and markups quietly double the cost of a $12 meal.',
    },
    {
      item: 'Extended warranties',
      swap: 'Self-insure: put the warranty price into your emergency fund instead.',
    },
    {
      item: 'New books',
      swap: 'Library apps deliver ebooks and audiobooks free, often instantly.',
    },
    { item: 'Premium gas', swap: 'Unless your manual says premium is required, it buys nothing.' },
    {
      item: "Gym memberships you don't use",
      swap: 'Cancel and restart only when you actually have a routine.',
    },
    {
      item: 'Convenience-store snacks',
      swap: 'A weekly grocery run with a list costs a fraction per snack.',
    },
    { item: 'Cable TV', swap: 'One or two streaming rotations cover most viewing for less.' },
    {
      item: 'Paper towels',
      swap: 'Cloth rags for most cleanups — keep paper for the truly gross.',
    },
    {
      item: 'ATM fees',
      swap: "Get cash at your bank's app-mapped locations, or get cashback at checkout.",
    },
    {
      item: 'Name-brand cleaning products',
      swap: 'Vinegar, dish soap, and baking soda handle 90% of household cleaning.',
    },
    {
      item: 'Impulse checkout add-ons',
      swap: 'The stuff by the register is placed there to be grabbed — shop with a list.',
    },
    {
      item: 'Phone upgrade plans',
      swap: 'Keep a paid-off phone two extra years and bank the difference.',
    },
    {
      item: 'Lottery tickets',
      swap: 'A $5 weekly habit is $260 a year — put it in a savings challenge instead.',
    },
    {
      item: 'Cheap shoes that die',
      swap: 'One well-made pair outlasts three bargain pairs — cost-per-wear math wins.',
    },
    {
      item: 'Bank account fees',
      swap: "Plenty of banks charge nothing for basic checking. Yours shouldn't either.",
    },
    {
      item: 'Wedding-industry everything',
      swap: 'Off-season dates and non-traditional venues cut costs dramatically.',
    },
  ];
  const chosen = pickN(rng, bank, Math.min(count, bank.length));
  const rows = chosen.map((c, i) => [String(i + 1), c.item, c.swap]);
  const blocks: Block[] = [
    {
      type: 'paragraph',
      text: `The easiest money to save is money you're already spending without noticing. Each item below comes with a concrete swap — pick two this week, not all ${count} at once, and move what you save somewhere it can grow.`,
    },
    { type: 'heading', level: 2, text: 'The list' },
    {
      type: 'table',
      caption: `${count} stops, ranked by ease`,
      columns: ['#', 'Stop buying', 'Do instead'],
      rows,
    },
    { type: 'heading', level: 2, text: 'Keep the savings' },
    {
      type: 'paragraph',
      text: 'Money you stop spending vanishes unless you give it a destination. On your next payday, transfer the rough amount these swaps free up into a separate account — even $20 a week becomes over $1,000 in a year.',
    },
    { type: 'calculator', calculatorId: 'savings-goal', title: 'Set the destination' },
    {
      type: 'callout',
      variant: 'tip',
      title: 'One in, one done',
      text: 'Adopt swaps one at a time. Habits adopted in batches tend to drop off in batches.',
    },
    { type: 'heading', level: 2, text: 'Make the cut stick' },
    {
      type: 'paragraph',
      text: 'A swap only becomes savings when the money moves somewhere deliberate. The pattern that works: the same week you cancel an expense, schedule a transfer for roughly what it cost. If the membership was $40 a month, send $40 to savings on the day it used to be charged. Your checking account never absorbs the difference, so there is nothing to miss and nothing to renegotiate with yourself.',
    },
    {
      type: 'paragraph',
      text: "Give the freed-up cash one clear job at a time — a starter emergency fund first, then a specific goal like a car-repair fund or a trip fund. Money with a name gets saved; money without a name gets spent. Re-skim this list once a quarter: subscriptions creep back, insurance drifts upward, and yesterday's good deal quietly reprices.",
    },
    {
      type: 'faq',
      items: [
        {
          q: 'Do I have to cut all of these?',
          a: 'No — pick the two or three with the biggest dollar impact for you and ignore the rest. A short list you keep beats a long list you resent.',
        },
        {
          q: 'How do I stop subscriptions from creeping back?',
          a: 'Set a recurring three-month calendar reminder to skim every charge on your statement. Anything you cannot remember using gets cancelled on the spot, not "next month".',
        },
      ],
    },
  ];
  return finalize(title, blocks, [
    {
      claimType: 'EDITORIAL_ADVICE',
      claim:
        'All items are general educational suggestions; no performance claims or statistics are made.',
    },
  ]);
}

function evergreenArticle(v: ArticleVars, _rng: Rng): GeneratedArticle {
  const title = v.topicTitle;
  const t = title.toLowerCase();
  const blocks: Block[] = [];

  if (/sinking fund/.test(t)) {
    blocks.push(
      {
        type: 'paragraph',
        text: `A sinking fund is the opposite of a surprise: it's money you save in advance for expenses you know are coming — car registration, holidays, glasses, the deposit on a new apartment. Instead of one painful bill, you pay yourself a little every month.`,
      },
      { type: 'heading', level: 2, text: 'How to start one' },
      {
        type: 'list',
        ordered: true,
        items: [
          'List the irregular expenses that blindsided you last year (check your statements).',
          "Estimate each cost and when it's due.",
          "Divide cost by months remaining — that's your monthly contribution.",
          'Create one savings account (or one spreadsheet row per fund) and automate the transfers.',
          "Spend from the fund guilt-free when the bill arrives. That's the whole point.",
        ],
      },
      { type: 'heading', level: 2, text: 'A worked example' },
      {
        type: 'example',
        title: 'Holiday fund',
        body: `A $600 holiday budget saved over 6 months is $100 per month — about $23 per week.`,
        result: '$100 × 6 = $600, saved and ready before the season starts.',
        check: {
          kind: 'savings-goal',
          inputs: { goalDollars: 600, months: 6 },
          expect: { monthlyDollars: 100 },
        },
      },
      { type: 'calculator', calculatorId: 'savings-goal', title: 'Plan your first sinking fund' },
      {
        type: 'callout',
        variant: 'tip',
        title: 'Start with the top three',
        text: 'Three well-fed sinking funds beat ten empty ones. Car, holidays, and home/rent deposits cover most surprises.',
      },
      {
        type: 'faq',
        items: [
          {
            q: 'Sinking fund vs emergency fund?',
            a: 'Emergency funds are for unknown-when, unknown-what surprises. Sinking funds are for known expenses with known dates. You need both, but sinking funds prevent most "emergencies".',
          },
        ],
      },
    );
    return finalize(title, blocks, [
      {
        claimType: 'CALCULATED_FACT',
        claim: 'Holiday fund example math computed by calculator code.',
      },
      {
        claimType: 'EDITORIAL_ADVICE',
        claim: 'Sinking fund setup guidance is general educational advice.',
      },
    ]);
  }

  if (/meal|grocer|food/.test(t)) {
    blocks.push(
      {
        type: 'paragraph',
        text: `Cheap meals don't have to be sad. The budget that works is built on a handful of cheap, flexible base recipes you actually like, rotated with whatever's on sale. Below is a starter framework — adjust the flavors, keep the structure.`,
      },
      { type: 'heading', level: 2, text: 'The five base meals' },
      {
        type: 'table',
        columns: ['Base', 'Core cheap ingredients', 'Flexible upgrade'],
        rows: [
          ['Rice bowls', 'Rice, beans, frozen veg, egg', 'Any meat on sale, hot sauce'],
          ['Pasta night', 'Pasta, canned tomatoes, garlic, oil', 'Parmesan ends, spinach'],
          [
            'Soup Sunday',
            'Lentils/potatoes, stock, whatever veg is wilting',
            'Sausage, crusty bread',
          ],
          ['Tortilla fillings', 'Tortillas, beans, rice, salsa', 'Cheese, roast veg'],
          ['Breakfast for dinner', 'Eggs, potatoes, toast', 'Peppers, hot sauce'],
        ],
      },
      { type: 'heading', level: 2, text: 'The grocery rules' },
      {
        type: 'list',
        ordered: false,
        items: [
          "Build the week's menu from the store's sale flyer, not from Pinterest.",
          'Shop with a list and eat first — hungry shopping adds impulse items.',
          "Buy dry beans and rice in bulk; they're the cheapest nutrition per dollar.",
          'Frozen vegetables are nutritionally comparable to fresh and never rot in the drawer.',
          'Cook once, eat twice: doubling a recipe costs little extra time and kills takeout temptation.',
        ],
      },
      {
        type: 'callout',
        variant: 'info',
        title: 'Aim for progress, not perfection',
        text: 'Two planned home-cooked dinners a week beats an ambitious plan that collapses by Thursday.',
      },
      {
        type: 'calculator',
        calculatorId: 'weekly-savings',
        title: 'What one swapped dinner a week saves you',
      },
    );
    return finalize(title, blocks, [
      {
        claimType: 'EDITORIAL_ADVICE',
        claim:
          'Meal planning guidance is general educational advice; no nutrition or price statistics claimed.',
      },
    ]);
  }

  // Generic evergreen
  blocks.push(
    {
      type: 'paragraph',
      text: `${v.topicTitle.replace(/^how to /i, "Here's how to ")} — without spreadsheets, guilt, or a finance degree. The system below is deliberately small: three steps you can finish this week.`,
    },
    { type: 'heading', level: 2, text: 'Step one: see the numbers' },
    {
      type: 'paragraph',
      text: "Open your bank app and look at last month's total inflow and outflow. That's it. Most budget anxiety comes from not knowing, not from the actual numbers.",
    },
    { type: 'heading', level: 2, text: 'Step two: give the money a plan' },
    {
      type: 'paragraph',
      text: "Split your take-home pay with the 50/30/20 framework — half for needs, a third for wants, a fifth for savings and goals. It's a starting point, not a religion; adjust the percentages to your reality.",
    },
    { type: 'calculator', calculatorId: 'fifty-thirty-twenty', title: 'Try your numbers' },
    { type: 'heading', level: 2, text: 'Step three: automate the boring part' },
    {
      type: 'list',
      ordered: true,
      items: [
        'One automatic transfer to savings every payday.',
        'Bills on autopay so late fees die forever.',
        'A five-minute money check-in weekly — same day, same time.',
      ],
    },
    {
      type: 'callout',
      variant: 'tip',
      title: 'Budgets are for people who fail',
      text: "A budget isn't a punishment for bad behavior — it's a plan you get to change. Miss a week? Adjust and continue.",
    },
    { type: 'heading', level: 2, text: 'When it goes sideways' },
    {
      type: 'paragraph',
      text: 'Every plan meets an expensive month — a car repair, a medical bill, a birthday you forgot was coming. The response that keeps the system alive is triage, not guilt: cover the surprise from savings if you have them, trim one flexible category for the rest of the month to soften the hit, and write down what the surprise cost so it becomes a planned line item instead of a crisis next time. A budget that survives bad months is worth more than a perfect one that only works in theory.',
    },
    {
      type: 'paragraph',
      text: "Check in with your numbers on the same day each week for five minutes: what came in, what went out, what's coming next week. That small ritual is what turns three steps into a system — it catches drift before it compounds, and it takes less time than the show you'll watch while doing it.",
    },
    {
      type: 'faq',
      items: [
        {
          q: 'How long until this feels automatic?',
          a: 'Most habits take a few weeks of repetition. The automation in step three does the heavy lifting while you build them.',
        },
        {
          q: 'What if my income changes every month?',
          a: 'Budget on your lowest typical month. Anything above it gets swept to goals at month-end, so busy months feel like a bonus instead of vanishing into spending.',
        },
      ],
    },
  );
  return finalize(title, blocks, [
    {
      claimType: 'EDITORIAL_ADVICE',
      claim: 'All guidance is general educational advice; no statistics claimed.',
    },
  ]);
}

// ---------------------------------------------------------------------------

interface GeneratedArticle {
  title: string;
  slug: string;
  excerpt: string;
  seoTitle: string;
  seoDescription: string;
  blocks: Block[];
  claims: ArticleClaim[];
}

function finalize(title: string, blocks: Block[], claims: ArticleClaim[]): GeneratedArticle {
  const plain = blocks
    .map((b) => (b.type === 'paragraph' || b.type === 'heading' ? b.text : ''))
    .join(' ');
  const excerpt =
    plain
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 157)
      .replace(/\s\S*$/, '') + '...';
  return {
    title,
    slug: '', // filled by orchestrator (slugify + uniqueness)
    excerpt,
    seoTitle: title.slice(0, 60),
    seoDescription: excerpt.slice(0, 155),
    blocks,
    claims,
  };
}

function pickN<T>(rng: Rng, items: T[], n: number): T[] {
  const pool = [...items];
  const out: T[] = [];
  while (out.length < n && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    out.push(pool.splice(idx, 1)[0] as T);
  }
  return out;
}

/** Register all deterministic builders on a mock provider. */
export function registerMockBuilders(provider: MockTextProvider): void {
  provider.registerStructuredBuilder('brief.generate', buildBrief);
  provider.registerStructuredBuilder('brief.source-review', () => ({ issue: null }));
  provider.registerStructuredBuilder('article.generate', buildArticle);
  provider.registerStructuredBuilder('content.plan', (vars) => ({
    objectIds: (vars.catalog as { id: string }[]).map((o) => o.id),
  }));
  provider.registerStructuredBuilder('article.source-review', (vars) => ({
    issues: Array(Number(vars.reviewSlotCount)).fill(null),
  }));
  provider.registerStructuredBuilder('article.from-plan', (vars) => {
    // Protocol fixture only; it is never live-provider quality evidence.
    if (Array.isArray(vars.slots) && vars.responseContract === 'ordered-prose@2')
      return {
        prose: (vars.slots as { id: string; heading?: string }[]).map((slot) =>
          slot.id === 'opening'
            ? 'Bring your own records before using this guide to decide which information you need to check.'
            : `Read ${slot.heading?.replace(/\[code-owned quantity\]/g, 'the displayed information').toLowerCase() ?? 'the reference'} alongside the details in your own records before filling an unresolved entry.`,
        ),
      };
    if (Array.isArray(vars.slots))
      return {
        slots: (vars.slots as { id: string; heading?: string }[]).map((slot) => ({
          id: slot.id,
          paragraphs: [
            slot.id === 'opening'
              ? 'Bring your own records before using this guide to decide which information you need to check.'
              : `Consider ${slot.heading?.replace(/\[code-owned quantity\]/g, 'the displayed information').toLowerCase() ?? 'your records'} in the context of your own plan. Leave uncertain information unresolved until you can verify it against your records.`,
          ],
        })),
      };
    const plan = vars.plan as { topicTitle: string; objects: { id: string }[] };
    return {
      title: 'A practical budgeting guide',
      slug: slugify(plan.topicTitle),
      excerpt:
        'Build a practical routine around your priorities and review it as your circumstances change.',
      seoTitle: 'A practical budgeting guide',
      seoDescription:
        'Build a practical routine around your priorities and review it as your circumstances change.',
      blocks: [
        // V7: narrative-only writer — code auto-inserts plan objects
        { type: 'heading', level: 2, text: 'Put your plan into practice' },
        {
          type: 'paragraph',
          text: 'Review the source information, choose a manageable next step, and adjust your routine as your circumstances change.',
        },
      ],
      claims: [],
    };
  });
}
