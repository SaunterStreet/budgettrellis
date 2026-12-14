# Second Content Plan canary: unbound quantitative narration

## Exact production state

Baseline `d9b98e342d191d63a249e2d1ae2c2cda3a2ae8db`. Job `cmuktsxg40000l701s4pfm1lq`, topic `cmuk61oq4000js001vt6opxcc`, “Paycheck Budgeting: How to Split Your Paycheck Without Using Percentages”. FAILED at attempt 1/3, 2026-09-28 05:49:44 UTC. No Article row. The committed `production-quantitative-canary.json` fixture contains the exact saved brief, plan checkpoint, rejected writer response and provider metadata.

Writer `blocks[0]`, paragraph:

> Most budgeting advice starts with percentages: 50% on needs, 30% on wants, 20% on savings. It sounds tidy, but for a lot of people it immediately breaks down. What if your rent is 45% of your income? What if you get paid every two weeks instead of twice a month? Suddenly a simple rule turns into a math problem, and math problems are exactly why budgets get abandoned by week two.

The old validator stopped on **50%**, the first disallowed percentage. **30%, 20%, and 45%** are also unverified. None is derivable from the canonical plan: it has four SOURCE_AUTHORED instruction lists, zero calculation objects and an empty claim ledger.

The original brief mentioned a 50/30/20 example (with incorrect arithmetic), but that source path was excluded from the plan and was not sent to the writer. The old writer request contained selected objects, claims, topic and internal-link targets, not the raw brief. Thus 50/30/20 is an unsupported writer reintroduction of generic advice, not an authorized transformation. The 45% hypothetical is absent from both brief and plan. We cannot infer the model's internal reasoning.

Other retained unsupported quantities include two/three-paycheck calendar claims, a two-minute routine, thirty seconds, under ten minutes and ten years. Related article titles supplied $1,000 and $5,000/12-month link context; those titles were not evidence for new financial claims in this article.

## Trace and mismatch

Saved brief reused → content-plan@2 selects four catalog IDs → code seals canonical instruction objects → writer receives those references plus link targets → writer emits unbound numeric prose → literal percentage scan rejects → GenerationContractError retained on job → terminal queue failure.

The writer system prompt already said “Explain without redefining calculations, adding new numeric claims, unsupported external facts or additional structured objects.” However, there was no compact explicit numeric allowance and no supported reference for a derived quantitative explanation. The validator used global sets of dollar/percent literals: it did not bind an entire relation to operands, units or purpose. It also accepted rounded dollar literals globally, mined numbers from source text/title, and only partially checked cadence. Spelled numbers, ratios, durations, dates, ranges, half/double and basis points were not covered reliably. Reusing an allowed literal in a false relation could pass.

## Fix and bounded contract

Content Plan v2 writing now uses `article-from-plan@3` and an explicit **ALLOWED QUANTITATIVE FACTS** section. It is empty for this exact plan. The writer schema permits `{type:"quantitative-fact",factId}` references; code expands each into a paragraph with `quantitativeFactId`. The ID binds the plan seal, canonical source object and exact code-generated text. Writer-authored binding fields are forbidden by the schema.

Facts come only from checked calculator objects. Bounded templates cover existing savings cadence/amounts, explicitly labeled nearest-dollar rounding, a savings contribution's share of its goal before currency rounding, percent operand ratios, exact half/double/one-third aliases, existing budget allocations, emergency targets and contribution totals. There is no cross-object arbitrary arithmetic, invented range, calendar conversion or theorem prover. The ratio denominator is part of the verified operation; the presence of the same numeral elsewhere is insufficient.

Persisted validation recomputes the allowance and requires exact text and binding. Different operands, denominator, result, cadence, plan, or added qualifying prose fail. Deterministic alternate sentences permit supported prose rewrites of the same math. Exact canonical v2 source blocks are also checked in full so explanatory body edits cannot conceal an unverified quantitative assertion.

All other v2 narration, headings, title/SEO fields and claim text must be qualitative. A conservative NFKC-normalized scanner rejects digits, currency, percentage symbols, number words, common fractions/multipliers, cadence/duration/date forms and related expressions. It reports the offending block/text. Link destinations are not numeric evidence; visible labels remain checked. Numeric titles must be rewritten qualitatively. This deliberately sacrifices free-form numeric paraphrase for an auditable contract. It is a bounded language guard, not proof of every possible English factual implication; existing factual QA and publication gates remain in force.

The model should omit unsupported quantities while generating. If it does not, the entire output fails closed and is retained; deleting isolated numbers or sentences after generation could change meaning. No silent post-write deletion or repair call is introduced. Historical v1 plan validation is preserved. V8 and creative rendering are unchanged.

## Offline regression evidence

- Exact production response rejected terminally; exact ready plan still validates.
- Same plan accepts qualitative narration without invented quantities.
- Invented percentages, dollars, Unicode digits/fractions, spelled quantities, ratios, ranges, durations, dates, basis points and cadence claims fail.
- Code derives supported percentages from canonical operands; ratio and half/double/one-third forms bind to those operands.
- Rounded savings amount and alternative sentences pass only as certified references; wrong result, changed denominator/cadence, ranges and copied/stale bindings fail.
- Forged fields/IDs, numeric metadata and changed canonical calculation bodies fail.
- Source plan checkpoint is reused; only the writer call runs, its rejected output and usage survive, and no checkpoint is overwritten.
- The exact GenerationContractError fails on attempt 1; transient provider failures retain their existing bounded retry behavior.

## Checkpoints and cost

The second canary reused brief `cmukbmgsh0004o007jrhc35kb`. Its first incident never reached planning, so this canary necessarily created its first successful Content Plan checkpoint (plan `eb60538b552640ee0cae322ae9e490bb9210f3899c733bf05e46e15d5c6be7e7`), then called the writer once.

Both calls used zai/glm-5.3-flash:

| Stage | Input tokens | Output tokens | Total | Result |
| --- | ---: | ---: | ---: | --- |
| Content Plan | 719 | 193 | 912 | Checkpoint saved |
| Writer | 1,472 | 4,332 | 5,804 | Rejected output retained |
| Total | 2,191 | 4,525 | 6,716 | No retry |

Dollar cost is not recorded (`estimatedCostUsd: null`); do not invent a price or report it as zero. The failed writer's useful prose is retained, but is not safe to persist as a successful article. Future explicit retry reuses both brief and plan and needs only the writer stage. New failure evidence additionally stores the exact plan context with the writer response. Investigation uses fixtures only: $0 provider spend.

## Release and operator action

Predeployment DB/assets backup: `/opt/budgettrellis/backups/20260928T060110Z.tar.gz`. Restricted configuration archive: `/opt/budgettrellis/backups/quantitative-canary-config-20260928.tar.gz`. Read-only preservation and release logs: `audit-artifacts/quantitative-canary/`.

Do not retry automatically. The operator may explicitly retry this topic once after deployment, reusing the saved brief and Content Plan; inspect the resulting article and QA before approval or any artifact-selection action. No production generation, creative rendering, approval, publishing or Pinterest call was performed in this investigation.

Validation: 70 focused tests across six files and 1,374 full-suite tests across 140 files passed. Lint, root/web/worker typecheck and production build passed. The build used the repository's normal no-local-database static fallback. Production preservation baseline: three articles, 111 jobs, 81 creatives and 109 assets across 17 audited tables.
