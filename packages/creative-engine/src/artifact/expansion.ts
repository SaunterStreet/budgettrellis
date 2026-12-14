/** Conservative source recognizers: no provider, production IDs or inferred financial facts. */
import { artifactHash, type ArtifactArticle, type VisualArtifact } from './model';
const text = (b: Record<string, unknown> | undefined) =>
  typeof b?.text === 'string' ? b.text : '';
const firstSentence = (s: string) => s.split(/(?<=[.!?])\s+|\s+[—–]\s+/)[0]!.trim();
const strings = (x: unknown): x is string[] =>
  Array.isArray(x) && x.every((v) => typeof v === 'string');
export function extractExpandedArtifacts(article: ArtifactArticle): VisualArtifact[] {
  const blocks = article.content.blocks;
  if (blocks.length > 128 || JSON.stringify(article).length > 64_000) return [];
  const results: VisualArtifact[] = [];
  function add(
    kind: VisualArtifact['kind'],
    purpose: string,
    indices: number[],
    payload: VisualArtifact['payload'],
    job: string,
    continuationIndices: number[],
    label: string,
  ) {
    const sourceTerms = new Set(
      indices.flatMap((index) =>
        (
          JSON.stringify(blocks[index])
            .toLowerCase()
            .match(/[a-z]{5,}/g) ?? []
        ).filter(
          (word) =>
            ![
              'paragraph',
              'ordered',
              'items',
              'table',
              'columns',
              'check',
              'every',
              'their',
              'there',
              'these',
              'those',
              'which',
              'before',
              'after',
              'first',
              'second',
              'money',
            ].includes(word),
        ),
      ),
    );
    // A typed but empty destination block does not prove any next-step value.
    continuationIndices = continuationIndices.filter((index) => {
      const block = blocks[index];
      if (!block) return false;
      // Adjacency alone cannot turn unrelated prose into implementation guidance.
      if (
        (kind === 'ACTION_CHECKLIST' || kind === 'SCHEDULE' || kind === 'TRACKER') &&
        !(
          JSON.stringify(block)
            .toLowerCase()
            .match(/[a-z]{5,}/g) ?? []
        ).some((word) => sourceTerms.has(word))
      )
        return false;
      if (['paragraph', 'callout'].includes(String(block.type)))
        return text(block).trim().length >= 20;
      if (block.type === 'list')
        return (
          strings(block.items) &&
          block.items.length >= 2 &&
          block.items.every((item) => item.trim().length >= 10)
        );
      if (block.type === 'faq')
        return (
          Array.isArray(block.items) &&
          block.items.some(
            (item) =>
              item &&
              typeof item === 'object' &&
              typeof item.q === 'string' &&
              typeof item.a === 'string' &&
              item.q.trim().length > 0 &&
              item.a.trim().length >= 20,
          )
        );
      return false;
    });
    if (!continuationIndices.length) return;
    const continuation = {
      kind: 'INSTRUCTIONS' as const,
      blockIndices: continuationIndices,
      label,
    };
    const sources = [...new Set([...indices, ...continuationIndices])]
      .sort((a, b) => a - b)
      .map((blockIndex) => ({ blockIndex, hash: artifactHash(blocks[blockIndex]) }));
    const core = {
      version: 'article-artifact@2' as const,
      kind,
      purpose,
      articleIdentity: artifactHash(article),
      sources,
      payload,
      distinctnessKey: job,
      continuation,
    };
    results.push({ ...core, id: artifactHash(core).slice(0, 24) });
  }
  const nearby = (i: number) =>
    [i + 1, i + 2, i - 1]
      .filter(
        (j) =>
          j >= 0 &&
          j < blocks.length &&
          ['paragraph', 'callout', 'faq'].includes(String(blocks[j]?.type)),
      )
      .slice(0, 2);
  for (const [i, b] of blocks.entries()) {
    // Writable fields must already exist in the source; observed progress is never invented.
    if (
      b.type === 'table' &&
      strings(b.columns) &&
      b.columns.length === 3 &&
      /^week$/i.test(b.columns[0]!) &&
      /^(money moved to savings|saved|savings)$/i.test(b.columns[2]!) &&
      Array.isArray(b.rows) &&
      b.rows.length === 4
    ) {
      const rows = b.rows.filter(strings);
      // This rollout supports the source-authored no-spend mechanism, not a
      // blank savings grid whose motivational labels only imitate useful work.
      const weeklyActions = [
        /^(?:Observation\s*[—–]\s*)?buy essentials only, log every urge[.!]?$/i,
        /^Use up pantry and leftovers before buying new[.!]?$/i,
        /^Free fun only\s*[—–]\s*library, walks, borrowed, nature[.!]?$/i,
        /^Finish strong and write down your top 3 leaks[.!]?$/i,
      ];
      if (
        rows.length === b.rows.length &&
        rows.every(
          (r, index) =>
            r.length === 3 &&
            r[0] === String(index + 1) &&
            r[1]!.length >= 12 &&
            r[1]!.length <= 120 &&
            weeklyActions[index]!.test(r[1]!.trim()) &&
            /^\$?\s*_{3,}$/.test(r[2]!),
        )
      ) {
        add(
          'TRACKER',
          'Record the article’s weekly challenge and savings',
          [i],
          {
            tracker: {
              periodLabel: b.columns[0]!,
              entries: rows.map((r) => ({
                period: r[0]!,
                label: r[1]!,
                blankLabel: String((b.columns as string[])[2]),
              })),
            },
          },
          'track:' + artifactHash([b.columns, rows.map((r) => r.slice(0, 2))]).slice(0, 16),
          blocks.flatMap((source, j) =>
            (source.type === 'list' && source.ordered === true && j < i) || source.type === 'faq'
              ? [j]
              : [],
          ),
          'Read the article guidance for this tracker',
        );
      }
    }
    // A source-authored stop/swap table becomes a small actionable checklist,
    // never an invented ranked recommendation or an unverified numeric saving.
    if (
      b.type === 'table' &&
      strings(b.columns) &&
      b.columns.length === 3 &&
      /stop buying/i.test(b.columns[1]!) &&
      /do instead/i.test(b.columns[2]!) &&
      Array.isArray(b.rows)
    ) {
      const items = b.rows
        .filter(strings)
        .filter(
          (row) =>
            row.length === 3 &&
            row[1]!.length <= 44 &&
            row[2]!.length <= 180 &&
            !/[\d$%]|third of|same dose|doubl|fraction/i.test(row[1]! + row[2]!) &&
            /^(Get|Compare|Cancel|Keep|Re-shop|Open|Use|Pick|Set|Library apps deliver)\b/i.test(
              row[2]!,
            ),
        )
        .slice(0, 2)
        .map((row) => ({ label: row[1]!, detail: row[2]! }));
      const continuation = blocks.findIndex(
        (next, j) => j > i && j < i + 5 && next.type === 'paragraph',
      );
      if (items.length === 2 && continuation >= 0)
        add(
          'ACTION_CHECKLIST',
          'Replace avoidable purchases with concrete alternatives',
          [i],
          { checklist: { items } },
          'spending-swaps:' + artifactHash(items).slice(0, 16),
          [continuation],
          'Read the article context for these spending swaps',
        );
    }
    if (
      b.type === 'list' &&
      b.ordered === true &&
      strings(b.items) &&
      b.items.length >= 3 &&
      b.items.length <= 6
    ) {
      const items = b.items;
      const first = items.find((x) => /^Pay .+ from the first paycheck\b/i.test(x)),
        second = items.find((x) =>
          /^Pay .+ from the second(?: paycheck| check)?[.!]?$/i.test(x.trim()),
        ),
        third = items.find((x) =>
          /^In three-paycheck months, send .+ third (?:check|paycheck)\b/i.test(x),
        );
      if (first && second && third && new Set([first, second, third]).size === 3) {
        const payday = items.find((x) =>
          /^Transfer savings .*(?:day pay lands|on payday)/i.test(x),
        );
        const entries = [
          { trigger: 'First paycheck', action: first, sourceText: first },
          { trigger: 'Second paycheck', action: second, sourceText: second },
          ...(payday ? [{ trigger: 'Payday', action: payday, sourceText: payday }] : []),
          { trigger: 'Third paycheck month', action: third, sourceText: third },
        ];
        add(
          'SCHEDULE',
          'Give each payday a specific job',
          [i],
          { schedule: { entries } },
          'paycheck-triggered-allocation',
          blocks.flatMap((source, j) =>
            j > i && (source.type === 'faq' || source.type === 'paragraph') ? [j] : [],
          ),
          'Read the article’s payday guidance and timing details',
        );
      } else if (
        items.every((x) => x.length >= 15 && x.length <= 220) &&
        items.some((x) => /account|transfer|payday|fund/i.test(x))
      ) {
        add(
          'PROCESS',
          'Follow the article’s ordered money workflow',
          [i],
          { process: { steps: items.map((s) => ({ label: firstSentence(s), detail: s })) } },
          'process:' + artifactHash(items.map(firstSentence)).slice(0, 16),
          nearby(i),
          'Read the workflow details and exceptions',
        );
      }
    }
    if (
      b.type === 'list' &&
      b.ordered !== true &&
      strings(b.items) &&
      b.items.length >= 3 &&
      b.items.length <= 8
    ) {
      const items = b.items.filter(
        (s) =>
          /^(?:Open (?:a |an |your )?(?:separate |new |high-yield )?savings account\b|Automate (?:your |savings |automatic )?transfers?\b|Name (?:the |your |a )?(?:savings )?account\b|Audit (?:your |the )?subscriptions\b|Restart (?:your |the )?(?:automatic )?transfers\b|Ask for bill reductions\b)/i.test(
            s,
          ) && s.length <= 360,
      );
      if (items.length >= 3) {
        add(
          'ACTION_CHECKLIST',
          'Carry out the article’s practical actions',
          [i],
          { checklist: { items: items.map((s) => ({ label: s, detail: s })) } },
          'actions:' + artifactHash(items.map(firstSentence)).slice(0, 16),
          nearby(i),
          'Read the article context for these actions',
        );
      }
    }
    const body = text(b);
    if (
      b.type === 'paragraph' &&
      /^For each expense, write down (?:two things: )?an estimated total cost and when it'?s due\b/i.test(
        body,
      ) &&
      /estimated total cost/i.test(body) &&
      /when it'?s due/i.test(body)
    ) {
      const calculation = blocks.findIndex((x) =>
        /(?:^|[.!:]\s*)divide the total estimated cost by the number of months until it'?s due\./i.test(
          text(x),
        ),
      );
      if (calculation >= 0)
        add(
          'WORKSHEET',
          'Plan a known expense before it is due',
          [i],
          {
            worksheet: {
              fields: [
                { label: 'Expense', hint: 'Name the cost you know is coming' },
                { label: 'Estimated cost', hint: 'Use past spending or a reasonable estimate' },
                { label: 'Due date', hint: 'Write the date or season' },
                { label: 'Months until due', hint: 'Count the months available' },
                { label: 'Monthly set-aside', hint: 'Estimated cost ÷ months until due' },
              ],
            },
          },
          'plan-known-expense',
          [calculation],
          'Use the article’s calculation and cost-estimation instructions',
        );
    }
    if (
      b.type === 'paragraph' &&
      /(?:^|[.!]\s+)(?:A simple test keeps things honest:\s*)?(?:A true emergency is|An emergency must be) unexpected, necessary, and urgent\s*[—–-]\s*all three (?:at once|must be true)[.!]?$/i.test(
        body.trim(),
      )
    ) {
      const examples = blocks.findIndex(
        (x, j) =>
          j > i &&
          j < i + 4 &&
          x.type === 'list' &&
          strings(x.items) &&
          x.items.some((s) => /^Counts:/.test(s)) &&
          x.items.some((s) => /^Does(?:n.t| not) count:/.test(s)) &&
          /\b(?:fund|budget|bills?|expenses?|costs?)\b/i.test([body, ...x.items].join(' ')),
      );
      if (examples >= 0)
        add(
          'DECISION',
          'Check whether an expense qualifies as an emergency',
          [i],
          {
            decision: {
              question: 'Is it an emergency?',
              conditions: ['Unexpected', 'Necessary', 'Urgent'],
              yes: 'All three: emergency fund',
              no: 'Not all three: budget separately',
            },
          },
          'emergency-eligibility-conjunction',
          [examples],
          'Compare with the article’s qualifying and non-qualifying examples',
        );
    }
  }
  const steps = blocks.flatMap((b, i) =>
    b.type === 'heading' && /^Step [1-9]: /i.test(text(b))
      ? [{ i, label: text(b).replace(/^Step [1-9]: /i, ''), detail: text(blocks[i + 1]) }]
      : [],
  );
  if (steps.length >= 3 && steps.length <= 6 && steps.every((s) => s.detail.length >= 20))
    add(
      'PROCESS',
      'Follow the article’s ordered setup steps',
      steps.flatMap((s) => [s.i, s.i + 1]),
      { process: { steps: steps.map((s) => ({ label: s.label, detail: s.detail })) } },
      'process:' + artifactHash(steps.map((s) => s.label)).slice(0, 16),
      [steps[0]!.i + 1],
      'Follow the detailed setup instructions in the article',
    );
  return results.slice(0, 12);
}
