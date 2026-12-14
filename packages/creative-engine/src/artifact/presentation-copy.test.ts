import { describe, expect, it } from 'vitest';
import { decomposeAction, decomposeCategoryItem, presentationFidelity } from './presentation-copy';
import { extractVisualArtifacts, validateArtifact } from './model';
import { renderArtifact } from './presentation';
import { presentationGrammar } from './grammar';
import paycheck from './fixtures/production-paycheck-plan.json';
import expenses from './fixtures/production-expenses-plan.json';

const sentence = (item: { label: string; detail: string }) =>
  `${item.label} ${item.detail}`.replace(/\s+/g, ' ').trim();

describe('deterministic action decomposition (production copy)', () => {
  const steps = [
    {
      label: 'On deposit day',
      detail: 'confirm the amount landed, then open your paycheck template.',
    },
    { label: 'Pay or schedule the bills due', detail: 'before your next check.' },
    { label: 'Move the savings amount to a', detail: 'separate account immediately.' },
    {
      label: 'Transfer flexible spending to a spending',
      detail: 'account or leave it in checking with a mental (or written) cap.',
    },
  ];
  const composed = steps.map((item) => decomposeAction(sentence(item), item.label));

  it('produces a short verb-led primary and a subordinate secondary for every step', () => {
    expect(composed.map((c) => c!.primary)).toEqual([
      'Confirm the amount landed',
      'Pay or schedule the bills due',
      'Move the savings amount',
      'Transfer flexible spending',
    ]);
    expect(composed[0]!.secondary).toBe('On deposit day — then open your paycheck template.');
    expect(composed[1]!.secondary).toBe('before your next check.');
    expect(composed[2]!.secondary).toBe('to a separate account immediately.');
  });

  it('moves timing to the secondary without losing it', () => {
    // "before your next check" is the timing constraint: retained verbatim.
    expect(composed[1]!.secondary).toContain('before your next check');
    expect(presentationFidelity(composed[1]!)).toEqual([]);
  });

  it('keeps parenthetical qualifiers out of the primary and inside the secondary', () => {
    expect(composed[3]!.primary).not.toContain('(');
    expect(composed[3]!.secondary).toContain('(or written)');
    expect(presentationFidelity(composed[3]!)).toEqual([]);
  });

  it('preserves every word of the source across primary + secondary boundary moves', () => {
    for (const [i, item] of steps.entries()) {
      const normalized = (text: string) =>
        text
          .toLowerCase()
          .replace(/[^a-z0-9$%]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      const source = normalized(sentence(item));
      for (const word of source.split(' ')) {
        const kept = `${composed[i]!.primary} ${composed[i]!.secondary}`;
        if (word.length > 3) expect(kept.toLowerCase()).toContain(word);
      }
    }
  });

  it('preserves numeric tokens exactly', () => {
    const item = { label: 'Save 50 dollars', detail: 'every month for 6 months.' };
    const composedItem = decomposeAction(sentence(item), item.label);
    expect(composedItem).not.toBeNull();
    expect(`${composedItem!.primary} ${composedItem!.secondary}`).toMatch(/50/);
    expect(`${composedItem!.primary} ${composedItem!.secondary}`).toMatch(/6/);
    expect(presentationFidelity(composedItem!)).toEqual([]);
  });

  it('falls back when faithful compression is unsafe', () => {
    // A single long unbreakable clause with a qualifier-heavy tail: the
    // budget check rejects rather than over-compressing.
    const ramble = {
      label: 'Consider whether your specific situation might require',
      detail:
        'consulting a qualified professional before making any changes at all whatsoever today.',
    };
    const result = decomposeAction(sentence(ramble), ramble.label);
    if (result) expect(presentationFidelity(result)).toEqual([]);
    // Either a faithful split or a fallback — never a lossy two-word primary.
    if (result) expect(result.primary.split(' ').length).toBeGreaterThan(2);
  });

  it('preserves action order and count across the full production artifact', () => {
    const artifact = (
      extractVisualArtifacts(paycheck as never) as never as { payload: { items: typeof steps } }[]
    ).find(
      (a) =>
        presentationGrammar(a as never).id === 'NUMBERED_STEPS' && a.payload.items.length === 4,
    )!;
    const parts = artifact.payload.items.map((item) =>
      decomposeAction(sentence(item), item.label)!,
    );
    expect(parts).toHaveLength(4);
    expect(parts.every(Boolean)).toBe(true);
    // Order: primary i is a fragment of source item i, in sequence.
    for (const [i, part] of parts.entries())
      expect(sentence(artifact.payload.items[i]!).toLowerCase()).toContain(
        part.primary.toLowerCase(),
      );
  });
});

describe('adversarial decomposition — the observed broken compositions cannot recur', () => {
  const decomposed = (source: string, label?: string) => decomposeAction(source, label);

  it('never severs the SECOND sentence of a multi-sentence step (the "Pick your start date. Choose" breakage)', () => {
    const item = {
      label: 'Pick your start date.',
      detail:
        'Choose a week that is relatively normal. If you know you have a big event or a stressful deadline, wait until a calmer week.',
    };
    const result = decomposeAction(sentence(item), item.label);
    if (result) {
      // When it decomposes at all, the primary is the complete first sentence.
      expect(result.primary).toBe('Pick your start date');
      expect(result.primary.endsWith('Choose')).toBe(false);
      expect(presentationFidelity(result)).toEqual([]);
    } else {
      // A full-source fallback is always acceptable.
      expect(result).toBeNull();
    }
  });

  it('second-sentence verbs never leak into the primary of any production nospend step', () => {
    const longSteps = [
      [
        'Tell someone.',
        'Sharing your plan with a friend or family member makes it more real and gives you someone to check in with.',
      ],
      [
        'Wait it out.',
        'Set a timer for a short period and do something else. The urge often fades.',
      ],
      ['Remind yourself why.', 'Read your notes about what you want to get out of this week.'],
    ];
    for (const [label, detail] of longSteps) {
      const result = decomposeAction(`${label} ${detail}`, label);
      if (result) {
        expect(result.primary.split(' ').length).toBeLessThanOrEqual(7);
        expect(result.primary).not.toMatch(/(?:Sharing|Set|Read)$/);
        expect(presentationFidelity(result)).toEqual([]);
      }
    }
  });

  it('never splits a coordination: "Write down your next payday and the amount you expect" stays whole', () => {
    const result = decomposed('Write down your next payday and the amount you expect.');
    // Either no split or one that does not strand "and …" as a severed object.
    if (result) {
      expect(result.primary.endsWith('payday')).toBe(false);
      expect(presentationFidelity(result)).toEqual([]);
    } else expect(result).toBeNull();
  });

  it('never severs a genitive complement: "an emergency fund of three months" stays whole', () => {
    const result = decomposed('Save an emergency fund of three months of expenses.');
    expect(result).toBeNull(); // no safe boundary — full-source render
  });

  it('never ends a primary on a negator or strands one into the secondary', () => {
    const cases = [
      'Do not touch the buffer fund until the end of the month.',
      'Skip purchases you do not need this week.',
    ];
    for (const source of cases) {
      const result = decomposed(source);
      if (result) {
        expect(result.primary).not.toMatch(/\b(not|never|no)$/i);
        expect(result.secondary).not.toMatch(/^\s*(not|never|nor)\b/i);
        expect(presentationFidelity(result)).toEqual([]);
      }
    }
  });

  it('colon-led quoted scripts keep both quotation marks and the full quoted content', () => {
    const source =
      'Suggest a free alternative: "I am doing a no-spend week. Want to take a walk instead of grabbing coffee?"';
    const result = decomposed(source);
    expect(result).not.toBeNull();
    expect(result!.primary).toBe('Suggest a free alternative');
    expect((result!.secondary.match(/"/g) ?? []).length).toBe(2);
    expect(presentationFidelity(result!)).toEqual([]);
  });

  it('a colon-introduced enumeration keeps every parenthetical example intact', () => {
    const source =
      'Group into three buckets: fixed bills (rent, insurance), variable essentials (groceries, gas, utilities), and everything else.';
    const result = decomposed(source);
    expect(result).not.toBeNull();
    expect(result!.primary).toBe('Group into three buckets');
    expect(result!.secondary).toContain('(rent, insurance)');
    expect(result!.secondary).toContain('(groceries, gas, utilities)');
    expect(presentationFidelity(result!)).toEqual([]);
  });

  it('a subordinate tail coordinating a second clause is not a modifier — full render', () => {
    const source = 'Mark which bills fall before your next payday and which fall after.';
    expect(decomposed(source)).toBeNull();
  });

  it('deterministic: identical inputs always produce identical output', () => {
    const source = 'On deposit day: confirm the amount landed, then open your paycheck template.';
    const first = decomposed(source, 'On deposit day');
    for (let i = 0; i < 5; i++) expect(decomposed(source, 'On deposit day')).toEqual(first);
  });
});

describe('category decomposition (production copy)', () => {
  const groups = [
    ['Group A', 'Recurring annual expenses (subscriptions, insurance, taxes, licensing).'],
    ['Group B', 'Maintenance and replacement (car, home, phone, laptop, pet).'],
    ['Group C', 'People and events (holidays, gifts, weddings, travel, back-to-school).'],
    ['Group D', 'Health and life transitions (medical, dental, moving).'],
  ] as const;

  it('parses index, semantic name and source-derived examples', () => {
    const parsed = groups.map(([label, detail]) => decomposeCategoryItem(label, detail)!);
    expect(parsed.map((c) => c.index)).toEqual(['A', 'B', 'C', 'D']);
    expect(parsed.map((c) => c.name)).toEqual([
      'Recurring annual expenses',
      'Maintenance and replacement',
      'People and events',
      'Health and life transitions',
    ]);
    expect(parsed[0]!.examples).toBe('subscriptions · insurance · taxes · licensing');
    expect(parsed[3]!.examples).toBe('medical · dental · moving');
  });

  it('the category name dominates the group index in the render', () => {
    const artifact = (
      extractVisualArtifacts(expenses as never) as never as {
        kind: string;
        payload: { items: unknown[] };
      }[]
    ).find((a) => a.kind === 'CHECKLIST')!;
    const html = renderArtifact(artifact as never, expenses as never).html;
    expect(html).toContain('Recurring annual expenses');
    expect(html).not.toContain('GROUP A');
  });

  it('malformed categories fall back safely', () => {
    expect(
      decomposeCategoryItem(
        'Odd label',
        'A name that is far too long to be a card label at any readable feed size.',
      ),
    ).toBeNull();
    const plain = decomposeCategoryItem('Odd label', 'Just a plain detail.');
    expect(plain?.name).toBe('Just a plain detail.');
    expect(plain?.index).toBeNull();
  });
});

describe('compression cannot change identity or provenance', () => {
  it('the canonical artifact is byte-identical before and after the presentation layer', () => {
    for (const article of [paycheck, expenses]) {
      const before = JSON.stringify(extractVisualArtifacts(article as never));
      // Rendering applies compression internally; extraction is unaffected.
      for (const artifact of extractVisualArtifacts(article as never) as never as object[])
        renderArtifact(artifact as never, article as never);
      expect(JSON.stringify(extractVisualArtifacts(article as never))).toBe(before);
      for (const artifact of extractVisualArtifacts(article as never) as never as object[])
        expect(validateArtifact(artifact as never, article as never)).toEqual([]);
    }
  });

  it('236px primary floor holds on the composed plan', () => {
    const artifact = (extractVisualArtifacts(paycheck as never) as never as object[]).find(
      (a) =>
        presentationGrammar(a as never).id === 'NUMBERED_STEPS' &&
        (a as never as { payload: { items: unknown[] } }).payload.items.length === 4,
    )!;
    const render = renderArtifact(artifact as never, paycheck as never);
    const primaries = render.plan.nodes.filter((n) => /^step\d+$/.test(n.id));
    expect(primaries).toHaveLength(4);
    for (const node of primaries) {
      expect(node.fitMax ?? 0).toBeGreaterThanOrEqual(40);
      expect(node.fitMin ?? 0).toBeGreaterThanOrEqual(32);
    }
    const details = render.plan.nodes.filter((n) => /^stepdetail\d+$/.test(n.id));
    for (const node of details) expect(node.fitMin ?? 0).toBeGreaterThanOrEqual(26);
    // Canvas balance must not regress.
    expect((render.quality as { canvas?: { passed: boolean } }).canvas?.passed).toBe(true);
  });
});
