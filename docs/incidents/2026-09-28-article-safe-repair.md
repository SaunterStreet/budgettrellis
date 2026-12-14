# Article links and certified claim repair

Read-only production evidence: article `cmuk6sdc20004o607o7clsdj1`, “Save $5,000 in 12 Months: Monthly, Biweekly, and Weekly Savings Plans”, revision 1, status QA. Original content/revisions/claim ledger are preserved in `packages/content-engine/src/fixtures/production-article-safe-repair.json` and the pre-deployment DB/assets backup. No production repair action was invoked.

## Findings

Generation suggested internal links without providing published canonical metadata. Strict broken-link QA existed, but only scanned paragraph/list/callout text. The visible invented `/article/monthly-savings-plan` was joined by an undetected FAQ link `/article/fifty-thirty-twenty-budget`.

The source-required ledger claim combined a popularity assertion with a calendar/payroll assertion. Article wording differed enough from the ledger to miss the fuzzy AI target locator. The UI counted only AI eligibility, hiding the deterministic link repair already available in the service.

## Contract and safety

Generation and briefs now receive title/slug/path allowlists from published articles. Slugs are never inferred from titles. Generated links are retained only if their exact canonical target exists and distinctive anchor words match target title words. Unclear, unrelated, missing, unpublished or fabricated links become plain anchor text. Generation rechecks published metadata after the provider call. Empty allowlists yield no article links.

QA and deterministic removal share canonical route validation and traverse all editorial text fields, including FAQ, table, example, image captions and titles. IDs, image source URLs, calculator data and check inputs are not rewritten. Self-links and noncanonical paths fail QA. AI replacement blocks and metadata-field patches cannot introduce links/citations; the existing no-new-links policy is preserved.

The versioned `biweekly-52-week-plan@1` repair is intentionally narrow, not a general assertion classifier. It accepts only the certified source claim and recognized wording, independently checks the article's example calculations, and requires a unique 12/26/52 cadence table. Arithmetic is recomputed as 52 / 2 = 26 and 26 - 24 = 2. The replacement explicitly describes a 52-week planning assumption, not a universal guarantee about calendar months or payroll dates. Missing/conflicting evidence, wrong math or unsupported paraphrases leave the blocker intact.

The original SOURCE_REQUIRED entry is never relabelled verified. Once matching unsupported wording is removed, its original value is retained in revision metadata/audit; a separate code-derived arithmetic statement is entered into the ledger with its proof. Unlocatable unrelated source assertions are retained, even when other repairs succeed. Full QA runs on the new revision; article status is QA and approval remains a separate gated action.

## Operator flow and bounds

The existing article repair action is exposed as “Repair eligible issues”. It counts both deterministic and bounded AI fixes. This exact article has two repairable issue classes; it needs zero provider calls. One committed repair pass is permitted; remaining blockers require review. Revision checks and the write lock reject stale concurrent actions. Changes, original sources, proof, actor and provider usage remain in revision/audit history. Queue and Studio provide read-only article QA/repair history links. No creative/artifact engine code changed.

After deployment, open `/admin/articles/cmuk6sdc20004o607o7clsdj1`, click “Repair eligible issues (2)”, confirm the bounded pass, and review the new revision and full QA. The deployed fix does not mutate this article by itself. No automatic approval, publication, generation, Pinterest call or pin operation is part of the task.
