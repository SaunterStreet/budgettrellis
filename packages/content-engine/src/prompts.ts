import { buildPackageBriefPrompt } from './package-brief-prompt';
import { compatibleRepresentations } from './content-package';
import { isDesignedReaderPromise, type ReaderPromise } from './reader-promise';
import { linkInstructions, type LinkableArticle } from './internal-links';
import { articleOutputContract, briefOutputContract, replacementBlockContract } from './contracts';
import { FORMULA_CATALOG } from './plan-catalog';
import type { ProjectConfig } from '@budgettrellis/config';

/**
 * Versioned prompt templates.
 *
 * Prompts live here — never inline in application code — and every template
 * carries a version that is persisted with the generation metadata so any
 * piece of content can be traced to the exact prompt that produced it.
 */

export const PROMPT_VERSIONS = {
  brief: 7,
  article: 4,
  creativeConcepts: 1,
  qaRepair: 3,
} as const;

export interface BriefVariables {
  /** New production authoring: one article draft and one bounded editorial rewrite. */
  practicalAuthoring?: boolean;
  evidencePacket?: import('./evidence').EvidencePacket;
  factLedger?: import('./evidence').FactLedger;
  semanticClaims?: 'semantic-claims@1';
  authoringVersion?: 'article-skeleton@1' | 'article-skeleton@2' | 'article-skeleton@3';
  requireContentPackage?: boolean;
  notes?: string;
  readerPromise?: ReaderPromise;
  internalLinks?: LinkableArticle[];
  topicTitle: string;
  categoryName: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  searchIntent: string;
  pinterestIntent: string;
}

export function buildBriefPrompt(
  project: ProjectConfig,
  vars: BriefVariables,
): {
  task: string;
  promptVersion: string;
  system: string;
  prompt: string;
  schemaHint: Record<string, unknown>;
} {
  if (vars.requireContentPackage && isDesignedReaderPromise(vars.readerPromise))
    return buildPackageBriefPrompt(project, vars, briefOutputContract);
  const system = [
    `You are a content strategist for ${project.brandName}, a budgeting and money-saving publication for ${project.audience}.`,
    `Tone: ${project.tone.join(', ')}.`,
    'Never invent statistics, studies, rates, laws, or financial facts. Flag any claim that would need a source.',
    linkInstructions(vars.internalLinks),
    'Return only one valid json object in your final answer. Begin with { and end with }. No markdown fences, preamble or commentary.',
  ].join(' ');
  const prompt = `Design ONE coherent ARTICLE + CANONICAL READER UTILITY PACKAGE before any prose is written. The article and its eventual creative explain/present the same useful idea. Do not make an article first and hunt for an artifact later.

When a readerPromise is supplied, return contentPackage {version: "content-package@1", promiseId: the original ID, topicInputHash: the original readerPromise.inputHash, readerIntent: the concrete search need, centralUtilityName: a reader-facing name, centralSource: {sectionIndex,block}, optional secondarySources: [{sectionIndex,block}], articleSections: [{sectionIndex,role,explanationGoal}], creativeRepresentations: compatible complete representations}. Assign EVERY outline section exactly once; CENTRAL sections must exactly equal utilityPlan.sourceSections. Other roles are EXPLANATION, APPLICATION or SECONDARY. Explanation goals describe the distinct benefit each section adds, never a duplicate list. Compatible representations for this original promise: ${JSON.stringify(vars.readerPromise ? compatibleRepresentations(vars.readerPromise) : [])}. These families apply ONLY to the CENTRAL utility. Do not include secondary worked examples among its creativeRepresentations. Code certifies the compatible primary families; no family suggestion can replace the primary source. These are representation families, not renderer instructions. No forced worksheet or artificial utility. ARTIFACT_OPTIONAL has no CENTRAL sections or representations. If source constraints genuinely prevent planning, keep sourceSections empty and supply specific missingReasons rather than padding.

The exact CENTRAL utility lives in contentPackage.centralSource.block, NOT in a mixed outline-points bag. For lists, categories, references, checklists, routines, schedules and challenges, return {type:"list",ordered:true|false,items:[the complete actual members]}. Follow the exact readerPromise.kind when choosing wording: COUNTED_LIST, CATEGORY_SET and REFERENCE members name the actual objects/categories, optionally "Name — useful detail"; do not turn all reference names into repetitive Check/List commands. CHECKLIST and STEP_PROCESS members are complete reader actions. Each checklist/process item starts with its reader action, without an ordinal prefix; the array provides order. For schedules/trackers/challenges include every required period explicitly ("Day 1: <action>", etc.). For decisions use {type:"table",columns:["If","Choose"],rows:[[complete condition,distinct outcome],...]}, or a list of complete questions with their yes/no implications. Binary decisions use exactly TWO rows: one complete condition per outcome, with exactly two stable outcome labels named by the title/Notes and reused verbatim. Do not add outcome variants such as doing one option today and another tomorrow; supporting guidance belongs in article prose. All required AND/OR logic must be stated explicitly inside each canonical condition, never inferred from independent rows. For comparisons use table columns ["Dimension",the full named option A,the full named option B] and complete source-authored differences per row, with caption exactly "<full option A> vs <full option B>". For worksheets use table columns ["Field","Your entry"] and rows [[actual field label,""]]; no invented filled-in values. CALCULATION uses only calculationRequests with code-checked assumptions; omit centralSource. ARTIFACT_OPTIONAL omits centralSource. Bind its sectionIndex to the ONE CENTRAL outline section and utilityPlan.sourceSections. Central outline points may be empty or brief explanation guidance; they are not the canonical members. NEVER put writer directions, recaps, maintenance or extra examples into the centralSource member array. Keep member wording concise when meaning permits; preserve completing objects, negation and necessary conditions. Optional secondarySources contain actual source-owned reader utilities, not writer directions, and must bind distinct SECONDARY sections. Omit them when the article does not need another object. The article's explanation goals own the context and application prose. These exact source members/conditions/fields become sealed canonical source objects BEFORE the writer; the writer cannot change them. Existing representation contracts are bounded: complete category/reference grids support at most 12 members with labels at most 74 characters; action sets and period plans support at most 8 items; blank worksheets support 2–6 fields with labels at most 30 characters. Comparisons normally need 2–3 meaningful dimensions with concise complete cells, rather than a document-sized table; preserve every dimension explicitly required by Notes. State source-authored concise labels/actions and keep the explanation in article sections. Never truncate a promised set or drop necessary conditions to fit these bounds; a complete larger set may correctly remain a presentation blocker. Keep labels/actions concise enough for a useful reference while preserving completing objects, negation, conditions and outcomes. Group large reference sets meaningfully only if every member remains explicit. Never invent factual assertions, numerical inputs, or extra members to satisfy a count. Comparisons explain the budgeting methods themselves; do not invent card benefits, fraud/purchase protection, payment acceptance, legal/tax rules, or claims about typical people. General editorial examples/options may be authored as suggestions, clearly scoped to the reader's circumstances. Plan the article to introduce, explain and apply the utility naturally, avoiding redundant restatement, template intros and summaries. Notes and keywords stay first-class constraints, never empirical sources.

Topic: ${vars.topicTitle}
Category: ${vars.categoryName}
Primary keyword: ${vars.primaryKeyword}
Secondary keywords: ${vars.secondaryKeywords.join(', ') || '(none)'}
Search intent: ${vars.searchIntent || 'informational'}
Pinterest intent: ${vars.pinterestIntent || 'save-worthy practical reference'}
Operator Notes (constraints, not a source of invented facts): ${vars.notes || '(none)'}
Original reader promise: ${JSON.stringify(vars.readerPromise ?? null)}

When an original reader promise is supplied, include utilityPlan with its exact promiseId and zero-based sourceSections identifying the COMPLETE explicit canonical reader object. Fulfill the specified type, subject, member count, exact names, decision branches and standalone requirements before adding examples or maintenance. Preserve every named member; never invent members or conditions to reach a count. If the available source cannot fulfill it, return empty sourceSections and explicit missingReasons. The explicit centralSource must contain the actual member/condition/action/field wording, not instructions to the next writer. A different peripheral utility is not fulfillment.

Return a specific angle, an ordered outline, keywords, word target (800–1800 for a focused package; scale to the actual explanation needed, never a prose quota), and a claim ledger. The next stage builds a source plan from these sections: include specific source-authored action wording, comparison criteria, procedures, or schedules only where useful. Include explicit numerical inputs for any illustrative calculation you propose; label them as worked-example assumptions. Never invent empirical facts. Do not label free-form claims CALCULATED_FACT: code will create those after checking the plan. Use EXAMPLE or EDITORIAL_ADVICE for assumptions and guidance. Omit unsupported empirical assertions entirely. Do not put sourcing warnings or article instructions into SOURCE_REQUIRED_FACT; no citations or external evidence are available in this stage. Put optional worked examples only in calculationRequests using explicitly labeled ILLUSTRATIVE_ASSUMPTION inputs and a sourceSection. Do not generate results: code materializes supported formulas. Available formulas and their EXACT required input keys: ${JSON.stringify(FORMULA_CATALOG)}. For a percentage calculation include labels:{value:"the exact numerator meaning",total:"the exact denominator meaning",percent:"the exact resulting share meaning"}. Each label must be a complete reader-facing noun phrase of at most 24 characters (normally two or three words), supported by the central utility. Keep its operand meaning and place repeated topic context in centralUtilityName rather than in every input label. These must be semantic labels, not generic Value/Total/Percentage, and must preserve which operand each label names. Other calculations omit labels. Use ONLY these exact key names; any other input key name will be rejected. Omit a calculation entirely if the article does not contain its required inputs; never invent proxy key names. Unsupported arithmetic should be omitted, not approximated. Outline points should be concrete suggested actions, not claims about typical people or guaranteed outcomes.
Pinterest utility contract: fulfill the original typed reader promise, when supplied. Use the explicit centralSource block shapes above; preserve complete member wording, actions, periods, branch conditions, distinct outcomes, comparison differences or blank fields. Include every required member and outcome. Do not impose an imperative action style on reference members or replace a promised list with a worksheet. ARTIFACT_OPTIONAL needs no utility. An unresolved promise must remain an honest blocker. Without a typed promise, retain at least one naturally useful source object; never invent utility for Pinterest.
Use the authoritative JSON schema below for all fields and enum values.`;
  return {
    task: 'brief.generate',
    promptVersion: `brief@v${PROMPT_VERSIONS.brief}`,
    system,
    prompt: `${prompt}\nAuthoritative JSON output schema:\n${JSON.stringify(briefOutputContract)}`,
    schemaHint: briefOutputContract,
  };
}

export interface ArticleVariables {
  internalLinks?: LinkableArticle[];
  topicTitle: string;
  categoryName: string;
  angle: string;
  outlineJson: string;
  keywordsJson: string;
  wordTarget: number;
  calculatorsAvailable: string[];
}

/** Shared checked-calculation vocabulary for legacy writing and new content planning. */
export const CALCULATION_INSTRUCTIONS = [
  'Never emit placeholders. For calculations, include an example block with title, body, result and check: {kind, inputs, expect}. kind is savings-goal (goalDollars, months -> monthlyDollars), fifty-thirty-twenty (income -> needsDollars, wantsDollars, savingsDollars), emergency-fund (monthlyEssentials, months, monthlyContribution -> targetDollars), challenge-total (days, dailyDollars -> totalDollars), or percent (value, total -> percent). Code recomputes expectations; incorrect numbers block approval. All prose still requires human financial review.',
  'For a savings plan using monthly deposits (periods = months), or a 12-month plan using exactly 26 biweekly or 52 weekly deposits, add check.operation {name, cadence: MONTHLY|BIWEEKLY|WEEKLY, periods, amountDollars}. Its amount is goalDollars / periods rounded to cents. Keep monthlyDollars in expect. This explicit 52-week plan is distinct from the calendar-day calculator weeklyDollars/biweeklyDollars outputs. Never attach external factual assertions to a calculation operation.',
] as const;

export function buildArticlePrompt(
  project: ProjectConfig,
  vars: ArticleVariables,
): {
  task: string;
  promptVersion: string;
  system: string;
  prompt: string;
  schemaHint: Record<string, unknown>;
} {
  const system = [
    `You are a finance editor for ${project.brandName} (${project.domain}).`,
    `Audience: ${project.audience}. Tone: ${project.tone.join(', ')}.`,
    'HARD RULES:',
    ...CALCULATION_INSTRUCTIONS,
    '2. Never cite statistics, studies, interest rates, laws, or tax rules. If a claim needs a source, mark it in "claims" as SOURCE_REQUIRED_FACT with claim text only.',
    '3. No filler, no "In this article we will", no AI-tell phrases.',
    '4. Educational information only — no individualized financial advice.',
    '5. Content is JSON blocks. Follow the authoritative JSON schema below for every block type, required field, and enum value. Do not invent variants or omit callout text.',
    linkInstructions(vars.internalLinks),
    'Avoid unnecessary popularity assertions such as common pay cycle. Prefer explicit planning assumptions and computed arithmetic; never claim calendar-month payroll guarantees from annual averages.',
  ].join('\n');
  const prompt = `Write the article as structured JSON.

Topic: ${vars.topicTitle}
Category: ${vars.categoryName}
Angle: ${vars.angle}
Outline: ${vars.outlineJson}
Keywords: ${vars.keywordsJson}
Word target: ${vars.wordTarget}

Return JSON: { "title", "slug", "excerpt" (<=160 chars), "seoTitle" (<=60), "seoDescription" (<=155), "blocks": Block[], "claims": [{claimType, claim}] }`;
  return {
    task: 'article.generate',
    promptVersion: `article@v${PROMPT_VERSIONS.article}`,
    system,
    prompt: `${prompt}\nAuthoritative JSON output schema (use only enumerated values):\n${JSON.stringify(articleOutputContract)}`,
    schemaHint: articleOutputContract,
  };
}

// ---------------------------------------------------------------------------
// Targeted QA repair (qa-repair@v1)
// ---------------------------------------------------------------------------

export interface QaRepairVariables {
  articleTitle: string;
  issueId: string;
  issueMessage: string;
  /** SOURCE_REQUIRED repairs get extra removal-first instructions. */
  sourceRequired: boolean;
  targetKind: 'block' | 'excerpt' | 'seo_description';
  targetBlockIndex?: number;
  /** JSON of the current block (or current field text for field targets). */
  targetJson: string;
  /** Nearest preceding heading — voice/context anchor only. */
  previousHeading?: string;
  /** Numbers the patch must never alter or drop from the target text. */
  protectedNumbers: number[];
  /** Exact allowed operation values for this target. */
  allowedOperations: string[];
}

export function buildQaRepairPrompt(
  project: ProjectConfig,
  vars: QaRepairVariables,
): {
  task: string;
  promptVersion: string;
  system: string;
  prompt: string;
  schemaHint: Record<string, unknown>;
} {
  const system = [
    `You are repairing ONE specific QA issue in an existing article for ${project.brandName}, a budgeting publication for ${project.audience}.`,
    'You are an EDITOR, not a new author: change the smallest amount of content necessary to resolve the supplied issue.',
    'Preserve: original meaning where possible, article voice, unaffected facts, unaffected numbers, surrounding structure.',
    'Do not: rewrite unrelated content, invent sources, invent URLs, invent internal links, introduce new statistics, introduce unsupported claims, modify verified financial values, add financial promises, add new sections.',
    'Never add a link that was not already present in the original text. Never synthesize a slug or citation. Remove broken links while preserving their text. Never output your reasoning — return only the structured patch requested.',
    vars.sourceRequired
      ? [
          'The flagged text asserts something about people/populations/studies without a source. NEVER invent a citation, statistic, or URL.',
          'PREFER REMOVING the unsupported assertion (keeping any useful general recommendation) over replacing it with another unsupported assertion.',
          'BAD: "Most people prefer high-yield savings accounts." (unsupported population claim)',
          'BAD: "Studies show high-yield savings accounts improve savings behavior." (invented evidence)',
          'GOOD: "If you want your savings to earn interest, compare savings account options before choosing one." (neutral recommendation, no population claim)',
        ].join('\n')
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const lines = [
    `Article title (context only — do not rewrite the article): ${vars.articleTitle}`,
    '',
    `QA issue to repair: ${vars.issueId} — ${vars.issueMessage}`,
    vars.sourceRequired
      ? 'This issue is an unsourced factual claim. Resolve it by neutralizing or removing the unsupported assertion in the target below.'
      : '',
    '',
    vars.targetKind === 'block'
      ? `Target block (index ${vars.targetBlockIndex}, current JSON):\n${vars.targetJson}`
      : `Target field (current text):\n${vars.targetJson}`,
    vars.previousHeading
      ? `Nearest preceding heading (voice context): "${vars.previousHeading}"`
      : '',
    vars.protectedNumbers.length > 0
      ? `Verified financial figures that MUST remain unchanged in the patched text if present: ${vars.protectedNumbers.map((n) => n.toFixed(2)).join(', ')}`
      : '',
    '',
    `Return ONLY one JSON object — a patch using exactly one of these operations: ${vars.allowedOperations.join(' | ')}.`,
  ].filter(Boolean);

  const shape =
    vars.targetKind === 'block'
      ? `{"operation": "<one of ${vars.allowedOperations.join('|')}>", "targetBlockIndex": ${vars.targetBlockIndex ?? 0}, "text": "<replacement text for the block>", "replacement": <omit unless the operation is replace_block: full replacement block JSON with the SAME type as the target>, "reason": "<one sentence: what you changed and why>"}`
      : vars.targetKind === 'excerpt'
        ? '{"operation": "replace_excerpt", "excerpt": "<50-300 chars, plain text>", "reason": "<one sentence>"}'
        : '{"operation": "replace_seo_description", "seoDescription": "<50-320 chars, plain text>", "reason": "<one sentence>"}';

  const prompt = `${lines.join('\n')}\n\nReturn this exact JSON shape:\n${shape}`;

  return {
    task: 'qa.repair',
    promptVersion: `qa-repair@v${PROMPT_VERSIONS.qaRepair}`,
    system,
    prompt: `${prompt}\nFor replacement blocks, obey this authoritative block schema:\n${JSON.stringify(replacementBlockContract(vars.targetJson))}`,
    schemaHint: { operation: '', targetBlockIndex: 0, text: '', replacement: {}, reason: '' },
  };
}
