import { describe, expect, it } from 'vitest';
import { extractExpandedArtifacts } from './expansion';
import { renderArtifact } from './presentation';
import type { ArtifactArticle } from './model';
import sinking from './fixtures/sinking-fund.json';
import noSpend from './fixtures/corpus/no-spend.json';
import paycheck from './fixtures/corpus/paycheck.json';
import spendingSwaps from './fixtures/corpus/spending-swaps.json';
import emergencySizing from './fixtures/corpus/emergency-sizing.json';

const clone = (a: ArtifactArticle): ArtifactArticle => JSON.parse(JSON.stringify(a));
describe('article-bound artifact vocabulary', () => {
  it('extracts a genuinely writable tracker from existing table blanks', () => {
    const a = extractExpandedArtifacts(noSpend).find((x) => x.kind === 'TRACKER')!;
    expect(a.payload.tracker?.entries).toHaveLength(4);
    expect(a.payload.tracker?.entries[0]).toEqual({
      period: '1',
      label: 'Observation — buy essentials only, log every urge',
      blankLabel: 'Money moved to savings',
    });
    expect(a.sources.map((x) => x.blockIndex)).toContain(4);
    expect(a.continuation.label).not.toMatch(/download|pdf/i);
  });
  it.each([
    [
      'day cadence',
      (b: Record<string, unknown>) => {
        (b.columns as string[])[0] = 'Day';
      },
    ],
    [
      'nonmonetary blanks',
      (b: Record<string, unknown>) => {
        (b.columns as string[])[2] = 'Mood';
      },
    ],
    [
      'duplicate periods',
      (b: Record<string, unknown>) => {
        (b.rows as string[][])[1]![0] = '1';
      },
    ],
    [
      'missing period',
      (b: Record<string, unknown>) => {
        (b.rows as string[][]).pop();
      },
    ],
  ] as const)(
    'refuses tracker with %s instead of inventing four weeks of savings',
    (_name, change) => {
      const a = clone(noSpend);
      change(a.content.blocks[4]!);
      expect(extractExpandedArtifacts(a).some((x) => x.kind === 'TRACKER')).toBe(false);
    },
  );
  it('does not infer a payday from an unrelated second action', () => {
    const a = clone(paycheck);
    (a.content.blocks[9]!.items as string[])[1] = 'Open a second savings account for holidays.';
    expect(extractExpandedArtifacts(a).some((x) => x.kind === 'SCHEDULE')).toBe(false);
  });
  it('does not extract an affirmative calculation from a negated source instruction', () => {
    const a = clone(sinking);
    a.content.blocks[18]!.text =
      "Do not divide the total estimated cost by the number of months until it's due.";
    expect(extractExpandedArtifacts(a).some((x) => x.kind === 'WORKSHEET')).toBe(false);
  });
  it('does not invent required worksheet fields from negative instructions', () => {
    const a = clone(sinking);
    a.content.blocks[14]!.text =
      "For each expense, write down a name; do not include an estimated total cost or when it's due.";
    expect(extractExpandedArtifacts(a).some((x) => x.kind === 'WORKSHEET')).toBe(false);
  });
  it('does not certify unrelated nearby prose as action continuation', () => {
    const a: ArtifactArticle = {
      id: 'unrelated',
      title: 'Actions',
      content: {
        blocks: [
          {
            type: 'list',
            ordered: false,
            items: [
              'Open a separate savings account.',
              'Automate savings transfers on payday.',
              'Name your account for the goal.',
            ],
          },
          {
            type: 'paragraph',
            text: 'Volcanic geology describes minerals found beneath the surface.',
          },
        ],
      },
    };
    expect(extractExpandedArtifacts(a).some((x) => x.kind === 'ACTION_CHECKLIST')).toBe(false);
  });
  it('does not fabricate a payday schedule from explicit irregular-income warnings', () => {
    const source: ArtifactArticle = {
      id: 'irregular',
      title: 'Irregular income',
      content: {
        blocks: [
          {
            type: 'list',
            ordered: true,
            items: [
              'Do not assume a first paycheck arrives monthly.',
              'Never promise bills against a second paycheck; there may be no second.',
              'A third paycheck might not exist for irregular workers.',
              'On payday, no fixed schedule is possible.',
            ],
          },
          { type: 'paragraph', text: 'Read our cookie notice for information about this website.' },
        ],
      },
    };
    expect(extractExpandedArtifacts(source).some((x) => x.kind === 'SCHEDULE')).toBe(false);
  });
  it('does not certify a generic motivational list as useful action value', () => {
    const source: ArtifactArticle = {
      id: 'generic',
      title: 'Encouragement',
      content: {
        blocks: [
          {
            type: 'list',
            ordered: false,
            items: ['Use your money wisely.', 'Try to do your best.', 'Keep your hopes up.'],
          },
          {
            type: 'paragraph',
            text: 'We hope you enjoyed this article. Thank you for visiting our website.',
          },
        ],
      },
    };
    expect(extractExpandedArtifacts(source).some((x) => x.kind === 'ACTION_CHECKLIST')).toBe(false);
  });
  it('rejects financial motivational prose despite shared topic words', () => {
    const source: ArtifactArticle = {
      id: 'financial-hopes',
      title: 'Savings motivation',
      content: {
        blocks: [
          {
            type: 'list',
            ordered: false,
            items: [
              'Keep savings dreams alive.',
              'Try to believe in your fund.',
              'Use positive thoughts about spending.',
            ],
          },
          {
            type: 'paragraph',
            text: 'Positive savings dreams and spending thoughts keep your hopes alive.',
          },
        ],
      },
    };
    expect(extractExpandedArtifacts(source).some((x) => x.kind === 'ACTION_CHECKLIST')).toBe(false);
  });
  it('does not turn disputed emergency criteria into a definitive decision', () => {
    const a: ArtifactArticle = {
      id: 'ambiguous',
      title: 'Emergency',
      content: {
        blocks: [
          {
            type: 'paragraph',
            text: 'It is not true that an emergency is unexpected, necessary, and urgent — all three at once.',
          },
          { type: 'list', items: ['Counts: medical bill.', 'Does not count: vacation.'] },
        ],
      },
    };
    expect(extractExpandedArtifacts(a).some((x) => x.kind === 'DECISION')).toBe(false);
  });
  it('does not treat an unrelated FAQ as tracker continuation', () => {
    const a = clone(noSpend);
    for (const block of a.content.blocks) {
      if (block.type === 'list') block.items = [];
      if (block.type === 'faq')
        block.items = [
          {
            q: 'What is a volcano?',
            a: 'Molten rock emerges through openings in the planetary crust.',
          },
        ];
    }
    expect(extractExpandedArtifacts(a).some((x) => x.kind === 'TRACKER')).toBe(false);
    expect(extractExpandedArtifacts(noSpend).some((x) => x.kind === 'TRACKER')).toBe(true);
  });
  it('rejects a motivational savings grid even with related destination content', () => {
    const a = clone(noSpend);
    const labels = [
      'Believe in your savings dreams',
      'Stay hopeful about saving money',
      'Think positively about your savings',
      'Celebrate your savings mindset',
    ];
    (a.content.blocks[4]!.rows as string[][]).forEach((row, index) => {
      row[1] = labels[index]!;
    });
    for (const block of a.content.blocks) {
      if (block.type === 'faq')
        block.items = [
          {
            q: 'How do savings dreams help?',
            a: 'Keep your savings dreams and positive savings mindset in view each week.',
          },
        ];
    }
    expect(extractExpandedArtifacts(a).some((x) => x.kind === 'TRACKER')).toBe(false);
  });
  it('does not turn measured amounts into writable tracker fields', () => {
    const a = clone(noSpend);
    (a.content.blocks[4]!.rows as string[][])[0]![2] = '$100';
    expect(extractExpandedArtifacts(a).some((x) => x.kind === 'TRACKER')).toBe(false);
  });
  it('preserves payday triggers without inventing calendar dates', () => {
    const a = extractExpandedArtifacts(paycheck).find((x) => x.kind === 'SCHEDULE')!;
    expect(a.payload.schedule?.entries.map((x) => x.trigger)).toEqual([
      'First paycheck',
      'Second paycheck',
      'Payday',
      'Third paycheck month',
    ]);
    for (const entry of a.payload.schedule!.entries)
      expect(paycheck.content.blocks[9]!.items as string[]).toContain(entry.sourceText);
  });
  it('requires all source payday branches', () => {
    const a = clone(paycheck);
    a.content.blocks[9]!.items = (a.content.blocks[9]!.items as string[]).slice(0, 3);
    expect(extractExpandedArtifacts(a).some((x) => x.kind === 'SCHEDULE')).toBe(false);
  });
  it('extracts real ordered process and named writable cost-planning fields', () => {
    expect(
      extractExpandedArtifacts(emergencySizing).find((x) => x.kind === 'PROCESS')?.payload.process
        ?.steps,
    ).toHaveLength(5);
    const a = extractExpandedArtifacts(sinking);
    expect(
      a.find((x) => x.kind === 'WORKSHEET')?.payload.worksheet?.fields.map((x) => x.label),
    ).toEqual(['Expense', 'Estimated cost', 'Due date', 'Months until due', 'Monthly set-aside']);
    expect(a.find((x) => x.kind === 'PROCESS')?.payload.process?.steps).toHaveLength(5);
  });
  it('refuses worksheet if article does not provide the calculation', () => {
    const a = clone(sinking);
    a.content.blocks[18]!.text = 'Choose a goal.';
    expect(extractExpandedArtifacts(a).some((x) => x.kind === 'WORKSHEET')).toBe(false);
  });
  it('requires explicit emergency conjunction and supplied examples', () => {
    const a: ArtifactArticle = {
      id: 'decision',
      title: 'Emergency decisions',
      content: {
        blocks: [
          {
            type: 'paragraph',
            text: 'Once the money is there, the challenge becomes protecting it. A simple test keeps things honest: a true emergency is unexpected, necessary, and urgent — all three at once.',
          },
          {
            type: 'list',
            items: ['Counts: urgent medical bill.', 'Does not count: birthday trip.'],
          },
        ],
      },
    };
    const d = extractExpandedArtifacts(a).find((x) => x.kind === 'DECISION')!;
    expect(d.payload.decision?.conditions).toEqual(['Unexpected', 'Necessary', 'Urgent']);
    const invalid = clone(a);
    invalid.content.blocks[0]!.text = 'An emergency might be unexpected or urgent.';
    expect(extractExpandedArtifacts(invalid)).toEqual([]);
  });
  it('extracts specific source swaps while excluding unsupported numeric claims', () => {
    const a = extractExpandedArtifacts(spendingSwaps).find((x) => x.kind === 'ACTION_CHECKLIST')!;
    expect(a.payload.checklist?.items).toHaveLength(2);
    expect(a.payload.checklist?.items.map((x) => x.label)).toEqual(['ATM fees', 'New books']);
    expect(JSON.stringify(a.payload)).not.toMatch(/third of the price|doubles finish rates/);
  });
  it('does not claim destination continuation from an empty typed block', () => {
    const a = clone(noSpend);
    for (const block of a.content.blocks) {
      if (block.type === 'faq' || block.type === 'list') block.items = [];
    }
    expect(extractExpandedArtifacts(a).some((x) => x.kind === 'TRACKER')).toBe(false);
  });
  it('binds swap identity only to the two actions the artifact actually displays', () => {
    const a = extractExpandedArtifacts(spendingSwaps).find((x) => x.kind === 'ACTION_CHECKLIST')!;
    const rendered = renderArtifact(a, spendingSwaps);
    expect(a.payload.checklist!.items).toHaveLength(2);
    for (const item of a.payload.checklist!.items) {
      expect(rendered.html).toContain(item.label);
      expect(rendered.html).toContain(item.detail);
    }
  });
  it('preserves action qualifiers instead of silently dropping text after a sentence or dash', () => {
    const source: ArtifactArticle = {
      id: 'qualified-actions',
      title: 'Account actions',
      content: {
        blocks: [
          {
            type: 'list',
            ordered: false,
            items: [
              'Open a savings account — only if fees are waived.',
              'Automate transfers. Keep enough money for bills.',
              'Name your savings account for the goal.',
            ],
          },
          {
            type: 'paragraph',
            text: 'Compare savings account fees and transfer timing before setting up the account.',
          },
        ],
      },
    };
    const a = extractExpandedArtifacts(source).find((x) => x.kind === 'ACTION_CHECKLIST')!;
    expect(a).toBeDefined();
    const rendered = renderArtifact(a, source);
    for (const entry of a.payload.checklist!.items) expect(rendered.html).toContain(entry.detail);
    expect(rendered.html).toContain('Actions to take');
  });
  it('preserves numeric prose beyond legacy forty-character item values in real render HTML', () => {
    const tracker = extractExpandedArtifacts(noSpend).find((x) => x.kind === 'TRACKER')!;
    const process = extractExpandedArtifacts(emergencySizing).find((x) => x.kind === 'PROCESS')!;
    const trackerRender = renderArtifact(tracker, noSpend, 'OBJECT');
    const processRender = renderArtifact(process, emergencySizing, 'OBJECT');
    expect(trackerRender.html).toContain('Finish strong and write down your top 3 leaks');
    expect(processRender.html).toContain(
      'Route every windfall (refund, cashback, gift) at least 50% to the fund.',
    );
    const roundtrip = processRender.plan.nodes.find((n) => n.id === 'action2')!;
    expect(roundtrip.items?.map((x) => x.value).join('')).toBe(
      'Route every windfall (refund, cashback, gift) at least 50% to the fund.',
    );
  });
  it('does not manufacture artifacts from generic prose or oversized input', () => {
    const a: ArtifactArticle = {
      id: 'none',
      title: 'Save',
      content: { blocks: [{ type: 'paragraph', text: 'Save money and believe in yourself.' }] },
    };
    expect(extractExpandedArtifacts(a)).toEqual([]);
    expect(
      extractExpandedArtifacts({ ...a, content: { blocks: Array(129).fill(a.content.blocks[0]) } }),
    ).toEqual([]);
  });
  it('stable source-derived identities change when source changes, not IDs', () => {
    expect(extractExpandedArtifacts(noSpend)).toEqual(extractExpandedArtifacts(noSpend));
    const a = clone(noSpend);
    a.content.blocks[4]!.caption = 'A changed source instruction';
    expect(extractExpandedArtifacts(a)[0]?.id).not.toBe(extractExpandedArtifacts(noSpend)[0]?.id);
  });
});
