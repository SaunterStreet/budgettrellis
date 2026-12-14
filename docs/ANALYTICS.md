# Analytics

CSV import supports project traffic and pin daily metrics. Preview parses/maps
without writes. Commit upserts by project/date/source or pin/date; re-importing
does not add metrics again. GA4 Data API and per-article page-path import are not
implemented. Revenue entry is provider-neutral and stores integer cents.

Parser handles BOM, comma/semicolon/tab delimiters, quoted delimiters/newlines,
Unicode and empty cells. Malformed quotes, duplicate headers and inconsistent
row widths fail. Column inference reserves exact matches before fuzzy matches.
Dates accept validated YYYY-MM-DD, US dates and English month dates; they store
calendar keys at UTC midnight in PostgreSQL DATE fields. Invalid dates do not roll
forward. Metrics must be non-negative 32-bit integers; malformed values do not
silently become zero. CSV input is bounded to 5 MB.

Pin matching uses a unique external ID when supplied. With no external ID, a
unique NFKC/whitespace/case-normalized title may match. Ambiguous titles and
unknown supplied IDs are skipped with visible errors. No fallback guesses are
made after an unmatched supplied external ID. Duplicate rows overwrite the same
daily grain; they are not summed.

Demo flags now exist on project/pin/article daily metrics and revenue. Seed rows
are flagged and dashboard/experiment queries exclude them. **All legacy metric
rows are quarantined by migration because old rows lacked provenance. Re-import
real data to clear their flag; no rows are deleted.** Real revenue replacement
also clears an old demo flag.

Save rate and outbound CTR divide counts by impressions; RPM functions return
cents per thousand views/sessions and guard zero denominators. Generation costs
are estimates, not invoices. Unknown model estimates are null. The planner does
not currently consume analytics despite the initial documentation's claim.
