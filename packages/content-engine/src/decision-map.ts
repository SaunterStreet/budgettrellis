import { z } from 'zod';
import type { Block } from './blocks';

export const DECISION_MAP_CAPTION = 'First match; else unresolved.';
/** Fresh planning metadata only. Every confirmed state is declared; unknown
 * inputs are never coerced to false. Code, not prose, owns executable rows. */
const decisionMapV1Schema = z
  .object({
    version: z.literal('decision-map@1'),
    inputs: z.array(z.string().min(5).max(44)).min(1).max(3),
    cases: z
      .array(
        z
          .object({
            answers: z.array(z.boolean()).min(1).max(3),
            choice: z.string().min(2).max(80).nullable(),
          })
          .strict(),
      )
      .min(2)
      .max(8),
  })
  .strict();
/** Complete fresh criteria may exceed a compact renderer's copy capacity.
 * Accept them as source; the unchanged presentation preflight owns fit. The
 * old version retains its exact bound and seal representation. */
export const decisionMapSchema = z.discriminatedUnion('version', [
  decisionMapV1Schema,
  decisionMapV1Schema.extend({
    version: z.literal('decision-map@2'),
    inputs: z.array(z.string().min(5).max(120)).min(1).max(3),
    // Optional for historical @2 seals. Fresh practical planning requires this
    // explicit source-owned action, rather than burying it in a caption.
    unknownOutcome: z.string().min(5).max(100).optional(),
  }),
]);
export type DecisionMap = z.infer<typeof decisionMapSchema>;
type Cube = (boolean | null)[];
const key = (cube: Cube) => cube.map((x) => (x === null ? '-' : x ? '1' : '0')).join('');
const matches = (cube: Cube, state: boolean[]) =>
  cube.every((v, i) => v === null || v === state[i]);

/** Boolean minimization removes a criterion only when all its states lead to
 * the same choice. It never shortens an input label or omits a qualification. */
function cover(states: boolean[][]): Cube[] {
  let layer: Cube[] = states.map((s) => [...s]);
  const primes = new Map<string, Cube>();
  while (layer.length) {
    const used = new Set<number>(),
      next = new Map<string, Cube>();
    for (let i = 0; i < layer.length; i++)
      for (let j = i + 1; j < layer.length; j++) {
        const a = layer[i]!,
          b = layer[j]!;
        const changed = a.map((v, k) => (v !== b[k] ? k : -1)).filter((k) => k >= 0);
        if (changed.length !== 1 || a[changed[0]!] === null || b[changed[0]!] === null) continue;
        const merged = [...a];
        merged[changed[0]!] = null;
        used.add(i);
        used.add(j);
        next.set(key(merged), merged);
      }
    layer.forEach((cube, i) => {
      if (!used.has(i)) primes.set(key(cube), cube);
    });
    layer = [...next.values()];
  }
  const candidates = [...primes.values()].sort((a, b) => key(a).localeCompare(key(b)));
  let best: Cube[] | undefined,
    bestCost = Infinity;
  for (let mask = 1; mask < 2 ** candidates.length; mask++) {
    const picked = candidates.filter((_, i) => (mask & (1 << i)) !== 0);
    if (!states.every((s) => picked.some((c) => matches(c, s)))) continue;
    const cost =
      picked.reduce((n, c) => n + c.filter((v) => v !== null).length, 0) + picked.length * 8;
    if (cost < bestCost) {
      best = picked;
      bestCost = cost;
    }
  }
  if (!best) throw Error('Decision map has no complete cover.');
  return best;
}

export function compileDecisionMap(input: DecisionMap): Extract<Block, { type: 'table' }> {
  const map = decisionMapSchema.parse(input),
    n = map.inputs.length;
  const normalized = map.inputs.map((s) => s.trim().toLowerCase());
  const invalid = (s: string) => {
    const unsupported =
      /[?;/\n]|\b(?:or|not|never|without|unless)\b|\b(?:to|for|with|of|the|a|an|is|and)\s*$/i.test(
        s,
      );
    if (s !== s.trim() || unsupported) return true;
    if (map.version === 'decision-map@1') return /\band\b/i.test(s);
    // A confirmed conjunction is one complete Boolean input. Yes means the
    // whole conjunction is true; No means it is confirmed false. Never split
    // or infer individual answers, and unknown stays unresolved.
    if (/\bAND\b/.test(s))
      return s.split(/\s+AND\s+/).some((part) => part.trim().split(/\s+/).length < 3);
    return false;
  };
  const malformed = map.inputs.filter(invalid);
  if (new Set(normalized).size !== n || malformed.length)
    throw Error(
      'Decision inputs need distinct complete positive criteria; reuse the whole criterion for Yes and No.' +
        (malformed.length ? ` Invalid literal criteria: ${JSON.stringify(malformed)}.` : ''),
    );
  const states = Array.from({ length: 2 ** n }, (_, bits) =>
    map.inputs.map((_, i) => (bits & (1 << i)) !== 0),
  );
  const declared = new Map<string, string | null>();
  for (const row of map.cases) {
    if (row.answers.length !== n || declared.has(key(row.answers)))
      throw Error('Decision map needs each confirmed input combination exactly once.');
    declared.set(key(row.answers), row.choice);
  }
  if (declared.size !== states.length || states.some((s) => !declared.has(key(s))))
    throw Error('Decision map needs each confirmed input combination exactly once.');
  for (let i = 0; i < n; i++)
    if (
      !states.some((s) => {
        const flip = [...s];
        flip[i] = !flip[i];
        return declared.get(key(s)) !== declared.get(key(flip));
      })
    )
      throw Error('Decision map contains an unused criterion.');
  const choices = [
    ...new Set(map.cases.map((r) => r.choice).filter((s): s is string => s !== null)),
  ];
  if (
    choices.length < 2 ||
    new Set(choices.map((s) => s.trim().toLowerCase())).size !== choices.length
  )
    throw Error('Decision map needs distinct reachable outcomes.');
  const unknownOutcome = map.version === 'decision-map@2' ? map.unknownOutcome : undefined;
  if (
    unknownOutcome &&
    (unknownOutcome !== unknownOutcome.trim() ||
      /\b(?:and|or|to|for|with|of|the|a|an)\s*$/i.test(unknownOutcome) ||
      choices.some((choice) => choice.trim().toLowerCase() === unknownOutcome.toLowerCase()))
  )
    throw Error('Unknown inputs need a complete distinct source-owned action.');
  const rules = choices.map((choice) => ({
    choice,
    cubes: cover(states.filter((s) => declared.get(key(s)) === choice)),
  }));
  // Independently enumerate the compiled rules. Every source outcome has a
  // witness, no outcome can shadow another, and null cases remain unmatched.
  for (const state of states) {
    const found = rules.filter((r) => r.cubes.some((c) => matches(c, state)));
    const expected = declared.get(key(state));
    if (
      expected === null ? found.length !== 0 : found.length !== 1 || found[0]!.choice !== expected
    )
      throw Error('Compiled decision does not preserve its confirmed-state map.');
  }
  const condition = (cube: Cube) =>
    cube
      .flatMap((v, i) =>
        v === null
          ? []
          : [
              `${/\bAND\b/.test(map.inputs[i]!) ? `(${map.inputs[i]})` : map.inputs[i]}: ${v ? 'Yes' : 'No'}`,
            ],
      )
      .join(' AND ');
  return {
    type: 'table',
    columns: ['If', 'Choose'],
    rows: [
      ...(unknownOutcome ? [['Any required input is unknown', unknownOutcome]] : []),
      ...rules.map((r) => [
        r.cubes.map((c) => (r.cubes.length > 1 ? `(${condition(c)})` : condition(c))).join(' OR '),
        r.choice,
      ]),
    ],
    caption: DECISION_MAP_CAPTION,
  };
}

/** Read-time source equality binds the map and compiled table inside the same
 * ordinary brief seal. Neither a forged map nor a changed table is accepted. */
export function decisionMapSourceIssues(map: DecisionMap, block: unknown): string[] {
  try {
    const expected = compileDecisionMap(map);
    // Blocks may acquire source metadata after sealing; compare owned copy.
    const b = block as Extract<Block, { type: 'table' }> | undefined;
    if (
      !b ||
      b.type !== 'table' ||
      JSON.stringify([b.columns, b.rows, b.caption]) !==
        JSON.stringify([expected.columns, expected.rows, expected.caption])
    )
      return ['Decision map and its code-owned canonical source do not match.'];
    return [];
  } catch (error) {
    return [error instanceof Error ? error.message : 'Invalid decision map.'];
  }
}
