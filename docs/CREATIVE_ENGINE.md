# Creative engine

The registry implements 15 families with two distinct layout functions each:
LISTICLE, CALCULATOR, CHECKLIST, SAVINGS_CHALLENGE, CURIOSITY, PROBLEM_SOLUTION,
MISTAKES, COMPARISON, STEP_BY_STEP, NUMBER_HOOK, MINIMAL_TYPOGRAPHY, INFOGRAPHIC,
TABLE, EDITORIAL and ILLUSTRATION. Shared brand primitives are intentional;
layouts use differing arrangements of cards, rows, columns, trackers, tables,
typography and SVG illustrations. See `templates/index.ts` for exact layout keys.

Every accepted render is a real 1000×1500 PNG. Text fitting honors each caller's
minimum size; failed fits are rejected, not rendered at an unreadable fallback.
Browser validation checks text safe margins (70px), clipped text and overlapping
layout text boxes. PNG signature/IHDR dimensions are checked independently of
reported renderer metadata. These checks do not prove editorial truth or every
possible visual property. Human visual approval is still required.

`pnpm render:samples` tests all 30 layouts with compatible data. During audit,
`RENDER_STRESS=1 pnpm render:samples` tested 90 additional cases: 27 accepted and
63 rejected as unsuitable. A contact sheet was inspected. A clipped jar SVG,
overlapping question decoration and blank split-stat sample were repaired.

Concepts use article headings and deterministic finance helpers. Explicit goal
periods determine numerical concepts; unknown timeframes/list counts are not
invented. Review semantic correspondence with the article before approval.
SHA-256 content hashes have project-level DB uniqueness; same-family headline
Jaccard similarity ≥0.75 produces warnings, not universal perceptual deduplication.
Rendering uses one browser per process, serialized per creative; existing media
is reused and replacement files use atomic rename. Orphan cleanup after a crash
between filesystem and DB writes is not a distributed transaction.

Daily planning targets 10, caps 3/article, 2/family and 3/hook, and spreads slots
between configured start/end hours in America/New_York. At 10/day the rounded
experimental preference is 3/7, with scarcity fallback and no duplicate fill.
Classification uses a fixed family list, **not analytics**. Dates crossing DST
were tested. Repeated planning for an already reserved day is a no-op. Candidates
must be approved/rendered and point to published articles. Manual pin creation
is idempotent. Publishing remains a human download/copy/paste/mark-published flow.
The current 15×2 family cap limits any day to 30; 50/day requires strategy changes.
