# Pinterest analytics incident — October 1, 2026

## Diagnosis from production 9ed0267

The retained live capture at **2026-10-01T12:47:44.300Z** covers the 16 published,
matched local Pins. The exact inclusive UTC window is **September 2–October 1**:
SQL uses `date >= 2026-09-02T00:00:00Z AND date < 2026-10-02T00:00:00Z`.

| Stage | Impressions | Saves | Pin clicks | Outbound clicks |
| --- | ---: | ---: | ---: | ---: |
| Raw complete READY daily API metrics | 279 | 0 | 10 | 3 |
| Stored PinAnalyticsDaily, matched cohort, SQL | 279 | 0 | 10 | 3 |
| businessReport | 279 | 0 | 10 | 3 |
| Admin Analytics before fix | 279 | 0 | 10 | 3 |

Each API response contains all 30 requested dates. September 2–29 is explicitly
READY: **448 Pin-days**. September 30 and October 1 are explicitly PROCESSING:
**32 Pin-days**. Those responses contain zero-looking metric placeholders; they
are unavailable, not actual zero activity. Newest READY is **September 29** for
every matched Pin. This is proved by the responses, rather than assumed reporting
latency. No comparison against Pinterest's web dashboard is used.

The old 448-row success receipt counted **completed upsert calls**, including
unchanged existing rows. It did not mean new activity or data through October 1.
The old `matched: 0` counted newly reconciled IDs, not the 16 matched Pins used
for the request. Forty remote Pins were enumerated: 16 mapped locally and 24
unmapped remotely. There were no unmatched published local Pins.

The page is `force-dynamic`, reads Prisma directly, and returns
`private, no-cache, no-store, max-age=0, must-revalidate`. The existing server
sync action revalidates Analytics and Settings. Hard refresh reproduced the
correct available stored totals. **Neither cache staleness nor a lost READY
row explains this incident.** The defect is missing coverage and misleading
success/count semantics. Separately, the old button always requested 30 days,
even while viewing a 7- or 90-day window.

## Changes

- Preserve fetched date/status evidence separately from ingestible metrics.
  Require explicit READY plus all four valid requested counts; missing metrics
  and unknown status never become zero. Ignore summary/overlapping segments.
- Persist a last-successful coverage receipt alongside the latest attempt, with
  UTC window, newest READY date, per-date availability, published matched and
  unmatched Pins, remote unmapped Pins, and fetched/READY/parsed/written/unchanged
  counts. A failed later request does not erase successful coverage.
- Skip identical stored history. Changed complete rows may be updated only from
  authoritative API values. Pending/partial days do not erase historical rows.
- Render the requested inclusive UTC window, last successful sync time explicitly
  in UTC, newest READY date, cohort counts, and pending/missing days. Label days
  outside the last request. Empty stored KPI datasets show unavailable, not zero.
- Sync the selected 7/30/90-day window. One page clock drives both direct queries
  and businessReport, preventing a UTC-midnight mismatch.

No schema migration, content changes, publication, or Pinterest mutation is part
of this fix. OAuth credentials remain in the existing protected lifecycle; only
non-secret diagnostic metadata is added.

## Regression and evidence

The exact retained responses are committed in
`packages/services/src/fixtures/pinterest-analytics-2026-10-01.json` and exercised
through the official provider, normal sync and the Analytics route SSR. Tests
cover PROCESSING placeholders, READY zeros, missing status/metrics, missing days,
both inclusive boundaries, invalid windows, unchanged history, changed API
values, provider failure and preservation of last-successful coverage.

Local evidence in `audit-artifacts/analytics-incident/` includes `before.json`,
`raw-independent.json`, the backup verification, focused/full test logs,
typecheck/lint/build logs and post-deployment sync/SQL/render proof. The backup
is `/opt/budgettrellis/backups/20261001T125332Z.tar.gz`; both checksums, database
archive listing and storage archive listing verify successfully.

Post-deployment results are recorded below after the one real sync.
