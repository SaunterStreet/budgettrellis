# Artifact operation provenance incident — 2026-09-27

Article `cmuk6sdc20004o607o7clsdj1`, revision 2 (`cmuk7vuxm0001rq015ulpra32`), content identity `31fc63f72f63250c43579e1c27f3c06ee3f97d5c213dd8ea693b3913f807f902`.

## Root cause and exact evidence

Production job `cmuk7y0ku000crq01b57pcsif` completed once at 19:35:49 UTC: 3 considered, 0 rendered, 0 selected. No provider call was needed. The job retained IDs/reasons, not full candidate objects; deterministic offline extraction reproduced all three objects and IDs exactly from the captured revision.

| Original candidate | Source block (zero based) | Intended explicit equation | Old extracted operation |
| --- | --- | --- | --- |
| a853e3d7b60722a2e94dfb33 | 12, Monthly transfer example | 5000 / 12 = 416.67 | Monthly 5000 / 12 |
| 5232558187f3b3ac96506731 | 19, Biweekly deposit example | 5000 / 26 = 192.31 | Monthly 5000 / 12 |
| df2b5ff7b8ccaefc3eea9ca7 | 25, Weekly deposit example | 5000 / 52 = 96.15 | Monthly 5000 / 12 |

`UNNAMED_SOURCE_OPERATION` meant no `expenseLabel`. The extractor only supplied that label from a three-cell row `[name, exact goal, exact monthly amount]`. The actual cadence table has four columns, deposit counts and approximate whole-dollar amounts. None could match. The gate conflated operation provenance with one expense presentation's capabilities.

All three examples contain the same `savings-goal` check and monthly expectation. Their distinct cadence equations live in `result`. Their combined claim-ledger entry was marked VERIFIED from its CALCULATED_FACT type, not from binding every number to an operation. Math QA previously checked `expect` only. The calendar-based finance calculator's weekly/biweekly outputs also differ from a deliberate 52-week/26-deposit plan. Those contracts must not be interchanged.

Repair changed links and unsupported pay-calendar prose. Revision 1 and 2 have identical example checks/results, so there was no stale operation record left by repair: there was no operation record at all. The catch-up example at block 29 is present with 417 / 3 = 139, but the legacy artifact fact adapter fixes duration at 12 and excludes it. The canonical catalog also verifies this catch-up division, but this fix does not widen the fact adapter or manufacture a catch-up artifact.

## Contract trace and fix

Generation uses the authoritative Zod block schema for provider output. The optional `check.operation` now declares name, cadence, periods and amount for a bounded monthly or annual savings plan; article prompt v4 requests this explicitly. Parsing preserves those fields. Math QA recomputes both the existing check and the declared operation. Wrong declared math blocks QA.

`source-operations.ts` projects canonical operations from current example checks. For older content only a bounded, complete `N deposits × $amount ≈ $goal in one year.` equation or checked monthly catch-up division is certified, after recomputing the structured monthly check and independently checking its 12/26/52-deposit arithmetic. This is not a general prose-number or claim-ledger extractor. Unrecognized legacy wording stays unbound; new structured metadata works independently of wording. No production content is backfilled or mutated.

Operation IDs hash article ID, formula, operands, result, units and cadence with sorted object keys. Names and block positions are not mathematical identity. Each reference separately carries the human-readable name, current content-addressed revision identity, source-block identity/index and certification path. Rebuilding after a prose-only repair or block move preserves mathematical IDs but creates fresh revision bindings. Old references fail closed. Other articles have different IDs; unknown, nameless and altered references fail validation. This uses the existing checked-example and content-identity architecture, not a second editable database ledger.

New selection opts into bound extraction. Historical extraction stays available to validate/reproduce persisted artifacts without changing their IDs. Monthly savings uses the existing monthly calculation adapter with the deterministic label “Savings goal”. Biweekly and weekly references bind successfully but stop at `PRESENTATION_OPERATION_UNSUPPORTED`, since the unchanged renderer only presents monthly allocations. Provenance, math, usefulness, live similarity, batch, feed-readability and human-approval gates remain enforced.

## Exact offline funnel

The production article and 59 live creative rows were captured read-only. No production rendering or job enqueue was performed. Offline Chromium ran the real `prepareArtifactSelection` pipeline.

| Stage | Before | After |
| --- | ---: | ---: |
| Extracted candidates | 3 | 3 |
| Named/bound source operations | 0 | 3 |
| Supported presentation | 0 | 1 |
| Passed semantic/math/live/batch preflight | 0 | 1 |
| Rendered | 0 | 1 |
| Passed render/feed QA | 0 | 1 |
| Recommended for human review | 0 | 1 |
| Approved/published by this run | 0 | 0 |

The other two candidates retain accurate capability rejections. This does not promise three pins. The saved production job must continue showing its original 0-result outcome until an operator explicitly requests another run.

## Regressions and evidence

Committed fixture: `packages/creative-engine/src/artifact/fixtures/production-operation-incident.json` includes exact article/revisions, claim ledger, original job and reconstructed candidates. Regressions cover stable identity across prose/repair/key order/block moves; changed operands; wrong results; missing names; unknown references; stale revisions; cross-article copies; explicit metadata independent of prose; unsupported calculations; arbitrary prose numbers; and external unsupported claims remaining blocked. The integration test uses real Chromium and validates historical candidate compatibility and the 3→1 funnel.

Private local evidence and command logs: `audit-artifacts/artifact-operation-incident/`. It includes before/after production snapshots, backup/config/infra checks, offline selection report, offline PNG and authenticated browser smoke checks. These are not uploaded to providers. Provider spend for this investigation is $0.
