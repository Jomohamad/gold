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
