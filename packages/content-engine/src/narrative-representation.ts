/** Static article blocks do not grant an interface, completion rule, or a
 * second canonical walkthrough. These guards cover explicit constructions;
 * arbitrary prose still requires source review and visual/editorial review. */
import type { ContentPlan } from './content-plan';
const tokens = (s: string) =>
  new Set(
    (s.toLowerCase().match(/[a-z]+/g) ?? [])
      .filter(
        (w) =>
          !/^(?:day|week|month|step|first|second|third|fourth|fifth|sixth|seventh|eighth|you|your|the|a|an|and|or|to|of|for|in|on|with|from|each|every|any|own|it|its|this|that)$/.test(
            w,
          ),
      )
      .map((w) => w.replace(/s$/, '')),
  );
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim();
const affirmative = (sentence: string, pattern: RegExp) =>
  [...sentence.matchAll(pattern)].some(
    (m) =>
      !/\b(?:not|no|never|do not|don['’]t|avoid)\s+(?:\w+ly\s+)?$/i.test(
        sentence.slice(0, m.index),
      ),
  );
const quote = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function narrativeRepresentationIssues(
  paragraphs: readonly string[],
  plan: ContentPlan,
): string[] {
  if (plan.briefSnapshot.contentPackage?.authoringVersion !== 'article-skeleton@3') return [];
  const issues: string[] = [];
  const lists = plan.objects.flatMap((o) => (o.block.type === 'list' ? [o.block.items] : []));
  const hasCalculation = plan.objects.some((o) => o.block.type === 'example' && o.block.check);
  const hasCostExamples =
    ['plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(
      plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
    ) &&
    plan.objects.some(
      (o) =>
        o.block.type === 'table' &&
        o.block.columns[1] === 'Example costs' &&
        o.block.rows.some((row) => Boolean(row[1]?.trim())),
    );
  for (const paragraph of paragraphs) {
    for (const sentence of paragraph.split(/(?<=[.!?])\s+/)) {
      if (
        !hasCalculation &&
        affirmative(
          sentence,
          hasCostExamples
            ? /\b(?:the|this|displayed|shown|printed)\s+(?:worked\s+example\b|example\b(?!\s+costs?\b))/gi
            : /\b(?:the|this|displayed|shown|printed)\s+(?:worked\s+)?example\b/gi,
        )
      )
        issues.push(
          'Narrative refers to a displayed worked example that the sealed source does not contain. Explain the actual object; personal tools must stay separate.',
        );

      const personalTool =
        /\b(?:your (?:own|chosen|separate)|a separate)\s+(?:calculator|spreadsheet|tool)\b/i.test(
          sentence,
        );
      if (
        hasCalculation &&
        !personalTool &&
        /\b(?:you (?:provide|supply|enter)|your (?:own )?(?:inputs|figures|numbers|goal|amount|month))\b/i.test(
          sentence,
        ) &&
        affirmative(
          sentence,
          /\b(?:the|displayed|shown|printed)\s+(?:utility|example|calculation|calculator|tool)\b[^.!?]{0,100}\b(?:takes?|accepts?|returns?|updates?|computes?)\b/gi,
        )
      )
        issues.push(
          'The static displayed object cannot take reader-provided inputs or return their live result. Use a separate personal calculator or spreadsheet explicitly.',
        );
      if (
        hasCalculation &&
        !personalTool &&
        (affirmative(
          sentence,
          /\b(?:enter(?:ing)?|plug(?:ging)?|(?:type|input)\s+(?:your|the|these|those|some|new|an?|any|values?|numbers?|figures?))\b[^.!?]{0,100}\b(?:calculation|calculator|input fields?|tool)\b/gi,
        ) ||
          /\b(?:you supply|your (?:own )?inputs)\b[^.!?]{0,150}\b(?:displayed|shown)\s+calculation\s+(?:returns?|updates?|computes?)\b/i.test(
            sentence,
          ) ||
          (/\b(?:your|you)\b/i.test(sentence) &&
            /\b(?:the|displayed|shown)\s+calculation\b[^.!?]{0,120}\b(?:takes?|accepts?|returns?|updates?)\b/i.test(
              sentence,
            )))
      )
        issues.push(
          'A static worked example does not accept reader inputs or return a live result. Describe the checked example; optional separate reader-owned calculations must be explicit.',
        );
      if (
        plan.readerPromise?.kind === 'DECISION_RULE' &&
        /\b(?:if no (?:earlier |other )?(?:row|condition)s? match|if no earlier row matches|otherwise|default)\b/i.test(
          sentence,
        ) &&
        !/\b(?:do not|don['’]t|never|avoid)\b/i.test(sentence)
      )
        issues.push(
          'The code-owned reading protocol handles unknown inputs and default evaluation. Narrative must not interpret an otherwise/default row or continue after an unconfirmed condition.',
        );
      if (
        /\b(?:every|all)\b/i.test(JSON.stringify(lists)) &&
        /\b(?:you control|decide|choose|select|define|set)\b[^.!?]{0,90}\b(?:what counts|which[^.!?]{0,45}(?:belong|include)|scope|backlog)\b/i.test(
          sentence,
        )
      )
        issues.push(
          'A complete all/every source instruction cannot acquire a reader-selected scope. Keep unavailable records unresolved without excluding them from the required set.',
        );
      if (
        plan.readerPromise?.kind === 'DECISION_RULE' &&
        /\b(?:if|when|unless|otherwise|because)\b/i.test(sentence) &&
        (affirmative(
          sentence,
          /\b(?:use|take|choose|pick|select)\b[^.!?]{0,70}\b(?:row|branch|outcome|default)\b/gi,
        ) ||
          /\b(?:row|branch|outcome|default)\b[^.!?]{0,60}\b(?:applies|becomes|is chosen)\b/i.test(
            sentence,
          ))
      )
        issues.push(
          'Conditional row or default mapping belongs to the exact table. Prose must not turn unresolved inputs into unmatched conditions; explain verifying inputs and reading the source caption.',
        );
      if (
        ['STEP_PROCESS', 'CHECKLIST', 'SCHEDULE', 'CHALLENGE'].includes(
          plan.readerPromise?.kind ?? '',
        ) &&
        /\b(?:if|when|unless|where)\b/i.test(sentence) &&
        /\b(?:not supported|only after|only when|only if|only once)\b/i.test(sentence) &&
        !lists
          .flat()
          .some((entry) =>
            /\b(?:not supported|only after|only when|only if|only once)\b/i.test(entry),
          )
      ) {
        const actions = lists
          .flat()
          .map(
            (s) => s.replace(/^(?:day|week|month|step)\s+\d+\s*:\s*/i, '').match(/^([a-z]+)/i)?.[1],
          )
          .filter((s): s is string => Boolean(s));
        if (actions.some((a) => new RegExp(`\\b${quote(a)}(?:s|ed|ing)?\\b`, 'i').test(sentence)))
          issues.push(
            'Narrative adds a gating or completion condition to a canonical action. Source conditions stay in the displayed object; record unknowns without prohibiting or redefining its actions.',
          );
      }
    }
    // Coverage, rather than a small vocabulary of enumeration introductions,
    // catches complete recaps written as "week one" or "the list names".
    {
      const available = tokens(paragraph);
      for (const entries of lists) {
        if (entries.length < 2) continue;
        if (
          entries.every((s) => {
            const required = tokens(s);
            return (
              required.size >= 1 &&
              [...required].filter((w) => available.has(w)).length / required.size >= 0.85
            );
          })
        )
          issues.push(
            'Narrative enumerates or retells the complete canonical set. Introduce its use without another member-by-member walkthrough.',
          );
      }
      for (const o of plan.objects) {
        if (
          ['WORKSHEET', 'REFERENCE', 'TRACKER'].includes(plan.readerPromise?.kind ?? '') &&
          o.block.type === 'table'
        ) {
          const labels =
            plan.readerPromise?.kind === 'TRACKER'
              ? o.block.columns.slice(1)
              : o.block.rows.map((r) => r[0] ?? '');
          const copy = norm(paragraph);
          if (
            /\b(?:fields?|columns?|terms?|worksheet|table|reference|tracker|form)\b[^.!?]{0,60}\b(?:include|contains?|asks? for|records?|lists?|are|covers?|holds?)\b/i.test(
              paragraph,
            ) &&
            labels.length >= 3 &&
            labels.every((label) => label.trim() && copy.includes(norm(label)))
          )
            issues.push(
              'Narrative recites every named field or term already displayed in the canonical table. Add a concrete application rather than another complete field list.',
            );
        }
        if (
          plan.readerPromise?.kind !== 'COMPARISON' ||
          o.block.type !== 'table' ||
          o.block.rows.length < 2
        )
          continue;
        const copy = norm(paragraph);
        if (o.block.rows.every((row) => row[0] && copy.includes(norm(row[0]))))
          issues.push(
            'Narrative enumerates every comparison dimension already displayed in the source. Explain reading or applying a row rather than reciting the complete dimension set.',
          );
      }
    }
  }
  return [...new Set(issues)];
}
