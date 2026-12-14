/** A narrow source-design task per reader operation. No topic-specific examples
 * or provider judgments of importance; completeness remains code verified. */
import type { ProjectConfig } from '@budgettrellis/config';
import type { BriefVariables } from './prompts';
import { sourceBriefSchema, practicalSourceRowLimit } from './package-source-schema';
import { FINANCIAL_RECORD_INSTRUCTIONS } from './financial-state';
import { compatibleRepresentations, contentPackageSchema } from './content-package';
import { FORMULA_CATALOG } from './plan-catalog';
import { linkInstructions } from './internal-links';
import { usesSourcePlanning, sourcePlanningSchema, operatorOwnedSource } from './source-planning';
import { buildEvidenceBriefPrompt } from './evidence-brief-prompt';
import { zodToJsonSchema } from 'zod-to-json-schema';
const sourceContracts: Record<string, string> = {
  COUNTED_LIST:
    'A list of the actual useful suggestions or objects promised by the title. Name each suggestion as a concise concrete noun phrase, usually 3–9 words (the thing the reader can use), rather than an imperative instruction. Do not start members with Add, Update, Mark, Maintain, Set, Explain, Suggest, Review, Save, Create, Write or Calculate. No numbered prefixes. Do not pad with table maintenance.',
  CATEGORY_SET:
    'A list of the actual category names, each a concise complete name, normally 2–5 words and at most 44 characters. For a set of seven or more, prefer names of at most 30 characters. No colon definitions or long scope explanations in category members. Explain their scope in article prose. Preserve every required category; do not substitute how-to-maintain instructions. Expense/budget categories name actual expense groups, not planning states such as unknown details, review dates or completion status, unless the original promise explicitly asks for status categories.',
  CHECKLIST:
    'An unordered list (ordered=false) of distinct, complete reader checks/actions, usually 5–9 words each. Start with a supported action verb: Open, List, Mark, Group, Create, Use, Split, Confirm, Check, Pay, Move, Set, Write, Record, Review, Choose, Compare, Calculate, Subtract, Add, Assign, Give, Name, Sort, Track, Schedule, Identify, Keep, Remove, Take, Pause, Ask, Note, Save, Cover, Transfer, Fund, Look, Decide, Count, Find, Plan, Read, Test, Measure, Select, Put, Make, Gather or Verify. Keep its object, negation and necessary condition. For six or more checks, each complete action must be at most 50 characters; avoid repeating the named subject in every action when its object remains explicit. No ordinal prefixes.',
  STEP_PROCESS:
    'An ordered list (ordered=true) of complete reader actions in their actual sequence, usually 5–10 words each. For five or more steps, prefer complete actions of at most 65 characters. Use the same supported action verb vocabulary as a CHECKLIST: Check, Gather, Remove, Put, Use, List, Mark, Confirm, Review, Write, Set, Sort, Compare, Take, Select, Plan, Verify, Record, Make, Adjust, Reconcile, Inspect, Collect, Organize, Match or Audit. No ordinal prefixes or repeated review steps.',
  REFERENCE:
    'A table with columns ["Term","Meaning"]. Every row owns the exact term and its concise useful definition. Prefer terms of 1–3 words and definitions of 5–10 words. Definitions must be actual meanings, not meta instructions.',
  TRACKER:
    'A table: first column is the required period unit ("Day", "Week" or "Month"); remaining 1–3 columns are the actual quantities/details the reader records, with concise column names. Every required period has a row ["Day 1","",""] (use the required unit/count). All recording cells are empty strings. This is a blank record, NOT a list repeating Record spending and NOT a Done checkbox.',
  SCHEDULE:
    'An ordered list ["Week 1: <complete action>",...], with the actual required period unit/count. Each period has a distinct useful preparation action, usually 6–12 words. No generic repeated reviews; no artificial recording fields.',
  CHALLENGE:
    'An ordered list ["Day 1: <complete action>",...], with the actual required period unit/count. Each period has a distinct practical action, usually 6–12 words. No promised measurable savings or repeated generic check-ins.',
  WORKSHEET:
    'A table with columns ["Field","Your entry"], rows [["actual field label",""]]. Every required field is included, with a clear label and blank entry. No fictional completed values or repeated generic fields.',
  COMPARISON:
    'A table with columns ["Dimension",<full option A>,<full option B>] and caption exactly "<full option A> vs <full option B>". Each row states the actual concise difference on one useful dimension. Dimension labels are at most 36 characters; each option cell is at most 50 characters, normally 4–8 words; with four dimensions, keep complete option cells at most 32 characters. State the concrete difference; explain its context later in prose. Prefer 3 dimensions unless Notes require more. Discuss reader-controlled budgeting methods; no invented bank/card/app features, fees, legal protection, typical-user claims or measured benefits.',
  DECISION_RULE:
    'A table with columns ["If","Choose"]. Exactly one row per distinct promised outcome. Name each outcome exactly as required by title/Notes. Each condition is a complete reader-controlled scenario, normally 6–12 words, with its object and negation intact. Necessary AND/OR logic stays explicit. Never combine separate outcomes, add variant outcomes or invent price/percentage thresholds. These are suggested choices for the reader, not empirical laws.',
  CALCULATION:
    'Omit centralSource. Use top-level calculationRequests ONLY, with exact supported formula keys and explicitly supplied illustrative assumptions. Code owns the result. This is a static worked example, not an interactive calculator; title it a calculation or worked example. Never put calculationRequests inside contentPackage, invent extra inputs or calculate output yourself.',
  ARTIFACT_OPTIONAL:
    'Omit centralSource and calculationRequests. Empty utilityPlan.sourceSections and creativeRepresentations. Outline a natural editorial essay without imposing a utility.',
};
export function buildPackageBriefPrompt(
  project: ProjectConfig,
  vars: BriefVariables,
  schemaHint: Record<string, unknown>,
) {
  const p = vars.readerPromise!;
  if (vars.practicalAuthoring) return buildPracticalBriefPrompt(project, vars, schemaHint);
  if (vars.evidencePacket && vars.factLedger)
    return buildEvidenceBriefPrompt(project, vars, schemaHint);
  const authoritativeSchema = sourceBriefSchema(
    schemaHint,
    p,
    usesSourcePlanning(vars),
    usesSourcePlanning(vars),
  );
  if (usesSourcePlanning(vars)) {
    const semantic = vars.semanticClaims === 'semantic-claims@1';
    const schema = sourcePlanningSchema(authoritativeSchema, p, true, semantic);
    const memberContextContract =
      ['COUNTED_LIST', 'CATEGORY_SET'].includes(p.kind) && (p.cardinality ?? 0) <= 18
        ? semantic
          ? `PERSONAL MEMBER CONTEXT: Optional memberContext must cover every exact centralSource.items member in its original order. Never return detail or any free explanatory assertion. ${
              p.kind === 'COUNTED_LIST'
                ? 'For each member use {member:<exact full central member>,kind:"CHECK_PERSONAL_INFORMATION"|"NOTE_PERSONAL_CONTEXT",focus:<exact complete phrase quoted from that same member>}. Code turns CHECK_PERSONAL_INFORMATION into an optional inquiry about what information the reader personally has, and NOTE_PERSONAL_CONTEXT into an optional reader-owned annotation. The focus cannot add fields, people, ownership, capabilities, benefits, prerequisites or factual relationships. A receipt/date noun does not establish who paid, and a bank statement noun does not establish earmarked savings. Do not try to encode a factual claim inside a focus.'
                : 'For each category use {member:<exact full central member>,kind:"PERSONAL_EXAMPLES",examples:[{value:<exact complete label quoted from retained Topic, Notes or central source>,source:"TOPIC"|"NOTES"|"CENTRAL_MEMBER",memberIndex:<required only for CENTRAL_MEMBER>}]}. Supply one to three distinct labels with their exact binding. Code presents them only as optional examples in the reader\u2019s chosen local grouping, never universal accounting membership. Do not author new examples or assertions. If the original inputs do not supply useful concrete examples for every category, omit memberContext entirely.'
            } Necessary central conditions and qualifications stay in the complete central member. Context cannot replace or broaden it. No money amounts or causal, empirical, frequency, external feature or agreement claims.`
          : 'MEMBER CONTEXT: Include memberContext:[{member:<exact complete central member>,detail:<concrete suggested scope or use>}], in the same complete order as centralSource.items. Code seals these as an existing SECONDARY source table, never as replacement central utility. CATEGORY_SET details are concise noun phrases naming concrete example costs, not commands, new budget steps, mandatory membership rules or planned-only definitions. COUNTED_LIST details add actual source-specific information about use or contents beyond the primary filing/bringing task. Do not populate the supporting table by repeating file/keep this with the requested list. Include a concrete conditional content/use detail, without asserting that it exists; any detail that may not be on a receipt or document must say if shown or if present. Examples supply actual source material without declaring intrinsic properties. Never state that an expense list already has new fields. Do not merely repeat a name or generic inspect-the-wording advice. Keep it reader-controlled, normally 8\u201318 words. Do not invent empirical/financial/legal facts, causal benefits, paid state, prerequisites, deadlines, mandatory classification or omitted qualifications. Any qualification essential to understand the central member belongs in its complete central wording too. No math or factual quantities. Do not hide necessary central meaning in this supporting table.'
        : '';
    const contract =
      p.kind === 'DECISION_RULE'
        ? 'Supply decisionMap:{version:"decision-map@2",inputs:[complete positive criteria],cases:[{answers:[booleans in input order],choice:exact promised outcome or null}],unknownOutcome:<complete distinct action when any required input is unknown>}. Use 1–3 distinct single reader-confirmable criteria, each 5–80 characters; prefer complete criteria at most 44 characters and aim for 20–35 characters. Use concise complete criterion labels rather than repeating the entire topic or first-person framing. Name the necessary object; never shorten by dropping a qualification. No AND/OR or negation within an input. Reuse one criterion for its Yes and No states; do not declare opposites as independent criteria. Declare every Boolean combination exactly once: 2 cases for 1 input, 4 for 2, 8 for 3. Each input must affect a choice and each promised outcome must have a reachable case. null leaves an unsupported confirmed state unresolved. Unknown inputs are not false and never pick a confirmed-state choice. Supply their complete distinct action in unknownOutcome, preserving the original Notes; code places it first so unknown inputs cannot select another branch. Each promised outcome, including the unknown action, must be explicit source copy. Code constructs all rows from this map. Criteria are reader-controlled suggestions, not empirical laws or invented thresholds. Confirm the prerequisites for each action: an action must be available and feasible in the stated case. A desire, intended use or preferred result alone does not make an action possible. Financial spending choices need the reader’s own spending feasibility, not an invented threshold. Distinguish time roles (payment due date versus activity date) explicitly. Use null when no promised action is supported instead of forcing the closest choice. Do not include centralSource.'
        : p.kind === 'CALCULATION'
          ? sourceContracts.CALCULATION
          : `${sourceContracts[p.kind]} Supply centralSource as the block itself, with no sectionIndex wrapper.`;
    return {
      task: 'brief.generate',
      promptVersion: semantic ? 'brief-semantic-source-design@1' : 'brief-source-design@24',
      schemaHint: schema,
      system: `Design the central source object for ${project.brandName}. Return one JSON object matching the schema. Any compared quantities must have the same subject, included records and timeframe explicitly stated: an overall total is not automatically a monthly total just because a limit is monthly. Code owns all article structure, identities, placement and arithmetic; you author only the bounded source copy. Never invent factual financial, legal, safety, population or service-feature claims.`,
      prompt: `FULL TOPIC: ${JSON.stringify(p.topicSnapshot)}
ORIGINAL READER PROMISE: ${JSON.stringify(p)}
NAMED OBJECT CONTRACT: Every member must actually be a member of the thing promised by the original Topic/Notes, including every alternative joined by or. An adjacent document, container, maintenance step or status cannot silently count as the named thing. Wording must establish that membership; do not rename the title/headline to conceal a mismatch. Keep the original promise and required names. If those requirements conflict, return missingReasons instead of a substitute.
RECORD CONTENTS: A document existing does not establish its contents. Qualify suggested price/date/terms uses on those details being shown, rather than just if you have the document. Do not assert unknown fields or infer an amount’s scope from who paid.
CENTRAL SOURCE CONTRACT (${p.kind}): ${contract}${['CHECKLIST', 'STEP_PROCESS'].includes(p.kind) ? ' Agree is also a supported complete action verb.' : ''}
${memberContextContract}
Return only centralUtilityName, the required source property and memberContext when applicable. If the source cannot honestly satisfy the promise, omit the source and supply explicit missingReasons. Do not return outline, articleSections, identities, roles, claims, secondarySources or narrative prose.
COMPARISON VALUE: Each dimension must answer a distinct question about using the alternatives. Do not fill three rows with the same physical-versus-digital or combined-versus-separate distinction under different headings. Describe different actual reader operations or configurations; do not invent a feature to create a difference. If the configurations genuinely have the same property, say so or choose another relevant dimension before sealing. Bare cost/contribution fields establish no paid state: preserve an explicitly required temporal label and do not infer completed payment from the subject.
COMPARISON CONFIGURATION: A setup-dependent feature such as formula totals or restricted visibility must be explicit in its option heading, with the same full heading in the caption. Stating reader-built formulas in a cell does not configure a generic spreadsheet heading. Name the actual setup, or compare properties that do not require that setup; never shorten the heading by dropping the configuration.
COMPARISON SIZE: For an open-ended comparison with no required count, named dimensions or explicit all/include/must instruction, author exactly three complete useful dimensions. Code owns this fresh default before sealing; it is not a reason to remove an explicitly required dimension. Preserve every explicitly required dimension even if longer copy leads to an honest presentation zero.
DECISION SELF-CHECK: Use the smallest criterion set that actually changes outcomes. Prefer 2 concise criteria when they suffice; do not append a desired-use criterion that leaves every choice unchanged. Each literal criterion is 5–120 characters; prefer at most 44 when meaning permits, normally 20–35, with a complete object. A topic prefix need not be repeated in every criterion. No and/or/not/never/without/unless in a criterion; a compound restriction requires separately confirmed inputs or one complete positive reader-confirmable feasibility criterion with its actual meaning intact. Preserve availability and spending feasibility; never drop a prerequisite merely to shorten copy. Check every Boolean state and every criterion's influence before returning the complete map.
NAME: A complete concise headline, 5–60 characters, normally 4–8 words. Preserve the concrete semantic subject, utility noun, exact required count and period. A number needs its counted noun. No dangling connective, generic pronoun-only subject, full SEO title or peripheral maintenance substitute. A static worked example is a calculation, never a calculator.
USEFUL OPERATION: A budget form needs reader-owned planned cost/spending inputs as well as any available funds. A comparison describes explicitly defined reader-controlled configurations; name the configuration in its option heading (such as a formula-enabled spreadsheet when automatic totals are compared). Do not assign universal restrictions or automatic behavior to an unconfigured record format or create tautological reviewed-versus-unreviewed differences. A reader choosing their own target is not a derived calculation, and recording who has paid is not a payment instruction. An actual purchase/payment decision must be available and feasible from its stated inputs, not selected from an irrelevant preference. Irreversible disposal or payment actions need a reader-confirmed prerequisite; leave unresolved classifications open rather than forcing them into a destructive action. READER INPUT SELF-CHECK: Read the actions in order before returning them. A spending limit/budget is a baseline distinct from the planned expense total; explicitly obtain the actual baseline before comparison. Recording prices is not summing them: explicitly sum the prices or obtain their sum before comparing it. A total for each category is not the overall total; explicitly combine the category totals before a whole-budget comparison. Two operations may share one complete source action when needed to honor the promised count, but neither operation may disappear. A log does not establish physical funds custody: keep the funds location unestablished unless the source explicitly defines a reader-chosen holding arrangement. When an action totals prices or compares a total with a limit, the source must already have obtained both the prices and the reader-chosen limit/planned spending. Put acquisition before use, including within a period; a price list alone is not a spending limit. Do not invent a limit amount. A complete schedule can be qualitative rather than adding an unsupported budget comparison. A neutral planning step must not accidentally become a commitment to pay. When a source operation sums or compares personal figures, explicitly name obtaining/recording the needed operands first. Comparing a purchase item with a spending limit needs its price and the comparable spending total; an item name alone is not a monetary amount. Visibility/access limits must describe an explicit reader-chosen sharing configuration; a generic wallet, folder, log or spreadsheet name does not restrict who sees details. Neutral choosing when to review or potentially buy is planning; it must not claim confirmed affordability or commit payment. Organizing records does not require a new decide-the-next-step classifier: retain the named records unless actual choices and their prerequisites are defined. A shortfall/surplus claim needs the actual agreed/expected contribution or planned spending baseline in its visible rows. Waiting/deferment promises no future funding event; choosing a potential supplier is planning, not payment. Do not add irreversible disposal or purchase actions to an organizing/preparation plan unless the original task requires them or their actual prerequisites are established. Preserve every necessary condition even if longer copy requires an honest presentation zero.
COPY: The full canonical object must fulfill the original promise. Keep every required name, condition, qualification, period and outcome. For a named set over 12 members prefer complete names at most 24 characters with individual words at most 10 characters. For other sets use the complete-copy hints in the schema. For references of five or more terms, prefer complete definitions of at most 48 characters when the original promise permits that wording; preserve every required qualification and any required longer definition even if presentation remains unavailable. Necessary longer source copy is preserved and may receive an honest presentation zero; never delete meaning for capacity. Category names name actual expense groups, not review dates or unknown/completion states, unless the promise asks for status categories. No invented numerical assumptions, rates or thresholds in list/table/decision source.
CALCULATIONS: Use calculationRequests only for CALCULATION, purpose ILLUSTRATIVE_ASSUMPTION, sourceSection:1, exact supplied assumptions, and supported formula/input keys: ${JSON.stringify(FORMULA_CATALOG)}. For percent use complete distinct semantic labels:{value:exact numerator meaning,total:exact denominator meaning,percent:exact share meaning}, at most 24 characters each. No generic Value/Total/Percentage, output arithmetic or extra assumptions.
AUTHORITATIVE SCHEMA: ${JSON.stringify(schema)}`,
    };
  }
  return {
    task: 'brief.generate',
    promptVersion:
      vars.authoringVersion === 'article-skeleton@3'
        ? 'brief-narrative-design@11'
        : ['article-skeleton@2'].includes(vars.authoringVersion ?? '')
          ? 'brief-narrative-design@2'
          : vars.authoringVersion
            ? 'brief-narrative-design@1'
            : 'brief-package-design@3',
    schemaHint: authoritativeSchema,
    system: `You design a useful article and its central reader object for ${project.brandName}. Return one JSON object matching the supplied schema. Never invent factual financial, legal, safety or population claims. Suggestions must be scoped to reader choices. ${linkInstructions(vars.internalLinks)}`,
    prompt: `Plan the reader value BEFORE writing prose. The sealed source must answer the title, keywords and Notes directly. No peripheral substitute.
FULL TOPIC: ${JSON.stringify(vars)}
${vars.authoringVersion === 'article-skeleton@3' ? 'PLANNING INSTRUCTIONS ARE NOT READER CONTENT: Topic Notes may contain operator constraints such as maintenance being supporting context, no peripheral substitutes, or no invented facts. Follow those constraints; do not turn them into a section, factual premise, or reader topic. A section must serve an actual task supported by the central source. Do not add an unrelated maintenance, broader-budget, other-tools or boundary section just because the instructions mention it. Prefer three specific distinct tasks; a fourth section needs a separate source-supported use, rather than another restatement or caveat.' : ''}
${['article-skeleton@2', 'article-skeleton@3'].includes(vars.authoringVersion ?? '') ? 'SOURCE SCOPE: Prefer three distinct sections: prepare/read the object, use it with personal records, then resolve source-supported uncertainty. Add sections only when they add a different practical task. Do not plan causal why-the-method-works premises, repeated caveat sections or recap/conclusion loops. Decision explanation goals explain verifying inputs and reading source rows, never paraphrasing executable branches. A blank record’s layout does not establish one transaction per period or forbid extending the reader-owned copy. Do not infer legal consequences, behavioral benefits, exclusions from totals, or narrowed all/every instructions. A percentage request must include labels:{value:"exact numerator meaning",total:"exact denominator meaning",percent:"exact resulting share meaning"}. Labels are short, normally 1–3 words and at most 24 characters, with distinct complete meanings, not generic Value/Total/Percentage; they become sealed source copy. Other formulas omit labels.' : ''}
ORIGINAL TYPED PROMISE: ${JSON.stringify(p)}
NAMED OBJECT CONTRACT: Every member must actually be a member of the thing promised by the original Topic/Notes, including every alternative joined by or. An adjacent document, container, maintenance step or status cannot silently count as the named thing. Wording must establish that membership; do not rename the title/headline to conceal a mismatch. Keep the original promise and required names. If those requirements conflict, return missingReasons instead of a substitute.
RECORD CONTENTS: A document existing does not establish its contents. Qualify suggested price/date/terms uses on those details being shown, rather than just if you have the document. Do not assert unknown fields or infer an amount’s scope from who paid.
CENTRAL SOURCE CONTRACT (${p.kind}): ${sourceContracts[p.kind] ?? 'Unresolved intent must remain blocked; do not guess.'}
${p.version === 'reader-promise@6' && ['COUNTED_LIST', 'CATEGORY_SET'].includes(p.kind) && (p.cardinality ?? 0) > 12 ? 'LARGE NAMED SET: Prefer actual complete concrete names of 1–3 words and at most 24 characters per member, with individual words normally at most 10 characters. The full named set must still answer the original promise. Explain scope in prose; do not put definitions in name-only members. If a member needs a longer name or definition to preserve meaning, keep it complete and accept that a compact creative may be unavailable. Never shorten a necessary qualification merely to fit.' : ''}
${p.version === 'reader-promise@6' && ['STEP_PROCESS', 'SCHEDULE', 'CHALLENGE'].includes(p.kind) ? 'ACTION COPY: Prefer complete actions of at most 65 characters, including any period prefix. Use the title to establish the shared context, while each action retains its explicit object, condition and negation. If completeness requires more copy, preserve it and accept a presentation blocker.' : ''}
SOURCE IDENTIFIABILITY: The utility name and source must explicitly identify the original semantic subject. The article title alone is not source evidence. Name the specific object being checked, compared or decided in the utility name and relevant source conditions; avoid a generic rule made only of "it", "this", "the option" or "your choice". Keep necessary subject qualifiers so the source can stand alone.
${p.kind === 'DECISION_RULE' && p.version === 'reader-promise@6' ? 'DECISION COVERAGE: Rows are ordered suggestions, evaluated top to bottom. Set caption exactly "Use the first matching row." Give every promised outcome its own complete explicit visible condition, including the final outcome. No Otherwise/default condition: unmatched or unknown inputs remain unresolved and do not select a choice. Keep exactly one row per distinct promised outcome. Each outcome needs a reachable reader-controlled scenario; earlier conditions must not be exhaustive literal opposites when further outcomes are promised. Never hide a prerequisite in prose or invent a threshold.' : ''}
${p.kind === 'DECISION_RULE' && ['reader-promise@4', 'reader-promise@5'].includes(p.version ?? '') ? 'DECISION COVERAGE: Rows are ordered suggestions, evaluated top to bottom. Set caption exactly "Use the first matching row." Use exactly the promised number of rows, one per distinct outcome; the Otherwise row REPLACES the final outcome condition and is never an extra row. Do not repeat an outcome in multiple rows. The LAST row condition must be exactly "Otherwise" and own the final required outcome. All earlier rows have explicit complete conditions. If multiple conditions apply, the earlier row wins; Otherwise covers confirmed unmatched cases. Unknown inputs are not false answers and do not select Otherwise. Earlier rows must not be exhaustive logical opposites when a further Otherwise outcome is promised; every outcome needs a reachable reader-controlled scenario. Do not hide a further condition in Otherwise or prose, combine outcomes, or invent factual thresholds. If the required source rules cannot honestly support this evaluation, report an explicit missing reason instead of manufacturing coverage.' : ''}

Return angle, outline, keywords, wordTarget (700–1100, not a prose quota), claims (normally []), utilityPlan, contentPackage, and calculationRequests only if actually required.
contentPackage.version = "content-package@2". Copy promiseId=${p.id} and topicInputHash=${p.inputHash} exactly. readerIntent is the concrete reader need. centralUtilityName is a concise complete save-worthy title, normally 4–8 words and at most 60 characters: preserve the subject, utility, required count and period unit. A count needs its counted noun (checks, steps, categories, records or the actual member type); never leave a number followed only by a context or Before/After phrase. Prefer a concrete subject-plus-utility noun phrase, not a full SEO title or a relative clause. Avoid vague noun tails, boilerplate and connective endings; do not end with "to plan for", "to look at" or "to think about".
Use 3–5 outline sections with specific natural headings. For ARTIFACT_OPTIONAL use exactly 3–4 distinct reader-controlled tasks. Every heading starts with a concrete action verb such as Choose, Describe, Inspect, Read, Consider, Ask, Share or Revisit. Preserve the actual topic; do not title a section with a causal or class-comparison premise (Why something is hard, What another object cannot have, Where a configurable journal stops being useful). Those headings provide no evidence. Do not plan a complete worksheet/table/tracker in source-free prose. Each section advances a different personal task rather than revisiting history/privacy/document caveats. Explanation goals name those acts without asserting population behavior, psychological mechanisms, automatic habits or format restrictions. Introduce the central utility early. ${p.kind === 'CALCULATION' ? 'Omit contentPackage.centralSource entirely. Each calculationRequests sourceSection identifies its CENTRAL section; utilityPlan.sourceSections binds the same section.' : p.kind === 'ARTIFACT_OPTIONAL' ? 'Omit contentPackage.centralSource entirely. No section is CENTRAL; utilityPlan.sourceSections is empty.' : 'contentPackage.centralSource = {sectionIndex,block} at ONE CENTRAL section. utilityPlan.sourceSections contains precisely that zero-based index.'} contentPackage.articleSections has one entry per outline section, with its index, role (CENTRAL, EXPLANATION, APPLICATION, SECONDARY) and a distinct explanationGoal. Outline points describe useful context to explain; they are never canonical members. Prefer no secondarySources: add only a genuinely different useful object in a declared SECONDARY section.
creativeRepresentations must be drawn from ${JSON.stringify(compatibleRepresentations(p))}; these describe complete PRIMARY source representations, not layout preferences or permission to remove meaning.
Preserve exact counts, all members, full conditions, distinct outcomes, every period and every named field. Concise wording belongs to the source BEFORE sealing; the writer or renderer may never paraphrase/truncate it. Useful reference/category sets can exceed a renderer's capacity; preserve the complete promise and report a real blocker rather than returning a shorter set. If an honest source cannot be planned, use empty sourceSections and explicit missingReasons.
The article should explain why/how to use the object, a relevant limitation and an application. Do not plan separate quick starts, recaps and conclusions that repeat the same object. Keep intros short; no generic encouragement, mechanical “central utility” language or claims about what most people do.
${
  vars.authoringVersion
    ? `AUTHORING OWNERSHIP: Code inserts each complete canonical source after the first explanatory paragraph in its section. Its insertion fulfils listing members, presenting categories, showing decision conditions and displaying checked arithmetic. Narrative goals must describe preparation, operation, interpretation, limitations or application around that insertion. Do not tell the writer to present the complete member set, walk through each list item, reconstruct a table or reproduce a calculation. Every other section adds a distinct useful explanation supported by that source, rather than another utility or a paraphrased recap.
NATURAL SOURCE-FAITHFUL OUTLINE: Use specific reader tasks as headings and goals. Do not frame sections around unverified claims about common mistakes, what planners usually forget, typical budget failures or why a method beats another. Do not imply an outcome label proves a product feature, or ask prose to treat uncertain evidence as a negative answer. Describe preparing, reading, using and recording the actual source; no guaranteed benefits or manufactured premises.
QUANTITATIVE CONTEXT: Put numerical financial assumptions ONLY in calculationRequests. Keep narrative headings, outline points and explanationGoal qualitative; do not restate illustrative amounts or ask prose to recompute, show intermediate arithmetic, subtract a complement, round or derive an additional number. If another numerical result is genuinely required, it must have its own supported checked calculationRequest; unsupported arithmetic remains unavailable. The writer explains using the checked object while code displays its exact figures. A reference, worksheet or tracker owns its physical dimensions; never ask prose to invent rows, fields or recording operations.`
    : ''
}

All numeric inputs belong to top-level code-checked calculationRequests. Supported formulas and exact input keys: ${JSON.stringify(FORMULA_CATALOG)}. Never introduce dollar amounts, percentages, word fractions, measured benefits or factual thresholds in source members/conditions. Structural counts and period labels are allowed. Do not manufacture data or cite nonexistent evidence.
AUTHORITATIVE SCHEMA: ${JSON.stringify(authoritativeSchema)}`,
  };
}

/** A single source-design request. Ordinary explanation belongs in the whole article. */
function buildPracticalBriefPrompt(
  project: ProjectConfig,
  vars: BriefVariables,
  full: Record<string, unknown>,
) {
  const p = vars.readerPromise!;
  const schema = sourcePlanningSchema(sourceBriefSchema(full, p, true, true), p, true);
  const properties = schema.properties as Record<string, unknown>;
  delete properties.memberContext;
  properties.centralUtilityName = { type: 'string', minLength: 5, maxLength: 120 };
  properties.secondarySources = {
    type: 'array',
    maxItems: 3,
    items: {
      type: 'object',
      additionalProperties: false,
      required: ['name', 'block'],
      properties: {
        name: { type: 'string', minLength: 5, maxLength: 120 },
        block: zodToJsonSchema(contentPackageSchema.shape.centralSource.unwrap().shape.block, {
          $refStrategy: 'none',
        }),
      },
    },
  };
  const ownedSource = operatorOwnedSource(vars);
  if (ownedSource) delete properties.centralSource;
  properties.outline = {
    type: 'array',
    minItems: 3,
    maxItems: 6,
    items: {
      type: 'object',
      additionalProperties: false,
      required: ['heading'],
      properties: {
        heading: { type: 'string', minLength: 3, maxLength: 120 },
        points: {
          type: 'array',
          maxItems: 20,
          items: { type: 'string', minLength: 1, maxLength: 600 },
        },
      },
    },
  };
  const family =
    p.kind === 'DECISION_RULE'
      ? 'Return decisionMap {version:"decision-map@2",inputs:[complete positive reader-confirmable criteria],cases:[{answers:[booleans in input order],choice:exact promised outcome or null}],unknownOutcome:<complete distinct action when any required input is unknown>}. Use the smallest sufficient set of 1–3 criteria. Include every Boolean combination exactly once and preserve every promised outcome. Each criterion must affect an outcome. Unknown inputs remain unresolved; null is allowed for a confirmed state that cannot honestly choose. Prefer separate criteria for independent prerequisites. A complete explicit AND conjunction may be one whole positive Boolean input; Yes confirms every conjunct, No confirms the conjunction is false, and partial/unknown inputs remain unresolved. Do not use OR, a negative criterion or an incomplete conjunct; code compiles the branch table. Never invent a financial threshold or assume a choice is available/affordable.'
      : p.kind === 'COMPARISON'
        ? 'A table with columns ["Dimension",<full option A>,<full option B>] and caption exactly "<full option A> vs <full option B>". Supply 2–4 distinct complete dimensions unless Notes require an exact set. Prefer concise full cells, usually 4–8 words, but preserve all meaning even when copy exceeds compact visual capacity. Never delete a useful dimension to reach a default row count. No invented product features, fees, legal guarantees or typical-user outcomes.'
        : sourceContracts[p.kind];
  return {
    task: 'brief.generate',
    promptVersion: 'brief-practical-source@1',
    schemaHint: schema,
    system: `Design one shared Content Package: its useful primary reader object, genuinely helpful supporting objects and a concise article outline for ${project.brandName}. Return one JSON object matching the schema. Preserve the original reader promise. Code owns identities, source placement and checked arithmetic.`,
    prompt: `Topic: ${vars.topicTitle}
Primary keyword: ${vars.primaryKeyword}
Secondary keywords: ${JSON.stringify(vars.secondaryKeywords)}
Notes: ${vars.notes || '(none)'}
Reader promise: ${JSON.stringify(p)}
Central object (${p.kind}): ${family}
${practicalSourceRowLimit(p) ? `OPEN-ENDED SOURCE CAPACITY: This Topic does not require a fixed member count. Design at most ${practicalSourceRowLimit(p)} complete useful entries for the existing full-object card presentations. Prefer a focused useful set, not an exhaustive directory. Never reduce an explicitly required set or count; those take precedence over card capacity.` : ''}
DECISION SOURCE CAPACITY: Complete decision criteria may use up to 120 characters, normally at most 44 when meaning permits. Source acceptance and visual fit are separate. Preserve every feasibility prerequisite; do not shorten a condition by dropping meaning.
${ownedSource ? `IMMUTABLE OPERATOR OBJECT: ${JSON.stringify(ownedSource)}. Code inserts this exact object before sealing. Do not return centralSource or add another field/member. Design explanations and distinct supporting objects around it.` : ''}
FINANCIAL STATE/SCOPE: ${FINANCIAL_RECORD_INSTRUCTIONS}
PRIMARY COMPLETENESS: Every instruction must be a complete usable action with its object and condition. Coordinated predicates need complete verbs and any required negation; a phrase such as "cannot trace or expected" is incomplete. Field labels must establish a common time/task basis before calculating a net; record zero, unknown and estimate distinctly.
Preserve every required name, member, period, count, condition and outcome. Use actual useful members, never maintenance instructions or a peripheral substitute. Reader-controlled suggestions may be authored as suggestions; do not invent empirical, financial, legal, safety or service-feature facts. Notes define operator constraints and explicitly supplied personal/illustrative inputs, not independent factual evidence. Financial quantities must come from exact supplied inputs; no invented or rounded numbers.
Use concise complete reader-facing copy suitable for a small reference card. Never remove a qualification, negation or completing object to fit. Give the centralUtilityName a clear subject and utility noun, with required count/period. Prefer at most 60 characters. No truncation or dangling connective.
${p.kind === 'CALCULATION' ? `Use calculationRequests with purpose ILLUSTRATIVE_ASSUMPTION, sourceSection:1 and these supported formula/input keys: ${JSON.stringify(FORMULA_CATALOG)}. Copy exact supplied assumptions; never author the result. For percent supply distinct complete semantic labels value/total/percent, each at most 24 characters.` : ''}
Design 1–3 secondarySources only when each adds a genuinely useful, distinct object for the SAME reader task and can work as its own save-worthy card. Each has a concise complete reader-facing name and an exact typed block. Good supporting objects include a blank planning card, a compact application checklist or a grouped reference of the primary members. No filler, duplicate primary, new financial numbers or unsupported facts. Omit secondarySources if none helps. Supporting objects never replace the primary promise.
SUPPORTING CARD CAPACITY: Blank forms have 3–6 fields (prefer at most 5); definitions 2–6 complete entries; ordered routines 2–6 actions; checklists 2–8 actions; records at most 8 periods and 2–4 columns including the period. Use concise complete labels and copy. Supporting sources contain no monetary amounts, including repetitions of primary calculation inputs; checked quantitative ownership is not inherited by another table. A document or receipt is evidence only for the exact details it actually shows, with unknown details left unknown.
Return 3–6 topic-specific main outline sections. Section 1 is context; section 2 owns the central object and how to use it; remaining sections develop distinct application or limitations. Code adds one section per secondary source using its supplied name, so omit those secondary sections from outline. Use natural reader-facing headings and concise guidance points; avoid recap loops and generic record-maintenance filler. Do not write the article yet.
If the promise cannot be fulfilled, omit the object and report missingReasons. No replacement utility. Schema: ${JSON.stringify(schema)}`,
  };
}
