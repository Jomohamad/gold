# Security Audit & Hardening Report — egoldlive.com

**Date:** 2026-11-03
**Scope:** full application (admin panel, admin/member/public APIs, sessions, RBAC, encryption, database access, uploads, environment, headers, crawler policy, rate limiting, audit logging)
**Status:** hardening implemented and verified locally. **Nothing was committed, pushed, or deployed.**

---

## 1. Executive summary

The application already had a sound foundation: parameterized SQL everywhere, scrypt password hashes, signed HS256 JWTs, AES-256-GCM for MFA secrets, CSP/security headers, and permission guards on most admin routes. The audit found and fixed the remaining gaps — most importantly **server-side enforcement of admin page access** (previously only a client-side hint), **permission-scoped settings reads**, **moderation endpoints that accepted any authenticated admin**, and **a session-revocation path that failed open on database errors**.

No SQL injection, no exposed Server Actions (none exist), and no unauthenticated admin API was found.

### Verification results (actual)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | **PASS** — 0 errors |
| `npm test` | **PASS** — 24 passed, 0 failed |
| `npx tsx scripts/e2e-security-scenarios.ts` (15 scenarios) | **PASS** — 84 passed, 0 failed |
| `npx tsx scripts/e2e-locked-admin-roles.ts` | **PASS** — 141 passed, 0 failed |
| `npx tsx scripts/e2e-security-layers.ts` | **PASS** — 89 passed, 0 failed |
| Real HTTP smoke test (`next start`, 33 checks) | **PASS** — 33 passed, 0 failed |
| `npm run lint` | **PASS** — 0 errors, 9 pre-existing warnings (`public/sw.js`, `scripts/_probe.ts`) |
| `npm run build` (throwaway DB) | **PASS** |

**Total: 371 automated assertions, 0 failures.**

---

## 2. Vulnerabilities found and fixed

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | **High** | Admin pages were only gated in client JavaScript (localStorage). A direct URL/RSC request rendered the admin shell before any check. | Added a server-side `proxy.ts` guard that verifies the `admin_token` httpOnly cookie, re-resolves the live role/permissions, and returns a real **403** (or a fail-closed 503) before rendering. Added `/api/admin/access` and the `AdminManageLink` server verdict. |
| 2 | **High** | `GET /api/admin/settings` returned **every** setting to any authenticated admin, including unrelated site config and owner-only policy keys. | The response is now filtered by the caller's permission; owner-only and sensitive keys are removed. Writes validate each key against permission and owner-only policy. |
| 3 | **High** | Comment moderation accepted **any** authenticated admin, regardless of the `community` permission. | Requires the `community` permission (owner always passes); non-permitted admins fall through to the own-comment check and then **403**. |
| 4 | Medium | The price-refresh endpoint accepted **any** admin. | Non-cron callers must hold the `prices` permission; cron still requires the cron secret. |
| 5 | Medium | Market/comparison pages and ordinary content pages shared the `pages` grant, so a page editor could also change the market hub (and vice versa). | Added a distinct `market` permission and explicit setting-key mapping. Existing moderator grants were **not** rewritten. |
| 6 | Medium | Session-nonce lookup swallowed database errors and returned `""`, which could treat an unreadable nonce as “no nonce”. | `getAdminSessionNonce()` now propagates the error; `authenticatePayload()` fails closed with **500** instead of accepting the token. |
| 7 | Medium | Production could boot with a missing/placeholder owner email, missing DB URL, or malformed MFA key. | `env.ts` validates `ADMIN_EMAIL` (present, not the example, valid shape), `TURSO_DATABASE_URL`, and a 64-hex `ADMIN_MFA_SECRET_KEY`; fatal in production, warning-only in development. |
| 8 | Medium | Public currency and international-market endpoints performed outbound fetches without per-IP limits. | Added durable per-IP rate limits and a short fresh cache; public visitors are unaffected. |
| 9 | Medium | Push subscription endpoint allowed weak input and endpoint takeover. | Stricter validation and conflict handling so one browser endpoint cannot be rebound to another account. |
| 10 | Medium | Deleting a like on a private post revealed its existence. | `DELETE` verifies `postIsPublic` and returns **404** for private/missing posts. |
| 11 | Low | CSP allowed browser `connect-src` to libSQL/Turso origins although the DB is server-only. | Removed the database origins from `connect-src`. |
| 12 | Low | `robots.txt` did not disallow private surfaces. | Disallows `/admin`, `/account`, `/login`, `/register`, `/api` (defence in depth only; authorization is server-side). |
| 13 | Low | Permission violations were not audited. | Added `recordAccessDenied()` (actor/role/permission/path/IP/UA only, no secrets) with a 60-second per-process dedupe to prevent write amplification. Wired into `requirePermission`, `requireOwner`, and role guards. |
| 14 | Low | Admin logout could not clear the httpOnly cookie from JavaScript. | Added `POST /api/admin/logout` and `clearAdminSession()`; logout still always succeeds. |

---

## 3. Authorization model

### Roles

| Role | Capabilities |
|---|---|
| **owner** | Every permission, every page, owner-only settings and screens. Identified **only** by `ADMIN_EMAIL` server-side. MFA is optional (opt-in from Security settings; never forced at registration or first login). |
| **moderator** | Exactly the keys stored in `moderators.permissions_json`. No owner inheritance. Suspended/disabled/expired accounts lose access on the next request. |
| **user** | Own account, own portfolio, own saved items, own comments/likes; public content. |
| **guest** | Public content only. |

The role is **never** taken from a request body, query string, header, or localStorage. A token’s `role` claim is re-resolved from server configuration / the moderators table on every request. A forged `role: "owner"` claim on a moderator token resolves as **moderator**.

### Admin pages → required permission

| Page | Permission |
|---|---|
| `/admin` | `dashboard` |
| `/admin/announcements`, `/admin/notifications` | `announcements` |
| `/admin/news` | `news` |
| `/admin/sections` | `sections` |
| `/admin/blocks` | `blocks` |
| `/admin/pages` (+ detail routes) | `pages` |
| `/admin/market` | `market` |
| `/admin/faq` | `faq` |
| `/admin/calculators` | `calculators` |
| `/admin/stores` (+ detail routes) | `stores` |
| `/admin/prices`, `/admin/manufacturers` | `prices` |
| `/admin/zakat` | `settings` |
| `/admin/community` | `community` |
| `/admin/suggestions` | `suggestions` |
| `/admin/translations` | `translations` |
| `/admin/settings` | `settings` |
| `/admin/analytics` | `analytics` |
| `/admin/security/access-log` | `securityLog` |
| `/admin/users` | `users` |
| `/admin/security/accounts`, `/admin/security/password-requests` | **owner only** |
| `/admin/security/change-password`, `/admin/mfa` | any authenticated admin (own account) |

### Protected API inventory

- **Owner-only:** `GET/POST/PUT/DELETE /api/admin/moderators`, `/api/admin/password-requests`.
- **Permission-scoped:** `/api/admin/{analytics/overview, announcements, news, sections, blocks, page-content, faq, manufacturers, prices, stores, community, comments, suggestions, translations, settings, security-log, users, zakat, notifications}`.
- **Authenticated own-account:** `/api/admin/{access, change-password, mfa, mfa/enroll, mfa/confirm, mfa/disable, login, login/mfa, logout}`.
- **Member-only:** `/api/account/{dashboard, delete, export, preferences, profile, saved-items, saved-items/merge}`, `/api/portfolio`, `/api/portfolio/[id]`, `/api/user/notifications`, `/api/community/{[id]/comments, [id]/like, [id]/report}`, `/api/auth/{me, mfa, logout}`.
- **Public / guest:** prices, charts, currency, gold, news, FAQ, search, manufacturers, market data, page content, public community reads, `/api/health`-style reads, `/api/cron/*` (secret-gated).

### Response semantics

- **401** — no session / invalid / expired / revoked token.
- **403** — authenticated but not permitted (or suspended/disabled account).
- **404** — private or nonexistent resource where existence should not leak (hidden posts, another member’s holding, unknown page slug).
- Admin pages: 200 sign-in shell without a cookie (never admin content), real **403** for a verified admin lacking the permission, **503** fail-closed when verification itself cannot complete.

---

## 4. Session security

- Admin JWT: HS256, 24 h expiry, signed/verified with a pinned algorithm; `admin_token` cookie is **httpOnly, Secure (production), SameSite=Strict, Path=/**, matching `maxAge`.
- Member JWT: `user_token`, **httpOnly, Secure (production), SameSite=Lax, Path=/**, `aud: "user"`; an admin token never validates as a member session and vice versa.
- Login, MFA challenge, Turnstile, and durable per-IP/per-account rate limiting preserved.
- **Session fixation:** a new token is minted after authentication; the pre-login challenge is short-lived and single-purpose.
- **Revocation:** rotating `security_token_nonce` (owner) or a moderator nonce immediately invalidates existing tokens; suspensions/disabled/expired moderator accounts are rejected on the next request. Password changes bump `users.session_version`, revoking other member sessions.
- MFA secrets are encrypted; recovery codes are single-use SHA-256 hashes; MFA is
  opt-in for every role — no account (not even the owner) is ever forced to
  enroll, and any enrolled account can disable it with a live code.

---

## 5. Encryption

### In transit

- TLS termination and HTTPS redirect are provided by Vercel/Cloudflare (platform-level).
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`.
- CSP includes `upgrade-insecure-requests`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`.
- `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, restrictive `Permissions-Policy`, COOP `same-origin`, DNS prefetch off.
- No browser connection to the database origins.

### At rest

- **Algorithm:** AES-256-GCM.
- **Nonce:** 12 random bytes per encryption (`randomBytes(12)`), never reused.
- **Auth tag:** 16 bytes, stored and verified on decryption.
- **Payload:** `iv:tag:ciphertext`, hex-encoded.
- **Key:** 32 bytes from `ADMIN_MFA_SECRET_KEY` (exactly 64 hex chars in production). Development may derive a fallback from `JWT_SECRET`; production refuses to boot without a valid key.
- **Data encrypted:** TOTP/MFA secrets in `mfa_secrets`.
- **Decryption failures:** return `null`, never throw or log plaintext/key material; tampering is detected by the auth tag.
- **Passwords:** salted scrypt hashes (shared by admins and members).
- **Recovery codes:** single-use SHA-256 hashes.
- **Key management:** env-only; startup validation; rotation/recovery documented in `.env.example` (decrypt → deploy new key → re-encrypt → retire old key; never silently rotate).

---

## 6. Database security

- Every query is parameterized (`?` placeholders); no string interpolation of user input was found.
- Mutations scope by `user_id`/owner in the `WHERE` clause (portfolio, saved items, comments), so IDOR attempts affect 0 rows and return 404.
- Settings reads/writes use allowlists and a sensitive-key denylist; auth material (`*_hash`, nonces, secrets, tokens) is never readable or writable through the API.
- Public user projections omit `password_hash`, `session_version`, and `is_active`.
- Public APIs never expose internal cache keys or private posts.
- Least-privilege DB credentials are a deployment concern (see remaining risks).

---

## 7. Infrastructure / edge protections

- **CSP** tightened to the exact third-party origins in use (AdSense, Google Fonts/jsDelivr, Turnstile); no `unsafe-eval` in `script-src`.
- **Rate limiting:** durable DB-backed limiter for login, registration, MFA, password changes, portfolio writes, admin writes, public currency/market fetches, and other abuse-prone endpoints.
- **Cron:** `/api/cron/*` requires `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret`; production returns **503** if the secret is missing, **401** for a wrong secret. `vercel.json` schedules the daily report.
- **Crawler policy:** `robots.txt` disallows `/admin`, `/account`, `/login`, `/register`, `/api`; admin pages are `noindex, nofollow`; private/API responses are `no-store, noindex`.
- **Uploads:** avatar accepts only small raster data URLs (PNG/JPEG/WebP); SVG is rejected to prevent script execution. URLs are sanitized through the outbound interstitial.
- **Public visitors are never blocked** by the admin/private protections.

---

## 8. Security logging

`security_audit_log` records:

- Admin login success/failure, MFA enrollment/confirm/disable, MFA challenges.
- Permission violations (`access_denied`) with actor, role, permission, target path, IP, and user agent.
- Suspicious admin activity and sensitive account changes (password change, suspension, deletion).

**Never logged:** passwords, password hashes, JWTs, cookies, API keys, decrypted secrets, request bodies. Logging failures never change the user-facing response (a failed audit write cannot turn a login success into an error).

Denial entries are deduplicated in-process for 60 seconds per actor/permission/path, so retries cannot amplify writes.

---

## 9. Required environment variables

| Variable | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | recommended | Canonical origin, e.g. `https://egoldlive.com`. |
| `JWT_SECRET` | **yes** | Long random value; signs both admin and member tokens. Fatal if missing/weak/example in production. |
| `TURSO_DATABASE_URL` | **yes** | `libsql://…` in production; `file:./local.db` for local dev only. |
| `TURSO_AUTH_TOKEN` | for remote DB | Leave empty only for a local `file:` DB. |
| `ADMIN_EMAIL` | **yes** | The only address that resolves to `owner`. |
| `ADMIN_PASSWORD` | **yes** | Initial owner password (min 12 chars); stored hash takes over after the owner changes it. |
| `ADMIN_MFA_SECRET_KEY` | **yes** | Exactly 64 hex chars (32 bytes). `openssl rand -hex 32`. |
| `TURNSTILE_SECRET_KEY` | **yes** | Server-side Turnstile secret. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | **yes** | Public site key. |
| `CRON_SECRET` | **yes** | Vercel Cron bearer secret; also accepted via `x-cron-secret`. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | for push | Web Push public key. |
| `VAPID_PRIVATE_KEY` | for push | Web Push private key. |
| `VAPID_SUBJECT` | for push | `mailto:` contact. |
| `ADMIN_SECOND_EMAIL` / `ADMIN_SECOND_PASSWORD` | optional | Legacy second admin; strength checked at login. |

Generate secrets with `openssl rand -base64 48` (JWT) and `openssl rand -hex 32` (MFA key, cron).

---

## 10. Database migrations

- **No breaking migrations.**
- The only schema change in this work is additive and related to the earlier favourites feature: `user_saved_items.favorite INTEGER NOT NULL DEFAULT 1`, added with `ensureColumn` (idempotent; existing rows become favourites).
- `security_audit_log` already existed; no new table or column was required for the security work.
- All startup DDL uses `CREATE TABLE IF NOT EXISTS` / `ensureColumn`, so existing databases upgrade in place.

---

## 11. Test coverage (15 required scenarios)

`scripts/e2e-security-scenarios.ts` covers:

1. Unauthenticated admin page/API access (401 / no admin content).
2. Member vs admin session separation (a member token cannot call an admin API).
3. Public/guest functionality remains readable.
4. Moderator least privilege (only granted pages/settings; other pages 403).
5. Owner full access + owner-only controls.
6. Privilege escalation via client-supplied/forged role.
7. IDOR on user-owned resources (read/update/delete as another member).
8. HTTP method manipulation (only the exported verbs; 405 otherwise).
9. Expired, revoked, suspended, and deactivated sessions.
10. MFA opt-in (never forced), encrypted storage, hashed recovery codes, one-time use.
11. Private resource existence hiding (404 through the real route, body leaks nothing).
12. Sensitive data leakage (settings allowlists, public user projection).
13. Durable rate limiting.
14. Encryption at rest (fresh nonce, `iv:tag:ciphertext`, tamper detection, malformed input).
15. Transport/browser/crawler hardening (cookies, HSTS, CSP, no-store/noindex, robots).

Additional regression harnesses: `e2e-locked-admin-roles.ts` (141 checks) and `e2e-security-layers.ts` (89 checks). The real-HTTP harness (`_runtime-seed.ts` + `_runtime-http.ts`) drives `next start` to verify the proxy, API guards, cookies, IDOR, private posts, and robots over the wire (33 checks).

### Re-run

```bash
npm test
npx tsx scripts/e2e-security-scenarios.ts
npx tsx scripts/e2e-locked-admin-roles.ts
npx tsx scripts/e2e-security-layers.ts
npx tsc --noEmit
npm run lint
npm run build
```

The HTTP smoke test requires a throwaway DB and a local server; see the commands in section 12.

---

## 12. Changed files (security work)

**Core auth / RBAC**
- `src/lib/admin-auth.ts` — guards, fail-closed verification, denial audit logging.
- `src/lib/auth.ts` — fail-closed session nonce.
- `src/lib/admin-permissions.ts` — `market` permission, page/setting mapping, `resolveAdminPathAccess`.
- `src/lib/admin-cookie.ts`, `src/lib/admin-client-session.ts`, `src/app/api/admin/logout/route.ts` — httpOnly cookie mirror and logout.
- `src/proxy.ts` — server-side admin page guard.
- `src/app/api/admin/access/route.ts`, `src/components/admin/AdminManageLink.tsx` — server verdict for the panel.
- `src/app/api/admin/settings/route.ts` — permission-filtered reads/writes.
- `src/lib/env.ts`, `.env.example` — startup validation and key-management docs.

**API hardening**
- `src/app/api/community/comments/[commentId]/route.ts` — moderation requires `community`.
- `src/app/api/fetch-prices/route.ts` — requires `prices` for non-cron callers.
- `src/app/api/community/[id]/like/route.ts` — 404 for private posts.
- `src/app/api/push/subscribe/route.ts` — takeover prevention.
- `src/app/api/currency/route.ts`, `src/app/api/market/international/route.ts` — per-IP limits/cache.

**Headers / crawler**
- `next.config.ts` — CSP tightened, no-store/noindex for private surfaces.
- `src/app/robots.ts` — disallow private paths.

**Logging / schema / tests**
- `src/lib/audit.ts` — denial logging.
- `src/lib/db.ts` — additive `user_saved_items.favorite` (favourites feature).
- `scripts/e2e-security-scenarios.ts`, `scripts/e2e-locked-admin-roles.ts`, `scripts/e2e-security-layers.ts`, `scripts/test-core.mjs`, `scripts/_runtime-seed.ts`, `scripts/_runtime-http.ts`.

The working tree also contains the earlier typography/pin-favourite changes; they are unrelated to this audit and were left intact.

---

## 13. Remaining risks & recommendations

1. **TLS termination / HTTPS redirect** are handled by Vercel/Cloudflare, not the app. Confirm the production domain enforces HTTPS (and HSTS preload status) at the edge.
2. **Admin logout does not revoke the Bearer token**; it clears the cookie and localStorage, but a copied token remains valid until expiry. If immediate revocation is required, rotate the account nonce on logout (this signs out all sessions for that account).
3. **Member logout does not bump `session_version`**; the cookie is cleared but a copied token remains valid until expiry. Consider bumping on logout if device-level revocation is required.
4. **Audit-log IPs** come from `x-forwarded-for`; ensure the edge overwrites client-supplied values. Consider preferring `cf-connecting-ip` / `x-real-ip` behind Cloudflare.
5. **Per-process rate-limit maps** exist alongside the durable limiter; the durable limiter is the authoritative one for sensitive flows, but review any endpoint still using only the in-process map.
6. **DB least privilege** (a Turso token limited to the required tables) and secret-manager storage for `ADMIN_MFA_SECRET_KEY` / `JWT_SECRET` should be confirmed in the deployment project.
7. **`local.db` is untracked and corrupt** (`SQLITE_NOTADB`); do not use it for testing. All verification used throwaway temp databases.
8. **Unrelated `/news` Vercel failure** reported earlier could not be reproduced locally; it remains a deployment-side item to investigate.

---

## 14. Deployment checklist

- [ ] Set every required variable in section 9 (production values, not examples).
- [ ] Confirm `ADMIN_MFA_SECRET_KEY` is backed up in a secret manager; document the rotation owner.
- [ ] Confirm HTTPS redirect + HSTS at the edge.
- [ ] Deploy, then run the HTTP smoke checks against the deployed URL (adapt `RUNTIME_BASE`).
- [ ] Sign in as owner, verify MFA enrollment, then verify a moderator can only reach granted pages.
- [ ] Review `security_audit_log` for `access_denied` entries after rollout.

---

## 15. Member login Turnstile regression (follow-up)

**Reported symptom:** regular members could not sign in to egoldlive.com and received
`{"error":"Verification token is missing."}` with HTTP 403. Admin login was unaffected.

### Root cause

`POST /api/auth/login` verifies a Cloudflare Turnstile token only after the adaptive
failure gate opens (3 failed attempts per IP or per account in 15 minutes). The member
login page (`src/app/login/page.tsx`) never rendered `TurnstileWidget` and never put
`turnstileToken` in the request body. Once the threshold was reached, every subsequent
login - including a correct password - was rejected by `src/lib/turnstile.ts` before the
password was checked. Tokens are single-use, so even a token obtained once could not be
replayed by a retry.

The same defect existed on the member registration page/route. CSRF was not involved:
the application has no CSRF token mechanism, and the missing token was the Turnstile
response token.

### Fix (security unchanged)

- `src/app/login/page.tsx`, `src/app/register/page.tsx`: render the existing
  `TurnstileWidget`, send `turnstileToken`, clear it on expiry, and remount the widget
  after a consumed token (failed attempt or return from the MFA step).
- `src/hooks/use-user.ts`: `useRegister` accepts the optional `turnstileToken`.
- `src/lib/env.ts`: production startup now requires `NEXT_PUBLIC_TURNSTILE_SITE_KEY` as
  well as `TURNSTILE_SECRET_KEY`. Server-only enforcement without a renderable widget is
  exactly what locked members out.
- `.env.example`: documents that both values are required.

Server-side verification was not disabled or weakened. The adaptive gate, per-IP/
per-account limits, single-use semantics, password check, MFA, member cookie, admin
auth, Owner MFA, and Moderator permissions are unchanged.

### Verification

| Check | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| `npm test` | PASS - 24 passed, 0 failed |
| `npx tsx scripts/e2e-user-login-turnstile.ts` | PASS - 48 passed, 0 failed |
| `npx tsx scripts/e2e-http-login-smoke.ts` (`next start`, real HTTP) | PASS - 8 passed, 0 failed |
| `npx tsx scripts/e2e-security-scenarios.ts` | PASS - 84 passed, 0 failed |
| `npx tsx scripts/e2e-locked-admin-roles.ts` | PASS - 141 passed, 0 failed |
| `npx tsx scripts/e2e-security-layers.ts` | PASS - 90 passed, 0 failed |
| `npm run lint` | PASS - 0 errors (9 pre-existing warnings) |
| `npm run build` | PASS |

`scripts/e2e-user-login-turnstile.ts` stubs only Cloudflare siteverify and drives the real
route with `NODE_ENV=production`. It covers: clean login, the reported missing-token 403,
invalid token, valid token plus `remoteip`, reset-on-success, replayed/consumed token,
siteverify outage, expired/revoked sessions, registration parity, hardened production
cookie flags (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, `Max-Age=2592000`,
host-only), and source guards proving the widget is rendered/sent while the server still
verifies.

`scripts/e2e-http-login-smoke.ts` boots the built server with a throwaway DB and verifies
registration, clean login, cookie use on `/api/auth/me`, three 401 failures, and the
production 403 `Verification token is missing.` over real HTTP.

### Required environment change

`NEXT_PUBLIC_TURNSTILE_SITE_KEY` is now required in production (startup fails without
it). It must match the same Cloudflare Turnstile widget as `TURNSTILE_SECRET_KEY`. It
must also be present when the app is built, because Next.js inlines `NEXT_PUBLIC_*`
values into the client bundle at build time. No other variable changed.
