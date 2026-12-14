import type { VisualArtifact } from './model';

/** Reader-facing utility only. A destination CTA is deliberately excluded:
 * it may offer more explanation, but cannot supply a missing operand. */
export function artifactUtilityCopy(a: VisualArtifact): string[] {
  const p = a.payload;
  return [
    ...(p.items ?? p.checklist?.items ?? p.process?.steps ?? []).map(
      (i) => `${i.label} ${i.detail}`,
    ),
    ...(p.worksheet?.fields ?? []).map((f) => `${f.label} ${f.hint}`),
    ...(p.tracker?.entries ?? []).map((e) => `${e.period} ${e.label}`),
    ...(p.schedule?.entries ?? []).map((e) => e.sourceText),
    ...(p.columns ?? []),
    ...(p.rows ?? []).map((r) => r.join(' ')),
    ...(p.decision
      ? [
          p.decision.question,
          ...p.decision.conditions,
          ...(p.decision.noConditions ?? []),
          p.decision.yes,
          p.decision.no,
        ]
      : []),
  ];
}

/** Explicit external-location references. Do not reject innocent uses such
 * as "above your planned amount" or instructions to write below a field. */
const EXTERNAL_LOCATION =
  /\b(?:(?:sections?|articles?|posts?|tables?|worksheets?|calculators?|examples?|lists?|instructions?|steps?|paragraphs?)\s+(?:above|below|earlier)|(?:above|below|earlier|previous|preceding|following)\s+(?:sections?|tables?|worksheets?|calculators?|examples?|paragraphs?|instructions?|steps?|lists?)|(?:in|from|see|read|refer to)\s+(?:this|that|the)\s+section|(?:as|we)\s+(?:discussed|mentioned|explained|noted|saw)\s+(?:above|below|earlier)|two circled items)\b/i;

export function artifactStandaloneIssues(a: VisualArtifact): string[] {
  const copy = artifactUtilityCopy(a);
  const missingRoutine =
    /\b(?:run|apply|follow)\s+(?:the|this|that)\s+(?:(?:two-question|decision|spending)\s+)*(?:checklist|filter|decision rule)\b/i;
  const missingTable =
    /^\s*(?:calculate|update|fill in|complete|review)\s+(?:the|this|that|your)\s+[^.!?]{0,55}\b(?:table|column)\b/i;
  const procedural = ['ACTION_CHECKLIST', 'PROCESS', 'TRACKER'].includes(a.kind);
  const unresolved = copy.some(
    (s) =>
      EXTERNAL_LOCATION.test(s) || (procedural && (missingRoutine.test(s) || missingTable.test(s))),
  );
  return unresolved ? ['UNRESOLVED_ARTICLE_CONTEXT'] : [];
}

/** A numbered list headline promises that many visible reader items. Field
 * labels on an unrelated form are not the advertised checks or categories.
 * Durations (12-month, 5-minute) and numeric examples make no list promise. */
export function artifactHeadlinePromiseIssues(a: VisualArtifact, headline: string): string[] {
  const count = headline.match(
    /\b(\d+)\s+(?:things\s+to\s+check|checks|questions|categories|expenses|steps|ways|swaps|tips)\b/i,
  )?.[1];
  if (!count) return [];
  const items = a.payload.items ?? a.payload.checklist?.items ?? a.payload.process?.steps;
  const delivered = items?.length ?? a.payload.decision?.conditions.length ?? 0;
  return delivered === Number(count) ? [] : ['PROMISED_ITEM_COUNT_MISMATCH'];
}
