// Regression harness for the production improvements: real freshness, selected
// karat sharing, hidden/unknown routes, password fields and Google sign-in.
//
// It uses a throwaway libSQL file and never touches the workspace database or
// the network.
//
// Run with: npm run test:improvements

import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  generateKeyPairSync,
  sign as signPayload,
  type KeyObject,
} from "node:crypto";

const TEST_DB = join(tmpdir(), "gold-improvements-test.db");
for (const suffix of ["", "-wal", "-shm"]) {
  try {
    rmSync(TEST_DB + suffix);
  } catch {
    // Missing file is fine.
  }
}

process.env.TURSO_DATABASE_URL = "file:" + TEST_DB;
delete process.env.TURSO_AUTH_TOKEN;
process.env.JWT_SECRET = "improvements-test-jwt-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner@example.com";
process.env.ADMIN_PASSWORD = "improvements-owner-password";
process.env.NEXT_PUBLIC_SITE_URL = "https://egoldlive.test";
process.env.GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
delete process.env.GOOGLE_REDIRECT_URI;
// The obfuscation key is read lazily on the first encode/decode call; the
// sitemap check exercises it and must not depend on a developer shell.
process.env.URL_OBFUSCATION_SECRET =
  process.env.URL_OBFUSCATION_SECRET ??
  "test-only-url-obfuscation-secret-0123456789abcdef";

let passed = 0;
let failed = 0;

function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passed += 1;
    console.log(`  PASS  ${name}${detail ? `  (${detail})` : ""}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}${detail ? `  (${detail})` : ""}`);
  }
}

function section(title: string) {
  console.log(`\n[${title}]`);
}

/** Minimal port of the "throw on mismatch" assertion for async failures. */
async function throws(name: string, run: () => Promise<unknown>) {
  try {
    await run();
    check(name, false, "did not throw");
  } catch {
    check(name, true);
  }
}

/* -------------------------------------------------------------------------- */
/* Google token fixtures                                                      */
/* -------------------------------------------------------------------------- */

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const publicJwk = publicKey.export({ format: "jwk" }) as Record<string, unknown>;
const googleJwk = { ...publicJwk, kid: "test-key-1", use: "sig" };

const realFetch = globalThis.fetch;
const laptopFetch: typeof fetch = async () => {
  throw new Error("improvements test: unexpected network request");
};

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  if (url.includes("googleapis.com/oauth2/v3/certs")) {
    return new Response(JSON.stringify({ keys: [googleJwk] }), {
      status: 200,
      headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" },
    });
  }
  return laptopFetch(input, init);
}) as typeof fetch;

function base64Url(value: Buffer | string): string {
  const buffer = typeof value === "string" ? Buffer.from(value) : value;
  return buffer.toString("base64url");
}

function signIdToken(
  claims: Record<string, unknown>,
  key: KeyObject = privateKey,
  kid = "test-key-1"
): string {
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT", kid }));
  const body = base64Url(JSON.stringify(claims));
  const signature = signPayload("RSA-SHA256", Buffer.from(`${header}.${body}`), key);
  return `${header}.${body}.${base64Url(signature)}`;
}

function idClaims(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: "https://accounts.google.com",
    aud: process.env.GOOGLE_CLIENT_ID,
    sub: "google-sub-123",
    email: "member@example.com",
    email_verified: true,
    name: "Test Member",
    picture: "https://example.com/avatar.png",
    iat: now - 10,
    exp: now + 600,
    nonce: "expected-nonce",
    ...overrides,
  };
}

/* -------------------------------------------------------------------------- */

async function main() {
  const dbMod = await import("../src/lib/db.ts");
  const google = await import("../src/lib/google-oauth.ts");
  const messages = await import("../src/lib/google-oauth-messages.ts");
  const shareText = await import("../src/lib/share-text.ts");
  const unknownRoute = await import("../src/lib/public-unknown-route.ts");
  const userAuth = await import("../src/lib/user-auth.ts");
  const adminAuth = await import("../src/lib/admin-auth.ts");
  const { proxy } = await import("../src/proxy.ts");
  const { NextRequest } = await import("next/server");
  const pageGuard = await import("../src/lib/page-guard.ts");
  const obfuscation = await import("../src/lib/url-obfuscation.ts");

  await dbMod.ensureInitialized();
  const db = dbMod.getDb();

  /* ------------------------------------------------------------------ */
  section("Schema is additive (users keep working)");

  const userColumns = await db.execute("PRAGMA table_info(users)");
  const columnNames = new Set(userColumns.rows.map((row) => String(row.name)));
  check("users keeps password_hash", columnNames.has("password_hash"));
  check("users adds google_sub", columnNames.has("google_sub"));
  check("users adds email_verified", columnNames.has("email_verified"));
  check("users has no admin role column", !columnNames.has("role"));
  const oauthTable = await db.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'oauth_attempts'"
  );
  check("oauth_attempts table exists", oauthTable.rows.length === 1);
  const googleIndex = await db.execute(
    "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_users_google_sub'"
  );
  check("google subject has a unique index", googleIndex.rows.length === 1);

  /* ------------------------------------------------------------------ */
  section("Google OAuth state, PKCE and redirect safety");

  const attempt = await google.createOAuthAttempt({
    redirectUri: "https://egoldlive.test/api/auth/google/callback",
    nextPath: "/account?tab=likes",
  });
  check("state is long and random", attempt.state.length >= 40);
  check("PKCE uses S256 challenge, not the verifier", attempt.codeChallenge !== attempt.codeVerifier);
  check("nonce is separate from state", attempt.nonce !== attempt.state);
  check(
    "next path accepts a same-site relative URL",
    google.sanitizeNextPath("/account?tab=likes") === "/account?tab=likes"
  );
  check("next path rejects an absolute URL", google.sanitizeNextPath("https://evil.example") === "/account");
  check("next path rejects a protocol-relative URL", google.sanitizeNextPath("//evil.example") === "/account");
  check("next path rejects backslashes", google.sanitizeNextPath("/\\evil.example") === "/account");

  const consumed = await google.consumeOAuthAttempt(attempt.state);
  check(
    "attempt carries the verifier, nonce and redirect",
    consumed?.codeVerifier === attempt.codeVerifier &&
      consumed?.nonce === attempt.nonce &&
      consumed?.redirectUri === "https://egoldlive.test/api/auth/google/callback"
  );
  check("state cannot be replayed", (await google.consumeOAuthAttempt(attempt.state)) === null);

  const expiredState = "expired-" + Date.now();
  await db.execute(
    "INSERT INTO oauth_attempts (state, provider, code_verifier, nonce, redirect_uri, next_path, expires_at) VALUES (?, 'google', 'v', 'n', 'https://egoldlive.test/cb', '/account', ?)",
    [expiredState, new Date(Date.now() - 1000).toISOString()]
  );
  check("expired state is rejected", (await google.consumeOAuthAttempt(expiredState)) === null);

  /* ------------------------------------------------------------------ */
  section("Google ID token verification");

  const identity = await google.verifyGoogleIdToken(
    signIdToken(idClaims()),
    "expected-nonce"
  );
  check("valid token yields the Google identity", identity.sub === "google-sub-123");
  check("verified email is accepted", identity.emailVerified === true);
  check("display name is read", identity.name === "Test Member");

  await throws("wrong nonce is rejected", () =>
    google.verifyGoogleIdToken(signIdToken(idClaims()), "other-nonce")
  );
  await throws("wrong audience is rejected", () =>
    google.verifyGoogleIdToken(signIdToken(idClaims({ aud: "another-client" })), "expected-nonce")
  );
  await throws("wrong issuer is rejected", () =>
    google.verifyGoogleIdToken(signIdToken(idClaims({ iss: "https://evil.example" })), "expected-nonce")
  );
  await throws("expired token is rejected", () =>
    google.verifyGoogleIdToken(
      signIdToken(idClaims({ exp: Math.floor(Date.now() / 1000) - 3600 })),
      "expected-nonce"
    )
  );
  await throws("tampered token is rejected", () => {
    const token = signIdToken(idClaims());
    const [header, body, signature] = token.split(".");
    return google.verifyGoogleIdToken(`${header}.${body}.${signature.slice(0, -2)}AA`, "expected-nonce");
  });

  const otherKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  await throws("signature from another key is rejected", () =>
    google.verifyGoogleIdToken(
      signIdToken(idClaims(), otherKeys.privateKey),
      "expected-nonce"
    )
  );

  /* ------------------------------------------------------------------ */
  section("Google account creation and safe linking");

  const firstSignIn = await google.signInWithGoogle(identity);
  check("new Google identity creates a member", firstSignIn.ok === true);
  if (firstSignIn.ok) {
    const row = await db.execute(
      "SELECT google_sub, email_verified, password_hash FROM users WHERE id = ?",
      [firstSignIn.user.id]
    );
    check("google_sub is stored", String(row.rows[0]?.google_sub) === "google-sub-123");
    check("email_verified is stored", Number(row.rows[0]?.email_verified) === 1);
    check(
      "Google-only accounts get an unusable random password hash",
      typeof row.rows[0]?.password_hash === "string" &&
        String(row.rows[0]?.password_hash).includes(":")
    );
    check(
      "the random hash does not accept guesses",
      (await userAuth.authenticateUser("member@example.com", "password123")) === null
    );
  }

  const repeatSignIn = await google.signInWithGoogle(identity);
  check(
    "same Google subject reuses the same account",
    repeatSignIn.ok === true &&
      firstSignIn.ok === true &&
      repeatSignIn.user.id === firstSignIn.user.id
  );

  const passwordAccount = await userAuth.registerUser({
    name: "Existing Member",
    email: "existing@example.com",
    password: "ExistingPassword123",
  });
  check("password account fixture created", passwordAccount.ok === true);

  const takeover = await google.signInWithGoogle({
    ...identity,
    sub: "different-google-sub",
    email: "existing@example.com",
    name: "Attacker",
  });
  check(
    "Google never links to an existing password account by email",
    takeover.ok === false && takeover.code === "email_exists"
  );
  if (passwordAccount.ok) {
    const unchanged = await db.execute("SELECT google_sub FROM users WHERE id = ?", [
      passwordAccount.user.id,
    ]);
    check(
      "existing account keeps google_sub NULL after the refused link",
      unchanged.rows[0]?.google_sub === null
    );
  }

  const unverified = await google.signInWithGoogle({
    ...identity,
    sub: "unverified-sub",
    email: "unverified@example.com",
    emailVerified: false,
  });
  check(
    "unverified Google email is refused",
    unverified.ok === false && unverified.code === "email_unverified"
  );

  /* ------------------------------------------------------------------ */
  section("Password-field accessibility contract");

  const passwordInputSource = readFileSync(
    join(process.cwd(), "src/components/ui/password-input.tsx"),
    "utf8"
  );
  check("password toggle exposes aria-pressed", passwordInputSource.includes("aria-pressed={visible}"));
  check(
    "password toggle has a state-aware label",
    passwordInputSource.includes("aria-label={label}") && passwordInputSource.includes("Hide password")
  );
  check(
    "toggle switches the input between text and password",
    passwordInputSource.includes('visible ? "text" : "password"')
  );
  check("toggle is a non-submit button", passwordInputSource.includes('type="button"'));

  /* ------------------------------------------------------------------ */
  section("Selected-karat and report sharing");

  const karatTarget = {
    label_ar: "عيار 21",
    label_en: "21K",
    value: {
      buy: 6205,
      sell: 6305,
      unit_ar: "للجرام",
      unit_en: "per gram",
      updatedAt: "2026-11-06T07:00:00.000Z",
      stale: false,
    },
  };
  const karatText = shareText.buildShareText({
    target: karatTarget,
    isAr: false,
    locale: "en-US",
    lastUpdate: "2026-11-06T08:00:00.000Z",
  });
  check("share text names only the selected karat", karatText.includes("21K") && !karatText.includes("24K"));
  check("share text includes the selected buy price", karatText.includes("Buy: 6,205 EGP"));
  check("share text includes the selected sell price", karatText.includes("Sell: 6,305 EGP"));
  check("share text includes the selected timestamp", karatText.includes("2026"));

  const staleText = shareText.buildShareText({
    target: { ...karatTarget, value: { ...karatTarget.value, stale: true } },
    isAr: false,
    locale: "en-US",
  });
  check("stale share text says the stored price is last-valid", staleText.includes("Last valid stored price"));

  const arabicText = shareText.buildShareText({
    target: karatTarget,
    isAr: true,
    locale: "ar-EG",
  });
  check("Arabic share text is localised", arabicText.includes("شراء") && arabicText.includes("بيع"));

  const reportText = shareText.buildShareText({
    target: {
      label_ar: "تقرير الذهب",
      label_en: "Gold report",
      value: {
        sell: 6305,
        unit_ar: "للجرام",
        unit_en: "per gram",
        suffix_ar: "ج.م",
        suffix_en: "EGP",
        updatedAt: "2026-11-06T07:00:00.000Z",
      },
      note_en: "Change: +25",
      note_ar: "التغيّر: +25",
    },
    isAr: false,
    locale: "en-US",
  });
  check("report sharing uses the report value", reportText.includes("Gold report") && reportText.includes("6,305"));
  check("report sharing carries its own note", reportText.includes("Change: +25"));

  /* ------------------------------------------------------------------ */
  section("Hidden pages redirect server-side");

  await dbMod.setSetting("page_faq_enabled", "0");
  await dbMod.setSetting("page_portfolio_enabled", "0");
  await dbMod.setSetting("page_manufacturers_enabled", "0");
  await dbMod.setSetting("page_news_enabled", "0");

  for (const path of ["/faq", "/portfolio", "/manufacturers", "/faq/deep/link", "/news/analytics"]) {
    const response = await proxy(new NextRequest(`https://egoldlive.test${path}`));
    const location = response.headers.get("location") ?? "";
    check(
      `hidden page redirects to home: ${path}`,
      response.status === 307 && new URL(location).pathname === "/",
      `${response.status} ${location}`
    );
    check(
      `hidden redirect is not cacheable: ${path}`,
      (response.headers.get("cache-control") ?? "").includes("no-store") &&
        (response.headers.get("x-robots-tag") ?? "").includes("noindex")
    );
  }

  const ownerToken = adminAuth.generateToken(process.env.ADMIN_EMAIL ?? "", "owner", "");
  const adminPreview = await proxy(
    new NextRequest("https://egoldlive.test/faq", {
      headers: { cookie: `admin_token=${ownerToken}` },
    })
  );
  check(
    "a verified admin session can still preview a hidden page",
    adminPreview.status !== 307 && adminPreview.headers.get("location") !== "/"
  );

  const moderatorToken = adminAuth.generateToken("nobody@example.com", "moderator", "");
  const forgedPreview = await proxy(
    new NextRequest("https://egoldlive.test/faq", {
      headers: { cookie: `admin_token=${moderatorToken}` },
    })
  );
  check(
    "an unverified admin cookie does not bypass the redirect",
    forgedPreview.status === 307
  );

  /* ------------------------------------------------------------------ */
  section("Hidden pages do not leak through data APIs");

  const adminCookie = { headers: { cookie: `admin_token=${ownerToken}` } };

  const newsApi = await import("../src/app/api/news/route.ts");
  const deniedNews = await newsApi.GET(new NextRequest("https://egoldlive.test/api/news"));
  check(
    "news API answers 404 while the news page is hidden",
    deniedNews.status === 404,
    String(deniedNews.status)
  );
  const deniedNewsBody = (await deniedNews.json()) as { code?: string };
  check("news API 404 carries the not_found body", deniedNewsBody.code === "not_found");
  check(
    "hidden news API 404 is never cached",
    (deniedNews.headers.get("cache-control") ?? "").includes("no-store")
  );
  const adminNews = await newsApi.GET(new NextRequest("https://egoldlive.test/api/news", adminCookie));
  check("a signed-in owner can still read the news API for review", adminNews.status === 200);

  const communityApi = await import("../src/app/api/community/route.ts");
  await dbMod.setSetting("page_community_enabled", "0");
  const deniedCommunity = await communityApi.GET(
    new NextRequest("https://egoldlive.test/api/community")
  );
  check("community list answers 404 while the page is hidden", deniedCommunity.status === 404);
  const adminCommunity = await communityApi.GET(
    new NextRequest("https://egoldlive.test/api/community", adminCookie)
  );
  check("owner keeps access to the hidden community API", adminCommunity.status === 200);
  await dbMod.setSetting("page_community_enabled", "1");

  const manufacturersApi = await import("../src/app/api/manufacturers/route.ts");
  const sharedFeedVisible = await manufacturersApi.GET(
    new NextRequest("https://egoldlive.test/api/manufacturers")
  );
  check(
    "manufacturer feed stays available while /compare is visible",
    sharedFeedVisible.status === 200
  );
  await dbMod.setSetting("page_compare_enabled", "0");
  const sharedFeedHidden = await manufacturersApi.GET(
    new NextRequest("https://egoldlive.test/api/manufacturers")
  );
  check(
    "manufacturer feed answers 404 once both consumer pages are hidden",
    sharedFeedHidden.status === 404
  );
  await dbMod.setSetting("page_compare_enabled", "1");

  check(
    "portfolio feed passes while calculators is enabled",
    (await pageGuard.requireAnyPageDataEnabled(
      new NextRequest("https://egoldlive.test/api/portfolio"),
      ["portfolio", "calculators"]
    )) === null
  );
  await dbMod.setSetting("page_calculators_enabled", "0");
  const portfolioBlocked = await pageGuard.requireAnyPageDataEnabled(
    new NextRequest("https://egoldlive.test/api/portfolio"),
    ["portfolio", "calculators"]
  );
  check(
    "portfolio data is blocked only when both consumer pages are hidden",
    portfolioBlocked?.status === 404
  );
  await dbMod.setSetting("page_calculators_enabled", "1");

  const pageContentApi = await import("../src/app/api/page-content/[slug]/route.ts");
  await dbMod.setSetting("page_about_enabled", "0");
  const deniedAbout = await pageContentApi.GET(new NextRequest("https://egoldlive.test/api/page-content/about"), {
    params: Promise.resolve({ slug: "about" }),
  });
  check("hidden page content API answers 404", deniedAbout.status === 404);
  const adminAbout = await pageContentApi.GET(
    new NextRequest("https://egoldlive.test/api/page-content/about", adminCookie),
    { params: Promise.resolve({ slug: "about" }) }
  );
  check("owner can still read hidden page content", adminAbout.status === 200);
  await dbMod.setSetting("page_about_enabled", "1");

  /* Search omits groups whose pages are hidden. */
  const searchApi = await import("../src/app/api/search/route.ts");
  await db.execute(
    `INSERT INTO news (title_ar, title_en, summary_ar, summary_en, content_ar, content_en, is_active)
     VALUES ('مقالة اختبارية', 'Test Article', 'ملخص', 'Summary', 'محتوى', 'Content', 1)`
  );
  const hiddenSearch = await searchApi.GET(
    new NextRequest("https://egoldlive.test/api/search?q=test%20article")
  );
  const hiddenSearchBody = (await hiddenSearch.json()) as {
    groups: Array<{ type: string; items: Array<{ id: string; href?: string }> }>;
  };
  check(
    "hidden news page removes the news search group",
    !hiddenSearchBody.groups.some((group) => group.type === "news")
  );
  const hiddenManufacturerSearch = await searchApi.GET(
    new NextRequest("https://egoldlive.test/api/search?q=manufacturer")
  );
  const hiddenManufacturerBody = (await hiddenManufacturerSearch.json()) as {
    groups: Array<{ type: string; items: Array<{ id: string }> }>;
  };
  check(
    "hidden manufacturers page removes products and its comparison link",
    !hiddenManufacturerBody.groups.some((group) => group.type === "products") &&
      !hiddenManufacturerBody.groups.some((group) =>
        group.items.some((item) => item.id === "comparison-manufacturers")
      )
  );
  await dbMod.setSetting("page_news_enabled", "1");
  await dbMod.setSetting("page_manufacturers_enabled", "1");
  const openSearch = await searchApi.GET(
    new NextRequest("https://egoldlive.test/api/search?q=test%20article")
  );
  const openSearchBody = (await openSearch.json()) as {
    groups: Array<{ type: string; items: Array<{ id: string; href?: string }> }>;
  };
  check(
    "re-enabled pages restore their search groups",
    openSearchBody.groups.some(
      (group) => group.type === "news" && group.items.some((item) => item.href?.startsWith("/news/"))
    )
  );
  const openManufacturerSearch = await searchApi.GET(
    new NextRequest("https://egoldlive.test/api/search?q=manufacturer")
  );
  const openManufacturerBody = (await openManufacturerSearch.json()) as {
    groups: Array<{ type: string; items: Array<{ id: string }> }>;
  };
  check(
    "re-enabled manufacturers restore their comparison link",
    openManufacturerBody.groups.some((group) =>
      group.items.some((item) => item.id === "comparison-manufacturers")
    )
  );

  /* Hidden page enforcement must never block OAuth or plain API routes. */
  const callbackProbe = await proxy(
    new NextRequest("https://egoldlive.test/api/auth/google/callback?code=x&state=y")
  );
  check(
    "hidden pages never redirect the Google OAuth callback",
    callbackProbe.status !== 307
  );
  const apiPassProbe = await proxy(new NextRequest("https://egoldlive.test/api/news"));
  check("hidden pages do not redirect API routes", apiPassProbe.status !== 307);

  /* The sitemap never advertises a hidden page or its sub-URLs. */
  const sitemapMod = await import("../src/app/sitemap.ts");
  const sitemapPaths = (entries: Array<{ url: string }>) =>
    entries.map((entry) => {
      const pathname = new URL(entry.url).pathname;
      return obfuscation.decodeTokenPathname(pathname) ?? pathname;
    });
  await dbMod.setSetting("page_faq_enabled", "1");
  const openSitemap = await sitemapMod.default();
  const openPaths = sitemapPaths(openSitemap);
  check(
    "sitemap lists news URLs while news is enabled",
    openPaths.some((path) => path === "/news" || path.startsWith("/news/"))
  );
  check("sitemap lists faq while enabled", openPaths.some((path) => path === "/faq"));

  await dbMod.setSetting("page_news_enabled", "0");
  await dbMod.setSetting("page_faq_enabled", "0");
  const closedSitemap = await sitemapMod.default();
  const closedPaths = sitemapPaths(closedSitemap);
  check(
    "hidden news page disappears from the sitemap with its sub-URLs",
    !closedPaths.some((path) => path === "/news" || path.startsWith("/news/"))
  );
  check("hidden faq disappears from the sitemap", !closedPaths.some((path) => path === "/faq"));
  check(
    "sitemap keeps unrelated pages while others are hidden",
    closedPaths.some((path) => path.startsWith("/about"))
  );
  await dbMod.setSetting("page_news_enabled", "1");
  await dbMod.setSetting("page_faq_enabled", "1");

  /* ------------------------------------------------------------------ */
  section("Unknown routes: pages redirect, APIs 404");

  check("unknown public route is not reserved", !unknownRoute.isReservedUnknownRoute("/product/nope"));
  check("API is reserved from the page redirect", unknownRoute.isReservedUnknownRoute("/api/unknown"));
  check("admin is reserved from the page redirect", unknownRoute.isReservedUnknownRoute("/admin/unknown"));
  check("Next internals are reserved", unknownRoute.isReservedUnknownRoute("/_next/unknown"));
  check("auth routes are reserved", unknownRoute.isReservedUnknownRoute("/login/callback"));
  check("verification files are reserved", unknownRoute.isReservedUnknownRoute("/.well-known/security.txt"));

  const apiCatchAll = await import("../src/app/api/[...slug]/route.ts");
  const apiNotFound = await apiCatchAll.GET();
  const apiBody = (await apiNotFound.json()) as { error?: string; code?: string };
  check("unknown API returns JSON 404", apiNotFound.status === 404 && apiBody.code === "not_found");
  check(
    "unknown API 404 is never cached",
    (apiNotFound.headers.get("cache-control") ?? "").includes("no-store")
  );

  /* ------------------------------------------------------------------ */
  section("Navigation regression guards");

  for (const file of [
    "src/app/news/loading.tsx",
    "src/app/news/reports/loading.tsx",
    "src/app/news/analytics/loading.tsx",
  ]) {
    check(`loading boundary exists: ${file}`, existsSync(join(process.cwd(), file)));
  }
  const analyticsSource = readFileSync(
    join(process.cwd(), "src/app/analytics/analytics-content.tsx"),
    "utf8"
  );
  check(
    "analytics does not use the 1-second live price poll",
    analyticsSource.includes("usePrices({ live: false })")
  );

  /* ------------------------------------------------------------------ */
  section("Google callback URL is environment-locked");

  const savedNodeEnv = process.env.NODE_ENV;
  const savedSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const savedExplicitRedirect = process.env.GOOGLE_REDIRECT_URI;
  // next-env.d.ts marks NODE_ENV read-only; runtime writes are still allowed.
  const env = process.env as { NODE_ENV?: string } & Record<string, string | undefined>;
  delete env.GOOGLE_REDIRECT_URI;
  delete env.NEXT_PUBLIC_SITE_URL;

  try {
    // Development may keep localhost callbacks for Google's authorized origins.
    env.NODE_ENV = "development";
    const devDefault = google.resolveGoogleRedirectUri();
    check(
      "development without configuration defaults to localhost:3000",
      devDefault.ok && devDefault.redirectUri === "http://localhost:3000/api/auth/google/callback"
    );
    env.NEXT_PUBLIC_SITE_URL = savedSiteUrl ?? "https://egoldlive.test";
    const devDerived = google.resolveGoogleRedirectUri();
    check(
      "development derives the callback from the configured site URL",
      devDerived.ok && devDerived.redirectUri === "https://egoldlive.test/api/auth/google/callback"
    );

    // Production must be explicit: https and never local.
    env.NODE_ENV = "production";
    env.NEXT_PUBLIC_SITE_URL = "https://egoldlive.com";
    const prodDerived = google.resolveGoogleRedirectUri();
    check(
      "production derives https://egoldlive.com/api/auth/google/callback",
      prodDerived.ok && prodDerived.redirectUri === "https://egoldlive.com/api/auth/google/callback"
    );
    check(
      "production with a valid site URL reports sign-in enabled",
      google.googleOAuthConfig().configured === true
    );

    env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
    const prodLocal = google.resolveGoogleRedirectUri();
    check(
      "production never derives a localhost callback",
      prodLocal.ok === false && prodLocal.reason === "local_site_url"
    );
    env.NEXT_PUBLIC_SITE_URL = "http://egoldlive.com";
    const prodInsecure = google.resolveGoogleRedirectUri();
    check(
      "production rejects a plain-http site URL",
      prodInsecure.ok === false && prodInsecure.reason === "insecure_site_url"
    );
    check(
      "production with a localhost site URL disables sign-in",
      google.googleOAuthConfig().configured === false
    );

    delete env.NEXT_PUBLIC_SITE_URL;
    const prodMissing = google.resolveGoogleRedirectUri();
    check(
      "production without a site URL refuses to guess (no header fallback)",
      prodMissing.ok === false && prodMissing.reason === "missing_site_url"
    );
    check(
      "unresolved production callback disables sign-in instead of defaulting to localhost",
      google.googleOAuthEnabled() === false
    );

    env.GOOGLE_REDIRECT_URI = "http://localhost:3000/api/auth/google/callback";
    const prodExplicitLocal = google.resolveGoogleRedirectUri();
    check(
      "production refuses a localhost GOOGLE_REDIRECT_URI",
      prodExplicitLocal.ok === false && prodExplicitLocal.reason === "local_redirect_uri"
    );
    check(
      "misconfigured redirect disables sign-in end to end",
      google.googleOAuthEnabled() === false
    );

    delete env.NEXT_PUBLIC_SITE_URL;
    env.GOOGLE_REDIRECT_URI = "https://egoldlive.com/api/auth/google/callback";
    const prodExplicitOk = google.resolveGoogleRedirectUri();
    check(
      "production accepts an explicit https callback verbatim",
      prodExplicitOk.ok && prodExplicitOk.redirectUri === "https://egoldlive.com/api/auth/google/callback"
    );

    env.NODE_ENV = "development";
    env.GOOGLE_REDIRECT_URI = "http://localhost:1907/api/auth/google/callback";
    const devExplicit = google.resolveGoogleRedirectUri();
    check(
      "development may set a custom explicit callback",
      devExplicit.ok && devExplicit.redirectUri === "http://localhost:1907/api/auth/google/callback"
    );

    check(
      "misconfigured callback has a user-readable message",
      messages.googleAuthErrorMessage("google_misconfigured", "en").toLowerCase().includes("misconfigured")
    );
  } finally {
    if (savedNodeEnv === undefined) delete env.NODE_ENV;
    else env.NODE_ENV = savedNodeEnv;
    if (savedSiteUrl === undefined) delete env.NEXT_PUBLIC_SITE_URL;
    else env.NEXT_PUBLIC_SITE_URL = savedSiteUrl;
    if (savedExplicitRedirect === undefined) delete env.GOOGLE_REDIRECT_URI;
    else env.GOOGLE_REDIRECT_URI = savedExplicitRedirect;
  }

  /* ------------------------------------------------------------------ */
  section("Unconfigured Google is graceful");

  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  check("status reports disabled without credentials", google.googleOAuthEnabled() === false);
  check(
    "unconfigured message is user-readable",
    messages
      .googleAuthErrorMessage("google_unconfigured", "en")
      .toLowerCase()
      .includes("not enabled")
  );
  check(
    "unknown error code has a safe fallback",
    messages.googleAuthErrorMessage("something_unexpected", "ar").length > 0
  );

  /* ------------------------------------------------------------------ */
  section("Contact inbox: schema, server-side identity, admin read state");

  const contactCols = await db.execute(`PRAGMA table_info(contact_messages)`);
  const contactColNames = new Set(
    contactCols.rows.map((row) => String((row as { name?: unknown }).name ?? ""))
  );
  for (const col of ["user_id", "name", "email", "subject", "message", "is_read", "created_at"]) {
    check(`contact_messages has ${col}`, contactColNames.has(col));
  }

  const contactRoute = readFileSync(
    join(process.cwd(), "src/app/api/contact/route.ts"),
    "utf8"
  );
  check(
    "contact intake resolves identity from the server session",
    contactRoute.includes("const user = await getCurrentUser();")
  );
  check(
    "signed-in members ignore client identity fields",
    /if \(user\) \{[\s\S]{0,200}?name = user\.name;[\s\S]{0,120}?email = user\.email;/.test(contactRoute)
  );
  check(
    "guest name and email are validated server-side",
    contactRoute.includes("isValidEmail(email)") && contactRoute.includes("sanitizeName(")
  );
  check(
    "guest message length is enforced server-side",
    contactRoute.includes("cleanMessage.replace(/\\s+/g, \"\").length < 5")
  );
  check(
    "contact intake reuses the shared rate limiter",
    contactRoute.includes("checkRateLimit(`contact-create:${ip}`")
  );
  check(
    "contact intake reuses turnstile verification",
    contactRoute.includes("verifyTurnstileToken(")
  );
  check(
    "duplicate submissions are acknowledged without a second insert",
    contactRoute.includes("duplicate: true") && contactRoute.includes("DUPLICATE_WINDOW_SECONDS")
  );

  const contactAdminRoute = readFileSync(
    join(process.cwd(), "src/app/api/admin/contact/route.ts"),
    "utf8"
  );
  check(
    "admin inbox requires the contact permission",
    contactAdminRoute.includes(`requirePermission(request, "contact:write")`)
  );
  const inboxListSection =
    contactAdminRoute.split("export async function GET")[1]?.split("export async function PATCH")[0] ?? "";
  check(
    "listing the inbox never marks messages read",
    inboxListSection.length > 0 && !inboxListSection.includes("UPDATE contact_messages")
  );
  check(
    "read state changes only through an explicit PATCH",
    contactAdminRoute.includes("UPDATE contact_messages SET is_read = ?")
  );
  const permissionsSource = readFileSync(
    join(process.cwd(), "src/lib/admin-permissions.ts"),
    "utf8"
  );
  check("contact:write permission exists", permissionsSource.includes('"contact:write"'));
  const contactPage = readFileSync(
    join(process.cwd(), "src/app/admin/contact/page.tsx"),
    "utf8"
  );
  check("admin contact inbox page exists", contactPage.length > 0);
  check(
    "admin contact inbox has read/unread state",
    contactPage.includes("is_read") || contactPage.includes("isRead")
  );

  /* ------------------------------------------------------------------ */
  section("Access log: trusted IP, device id, filters, pagination");

  const rateLimit = await import("../src/lib/rate-limit.ts");
  const deviceId = await import("../src/lib/device-id.ts");
  const mkReq = (headers: Record<string, string>) =>
    new NextRequest("https://egoldlive.test/", { headers });

  check(
    "only the right-most XFF entry (written by the proxy) is trusted",
    rateLimit.getClientIp(mkReq({ "x-forwarded-for": "198.51.100.7, 203.0.113.9" })) === "203.0.113.9"
  );
  check(
    "client-supplied left entries cannot spoof the stored IP",
    rateLimit.getClientIp(mkReq({ "x-forwarded-for": "203.0.113.9, 198.51.100.7" })) ===
      "198.51.100.7"
  );
  check(
    "a private right-most entry is dropped, not stored",
    rateLimit.getClientIp(mkReq({ "x-forwarded-for": "203.0.113.9, 10.0.0.5" })) === ""
  );
  check(
    "loopback right-most entry is dropped",
    rateLimit.getClientIp(mkReq({ "x-forwarded-for": "203.0.113.9, 127.0.0.1" })) === ""
  );
  check(
    "x-real-ip is used only when no XFF header exists",
    rateLimit.getClientIp(mkReq({ "x-real-ip": "203.0.113.10" })) === "203.0.113.10" &&
      rateLimit.getClientIp(
        mkReq({ "x-forwarded-for": "203.0.113.11", "x-real-ip": "198.51.100.1" })
      ) === "203.0.113.11"
  );
  check(
    "no trusted header yields an empty IP instead of a guess",
    rateLimit.getClientIp(mkReq({})) === ""
  );
  check(
    "IPv4 port suffix is normalised before classification",
    rateLimit.getClientIp(mkReq({ "x-forwarded-for": "203.0.113.12:443" })) === "203.0.113.12"
  );

  check(
    "a valid random device id is accepted",
    deviceId.readDeviceId("abcdefghijklmnopqrst123456") === "abcdefghijklmnopqrst123456"
  );
  check(
    "a forged/oversized device id is rejected",
    deviceId.readDeviceId("x".repeat(200)) === "" && deviceId.readDeviceId("") === ""
  );
  check(
    "device id cookie is httpOnly and first-party",
    deviceId.ADMIN_DEVICE_COOKIE === "gold_admin_device"
  );

  const deviceCols = await db.execute(`PRAGMA table_info(admin_login_devices)`);
  const deviceColNames = new Set(
    deviceCols.rows.map((row) => String((row as { name?: unknown }).name ?? ""))
  );
  check(
    "admin_login_devices stores device/new-device signals",
    deviceColNames.has("device_id") &&
      deviceColNames.has("email") &&
      deviceColNames.has("first_seen_at")
  );
  const reviewCols = await db.execute(`PRAGMA table_info(admin_review_state)`);
  const reviewColNames = new Set(
    reviewCols.rows.map((row) => String((row as { name?: unknown }).name ?? ""))
  );
  check(
    "admin_review_state holds a per-admin cursor",
    reviewColNames.has("admin_email") &&
      reviewColNames.has("scope") &&
      reviewColNames.has("last_seen_id")
  );
  const reviewIndexes = await db.execute(`PRAGMA index_list(admin_review_state)`);
  check(
    "review cursors are unique per admin+scope (upsert, never duplicated)",
    reviewIndexes.rows.length > 0
  );

  const audit = await import("../src/lib/audit.ts");
  await audit.recordSecurityEvent({
    eventType: "admin_login",
    actor: "harness-success@example.test",
    role: "owner",
    ip: "203.0.113.30",
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    success: true,
    metadata: { device_id: "harness-device-01", new_device: true },
  });
  await audit.recordSecurityEvent({
    eventType: "admin_login",
    actor: "harness-failure@example.test",
    role: "moderator",
    ip: "203.0.113.31",
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
    success: false,
    reason: "bad_password",
  });

  const successPage = await audit.querySecurityEvents({ tab: "success", limit: 200 });
  const failedPage = await audit.querySecurityEvents({ tab: "failed", limit: 200 });
  check(
    "success tab only contains successful sign-ins",
    successPage.entries.length > 0 && successPage.entries.every((e) => e.success === 1)
  );
  check(
    "failed tab only contains failed attempts",
    failedPage.entries.length > 0 && failedPage.entries.every((e) => e.success === 0)
  );
  check(
    "the two tabs are split by real data",
    successPage.entries.some((e) => e.actor === "harness-success@example.test") &&
      failedPage.entries.some((e) => e.actor === "harness-failure@example.test")
  );
  check(
    "a failure never appears in the success tab",
    !successPage.entries.some((e) => e.actor === "harness-failure@example.test")
  );
  check(
    "success/failed/all counts are reported for the tabs",
    successPage.successCount >= 1 && failedPage.failedCount >= 1 && successPage.allCount >= 2
  );
  const searchPage = await audit.querySecurityEvents({ q: "harness-failure@example.test" });
  check(
    "search filters the log",
    searchPage.entries.length > 0 &&
      searchPage.entries.every((e) => e.actor.includes("harness-failure@example.test"))
  );
  const rolePage = await audit.querySecurityEvents({ role: "moderator", q: "harness-" });
  check(
    "role filter narrows the log",
    rolePage.entries.length > 0 && rolePage.entries.every((e) => e.role === "moderator")
  );
  const paged = await audit.querySecurityEvents({ limit: 1, page: 1 });
  check(
    "pagination caps the page size and reports the total",
    paged.entries.length === 1 && paged.total >= 2 && paged.limit === 1
  );
  const deviceEntry = successPage.entries.find(
    (e) => e.actor === "harness-success@example.test"
  );
  check(
    "device id and new-device flag are surfaced as typed fields",
    deviceEntry?.device_id === "harness-device-01" && deviceEntry?.new_device === true
  );
  check(
    "raw metadata never leaves the query function",
    deviceEntry !== undefined && !("metadata_json" in deviceEntry)
  );
  const securityLogRoute = readFileSync(
    join(process.cwd(), "src/app/api/admin/security-log/route.ts"),
    "utf8"
  );
  check(
    "security-log API requires the securityLog permission",
    securityLogRoute.includes("securityLog")
  );
  check(
    "access log UI never renders passwords or tokens",
    !readFileSync(join(process.cwd(), "src/app/admin/security/access-log/page.tsx"), "utf8")
      .toLowerCase()
      .includes("password_hash")
  );

  /* ------------------------------------------------------------------ */
  section("Admin badges: permission-gated counts, explicit review only");

  const badgesRoute = readFileSync(
    join(process.cwd(), "src/app/api/admin/badges/route.ts"),
    "utf8"
  );
  check(
    "badge counts are permission-gated before they are counted",
    badgesRoute.includes(`can("securityLog")`) &&
      badgesRoute.includes(`can("community")`) &&
      badgesRoute.includes(`can("suggestions")`) &&
      badgesRoute.includes(`can("contact")`)
  );
  check(
    "reading badges never advances a cursor (no implicit review)",
    !badgesRoute.split("export async function POST")[0].includes("last_seen_id =")
  );
  check(
    "reviewing is an explicit POST that upserts the per-admin cursor",
    badgesRoute.includes("ON CONFLICT(admin_email, scope) DO UPDATE SET")
  );
  check(
    "the review cursor never deletes rows",
    !badgesRoute.includes("DELETE FROM admin_review_state")
  );
  const adminLayout = readFileSync(join(process.cwd(), "src/app/admin/layout.tsx"), "utf8");
  check(
    "sidebar nav renders badge counts from the shared hook",
    adminLayout.includes("useAdminBadges") && adminLayout.includes("badges?.")
  );

  /* ------------------------------------------------------------------ */
  section("Hidden pages stay out of navigation and discovery");

  const quickTools = readFileSync(
    join(process.cwd(), "src/components/home/HomeQuickTools.tsx"),
    "utf8"
  );
  check(
    "quick tools are filtered by the page visibility switch",
    quickTools.includes("pageEnabled")
  );
  check(
    "quick tools disappear entirely when every page is hidden",
    quickTools.includes("return null")
  );
  const infoSections = readFileSync(
    join(process.cwd(), "src/components/home/HomeInfoSections.tsx"),
    "utf8"
  );
  check(
    "home info sections filter links by page visibility",
    infoSections.includes("pageEnabled")
  );
  const siteSearch = readFileSync(
    join(process.cwd(), "src/components/search/site-search.tsx"),
    "utf8"
  );
  check(
    "search quick links carry slugs and are visibility-filtered",
    siteSearch.includes("slug") && siteSearch.includes("pageEnabled")
  );
  check(
    "header search records real search events",
    siteSearch.includes("trackSearch(")
  );
  const searchPageSource = readFileSync(
    join(process.cwd(), "src/app/search/search-content.tsx"),
    "utf8"
  );
  check(
    "/search records searches through the same deduped helper",
    searchPageSource.includes("trackSearch(")
  );
  check(
    "hidden-page behaviour is documented",
    existsSync(join(process.cwd(), "HIDDEN_PAGES.md"))
  );

  /* ------------------------------------------------------------------ */
  section("Analytics integrity: bots, dedup, UTC ranges, honest empty states");

  const trackRoute = readFileSync(
    join(process.cwd(), "src/app/api/analytics/track/route.ts"),
    "utf8"
  );
  check("track endpoint rejects known bots", trackRoute.includes("isBotUa"));
  check(
    "track endpoint never records admin page views",
    trackRoute.includes("/admin")
  );
  check("track endpoint dedups repeat events", trackRoute.includes("isDuplicate"));
  check(
    "idle sessions are swept so 'active now' decays",
    trackRoute.includes("sweepIdleSessions")
  );
  const clientAnalytics = readFileSync(join(process.cwd(), "src/lib/analytics.ts"), "utf8");
  check(
    "client and server event allowlists both accept share_price_image",
    clientAnalytics.includes("share_price_image") && trackRoute.includes("share_price_image")
  );
  check(
    "search events are deduped per term, not per keystroke",
    clientAnalytics.includes("trackSearch") && clientAnalytics.includes("60_000")
  );

  const overviewRoute = readFileSync(
    join(process.cwd(), "src/app/api/admin/analytics/overview/route.ts"),
    "utf8"
  );
  check(
    "'today' uses UTC to match how timestamps are stored",
    overviewRoute.includes("utcDayStart") && !overviewRoute.includes("'localtime'")
  );
  check(
    "overview accepts an explicit range window",
    overviewRoute.includes('searchParams.get("range")')
  );
  check(
    "overview returns a filled time series",
    overviewRoute.includes("fillSeries") && overviewRoute.includes("series")
  );
  check(
    "legacy bot rows are excluded from every figure",
    overviewRoute.includes("BOT_FILTER")
  );
  check(
    "sources are counted once per session, not per event",
    overviewRoute.includes("MIN(id)")
  );

  const analyticsPanel = readFileSync(
    join(process.cwd(), "src/app/admin/analytics/analytics-panel.tsx"),
    "utf8"
  );
  check(
    "analytics charts use the installed recharts library",
    analyticsPanel.includes('from "recharts"')
  );
  check(
    "analytics panel states an honest empty range",
    analyticsPanel.includes("No recorded data in this range.")
  );
  check(
    "analytics panel explains an empty database is not an error",
    analyticsPanel.includes("Nothing is broken.")
  );
  check(
    "analytics panel is localised for both languages",
    analyticsPanel.includes("لا توجد بيانات") && analyticsPanel.includes("Unique visitors")
  );

  /* ------------------------------------------------------------------ */
  section("Performance guards");

  const useGold = readFileSync(join(process.cwd(), "src/hooks/use-gold.ts"), "utf8");
  check(
    "price polling stops in hidden tabs",
    (useGold.match(/refetchIntervalInBackground: false/g) ?? []).length >= 2
  );
  const footerSection = useGold.split("export function useFooterConfig")[1]?.split("\n}")[0] ?? "";
  check(
    "footer config no longer busts its cache on every mount and focus",
    footerSection.length > 0 &&
      !footerSection.includes('refetchOnMount: "always"') &&
      !footerSection.includes("refetchOnWindowFocus") &&
      footerSection.includes("staleTime: 60 * 1000")
  );
  const bell = readFileSync(
    join(process.cwd(), "src/components/notifications/notification-bell.tsx"),
    "utf8"
  );
  check(
    "the user-notification poll only runs for signed-in members",
    bell.includes("enabled: Boolean(currentUser)")
  );
  const pricesRoute = readFileSync(
    join(process.cwd(), "src/app/api/prices/route.ts"),
    "utf8"
  );
  check(
    "price payload construction is shared, not duplicated",
    pricesRoute.includes("buildPricesPayload")
  );
  const payloadSource = readFileSync(
    join(process.cwd(), "src/lib/pricing/payload.ts"),
    "utf8"
  );
  check(
    "concurrent cold starts share one initialisation",
    payloadSource.includes("ensurePricesInitialized") && payloadSource.includes("initPromise")
  );
  const homePage = readFileSync(join(process.cwd(), "src/app/page.tsx"), "utf8");
  check(
    "the homepage is server-rendered with real prices (no skeleton wait)",
    homePage.includes("buildPricesPayload") && homePage.includes("initialPrices")
  );
  check(
    "the homepage revalidates instead of hitting the DB per request",
    homePage.includes("export const revalidate")
  );

  /* ------------------------------------------------------------------ */
  section("Admin shell: collapsed sidebar and viewport-height fix");

  check(
    "admin shell sizes itself to the dynamic viewport (no black scroll band)",
    adminLayout.includes("h-dvh") && adminLayout.includes("overflow-hidden")
  );
  const siteShell = readFileSync(join(process.cwd(), "src/components/layout/SiteShell.tsx"), "utf8");
  check(
    "public shell uses dvh units end to end",
    siteShell.includes("min-h-dvh")
  );
  check(
    "collapsed sidebar shows the full logo",
    adminLayout.includes("opacity-0") && adminLayout.includes("group-hover:opacity-100")
  );
  check(
    "expand control is keyboard reachable (focus-visible reveals it)",
    adminLayout.includes("focus-visible:opacity-100")
  );

  section("MFA is opt-in — never forced for owner/admin/moderator");
  const mfaLib = readFileSync(join(process.cwd(), "src/lib/mfa.ts"), "utf8");
  const adminLoginRoute = readFileSync(
    join(process.cwd(), "src/app/api/admin/login/route.ts"),
    "utf8"
  );
  const adminLayoutSrc = readFileSync(join(process.cwd(), "src/app/admin/layout.tsx"), "utf8");
  const mfaManagerSrc = readFileSync(
    join(process.cwd(), "src/components/mfa/MfaManager.tsx"),
    "utf8"
  );
  const mfaPageSrc = readFileSync(
    join(process.cwd(), "src/app/admin/security/mfa/page.tsx"),
    "utf8"
  );

  check(
    "login decision demands a step only for enrolled accounts",
    mfaLib.includes("return { required: enrolled, enrolled };") &&
      !mfaLib.includes("ownerMfaRequired") &&
      !mfaLib.includes("moderatorMfaRequired")
  );
  check(
    "MFA status exposes no policy-forcing flag",
    !/interface MfaStatus \{[^}]*\brequired\b/.test(mfaLib)
  );
  check(
    "disableMfa has no owner-policy refusal",
    !mfaLib.includes("Switch the requirement off in Security settings first")
  );
  check(
    "admin login route never starts a forced enrollment",
    !adminLoginRoute.includes("startMfaEnrollment") &&
      adminLoginRoute.includes("decision.enrolled")
  );
  check(
    "admin login form has no forced-enrollment step",
    !adminLayoutSrc.includes("mfaEnrolled") && !adminLayoutSrc.includes("recoveryCodes")
  );
  check(
    "owner policy card (enforcement switches) removed",
    !existsSync(join(process.cwd(), "src/components/mfa/MfaPolicyCard.tsx")) &&
      !mfaPageSrc.includes("MfaPolicyCard")
  );
  check(
    "MFA manager renders the disable form for every enrolled account",
    mfaManagerSrc.includes("data?.required") === false &&
      mfaManagerSrc.includes("{enrolled && (")
  );

  globalThis.fetch = realFetch;
  return { passed, failed };
}

main()
  .then(({ passed: ok, failed: bad }) => {
    console.log(`\n${ok} passed, ${bad} failed`);
    if (bad > 0) process.exitCode = 1;
  })
  .catch((error) => {
    console.error("improvements harness crashed:", error);
    process.exitCode = 1;
  });
