/** Small auditable construction rules derived from rejected prose. They are
 * additional quality gates, not an attempt to certify arbitrary semantics. */
import type { NarrativeContent } from './article-skeleton';
import type { ContentPlan } from './content-plan';
export function narrativeStyleIssues(
  plan: ContentPlan,
  candidate: readonly string[],
  accepted: NarrativeContent = {},
): string[] {
  if (plan.briefSnapshot.contentPackage?.authoringVersion !== 'article-skeleton@3') return [];
  const issues: string[] = [];
  const text = candidate.join(' ');
  if (plan.briefSnapshot.contentPackage?.narrativeOutput) {
    const padding = text.match(
      /\b(?:printed (?:rows?|fields?|lists?)\b[^.!?]{0,100}\b(?:not limit|do not limit|don't limit)|(?:personal|own) copy\b[^.!?]{0,100}\b(?:extend|add rows|extra rows)|blank (?:fields?|forms?)\b[^.!?]{0,80}\b(?:no factual|no legal|does not verify)|(?:table|form|worksheet|tracker|source)\b[^.!?]{0,40}\b(?:does not|cannot|can't)\s+(?:calculate|set amounts|decide which|verify)|(?:follow|preserve|keep)\b[^.!?]{0,70}\b(?:qualifiers? intact|source scope|all and every))\b/i,
    );
    if (padding)
      issues.push(
        `Reader copy repeats an authoring boundary at "${padding[0]}". Explain a concrete source-supported action instead of padding with object restrictions or personal-copy permissions.`,
      );
  }
  const framing = text.match(
    /\bthis (?:article|utility) (?:answers|addresses|presents|centers|centres)|\b(?:the sections|sections) (?:below|that follow)|\bits practical use is|\ba narrow (?:question|planning question)|\brecord your (?:own )?application result\b/i,
  );
  if (framing)
    issues.push(
      `Construction framing "${framing[0]}" is generic article-purpose filler, not reader explanation. Remove that framing; start with the task or a concrete source-supported action.`,
    );
  const limitation =
    /\b(?:the|this|displayed|printed)\s+(?:source|list|table|form|worksheet|example|reference|schedule|routine|calculation)\s+(?:itself\s+)?(?:does not|doesn't|cannot|can't|supplies? no)|\b(?:reference|record|tracker|table)\b[^.!?]{0,100}(?:\bit (?:does not|doesn't|cannot|can't)|\bnot why\b|\bdoes not explain why\b)|\bnames only|\billustrative only|\bnot (?:a|an) (?:recommendation|price guide|interactive tool)\b/i;
  const earlier = Object.values(accepted)
    .flat()
    .filter((p) => limitation.test(p));
  const repeatedLimitation = text.match(limitation);
  if (earlier.length && repeatedLimitation)
    issues.push(
      `A source limitation is repeated across sections at "${repeatedLimitation[0]}". Remove this repeated caveat sentence; add a distinct supported action. An earlier accepted paragraph already states the limitation.`,
    );
  const beginnings = Object.values(accepted)
    .flat()
    .map((p) =>
      p
        .toLowerCase()
        .match(/[a-z]+/g)
        ?.slice(0, 5)
        .join(' '),
    );
  if (
    candidate.some((p) =>
      beginnings.includes(
        p
          .toLowerCase()
          .match(/[a-z]+/g)
          ?.slice(0, 5)
          .join(' '),
      ),
    )
  )
    issues.push(
      'Repeated paragraph opening across sections. Connect this paragraph to its own reader task.',
    );
  return issues;
}
