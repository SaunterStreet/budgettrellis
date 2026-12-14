# Third Content Plan canary: distributive currency language

## Exact production evidence

Baseline revision `88ae841c861b2ae183f38afb1baada1e03877444`. Job `cmukv0ei10000p701wzwhw691`, topic `cmuk61oq4000js001vt6opxcc`, FAILED at attempt 1/3. No Article row. Provider/model remains zai/glm-5.3-flash. The saved brief and Content Plan checkpoint were reused; one writer response was retained with 1,647 input and 4,630 output tokens (6,277 total). Monetary cost is unavailable. Investigation provider spend is $0.

The exact failed **excerpt**, not body block, was:

> Skip the math and the pressure. Learn a straightforward way to assign every dollar of your paycheck a job, using real bills, real categories, and plain dollar amounts.

`writeArticleFromPlan` checked `[title, excerpt, seoTitle, seoDescription, ...claims]`, hence “text 1”. `planNarrativeIssues` called `unboundQuantity`. Its regular expression grouped `per|each|every|a|an` with time and currency units. `every dollar` matched despite having no asserted amount, rate, count, duration or arithmetic relationship. This was a detector false positive; neither the model nor the source plan supplied a hidden numeric claim here.

The complete response is **not** certified by fixing this excerpt. It also introduces “twice a month”, “a few minutes” and other measurable claims without bindings. Offline replay still rejects those. No claim is silently removed or accepted to make the whole canary pass.

## Bounded classification

The deterministic classifier now distinguishes grammatical role from a token's possible numeric meaning. It returns a quantitative token and rule, or recognized non-quantitative grammatical uses. It does not certify factual truth.

- Universal/distributive language such as every dollar, every paycheck, each category, any expense and all bills does not by itself specify a measurable quantity.
- Sequential attention (“one goal/category at a time”) is distinct from one payment, one month or a specified percentage.
- “Double-check” is a checking verb; double/halve/triple applied to money remains arithmetic.
- “Two-step process” describes author-created document structure; two payments or a two-month process still requires binding. This does not certify financial data or guarantees attached to a process description.
- A bare relative orientation or instruction to review halfway through a month is distinguished from an assertion that a deposit arrives halfway through the month. Unknown uses remain blocked.
- Discourse ordinals, anaphoric “one”, temporal-conjunction “once”, simultaneity and abstract emphasis have bounded grammatical rules. Unknown numeric-word uses still require binding.

Only recognized spans are excluded from numeric interpretation; the remainder is always checked. Thus “double-check your budget and save half your income” fails, as do “every dollar of your $500 bonus”, “one category at a time receives 30%” and “a two-step process saves $50”. This is not a whole-sentence or article-specific allowlist.

Numeric literals and spelled quantities, money, percentages, ratios, frequencies, durations, transaction counts, ranges, basis points and arithmetic transformations still require certified bindings. Added detection covers vague duration estimates, symbolic multiplication/division, equal allocations, total-income allocation and zero-fee assertions. A few expenses is an indefinite grouping; a few minutes/dollars is an amount/duration estimate. Ambiguous cases outside the bounded grammar fail closed when quantitative cues remain.

The writer prompt (`article-from-plan@4`) describes the same distinction. Provider/model, routing, canonical quantitative fact generation/binding, source-object validation, factual QA, legacy plan handling, V8, creative rendering and publication gates remain unchanged.

## Corpus audit

Read-only production snapshot: three articles including their historical revisions; 527 visible-text fields, 228 distinct texts. Repository audit: article-like fields in 30 JSON fixtures; 1,075 fields, 477 distinct texts. The field scan excludes plan/check metadata and IDs; numeric source examples remain flagged by the standalone detector as expected and retain their separate canonical binding path.

| Corpus | Previously flagged | Now flagged | Reviewed false positives released | Newly caught |
| --- | ---: | ---: | ---: | ---: |
| Historical article texts | 143 | 140 | 6 | 3 |
| Fixture texts | 294 | 291 | 6 | 3 |

Released examples include “access to one”, “the best sinking fund is one you…”, “no single right pace” and “Should I save or pay off debt first?”. Every released text was reviewed and included in a regression fixture. The sets overlap; these are not twelve distinct defects.

Newly caught texts contain a symbolic catch-up division and recurring “every few months” advice. Historical records are not rewritten or reclassified in production. This audit measures the language detector independently of an article's source bindings or factual QA status.

Fixtures: `production-quantifier-canary.json` preserves the exact failed response and checkpoint; `quantifier-corpus-audit.json` preserves reviewed corpus examples and original paths. Detailed corpus results and preservation evidence are in `audit-artifacts/quantifier-canary/`.

## Regression and preservation

Paired positive/adversarial tests cover the user's examples, Unicode quantities, spelled-out amounts, ratios, frequencies, durations, counts, ranges, multiplication/division, implicit transformations and compositional attacks. Each accepted grammatical example is combined with additional quantitative claims to ensure it cannot license them. Exact production metadata now passes; exact full response remains terminal; a source-bound article with that metadata and qualitative narrative passes offline.

Backup: `/opt/budgettrellis/backups/20260928T063403Z.tar.gz`. Restricted config archive: `/opt/budgettrellis/backups/quantifier-canary-config-20260928.tar.gz`. Baseline: 17 audited tables, 3 articles, 112 jobs, 81 creatives and 109 asset files.

No production topic retry, generation, approval, publication, rendering or Pinterest call is authorized by this fix. The operator must explicitly initiate any future retry; existing brief and plan checkpoints remain reusable. Success of the next live writer response is not claimed by offline tests.

Validation passed: 197 focused tests across five files, 1,515 full-suite tests across 141 files, lint, root/web/worker typecheck and production build. Build-time local database fallback messages are expected; the build completed successfully.
