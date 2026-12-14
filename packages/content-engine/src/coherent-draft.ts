import type { TextGenerationRequest } from '@budgettrellis/ai';

/** A single language draft across fixed paragraph positions. This grants no
 * authority over source objects or structure; normal paragraph and article QA
 * plus the full source review remain mandatory. Recovery is paragraph-local. */
export const COHERENT_DRAFT_PROMPT_VERSION = 'article-coherent-draft@1';
export function coherentDraftRequest(
  contexts: readonly Record<string, unknown>[],
  title: string,
  codeWrittenParagraphs: unknown,
): TextGenerationRequest {
  return {
    task: 'article.from-plan',
    promptVersion: COHERENT_DRAFT_PROMPT_VERSION,
    thinkingBudget: 1024,
    thinkingEffort: 'low',
    maxOutputTokens: 8192,
    system: `Write the prose for one coherent practical article. Return only JSON {"prose":["paragraph", ...]}, exactly one string per supplied paragraph, in order. Code supplies the headings, complete central object, calculations and links. Never output those structures or duplicate their full contents.
Read all paragraph tasks before writing. Together they must advance the reader's understanding: preparation, one concrete explanation of use, then a distinct completed-result application. Connect the prose naturally; do not repeat the same check, definition, caveat or hypothetical setting across paragraphs. A repeated action with new synonyms or a different example is still repetition. Use short plain sentences addressed to the reader.
Only the literal source content is factual authority. Names and blank fields do not establish features, obligations, benefits, causes, frequency, ownership, affordability or outcomes. Describe reader-controlled circumstances conditionally; do not assert they exist. Keep planned, quoted, available, paid and recorded amounts distinct. Do not infer scope or money availability from who paid. Unknown inputs remain unknown. Do not define a new decision condition or interpret a source result as permission to spend. Code owns every number, amount and calculation; all prose is qualitative.
Explain the assigned readerOperation and sourceFocus, using only its focused source view. Other paragraphs own other operations. The complete object already fulfills the count or set promise, so prose adds understanding rather than another inventory. Follow every source qualification. Do not expose authoring or validation language, discuss missing source features, add a disclaimer around a retained false claim, or pad the article with generic advice.
Return a paragraph only where language adds useful context. Aim for the supplied allocation within maxCharacters, without filler. No headings, lists, Markdown, newline inside a paragraph, JSON wrappers inside the strings, or invented facts.`,
    prompt: JSON.stringify({
      title,
      paragraphs: contexts,
      codeWrittenParagraphs,
      responseShape: { prose: contexts.map(() => 'One useful paragraph.') },
    }),
    variables: { responseContract: 'coherent-draft@1', paragraphCount: contexts.length },
  };
}
