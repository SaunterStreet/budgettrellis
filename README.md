# BudgetTrellis

[![CI](https://github.com/SaunterStreet/budgettrellis/actions/workflows/ci.yml/badge.svg)](https://github.com/SaunterStreet/budgettrellis/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue)
![Next.js](https://img.shields.io/badge/Next.js-15-black)

**Live:** [budgettrellis.com](https://budgettrellis.com)

A personal-finance site with interactive calculators and printable templates, plus the
content platform behind it: articles go through an automated QA gate, a creative engine
renders Pinterest pins, a PostgreSQL job queue runs the work, and a human approves
everything before it is published.

![Public site](docs/images/site-home.png)

| Admin: article QA gate | Creative Studio on mobile |
|---|---|
| ![QA gate](docs/images/admin-qa.png) | ![Studio](docs/images/studio-mobile.png) |

**In numbers:** pnpm monorepo, ~100k lines of TypeScript, 2 apps + 10 packages, 314 test files
(~2,900 tests), Docker deployment behind Caddy + Cloudflare.

It is the first instance of a reusable **Publisher Factory**: project-specific
content lives in `packages/config`; the content engine, creative engine, queue,
and analytics packages are project-agnostic.

## What's inside

| Path | What it is |
|---|---|
| `apps/web` | Next.js 15 App Router site + admin dashboard |
| `apps/worker` | Job-queue worker (article generation, creative rendering via Playwright) |
| `packages/config` | The project: categories, boards, planner rules, copy |
| `packages/database` | Prisma schema + migrations + seed |
| `packages/content-engine` | Briefs, article generation, automated QA gate |
| `packages/creative-engine` | 15 creative families × 30 layouts, text fitting, 1000×1500 PNG rendering |
| `packages/finance` | Deterministic calculators (the only source of financial math) |
| `packages/analytics` | Pinterest/GA4 CSV import, metrics |
| `packages/queue` | PostgreSQL-backed job queue (`FOR UPDATE SKIP LOCKED`) |
| `packages/services` | Pipeline use-cases shared by web + worker |
| `packages/ai` | AI provider abstraction (Gemini + mock; boots without credentials) |
| `infrastructure/` | Dockerfiles, Caddyfile, n8n workflows |
| `scripts/` | dev DB, backup/restore/deploy, E2E tests, template sampler |

## Quick start (local dev)

Requirements: Node 22+, pnpm 10, PostgreSQL client binaries (Homebrew
`postgresql@17` works — the dev DB is a project-local cluster, no service
needed). Install Chromium with `pnpm --filter @budgettrellis/worker exec playwright install chromium`.

```bash
pnpm install
cp .env.example .env  # set STORAGE_DIR to the absolute repository storage path
pnpm db:up          # project-local postgres on :54329
pnpm db:migrate     # apply migrations
pnpm db:seed        # seeds via the REAL pipeline (articles QA-gated, creatives, pins, demo analytics)
pnpm dev            # web on http://localhost:3000
pnpm --filter @budgettrellis/worker start   # worker (queue + renderer) in another terminal
```

Admin: http://localhost:3000/admin — `admin@budgettrellis.com` / the
`ADMIN_PASSWORD` from `.env` (default `change-me-please`; the seed logs a
warning when it's the default).

## Verification

```bash
pnpm lint           # ESLint (flat config) across the monorepo
pnpm typecheck      # tsc --noEmit, root + every workspace
pnpm test           # vitest: ~2,900 tests across all packages
pnpm --filter @budgettrellis/web build   # production build (needs NO database)
pnpm test:e2e:admin   # Playwright: login, 13 admin pages, topic create, studio preview, logout (web must be running + seeded)
DATABASE_URL=<disposable-local-URL-ending-in-_audit> pnpm test:e2e:worker  # real worker process: GENERATE_CREATIVE -> RENDER_CREATIVE -> 1000x1500 PNG on disk; GENERATE_ARTICLE -> QA report
pnpm render:samples   # render all 30 templates to storage/template-samples/, assert exactly 1000x1500
```

CI runs lint, formatting, type checks and the full test suite on every push.

## Non-negotiables baked into the code

- **Money math is code, not LLM.** Calculator numbers come from
  `packages/finance`; QA recomputes `example.check` blocks and fails the article
  if the declared math does not match. Numbers in prose still require human review.
- **No fabricated statistics.** Claims are typed (CALCULATED_FACT /
  SOURCE_REQUIRED_FACT / EDITORIAL_ADVICE / EXAMPLE); SOURCE_REQUIRED claims
  must be verified in admin before an article can be approved.
- **No Pinterest spam.** Content-hash duplicate pins are rejected at planning
  time; near-duplicates raise similarity warnings; publishing is manual-first
  (per-pin publish kit: download image, copy title/description/URL, board
  recommendation). No proxies, fingerprinting, or automation to evade controls.
- **Human approval gates** before articles publish and before any pin is
  considered published.
- **Graceful degradation.** No AI keys? The system runs on deterministic mock
  providers and says "provider not configured" in admin. Nothing crashes.

## Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Content pipeline](docs/CONTENT_PIPELINE.md)
- [Creative engine](docs/CREATIVE_ENGINE.md)
- [Analytics](docs/ANALYTICS.md)
- [Backups & restore](docs/BACKUPS.md)
- [Security](docs/SECURITY.md)
- [Business loop](docs/BUSINESS_LOOP.md)
- [Incident: Pinterest analytics, 2026-10-01](docs/PINTEREST_ANALYTICS_INCIDENT_2026-10-01.md)

## License

© 2026 Almaz Davletshin. Source available for review; all rights reserved.
