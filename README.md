# Gold Live (gold-next)

Live gold and silver prices for the Egyptian market, with charts, calculators,
news, community posts, a store directory, currency conversion and an admin
panel.

- **Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4
- **Database:** libSQL / Turso (works with a local `local.db` file for development)
- **Deployment:** Vercel-compatible

## Requirements

- Node.js 20 or newer (developed on 24.x)
- npm 10 or newer
- A libSQL/Turso database URL, and an auth token for remote databases

## Getting started

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open <http://localhost:3000>.

For local development the database can be a plain file. Leave
`TURSO_DATABASE_URL=file:local.db` and leave `TURSO_AUTH_TOKEN` empty. The schema
is created and seeded automatically on first request, so there is no migration
step to run.

## Environment variables

Copy `.env.example` to `.env.local` and fill it in. Only `.env.example` is
committed; every `.env*` file is git-ignored apart from that template.

| Variable | Required | Purpose |
| --- | --- | --- |
| `TURSO_DATABASE_URL` | yes | libSQL/Turso URL, or `file:local.db` locally |
| `TURSO_AUTH_TOKEN` | remote DBs | libSQL auth token |
| `JWT_SECRET` | yes | Signs admin session tokens. Minimum 32 characters |
| `ADMIN_EMAIL` | yes | Email of the owner account |
| `ADMIN_PASSWORD` | yes | Owner's initial password. Minimum 32 characters |
| `ADMIN_SECOND_EMAIL` | no | Optional second admin account |
| `ADMIN_SECOND_PASSWORD` | no | Password for the second account, if enabled |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | production | Cloudflare Turnstile site key (safe to expose) |
| `TURNSTILE_SECRET_KEY` | production | Turnstile secret key, server-only |
| `CRON_SECRET` | production | Shared secret for scheduled jobs (price refresh, daily market report) |

### Startup validation

`src/lib/env.ts` runs at import time. In production the app **refuses to boot**
when `JWT_SECRET` or `ADMIN_PASSWORD` is missing, shorter than 32 characters, or
still equal to the example value from `.env.example`, and when
`TURNSTILE_SECRET_KEY` is empty. In development the same problems only print a
warning, so the example values keep working locally.

This is deliberate: a deployment that starts with a guessable admin password is
worse than one that does not start at all.

## Admin panel

- **Route:** `/admin` (disallowed in `robots.txt`, sends `X-Robots-Tag: noindex`)
- **Accounts:** two roles, resolved from server-side environment configuration:
  - `owner` — the `ADMIN_EMAIL` account. Can change passwords, approve admin
    password requests, and write site settings.
  - `admin` — the optional `ADMIN_SECOND_EMAIL` account. Can manage news,
    announcements, stores, products, community, suggestions and translations,
    but cannot write settings or change the owner password.
- **Sessions:** HS256 JWT in an `admin_token` cookie, 24h expiry, pinned
  algorithm, and a server-side nonce so a password change revokes existing
  sessions.
- **Password storage:** the owner's password is stored as a salted scrypt hash
  once it is changed through the panel. Until then it is compared against the
  environment variable in constant time.

Login is rate limited per IP and protected by Cloudflare Turnstile.

## API routes

Public, unauthenticated:

| Route | Notes |
| --- | --- |
| `GET /api/prices` | Prices, announcements, sections, blocks, history and **allowlisted** settings |
| `GET /api/gold` | Compact price payload |
| `GET /api/news` | Article list |
| `POST /api/suggestions` | Turnstile + rate limit |
| `POST /api/community` | Turnstile + rate limit + content sanitization |
| `POST /api/analytics/track` | Anonymous, allowlisted events only |
| `GET /api/fetch-prices` | Triggers the upstream price refresh. Restricted in production to the cron secret or an admin token |

Admin, all under `/api/admin/*`, all require an authenticated session:

- Each handler passes the required roles explicitly to `authCheck(request, [...])`.
- Settings writes and password changes use `requireOwner(request)`.
- The settings endpoint only accepts keys on an allowlist, so authentication
  material stored in the same table can never be written or read through it.

## Scripts

```bash
npm run dev     # development server
npm run build   # production build (also type-checks)
npm run start   # serve the production build
npm run lint    # ESLint
```

## Security notes

- **Parameterized SQL only.** Every query uses `?` placeholders; the few string
  interpolations are built from hardcoded allowlists or `Number()`-coerced
  values.
- **Settings are not all public.** The `settings` table also stores password
  hashes and session nonces, so `src/lib/settings-keys.ts` splits it into
  public, writable and internal keys.
- **URLs are sanitized on write and re-validated on render** via `sanitizeUrl`,
  which rejects `javascript:` and non-http(s) schemes.
- **Security headers** (CSP, HSTS, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy`, `nosniff`) are set in `next.config.ts` for all routes,
  with stricter `no-store` and `noindex` rules under `/admin` and `/api/admin`.
- **No secrets in the client bundle.** Server-only environment variables are
  read exclusively from server modules.

## Deployment

Push to Vercel and set the environment variables in project settings, then
configure a cron job that calls:

```
GET /api/fetch-prices
x-cron-secret: <CRON_SECRET>
```

Vercel does not forward custom headers to cron invocations reliably, so prefer
sending the secret as a query parameter supported by your cron provider, or
allowlist the request in the platform's firewall if the cron cannot set headers.
In development this route is open so the refresh can be triggered from a browser.

### Daily market report

`vercel.json` schedules `GET /api/cron/daily-report` at `5 0 * * *` (00:05 UTC,
after the Africa/Cairo trading day closes). Vercel automatically sends
`Authorization: Bearer <CRON_SECRET>` when `CRON_SECRET` is configured, so the
same variable protects both jobs.

- The job derives the report only from rows already stored in `price_history`.
  It never estimates a missing metric; missing values are listed in the
  article and the report status becomes `partial`.
- Reports are idempotent per Africa/Cairo calendar day
  (`daily_market_reports.report_date` unique, article key
  `daily-report:YYYY-MM-DD`). Re-running the job updates the same rows.
- Pass `?date=YYYY-MM-DD` to regenerate a specific day, or `?force=1` to
  rewrite the article body. With no date the job uses the previous Cairo day.
- If no metric has any sample, no article is created.

### Scheduled price collection

Vercel Hobby only allows daily cron jobs, so `vercel.json` schedules just the
daily report above. The price collector runs through a free external scheduler
instead (e.g. [cron-job.org](https://cron-job.org/)), keeping the original
daily cadence:

| Setting  | Value |
| -------- | ----- |
| URL      | `https://egoldlive.com/api/cron/collect-prices` |
| Method   | `GET` |
| Header   | `Authorization: Bearer <CRON_SECRET>` (or `x-cron-secret: <CRON_SECRET>`) |
| Body     | none |
| Schedule | `50 23 * * *` — daily 23:50 UTC (unchanged from the previous Vercel cron) |

The route compares the secret in constant time and never logs it: production
returns **503** when `CRON_SECRET` is unset and **401** on a mismatch. Duplicate
or overlapping calls are harmless — the collector enforces provider cadence,
ETag validators, per-day/per-minute limits and a database lease, so a repeated
request skips instead of re-fetching.
