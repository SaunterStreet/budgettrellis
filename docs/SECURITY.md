# Security

Audit findings and limitations: CODEX_AUDIT.md.

Admin sessions are random tokens stored in PostgreSQL, expire after seven days,
and are revoked on logout. Cookies are httpOnly, SameSite=Lax and Secure in
production. Passwords use scrypt; malformed hashes are rejected. Failed login
increments are atomic and eight failures trigger a 15-minute lockout. Successful
logins are audited; the original claim that every failed attempt was logged was
incorrect. Session-token hashing at rest and 2FA are not implemented.

Middleware is a cheap cookie-presence gate. Server actions independently call
`requireAdmin`, which verifies the live session and ADMIN role. Next.js server
actions enforce POST/origin protections. The public contact form is intentionally
unauthenticated, schema-limited and stored in the audit log; it does not send mail.
It has no IP rate limiter. Internal planner routes independently verify a
constant-time bearer comparison in addition to the middleware gate.

Public content renders structured React blocks. JSON-LD escapes `<` to prevent
script-element breakouts. Media routes validate keys and require admin access or
an approved creative attached to a published article. Private media responses are
not overridden by public Caddy caching. Ad markup is trusted operator-controlled
configuration; no ad network was added.

Production seed requires admin-only mode and a unique password of at least 16
characters. Demo seeding is prohibited under NODE_ENV=production. Backups do not
copy secret environment values. Local storage must be absolute; recovery scripts
validate dedicated targets and reject unsafe archive members.

Only Caddy publishes ports in Compose. n8n is protected by Caddy basic auth plus
its own owner/user management; obsolete n8n basic-auth variables were removed.
The actual proxy/TLS/container setup is untested. No DNS/Cloudflare changes were
made. Do not mistake private Docker port bindings for a complete security review
of an unexecuted stack.

Residuals: no 2FA, contact/IP rate limiting, CI security gate or session hashing at
rest; one high Prisma-config tooling advisory and two moderate Vitest tooling
advisories remain. Do not load untrusted Prisma configuration or expose Vitest
browser servers. Human source and financial-prose review remains mandatory.
