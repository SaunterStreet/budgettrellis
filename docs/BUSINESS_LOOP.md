# Business Loop — Operator Guide

How a creative becomes tracked traffic and revenue. Practical, in the order
things actually happen.

## 1. Creative → tracked Pin

1. Creative Studio generates a review batch (AI candidates → deterministic
   filters → ~6 visually diverse finalists — composition archetypes are
   capped at 2 per batch).
2. You Approve/Reject/Rework. Every creative carries a short **public id**
   (`utm_content`) and composition metadata (archetype, layout features).
3. When a Pin is created, its **destination URL is built once and persisted**:
   `https://budgettrellis.com/article/<slug>?utm_source=pinterest&utm_medium=organic&utm_campaign=pinterest-organic&utm_content=<public-id>`
   A republished/retried Pin keeps the exact same identity.

## 2. Pinterest metrics

- **Default: CSV import** — Admin → Analytics → import (fuzzy column match,
  preview, idempotent upserts by pin+date).
- **Optional: official API** — set a Pinterest access token (AiProviderConfig
  `pinterest` or `PINTEREST_ACCESS_TOKEN`), then "Sync last 30d via API"
  pulls official pin analytics. No scraping, no private APIs. Until
  credentials exist the button honestly reports "not configured — CSV mode".

## 3. Site visits (first-party attribution)

A visitor landing with `utm_source=pinterest` gets an anonymous random cookie
(`bt_anon`, 180 days). Landing, article views, scroll-75% and engaged-time
buckets are recorded as anonymous AttributionEvents — no PII, no
fingerprinting, no cross-site tracking; obvious bots are skipped; events
prune after 180 days. GA4 stays as the parallel comparison source.

## 4. Revenue import

Admin → Revenue: manual single-day entry or CSV import
(`date,provider,site,revenue[,impressions,clicks,pageviews,sessions,currency]`).
Upserts by (provider, site, date) — re-importing never double-counts.

## 5. Actual vs estimated revenue — read this before quoting numbers

- **Actual**: provider-reported totals (RevenueDaily). Never split per pin.
- **Estimated**: `daily revenue × (creative attributed views ÷ site pageviews
  that day)`. Always prefixed "≈" and labeled estimated. The dashboard shows
  the methodology under the table. Do not present estimates as provider fact.

## 6. Coinzilla / Adsterra / AdSense activation

Admin → Settings → Monetization providers. Each provider has a status
(DISABLED → CONFIGURED → PENDING_APPROVAL → ACTIVE / PAUSED / REJECTED) and
typed id fields (Coinzilla zone ids, Adsterra banner keys, AdSense client +
slot ids). **Ads render only when a provider is ACTIVE with valid ids**, one
display provider at a time, conservative placements (after-intro / mid /
bottom / desktop sidebar). Nothing is registered or approved yet — applying
to Coinzilla (finance-focused) is the recommended first move; Adsterra stays
the content-safe fallback; AdSense remains available.

## 7. Pinterest Tag & GA4

Admin → Settings → Analytics integrations: GA4 measurement id (G-…) and
Pinterest Tag (numeric id, PageVisit only — no ecommerce events). Scripts
load only when configured and cannot break article rendering.

## 8. Daily / weekly review

- **Daily (2 min)**: Admin → Analytics — impressions/saves/outbound by
  creative, article, board, template, **composition**, hook, CODE/RUNWAY
  (7/30/90d filters). Rows under 100 impressions read INSUFFICIENT_DATA.
- **Weekly**: Learning summaries (90d) — plain save-rate/outbound-CTR tables
  with sample gates; nothing is called a winner under 500 impressions. Use
  these to steer the next batch (rejections still teach the generator).
- **Revenue page**: actual totals + estimated attribution, import history.

## 8. Official Pinterest API publishing (2026-09-21)

- **OAuth**: Settings → Pinterest → Connect. Requires `PINTEREST_APP_ID`,
  `PINTEREST_APP_SECRET`, `PINTEREST_OAUTH_REDIRECT_URI` (developer.pinterest.com
  app; scopes pins:read pins:write boards:read user_accounts:read). Tokens are
  AES-256-GCM encrypted in AiProviderConfig; refresh rotates automatically;
  account identity is shown. A stale `PINTEREST_ACCESS_TOKEN` env value can be
  replaced by connecting OAuth (env stays as fallback until then).
- **Publication idempotency**: the Pin row IS the operation identity.
  READY → SUBMITTING (row lock) → PUBLISHED (external id persisted). Network
  errors/timeouts → UNCERTAIN → Reconcile matches the account's recent pins by
  the deterministic destination URL: found → published; not found → back to
  READY (safe resubmit). No code path ever blind re-POSTs.
- **Boards**: Publishing Station → "Sync board ids" matches local boards to the
  connected account by name. BudgetTrellis never creates Pinterest boards —
  create them on Pinterest first (taxonomy: Saving Money, Budgeting Tips,
  Emergency Fund Tips, Frugal Living, Paycheck Budgeting, Savings Challenges,
  Sinking Funds; "Money Saving Ideas" disabled as a near-duplicate).
- **Analytics**: unchanged two sources (official v5 + CSV), now with live
  credentials once OAuth is connected.
- Scheduling uses IANA zone semantics (America/New_York) — DST-correct.

## 9. Ads & CSP (2026-09-21)

- Providers: Coinzilla / Adsterra / AdSense / **Monetag** (typed; one ACTIVE).
- Monetag: one site-level smart tag (fpyf8.com), formats Vignette and In-Page
  Push only — OnClick and classic Push are intentionally not implemented. No
  in-content ad boxes: zero layout shift on articles. Activate in Settings →
  Monetization providers (zone id from the Monetag dashboard).
- CSP is built from the enabled configuration and rendered as a meta policy on
  public pages: a disabled config yields a strict first-party policy; the
  ACTIVE provider contributes exactly its required origins (script/connect/
  img/frame). No wildcards.
- Ads/analytics scripts load only in the public layout — never admin/login.

## 10. Attribution cookie fix (2026-09-21)

`bt_anon` is now set by middleware for public pages (httpOnly, Secure,
SameSite=Lax, 180 days) and injected into the same request, so the FIRST
Pinterest-tagged landing records LANDING + ARTICLE_VIEW immediately.
Verified end-to-end on production.
