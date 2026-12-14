# Article corpus provenance

These are **repository-authored deterministic content fixtures**, not production articles and not new live AI output. `scripts/artifact-source-fixtures.mts` reproduces them through the existing `MockTextProvider` and the existing `packages/content-engine/src/mock-builders.ts` content builders. It makes no network call and creates no database rows. `provenance.json` records the exact prompt, variables and content hash.

The production evidence remains the existing sinking-fund fixture and the article inside the planner-capacity incident fixture. Those contain two genuinely different current production articles. Do not describe this corpus as seven live articles.

## Grounded artifact opportunities (zero-based source blocks)

| Article | Useful source content | Possible artifact | Honest continuation |
| --- | --- | --- | --- |
| No-spend challenge | Block 4 explicitly offers a printable four-week table with focus and blank savings amount for each week | Usable tracker: four writable fields with the actual week-specific focus | Block 2 rules, block 6 savings calculator, FAQ exceptions; no claim of a downloadable PDF |
| Paycheck budgeting | Block 9 maps first paycheck to fixed bills, second to variable bills, savings to payday and third to a named goal | Paycheck-triggered schedule, not a fabricated dated calendar | Block 12 detailed starting template and FAQ about uneven bill timing |
| Emergency fund sizing | Block 9 explicitly orders account setup, automatic transfers, windfalls, starter-fund priority and rebuilding | Source-bound mechanism/process | Source example, calculator and account/debt FAQ; distinguish example from user circumstances |
| Spending swaps | Block 2 pairs named purchases with specific alternatives | A bounded actionable checklist of selected source swaps | Remaining source swaps plus blocks 8–9 instructions for transferring the saved amount |
| Savings challenge | Block 3 checked checkpoint amounts on days 7/14/21/30; example establishes $100/day | Milestone reference/schedule, not observed user progress | Weekly equivalent, recovery advice and weekly-savings calculator |

## Production evidence opportunities

- Sinking fund block 14 explicitly asks the reader to write the expense's estimated cost and due date/frequency. Block 18 provides the cost ÷ months rule. A worksheet may expose those fields without inventing a download. Supporting explanation and real calculator are in the destination.
- Emergency fund blocks 20/22 define **unexpected AND necessary AND urgent**. A decision aid must preserve the conjunction. The callout's waiting advice is source material, not a license to suggest postponing urgent health/safety needs.
- Sinking-fund step headings describe a real process. Use the steps and article detail, not an invented generic three-card flow.

## Do not overclaim these fixtures

Existing authored fixture prose can itself be weak. For example, the savings-challenge advice contains an unsupported claim about accountability doubling finish rates. A renderer must not promote that claim merely because it exists in a fixture. Likewise, percentages and financial examples require their normal math/fact gates. Corpus inclusion is not artifact acceptance, factual certification, visual certification or publication approval.

A four-week no-spend tracker is not a complete 30-day calendar. A paycheck-triggered schedule has no dates. Unknown current savings must stay blank. Blank tracker cells are user inputs, never evidence of actual progress. Meaningful writeable fields and their labels must survive presentation; decorative boxes alone do not qualify.
