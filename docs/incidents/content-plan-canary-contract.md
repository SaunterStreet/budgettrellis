# Content-plan canary contract failure

## Production evidence

Baseline revision: `30e0e025162b13e491a406d148ec8333dbc95dc3`.
Job: `cmukbm4h20000lm0166iy2138`, GENERATE_ARTICLE, FAILED on attempt 1/3.
Topic: `cmuk61oq4000js001vt6opxcc`, “Paycheck Budgeting: How to Split Your Paycheck Without Using Percentages”.
Saved brief: `cmukbmgsh0004o007jrhc35kb`, `brief@v4`.

The job did **not** generate a content-plan response. It generated and persisted its brief, then `generateContentPlan` called `verifyContentPlan({objects:[],claims:[]}, context)` as preflight. That verifier merged the brief claim ledger into its proposal claims and rejected either SOURCE_REQUIRED_FACT or CALCULATED_FACT unconditionally. Consequently: one brief provider call, zero planning calls, zero writer calls, no article, no article revision. There is no missing rejected plan to reconstruct; the exact rejected input is the saved brief. Its snapshot, job and cost rows are committed in `packages/content-engine/src/fixtures/production-plan-canary.json`.

## Exact rejected entries

Both were `SOURCE_REQUIRED_FACT` entries in `brief.generationMeta.claims`, with **no URL, source record, evidence ID or verification binding**:

- `claims[12]`: “The frequency of biweekly pay schedules and the resulting two or three paychecks per month is a factual claim about pay schedules that would need a source if stated as a statistic.” This is a sourcing/risk instruction, not evidence. Actual frequency assertions must be omitted without verified evidence; a chosen illustrative schedule must be labeled as an assumption.
- `claims[13]`: “Any statement about typical or average bill amounts, income levels, or savings rates would require a cited source and is not included in the worked example.” This is an editorial exclusion instruction, not a factual object for the ledger.

The preceding brief had other untrustworthy material. For example, “A 50/30/20 split on a $2,000 paycheck leaves $400 for needs” is wrong: the repository’s finance function returns $1,000 for needs. The blanket claim rejection happened before any of this could be planned. Removing that guard alone would have exposed the writer to the bad arithmetic and unsupported payroll generalizations.

## Contract mismatch and fix

The old brief prompt asked the model to flag sourcing concerns; the planning prompt asked it to preserve source-required claims; the output schema admitted all article claim categories. Yet the validator forbade the same categories and provided no evidence-binding mechanism. It also asked the model to author calculation results that code should own. Finally, the writer received the full raw brief inside the plan snapshot, including excluded or unverified prose.

Planning v2 now selects IDs from a server-built catalog. The model cannot author claims, citations, results, arbitrary blocks or new source identities. The schema is strict and derived from the same runtime selection contract. Unknown IDs, duplicate IDs and extra factual/citation fields fail closed.

The catalog admits bounded source-authored instructions through a conservative imperative grammar, excluding numeric assertions, citations and empirical/guarantee language. These are labeled SOURCE_AUTHORED guidance, never externally verified facts. This grammar deliberately omits material it cannot certify; it is not a general natural-language truth classifier.

New brief schema v5 has optional typed `calculationRequests`, explicitly labeled ILLUSTRATIVE_ASSUMPTION and bound to an outline section. Supported formula kinds share the authoritative article check enum. Inputs are strict by formula; output/result fields are forbidden. Code uses existing finance functions to materialize example blocks and canonical operation metadata, then runs the existing math/block/provenance validation. No arbitrary prose number is extracted into an operation. Unsupported calculations are omitted from the brief rather than approximated. Invalid supplied requests fail.

The exact canary’s unstructured numeric examples are **not** auto-converted into calculations. Its four certifiable instruction groups are sufficient to plan a guidance article without claiming empirical or mathematical facts. Unsupported source entries remain preserved in the original brief plus a plan exclusion audit. Only selected canonical objects reach the writer; the raw brief, risky angle, and claim labels do not. A wholly uncertifiable brief stops before spending on planning/writing. An empty model selection stops before writing.

There is currently no verified external-evidence input channel at this planning stage. Therefore source-backed factual objects are not admitted merely because the model supplied a URL. A future evidence adapter must bind trusted source IDs and verified claims explicitly; this change introduces no fabricated citations or parallel truth ledger.

Version-1 plans still validate with the original strict contract. Version-2 plans are rebuilt from their saved brief and selection to verify the seal. Existing article/revision binding, repair preservation, QA, human approval, V8 certification, similarity and rendering gates remain unchanged. The creative engine and renderer were not edited.

## Offline evidence

- Exact failed brief: old preflight reproduces the exact error; v2 selects four canonical instruction groups, records 55 excluded source paths, and passes plan/article binding checks without factual ledger entries.
- Savings: explicit $5,000 / 12 inputs materialize $416.67 monthly, with supported cadence operation metadata. Wrong supplied results or altered persisted math fail.
- Emergency fund: explicit $2,200 × 3 assumptions materialize $6,600.
- Paycheck schedule and behavioral article: suggested instructions require no invented calculations or empirical claims.
- Insufficient evidence: unsupported return claims provide no catalog entries; zero provider calls and a terminal reviewable failure.
- Other supported formula tests cover 50/30/20, contribution totals and percentage rounding. Unknown kinds, fabricated citations, unknown bindings, and injected claims remain blocked.

No live model canary, production retry, artifact selection, creative rendering, approval, publication or Pinterest call was performed. Offline request/response fixtures prove the contract, not the quality of the next real model article. Existing V8 capability gates may still produce zero recommendations; no artifact quota is introduced.

## Retry, evidence and cost

The production job correctly stopped after one queue attempt. DeepSeek `deepseek-flash` recorded 862 input tokens and 2,837 output tokens, estimated $0.003663. Two cost rows (`brief_generation` and `brief.generate`) represented that same call; their sum overstates spend. Historical rows are preserved. Future successful brief/plan/writer calls are recorded once by the stage recorder; failed routed provider attempts retain their accounting.

Existing brief and successful stage checkpoints are reused. Terminal preflight failures now retain their input snapshot on the same job; terminal provider-output failures retain the exact output and its input context. Tests prove one planning call for a rejected response, no blind retry, preserved brief, and no partial successful article/revision/source rows. Transient provider retries remain bounded.

Planning output is now capped at 1,800 tokens for ID selection. Writing retains its 8,500-token cap and existing model routing. Investigation/provider spend is $0.

## Operator action

After deployment, the saved failed job stays FAILED at attempt 1/3. The brief remains unchanged. Only the operator should explicitly retry article generation for this topic, once; the saved brief will be reused and only certifiable content selected. Review the resulting article and QA before any approval or useful-pin selection. Do not regenerate the brief merely to clear this historical error.

## Release verification

Before deployment: 139 test files / 1,340 tests passed; lint, root/web/worker typecheck and production build passed. Exact evidence and logs are in `audit-artifacts/content-plan-canary/`. The read-only preservation baseline contains 3 articles, 110 jobs, 81 creatives and 109 asset files. Backup: `/opt/budgettrellis/backups/20260927T214047Z.tar.gz`; restricted config archive: `/opt/budgettrellis/backups/content-plan-canary-config-20260928.tar.gz`.
