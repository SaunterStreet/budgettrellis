# Deployment

## V4 productionization — 2026-09-21

V4 code is deployed with grammar, Director and Critic **disabled**. Eight operator-certified Golden recipes are admitted; four redesigned recipes remain pending. Code image revision `2a53c8d`; final handoff changes documentation only. Tests **520/50 PASS**, lint/typecheck/build PASS, real DB/Chromium integration and production read-only shadow PASS. Only web/worker recreated. Nine production business-table fingerprints and current Batch 3 are unchanged; live AI/Runway/Pinterest actions **0**.

See V4_PRODUCTIONIZATION_REPORT.md for migration, platform-render limitations, data/health evidence, cost projections and the separate live-proof authorization boundary. Older empty-production and deployment-pending statements below describe historical milestones.


## Current public-site handoff — 2026-09-19

**PUBLIC_SITE_POLISHED.** Apex HTTPS and www now work publicly; www permanently
redirects to apex with path/query intact, and HTTP upgrades to HTTPS. Responsive
polish, brand icons, social metadata and the branded root 404 are deployed.
Focused final mobile/search/icon/canonical/console checks passed. All five core
services and the Tunnel remain healthy, Remnawave/Xray is unchanged, ingress is
loopback-only, and production content/analytics remain empty. No further
Cloudflare action is required for www.

See PUBLIC_POLISH.md for exact evidence, prior screenshot
viewports, verification limits and the final handoff. The deployment/token/www
setup limitations in the older records below are historical and superseded.
Final source identity is recorded in `/opt/budgettrellis/.deployment-revision`.

## Real AMD64 production deployment — 2026-09-18

**READY_FOR_PUBLIC_TRAFFIC_AFTER_EXTERNAL_CONFIGURATION.** The core server stack
in `/opt/budgettrellis` is verified on Linux AMD64. The interrupted build had
completed; it was inspected before resuming. Three production images build,
five long-lived containers pass healthchecks, and all five migrations apply to a
clean database. Production seeding created only the admin and structural data.

The real worker generated six creative candidates and rendered a 1000×1500 PNG;
worker storage, web and loopback Caddy delivered identical SHA-256 bytes. All 30
templates rendered inside AMD64 Chromium. Twenty admin checks and 30 public
viewport checks passed through an SSH-forwarded server ingress. Homepage social
metadata and article og:url were repaired and canonical/robots/JSON-LD checks
strengthened. Lint, typecheck, 109 tests and deployment-script checks pass.

Normal restart and down/up (without `-v`) preserved DB/media and n8n workflow IDs.
Actual Docker backup/restore recovered deliberately corrupted disposable records
and PNG bytes. Build, SQL migration and unhealthy-worker failure injections all
prevented deployment success. Normal deployment restored healthy operation.
Four n8n workflows imported and its Caddy authentication gate rejects anonymous
access; workflows remain inactive pending owner setup/review.

Only 127.0.0.1:18080 is published. PostgreSQL, worker, web and n8n have no public
host ports. Caddy blocks public `/api/internal/*`; automation uses the internal
network. Remnawave's container start time/restart count and Xray listener ownership
were unchanged, and public 443 remained reachable. This proves process/listener
continuity, not an authenticated VPN end-to-end test. Firewall and existing Docker
resources were untouched. No public DNS/Cloudflare changes were made.

The remaining boundary is the operator's **remotely managed Cloudflare Tunnel
token and published application routes**. The pinned connector is prepared but
not started without its token. Public edge TLS and authenticated tunnel routing
must be checked after account configuration. See PRODUCTION_HOST.md
for exact token installation, routes, permissions, source transfer and recovery.
Paid AI remains unconfigured (explicit mock provider); human review/manual
publishing, tooling advisories and separate secrets/n8n-volume backups still apply.
The earlier ARM64/target-host limitations below are historical and superseded
by this server verification. The final successful Git SHA is recorded on the
server in `.deployment-revision`; all source/config changes originate in local Git.

Final cleanup removed both fixture articles, six creative records, their PNG,
test topic/jobs/login event, failed-migration overrides and rehearsal archives.
The helper was corrected to delete creative/cost dependents before their article
(the optional relation otherwise sets articleId to null). Lint/typecheck passed
after that fix. Content, media, jobs, costs, sessions and all analytics tables
are empty; one admin, one project, one author, eight categories and the shipped
structural configuration remain. All four n8n workflows and all five production
volumes were preserved. A clean DB/media backup was created at
`/opt/budgettrellis/backups/20260918T051232Z.tar.gz`. No recovery test was repeated
during final cleanup. Cloudflare remains entirely unconfigured.

## Historical local audit and general guidance


**READY_WITH_KNOWN_RISKS** for a controlled first deployment. The complete
production stack and recovery scripts passed a Linux ARM64 Docker rehearsal.
Public DNS/ACME/Cloudflare and AMD64 remain target-host checks. See
CODEX_AUDIT.md for exact evidence and limits.

The following is the general installation procedure. On the existing shared
host, use PRODUCTION_HOST.md; do not repeat initialization.
`.env.example` now defaults to the shared-host loopback override. Never remove
that override on the Remnawave host. The standalone Caddy configuration and
origin ACME/Full (strict) instructions apply only to a separate dedicated host.

On a disposable Linux host with Docker Compose, Python 3, shasum and git:

1. Clone a clean checkout and copy `.env.example` to `.env`.
2. Set `POSTGRES_PASSWORD` to a random URL-safe value (for example hex). Compose
   interpolates it into a PostgreSQL URL; do not use unescaped URI delimiters.
3. Set a random `INTERNAL_API_TOKEN`, `N8N_ENCRYPTION_KEY`, `N8N_USER`, and
   `N8N_PASSWORD_HASH`. Generate the latter with `docker run --rm caddy:2-alpine
   caddy hash-password`; single-quote the hash in `.env` to preserve `$` signs.
4. Set `SITE_URL=https://budgettrellis.com` and `SITE_HOST=budgettrellis.com`.
   `SITE_HOST` must contain only the hostname. Compose uses `/data/storage`.
5. The `.env.example` image `n8nio/n8n:2.39.7` was tested on Linux ARM64.
   Choose `AI_TEXT_PROVIDER=mock` for the rehearsal; leave paid keys empty.
6. Run `docker compose config --quiet`, `docker compose build`, then
   `docker compose up -d --wait --wait-timeout 180`. Inspect `docker compose ps`
   and service logs.
7. Verify the migration service completed and both web and worker healthchecks
   pass. Verify one creative renders and its image is downloadable.

Create the production admin/structure, with no demo content:

```bash
# Export ADMIN_EMAIL and a unique ADMIN_PASSWORD (at least 16 characters).
docker compose run --rm -e ADMIN_EMAIL -e ADMIN_PASSWORD \
  migrate pnpm exec tsx src/seed.ts --admin-only
```

Complete n8n owner setup behind the Caddy basic-auth gate, then import workflows
explicitly (never on every boot):

```bash
docker compose exec n8n n8n import:workflow --separate --input=/import
```

Inspect and execute each workflow before activation. Planner/recurring QA call
real endpoints. Reminder/digest notification sinks are no-ops and send nothing.
The worker-health workflow now calls `http://worker:3100/health`. Core business
logic stays in typed application services.

Verify apex HTTPS, www→apex redirect and the n8n host. DNS/Cloudflare were not
changed or tested during the audit. If Cloudflare proxies the origin, configure
Full (strict) TLS and confirm origin certificates and trusted proxy behavior.
Do not infer working TLS from a successful internal health check.

Routine deployment: `scripts/deploy.sh` performs fast-forward pull, build,
Postgres readiness, one-off migrations, rollout with all service healthchecks,
and an internal web health check.
`SKIP_PULL=1` deploys the current checkout. It does not roll back migrations or
application images automatically. Keep a known-good revision/image and backup;
review migration compatibility before rolling application code back. Failure
leaves the stack available for inspection and never runs `down -v`.

Before public exposure, test [backup/restore](BACKUPS.md) against the Docker
volumes and verify browser/admin/worker flows on the Linux stack. Ports 3000,
3100 and Postgres are not published to the host. Only Caddy exposes 80/443.

For a local rehearsal, use a new Compose project and a temporary override that
replaces (not appends to) Caddy's ports with `127.0.0.1:18080:80` and
`127.0.0.1:18443:443`. Set localhost hostnames and use a temporary Caddyfile copy
with `local_certs`; do not edit public DNS. Pass the same COMPOSE_PROJECT_NAME,
COMPOSE_FILE and temporary env values to backup/restore/deploy scripts. Never use
`down -v` to test persistence. The guarded worker check is:

```bash
docker compose exec -e REHEARSAL_DISPOSABLE=1 worker \
  node --import tsx scripts/audit-docker.ts --create
# After restart or restore, repeat without --create to verify persisted bytes.
```

This requires mock seed fixtures in an explicitly disposable database; do not
run it against production. Browser smoke scripts support E2E_BASE_URL and the
explicit E2E_LOCAL_TLS=1 option for a local CA. Supply NODE_EXTRA_CA_CERTS for
Node's HTTPS requests rather than disabling TLS verification globally.

Worker and web use UID/GID 1000 for shared storage. The tested Playwright image's
named pwuser has UID 1001, so do not substitute that user without migrating volume
ownership. Existing volumes created with another owner need deliberate ownership
repair after backup; do not make them world-writable.
