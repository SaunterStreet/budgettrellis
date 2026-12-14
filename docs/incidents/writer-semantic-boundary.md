# Content Plan writer: structural language versus quantitative truth

## Production comparison

Baseline: `3e3770bc0374cb092a3f551ccf3d25777658e519`.

- DeepSeek job `cmukvu4c20002jn012x22b3x7`: deepseek-flash, 1,733 input + 4,005 output tokens, estimated $0.005326.
- GLM job `cmukvqjed0000jn01m76fx8s7`: glm-5.3-flash, 1,711 input + 4,767 output tokens, monetary cost unavailable.

Both failed on attempt 1/3, reused the identical saved Brief and Content Plan (the retained input plans compare equal), and persisted no Article. Both complete provider responses and usage remain on their jobs. Production routing is ARTICLE_GENERATION primary `deepseek`, model override null, fallbacks `[zai, gemini]`; it was not changed. Investigation/provider spend: $0.

## Root cause and contract

The previous detector treated cardinal/ordinal words and cadence terms as quantitative claims by default, then tried to exempt selected grammatical uses. That inverted the boundary: writer-created taxonomy, template dimensions, sequence, headings and descriptive cadence are not external financial evidence.

The new deterministic boundary uses semantic roles expressed through bounded noun classes, units and predicate patterns:

1. **Protected propositions:** monetary amounts, percentages/ratios, arithmetic, elapsed-time/result estimates, empirical counts and population assertions require existing canonical evidence. Expressions are checked before structural spans are freed.
2. **Derived truth:** the existing code-generated quantitative-fact catalog and exact sealed bindings remain the only route for supported derivations. No new arithmetic evaluator or provenance system was added.
3. **Authored organization:** numbered headings, rows/columns, checklist lengths, categories, questions, examples and sequencing belong to the document/instruction. They do not become verified facts.
4. **Non-assertive vocabulary:** cadence adjectives, named date labels, relative events, pronouns, rhetorical contrast and explicitly hypothetical schedule descriptions can be explained without asserting a new financial result or population statistic.

A source/report/world predicate changes a structural count's role: “create three categories” is author organization; “the report contains three categories” is an empirical assertion. A financial outcome attached to structure remains protected. A date label is distinct from a claimed deadline. “Monthly” alone is a descriptor, not evidence that an employer pays monthly. An illustrative schedule does not authorize any money, statistical prevalence, payroll conversion or derived result.

Canonical internal article titles may be named in explicit reference-label syntax. Labels must resolve uniquely against saved canonical titles and retain their exact numeric tokens; unknown labels or altered amounts fail. This recognizes a document name, does not fabricate a citation or verify its financial assertions, and does not normalize/publish the retained article's link markup. The same numbers used as ordinary prose claims remain blocked.

The classifier is intentionally bounded; it is not a general English truth prover. Non-quantitative classification is not blanket factual certification. Existing article QA, claim/provenance checks and human approval remain required. No gate is disabled and no prose count is promoted into a calculation, ledger fact or V8 object.

Writer instructions now describe this boundary (`article-from-plan@5`). Canonical calculation validation, plan seal/owner checks, source block binding, V8 provenance, creative rendering, retry policy and provider routing are unchanged.

## Retained output results

### DeepSeek: two remaining unsupported propositions

Zero-based paths:

- `blocks[0].text`: “Most paycheck budgeting advice starts with percentages.” This asserts prevalence across external advice, without evidence.
- `blocks[28].text`: “You do it every time you get paid, and it takes only a few minutes once you have your template.” This asserts a completion-time estimate without verified support.

“Three spending buckets”, template rows/columns, cadence vocabulary, numbered structure and the known internal-title references no longer fail. The unmodified response still fails for the two propositions above. An offline diagnostic ablation removing only those two sentences passes writer/quantitative validation; it is not a production repair, not a regenerated response, and not approval/full article QA certification.

### GLM: eight remaining unsupported propositions

- `blocks[0].text`: “Most people do not.” The preceding sentence concerns wanting to do budgeting math every month; this is a population-preference assertion.
- `blocks[0].text`: “What most people actually want is to know, with confidence, that the money is where it needs to be when a bill comes due — and to stop that low-grade worry about whether checking can cover what is coming.” Another unsupported population-preference assertion.
- `blocks[5].text`: “If your real life does not match the tidy template — and for most people starting out, it does not — the budget feels like a failing grade rather than a tool.” Unsupported prevalence assertion.
- `blocks[20].text`: “Many people assume they cannot get ahead because every bill seems to land right after payday.” Unsupported population-belief assertion.
- `blocks[20].text`: “If your due dates are clustered awkwardly, most lenders and utilities will let you shift a due date.” Unsupported provider-policy/prevalence assertion.
- `blocks[28].text`: “The payday routine is short on purpose — a few minutes of intentional moves, then you get on with your life.” Unsupported duration estimate.
- `blocks[54].text`: “You need to do a five-minute routine when money lands, which is the single most natural hook a budget can have.” Unsupported duration estimate.
- `blocks[59].items[4].a`: “It varies, but the routine is short enough that many people feel comfortable within a few pay cycles.” Unsupported population and adaptation-time claim.

No remaining detector finding is based merely on hourly/monthly/every month, structural one/three, an ordinal, a row/column or a checklist. These are the quantitative-contract findings, not a claim that all other factual/editorial quality checks have passed.

## Corpus and adversarial evidence

Read-only historical audit: 527 visible text fields, 228 distinct texts across three articles and their revisions. Fixture audit: 1,085 fields, 478 distinct texts across 32 JSON fixture files. Before/after standalone detector counts:

| Corpus | Old flags | New flags | Released | Newly caught |
| --- | ---: | ---: | ---: | ---: |
| Historical | 140 | 108 | 33 | 1 |
| Fixtures | 291 | 221 | 71 | 1 |

All released texts were reviewed. There are 77 distinct released examples across the overlapping corpora; they are committed as regressions, plus the newly caught population assertion. These counts concern the quantitative language check only; release does not certify every factual assertion in a paragraph. Bound canonical examples are audited separately from free prose.

Adversarial tests cover every requested safe/unsafe pairing; numbered headings and list prefixes; date labels versus deadline/result assertions; month names; weekly/monthly/yearly descriptors; author-created counts versus reported counts; financial units; rates; percentages; ratios; ranges; spelled quantities; Unicode fractions; half/double/twice; implicit formulas; and mixed clauses. Every safe structural example is combined with unsupported money, fractions, population claims and duration estimates, which remain blocked. Unknown/cross-plan fact references, changed denominators/results/cadence, forged source bindings and altered plan identities remain covered by the existing tests.

Regression evidence: `production-writer-comparison.json`, `writer-boundary-corpus.json`, the exact retained-output replay in `audit-artifacts/writer-boundary/replay.json`, and the full corpus audit in that directory.

## Preservation and operator action

No production retry, regeneration, approval, publication, artifact rendering or Pinterest call was issued. Both failed jobs and their complete evidence remain intact. An explicit future operator retry reuses the Brief and Content Plan; no provider change is needed to apply this contract fix. The next live response may still fail if it introduces unsupported propositions; neither retained response was forced through.

## Release checks

Passed: 365 focused tests across six files; 1,683 full-suite tests across 142 files; lint; root/web/worker typecheck; production build. Local build-time database fallback messages were expected and the build exited successfully.

Predeployment backup: `/opt/budgettrellis/backups/20260928T065953Z.tar.gz`. Restricted config archive: `/opt/budgettrellis/backups/writer-boundary-config-20260928.tar.gz`. Preservation baseline: 17 audited tables, 3 articles, 114 jobs, 81 creatives and 109 assets. Final deployment and preservation evidence is saved in `audit-artifacts/writer-boundary/release-verification.json`.
