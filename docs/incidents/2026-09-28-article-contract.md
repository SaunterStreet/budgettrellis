# Article generation contract incident

Production job `cmuk5v5bn000hs0010rpmypue` for topic `cmuk5v1i5000gs001w84zx1br` failed on revision `003c6af4cd94074af2616a663dbc976aef4a9f7b`. Inspected read-only; do not retry this job automatically.

## Evidence and contract trace

`buildArticlePrompt` v1 said `callout(variant)` without allowed variants or required callout fields. Its schemaHint contained empty top-level examples. The Z.AI OpenAI-compatible adapter requested `json_object`, parsed JSON, and returned it without enforcing the article schema. The article engine normalized a few existing shape aliases, then strictly validated against the Zod article schema. No callout alias existed. Article persistence occurred only after validation. The worker queue retried every exception up to maxAttempts, so each content rejection started a new full provider call.

Public ArticleBlocks supports tip, warning, info ("Good to know"), and disclaimer. There is no distinct note component or style; its historical unknown-variant display fallback is info. Explicit generated-callout alias `note -> info` preserves the title, text, and neutral informational presentation. It does not infer warnings or legal disclaimers and does not change the persisted enum.

The brief included a prose point beginning "Note:". This may have encouraged the vocabulary, but the model's exact reason is unknowable. The direct contract defect was the missing variant vocabulary. Attempt 2's `encouragement` and missing text show the broader underspecification.

## Actual provider attempts

Worker logs and chronological `article_generation` cost records establish three Z.AI `glm-5.3-flash` completions:

| Attempt | Input tokens | Output tokens | Validation failure |
|---|---:|---:|---|
| 1 | 1,784 | 3,688 | note at block 27 |
| 2 | 1,784 | 4,450 | encouragement at block 28; missing text at 3, 12, 23, 28, 36 |
| 3 | 1,784 | 3,649 | note at blocks 3, 22, 27 |

Totals: 5,352 input + 11,787 output tokens. Unnecessary attempts 2–3 account for 3,568 input + 8,099 output tokens. All three dollar estimates are null: monetary loss cannot be quantified from these records. A separate DeepSeek brief call succeeded (344 input, 1,962 output; estimated $0.002458) and its output was retained. Two existing accounting rows describe that one brief call; do not count them as two calls.

The old path did not persist provider bodies. Full prose payloads cannot be recovered from the database or retained worker logs. Regression evidence therefore preserves the exact production error and indices; the test response is explicitly synthetic prose with the same failing fields, NOT a claimed copy of the original response. The final response had only the three reported enum errors after existing normalization, so useful generated content was discarded; its financial/editorial quality cannot be assessed retrospectively.

## Changes and enum audit

- Article and brief JSON prompt contracts are generated from their authoritative Zod schemas with zod-to-json-schema. Local strict validation remains mandatory; JSON mode is not remote schema enforcement.
- The single certified variant alias is note -> info. Unknown/case-modified/whitespace-modified variants still fail.
- Calculator IDs derive from the calculator registry. Brief blockTypes now use authoritative block type literals rather than arbitrary strings.
- Heading normalization accepts only explicit string aliases "2" and "3"; arbitrary strings no longer become heading level 2.
- Claims, example math kinds, heading levels, block types, and callout variants are included in the schema-derived contract.
- QA replacement-block prompts use the same schema for the target block type. Existing patch operation restrictions and strict replacement validation remain in force.
- Article/brief jobs retry only recognized transient provider/network failures. Schema, parse, authentication, and unknown application failures fail fast. Other job retry policies are unchanged.
- Future article job contract failures preserve rejected response data, usage metadata and issues in job payload; they are not persisted as Article records or approved.

Creative/artifact engine code and existing production data are outside this change. No generation calls are made by validation: provider tests mock transport. Production retry remains an explicit operator action after deployment.
