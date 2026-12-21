# Hidden pages: how visibility works and how to de-index on Google

This documents the Admin → Pages "visible" switches: what they do, what they
deliberately do not do, and the Google-specific consequences of switching a page
off (including the soft-404 trade-off and the Search Console steps).

## 1. The database is authoritative

A page is hidden when its setting `page_<slug>_enabled` is stored as `"0"` in
the `settings` table. Every layer reads that same row:

- **Proxy** (`src/proxy.ts`): for a non-admin visitor, a hidden page is answered
  with a **307 redirect to `/`**, `Cache-Control: no-store` and
  `X-Robots-Tag: noindex, nofollow`. The page component never runs, so neither
  its content nor its metadata is produced. Client-side navigations are covered
  too (Next.js strips the RSC/prefetch headers before the proxy runs).
- **Page component** (`requirePageEnabled` in `src/lib/page-guard.ts`): a second
  server-side layer for direct RSC / data requests — renders the framework 404.
- **Data APIs** (`requirePageDataEnabled` / `requireAnyPageDataEnabled`): JSON
  `404 { "error": "Not found", "code": "not_found" }` with `no-store`, so a
  scraper learns nothing about the page beyond its absence. Shared feeds stay
  available while **at least one** page that renders them is enabled.
- **Sitemap** (`src/app/sitemap.ts`): hidden pages and every URL that renders
  inside them (news details, item reports, currency detail pages, …) are omitted.
- **`robots.txt`** (`src/app/robots.ts`): static — it does not know about
  individual pages. Hiding a page does **not** add a `Disallow` rule for it; see
  §4 below for why that is intentional.

Effect is immediate: there is no build step, no cache and no scheduled job. The
next request reads the setting. Toggle off → the very next hit redirects.

### Missing means enabled

An absent/unreadable setting, or a database failure, falls back to **enabled**.
A partially migrated database or a transient DB error can therefore never blank
out the public site. Only slugs marked `togglable` in `src/lib/pages.ts` are
enforced at all.

### Admin preview bypass

A verified admin session (the httpOnly `admin_token` cookie) may still open a
hidden page, so the owner/moderator can review it before re-enabling. The bypass
is header-independent and server-verified; it never applies to anonymous
visitors, and it never applies to data APIs (those only check the same cookie).

## 2. What disappears when a page is hidden

The link is removed from **every** surface, not just the navbar:

- Navbar and footer quick links (`Navbar.tsx`, `Footer.tsx`).
- Homepage quick tools (`HomeQuickTools.tsx`) — including the currency cards and
  the `/currency` shortcut — and the homepage FAQ "All questions" link
  (`HomeInfoSections.tsx`).
- Header search dropdown quick links (`site-search.tsx`).
- `/api/search` results are filtered server-side by page group.
- Sitemap entries and their child URLs.
- Page metadata (the response is a redirect/404, so no title/canonical is
  emitted for the hidden URL).

## 3. Known limitation: shared surfaces

Some content is served from a page-agnostic endpoint (for example `/api/faq`,
`/api/currency`, price APIs). Those stay reachable while any page that uses them
is enabled — a hidden page must not take unrelated features down with it. This
is deliberate and listed in the gating exceptions.

## 4. Google de-indexing: the soft-404 trade-off

### What Google sees today

A hidden page answers a crawler with a **307 redirect to `/`** carrying
`X-Robots-Tag: noindex, nofollow`.

- Google follows the redirect and indexes the **homepage** instead of the old
  URL. The old URL itself is dropped from the index over time, but not
  instantly, and Google may keep crawling it for a while because it returns a
  redirect rather than `404`/`410`.
- This is the **soft-404 trade-off**: returning a real `404` would remove the
  URL fastest, but it would also send human visitors (old bookmarks, shared
  links, articles) to a dead end. The redirect keeps the site usable for people
  while `noindex` + `no-store` stop the content from being served or cached.
- The `noindex` header on the **redirect response** is what tells Google not to
  keep the old URL; the homepage it lands on is a normal, indexable page.

If you prefer fastest possible removal over bookmark friendliness, change
`hiddenPageRedirect()` in `src/proxy.ts` to return `404` (or `410`) instead of
`NextResponse.redirect(...)`. Everything else documented here stays valid.

### Search Console steps (manual, immediate removal)

1. Open [Google Search Console](https://search.google.com/search-console) for
   the `egoldlive.com` property.
2. **Sitemaps** → confirm the hidden URLs are gone from `sitemap.xml` (they are,
   automatically — the sitemap is `force-dynamic`, so the next crawl sees it).
3. **URL Inspection** → paste the hidden URL → **Request Indexing** is *not*
   what you want; instead use **Removals**:
   - Left menu → **Removals** → **New request**.
   - Choose **Clear cached version of URL** for an immediate effect, or
     **Remove this URL** for a temporary removal (about 6 months).
   - Repeat for each hidden URL (and its child URLs: news articles, item
     reports, currency details under that section).
4. Wait for the next crawl. The redirect + `noindex` then keeps it out
   permanently; the temporary removal simply bridges the gap.
5. To verify: **URL Inspection** on the hidden URL — it should report
   *"Page with redirect"* or *"Crawled – currently not indexed"*, never
   *"URL is on Google"*.

Re-enabling the page is immediate as well: the setting flips back to enabled and
the sitemap re-adds the URL on the next request. Submit the sitemap again in
step 2 if you want Google to recrawl promptly.

## 5. noindex behaviour of the site as a whole

- Per-page: hidden pages get `X-Robots-Tag: noindex, nofollow` on the redirect
  (and on every gated data/API response).
- Site-wide: Admin → Settings → `robots_noindex` injects
  `<meta name="robots" content="noindex, nofollow">` on every page through
  `SiteShell.tsx`. This is a staging/"do not index yet" switch and is unrelated
  to individual page visibility.
- Maintenance mode responses also carry `X-Robots-Tag: noindex, nofollow`.
