# Architecture

## Bird's-eye view

```
                    Cloudflare (DNS, orange-cloud proxy)
                              |
                           Caddy :443                     n8n (orchestration only)
                    budgettrellis.com, www -> apex          schedules + HTTP calls into
                              |                             /api/internal/planner
                       web (Next.js standalone) ---- bearer token ----
                        |            |
              PostgreSQL 17        shared volume /data/storage
                        |            |
                    worker (Playwright Chromium) — claims jobs, renders PNGs
```

- **One Postgres** holds everything: content, users/sessions, jobs, analytics.
  No Redis: the queue is `SELECT ... FOR UPDATE SKIP LOCKED` with a lockedAt
  heartbeat and bounded exponential backoff.
- **One storage root** (filesystem today, `StorageProvider` interface ready for
  S3) shared by web (serves PNGs) and worker (writes PNGs).
- **n8n is orchestration-only.** It never touches the database; it calls one
  authenticated HTTP endpoint. All decisions live in app code where they're
  testable.

## Monorepo layering (dependencies point down only)

```
apps/web, apps/worker
        |
packages/services        (use-cases: plan pins, generate article, import CSV…)
        |
packages/queue  packages/content-engine  packages/creative-engine  packages/analytics
        |                   |                        |
packages/database  packages/ai                packages/finance
        |                   |
packages/shared ────────────┘
        |
packages/config           (the project itself: categories, boards, rules, copy)
```

`packages/config` is what makes this a **factory**: a second site is a new
config package + database rows, not a fork of the engines.

## Key design decisions

| Decision | Why |
|---|---|
| PostgreSQL queue, no Redis | One datastore to back up and secure; SKIP LOCKED is enough for one worker process; jobs are low-volume (hundreds/day, not thousands/sec) |
| Money as integer cents | No float drift anywhere; formatting only at the edges (`formatUsdCents`) |
| All financial math in `packages/finance` | LLMs explain, code computes. QA recomputes every `example.check` block; mismatches are critical failures |
| JSON `content.blocks` (zod-validated union) for articles | Versionable, diffable revisions; renders to both HTML pages and plain text for QA |
| Playwright screenshot for creatives | Design in real HTML/CSS/SVG (fast iteration, brand fonts) → exact 1000×1500 PNG |
| Deterministic text fitting (per-char metrics) | Headlines must never overflow; fitting is computed before render, verified by browser geometry checks and PNG-header validation |
| Content hash (SHA-256 over canonical creative JSON) | Exact-duplicate pins impossible; Jaccard similarity over token sets raises warnings |
| force-dynamic public pages | Build needs no DB (Docker builds work); content changes don't require rebuilds. Caddy caches immutable `/_next/static`; media authorization/cache policy belongs to the app |
| Custom auth (scrypt + DB sessions) | Small attack surface, no external dependency; httpOnly SameSite cookies; login rate-limiting |
| Mock AI providers by default | The whole system (generation → QA → creatives → pins) runs and is demonstrable with zero credentials; swapping in Gemini is one env var |

## Request flows

**Publishing an article (human in the loop):**
topic (admin) → brief (inline, deterministic) → GENERATE_ARTICLE job → worker
generates draft + runs 19-check QA → status QA, report shown in admin → human
fixes/verifies source-required claims → READY → PUBLISHED (public site, sitemap,
RSS).

**A day of pins:**
n8n 06:00 ET → POST /api/internal/planner `plan-pins` → `planDailyPins` picks
up to 10 pins (rounded experimental preference 3/10, ≤3/article/day, ≤2/family/
day, ≤3/hook/day, spread across 8:00–21:00 ET slots) from approved rendered creatives → pins sit SCHEDULED → human opens /admin/pins, uses the
publish kit per pin → marks published → next CSV import attaches real
impressions/saves.

**Analytics import:**
Pinterest/GA4 CSV → admin preview (columns auto-mapped, rows shown, nothing
written) → commit → rows matched by unique external id or unique title when no id is supplied; upserts
into daily tables; demo rows are flagged `isDemo`.

## Failure modes

- Worker crash mid-job: `lockedAt` heartbeat goes stale; `requeueStale()` (runs
  every loop) reclaims jobs after 15 min; `maxAttempts` (default 3) with backoff
  parks failures as FAILED (visible in /admin/queue).
- AI provider absent/erroring: provider throws `ProviderNotConfiguredError` /
  `ProviderResponseError`; job fails cleanly with the message in admin; mock
  path keeps dev/demo fully functional.
- Render produces oversized/broken output: dimension assert fails the job;
  fitting regression tests + `pnpm render:samples` catch template bugs early.
