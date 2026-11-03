// Regression harness for the member sign-in "Verification token is missing."
// failure.
//
// Root cause under test: /api/auth/login requires a Cloudflare Turnstile token
// once the adaptive failure threshold is reached, but the member login page
// never rendered the widget and never sent a token. The only possible response
// after three failures was therefore 403 "Verification token is missing.", and
// a legitimate member could never recover.
//
// The harness stubs only Cloudflare's siteverify endpoint (and the optional
// breach-check API) and drives the REAL route handler with NextRequest. Nothing
// in the application is mocked: rate limiting, the Turnstile gate, password
// verification, session cookies, MFA decisions and session tokens all execute.
//
// Covered:
//   1. clean login with no token (first attempt is never gated)
//   2. 3 failures -> correct password without a token -> the reported 403
//   3. invalid token -> verification failure, no session
//   4. valid token -> 200 + hardened session cookie, failure counters reset
//   5. replayed/consumed token -> rejected (tokens are single-use)
//   6. siteverify outage -> fail closed, no session
//   7. expired and revoked member sessions
//   8. registration parity (same defect used to exist there)
//   9. source guards proving the widget is rendered/sent and the server still
//      verifies (the fix does not disable Turnstile/CAPTCHA)
//
// Run with: npx tsx scripts/e2e-user-login-turnstile.ts

import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import jwt from "jsonwebtoken";

const ROOT = process.cwd();
const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

// Production is the deployment shape that matters: it makes the member cookie
// Secure and makes src/lib/turnstile.ts refuse to skip verification. This must
// be set before the application modules are imported.
Object.assign(process.env, { NODE_ENV: "production" });

const E2E_DB = join(tmpdir(), "e2e-user-login-turnstile.db");
for (const suffix of ["", "-wal", "-shm"]) {
  try {
    rmSync(E2E_DB + suffix);
  } catch {
    // missing is fine
  }
}

process.env.TURSO_DATABASE_URL = "file:" + E2E_DB;
process.env.JWT_SECRET = "E2E-LOGIN-TURNSTILE-STRONG-JWT-SECRET-0123456789";
process.env.ADMIN_MFA_SECRET_KEY = "0123456789abcdef".repeat(4);
// Dummy values: the only network call is intercepted below, so no real
// credentials are needed and no secret is ever printed.
const E2E_TURNSTILE_SECRET = "E2E-DUMMY-TURNSTILE-SECRET-NOT-REAL";
process.env.TURNSTILE_SECRET_KEY = E2E_TURNSTILE_SECRET;
process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "E2E-DUMMY-SITE-KEY-NOT-REAL";

type TokenBehaviour = "valid" | "invalid" | "error";
interface IssuedToken {
  behaviour: TokenBehaviour;
  used: boolean;
  expectedIp?: string;
}

const issuedTokens = new Map<string, IssuedToken>();
let tokenCounter = 0;
const siteverifyCalls: Array<{ token: string; remoteip?: string; secret: string }> = [];

/** Mints a token the stubbed siteverify endpoint will recognise. */
function issueToken(behaviour: TokenBehaviour = "valid", expectedIp?: string): string {
  tokenCounter += 1;
  const token = `e2e-turnstile-${behaviour}-${tokenCounter}`;
  issuedTokens.set(token, { behaviour, used: false, expectedIp });
  return token;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

// Intercept only the two outbound services these flows use. Everything else
// (including web-push, which is best-effort) gets a harmless empty response.
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url =
    typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

  if (url === SITEVERIFY_URL) {
    const raw = init?.body;
    const params =
      raw instanceof URLSearchParams ? raw : new URLSearchParams(typeof raw === "string" ? raw : "");
    const token = params.get("response") ?? "";
    const remoteip = params.get("remoteip") ?? undefined;
    const secret = params.get("secret") ?? "";
    siteverifyCalls.push({ token, remoteip, secret });

    const record = issuedTokens.get(token);
    if (!record) {
      return jsonResponse({ success: false, "error-codes": ["invalid-input-response"] });
    }
    if (record.behaviour === "error") {
      return new Response("upstream unavailable", { status: 503 });
    }
    if (record.behaviour === "invalid") {
      return jsonResponse({ success: false, "error-codes": ["invalid-input-response"] });
    }
    if (record.used) {
      // Cloudflare tokens are single-use: a replayed token is not successful.
      return jsonResponse({ success: false, "error-codes": ["timeout-or-duplicate"] });
    }
    if (record.expectedIp && record.expectedIp !== remoteip) {
      return jsonResponse({ success: false, "error-codes": ["invalid-input-response"] });
    }
    record.used = true;
    return jsonResponse({ success: true, hostname: "egoldlive.com" });
  }

  if (url.startsWith("https://api.pwnedpasswords.com/")) {
    // Fail-open path: no password is reported as breached.
    return new Response("", { status: 200 });
  }

  return new Response("", { status: 204 });
}) as typeof fetch;

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passed += 1;
    console.log(`  PASS  ${name}  ${detail}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}  ${detail}`);
  }
}

function section(title: string) {
  console.log(`\n[${title}]`);
}

function readSource(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), "utf8");
}

function allSetCookies(response: Response): string[] {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof headers.getSetCookie === "function") return headers.getSetCookie();
  const single = response.headers.get("set-cookie");
  return single ? [single] : [];
}

/** Returns the complete member Set-Cookie header (value never printed). */
function memberCookie(response: Response): string {
  const cookies = allSetCookies(response);
  const direct = cookies.find((cookie) => cookie.trim().startsWith("user_token="));
  if (direct) return direct.trim();
  const joined = cookies.join("\n");
  const match = /(?:^|\n)user_token=[^\n]+/.exec(joined);
  return match ? match[0].trim() : "";
}

/** Extracts just the cookie value (the signed token) for verification. */
function cookieValue(cookie: string): string {
  const match = /^user_token=([^;]*)/.exec(cookie);
  return match ? match[1] : "";
}

async function errorOf(response: Response): Promise<string> {
  try {
    const body = (await response.clone().json()) as { error?: unknown };
    return typeof body.error === "string" ? body.error : "";
  } catch {
    return "";
  }
}

async function main() {
  // Import the application modules before ensureInitialized(): seedDefaultData()
  // lazily imports sibling modules, and importing mid-init deadlocks on Windows.
  const dbMod = await import("../src/lib/db");
  const userAuth = await import("../src/lib/user-auth");
  const rateLimit = await import("../src/lib/rate-limit");
  const turnstile = await import("../src/lib/turnstile");
  const loginRoute = await import("../src/app/api/auth/login/route");
  const registerRoute = await import("../src/app/api/auth/register/route");
  const { NextRequest } = await import("next/server");

  await dbMod.ensureInitialized();
  const db = dbMod.getDb();

  const stamp = Date.now().toString(36);
  const PASSWORD = "E2E-Login-Password-1234567890";
  const WRONG_PASSWORD = "E2E-Wrong-Password-0987654321";
  const createdUserIds: number[] = [];

  async function makeUser(label: string) {
    const email = `login-e2e.${label}.${stamp}@example.com`;
    const result = await userAuth.registerUser({
      name: `E2E ${label}`,
      email,
      password: PASSWORD,
    });
    if (!result.ok) throw new Error(`could not create ${label} account: ${result.error}`);
    createdUserIds.push(result.user.id);
    return result.user;
  }

  async function login(
    ip: string,
    email: string,
    password: string,
    turnstileToken?: string
  ): Promise<Response> {
    const body: Record<string, unknown> = { email, password };
    if (turnstileToken !== undefined) body.turnstileToken = turnstileToken;
    return loginRoute.POST(
      new NextRequest("https://egoldlive.com/api/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": ip,
        },
        body: JSON.stringify(body),
      })
    );
  }

  async function register(
    ip: string,
    name: string,
    email: string,
    password: string,
    turnstileToken?: string
  ): Promise<Response> {
    const body: Record<string, unknown> = { name, email, password };
    if (turnstileToken !== undefined) body.turnstileToken = turnstileToken;
    return registerRoute.POST(
      new NextRequest("https://egoldlive.com/api/auth/register", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": ip,
        },
        body: JSON.stringify(body),
      })
    );
  }

  try {
    // -----------------------------------------------------------------------
    // 1. Clean login: the first attempt is never gated
    // -----------------------------------------------------------------------
    section("1. Clean member login without a Turnstile token");
    const cleanUser = await makeUser("clean");
    const cleanIp = "203.0.113.10";
    const cleanResponse = await login(cleanIp, cleanUser.email, PASSWORD);
    check("1a a clean login succeeds with no token", cleanResponse.status === 200);
    const cleanCookie = memberCookie(cleanResponse);
    check("1b the member session cookie is set", cleanCookie.length > 0);
    const cleanTokenValue = cookieValue(cleanCookie);
    check(
      "1c the issued session token resolves to the account",
      userAuth.verifyUserToken(cleanTokenValue)?.id === cleanUser.id &&
        (await userAuth.resolveSessionToken(cleanTokenValue))?.id === cleanUser.id
    );
    const cleanCookieLower = cleanCookie.toLowerCase();
    check(
      "1d production cookie is HttpOnly, Secure, SameSite=Lax, Path=/ and 30 days",
      cleanCookieLower.includes("httponly") &&
        cleanCookieLower.includes("secure") &&
        cleanCookieLower.includes("samesite=lax") &&
        cleanCookieLower.includes("path=/") &&
        /max-age=2592000/.test(cleanCookieLower),
      cleanCookie.replace(/=[^;]*/g, "=<value>")
    );
    check(
      "1e the session cookie is host-only (no broad Domain attribute)",
      !cleanCookieLower.includes("domain=")
    );

    // -----------------------------------------------------------------------
    // 2. Reproduce the reported failure exactly
    // -----------------------------------------------------------------------
    section("2. Threshold reached: the reported 403 without a token");
    const gateUser = await makeUser("gate");
    const gateIp = "203.0.113.20";
    const failureStatuses: number[] = [];
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const response = await login(gateIp, gateUser.email, WRONG_PASSWORD);
      failureStatuses.push(response.status);
    }
    check(
      "2a three wrong passwords are rejected with 401",
      failureStatuses.length === 3 && failureStatuses.every((status) => status === 401)
    );
    check(
      "2b the adaptive gate is now active for this IP",
      (await rateLimit.shouldRequireTurnstile(`user-login-fail-ip:${gateIp}`, 3, 15 * 60 * 1000)) ===
        true
    );
    const missingTokenResponse = await login(gateIp, gateUser.email, PASSWORD);
    check(
      "2c the correct password without a token is refused with 403",
      missingTokenResponse.status === 403
    );
    check(
      "2d the error is exactly 'Verification token is missing.'",
      (await errorOf(missingTokenResponse)) === "Verification token is missing."
    );
    check("2e no session is issued on the refused request", memberCookie(missingTokenResponse) === "");

    // -----------------------------------------------------------------------
    // 3. Invalid token / failed verification
    // -----------------------------------------------------------------------
    section("3. Invalid Turnstile token");
    const invalidResponse = await login(gateIp, gateUser.email, PASSWORD, "not-a-real-token");
    check("3a an invalid token is refused with 403", invalidResponse.status === 403);
    check(
      "3b the error is 'Human verification failed.'",
      (await errorOf(invalidResponse)) === "Human verification failed."
    );
    check("3c no session is issued for an invalid token", memberCookie(invalidResponse) === "");

    // -----------------------------------------------------------------------
    // 4. Valid token + reset-on-success
    // -----------------------------------------------------------------------
    section("4. Valid Turnstile token and reset-on-success");
    const validToken = issueToken("valid", gateIp);
    const validResponse = await login(gateIp, gateUser.email, PASSWORD, validToken);
    check("4a a valid token allows the login", validResponse.status === 200);
    check("4b a session cookie is issued", memberCookie(validResponse).length > 0);
    const validCall = siteverifyCalls.find((call) => call.token === validToken);
    check(
      "4c siteverify received the real secret and the client IP",
      validCall !== undefined &&
        validCall.secret === E2E_TURNSTILE_SECRET &&
        validCall.remoteip === gateIp
    );
    const afterSuccess = await login(gateIp, gateUser.email, PASSWORD);
    check(
      "4d a successful login resets the failure gate for the next attempt",
      afterSuccess.status === 200
    );

    // -----------------------------------------------------------------------
    // 5. Replayed / consumed token
    // -----------------------------------------------------------------------
    section("5. Replayed token is single-use");
    const replayUser = await makeUser("replay");
    const replayIp = "203.0.113.30";
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await login(replayIp, replayUser.email, WRONG_PASSWORD);
    }
    const replayToken = issueToken("valid", replayIp);
    const firstUse = await login(replayIp, replayUser.email, WRONG_PASSWORD, replayToken);
    check(
      "5a a valid token attached to a failed password is consumed",
      firstUse.status === 401 && memberCookie(firstUse) === ""
    );
    const replayResponse = await login(replayIp, replayUser.email, PASSWORD, replayToken);
    check("5b replaying the same token is refused with 403", replayResponse.status === 403);
    check(
      "5c the replay error is 'Human verification failed.'",
      (await errorOf(replayResponse)) === "Human verification failed."
    );
    const freshTokenResponse = await login(replayIp, replayUser.email, PASSWORD, issueToken("valid", replayIp));
    check("5d a freshly minted token still signs the member in", freshTokenResponse.status === 200);

    // -----------------------------------------------------------------------
    // 6. Verification-service outage
    // -----------------------------------------------------------------------
    section("6. Siteverify outage fails closed");
    const outageUser = await makeUser("outage");
    const outageIp = "203.0.113.40";
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await login(outageIp, outageUser.email, WRONG_PASSWORD);
    }
    const outageResponse = await login(outageIp, outageUser.email, PASSWORD, issueToken("error", outageIp));
    check("6a an unavailable verifier refuses the login with 403", outageResponse.status === 403);
    check(
      "6b the error is 'Verification service unavailable.'",
      (await errorOf(outageResponse)) === "Verification service unavailable."
    );
    check("6c no session is issued during an outage", memberCookie(outageResponse) === "");
    const recovered = await login(outageIp, outageUser.email, PASSWORD, issueToken("valid", outageIp));
    check("6d a valid token signs in once the verifier recovers", recovered.status === 200);

    // -----------------------------------------------------------------------
    // 7. Expired / revoked sessions
    // -----------------------------------------------------------------------
    section("7. Expired and revoked member sessions");
    const version = await userAuth.getUserSessionVersion(cleanUser.id);
    const activeToken = userAuth.generateUserToken(cleanUser.id, version);
    check("7a an active session resolves", (await userAuth.resolveSessionToken(activeToken))?.id === cleanUser.id);
    const expiredToken = jwt.sign(
      { sub: cleanUser.id, aud: "user", ver: version },
      process.env.JWT_SECRET as string,
      { algorithm: "HS256", expiresIn: "-10s" }
    );
    check("7b an expired token does not verify", userAuth.verifyUserToken(expiredToken) === null);
    check("7c an expired token resolves to no session", (await userAuth.resolveSessionToken(expiredToken)) === null);
    await db.execute("UPDATE users SET session_version = session_version + 1 WHERE id = ?", [
      cleanUser.id,
    ]);
    check(
      "7d bumping the session generation revokes the active token",
      (await userAuth.resolveSessionToken(activeToken)) === null
    );
    await db.execute("UPDATE users SET session_version = session_version - 1 WHERE id = ?", [
      cleanUser.id,
    ]);
    check(
      "7e restoring the generation makes the token valid again",
      (await userAuth.resolveSessionToken(activeToken))?.id === cleanUser.id
    );

    // -----------------------------------------------------------------------
    // 8. Registration parity
    // -----------------------------------------------------------------------
    section("8. Registration uses the same fixed flow");
    const registerIp = "203.0.113.50";
    const duplicateStatuses: number[] = [];
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const response = await register(
        registerIp,
        "Duplicate Attempt",
        cleanUser.email,
        "E2E-Register-Password-1234567890"
      );
      duplicateStatuses.push(response.status);
    }
    check(
      "8a three failed registrations reach the adaptive threshold",
      duplicateStatuses.every((status) => status === 409)
    );
    const newEmail = `login-e2e.registered.${stamp}@example.com`;
    const registerMissing = await register(
      registerIp,
      "New Member",
      newEmail,
      "E2E-Register-Password-1234567890"
    );
    check("8b registration without a token is refused with 403", registerMissing.status === 403);
    check(
      "8c registration reports the same missing-token error",
      (await errorOf(registerMissing)) === "Verification token is missing."
    );
    const registerValid = await register(
      registerIp,
      "New Member",
      newEmail,
      "E2E-Register-Password-1234567890",
      issueToken("valid", registerIp)
    );
    check("8d registration with a valid token succeeds with 201", registerValid.status === 201);
    check("8e registration issues a member session cookie", memberCookie(registerValid).length > 0);
    try {
      const body = (await registerValid.clone().json()) as { user?: { id?: number } };
      if (typeof body.user?.id === "number") createdUserIds.push(body.user.id);
    } catch {
      // best-effort cleanup only
    }

    // -----------------------------------------------------------------------
    // 9. Source-level regression guards
    // -----------------------------------------------------------------------
    section("9. Source guards (widget rendered/sent, server still verifies)");
    const loginPage = readSource("src/app/login/page.tsx");
    const registerPage = readSource("src/app/register/page.tsx");
    const loginRouteSource = readSource("src/app/api/auth/login/route.ts");
    const registerRouteSource = readSource("src/app/api/auth/register/route.ts");
    const turnstileSource = readSource("src/lib/turnstile.ts");
    const useUserSource = readSource("src/hooks/use-user.ts");
    const adminLayout = readSource("src/app/admin/layout.tsx");
    const envSource = readSource("src/lib/env.ts");

    check(
      "9a member login imports and renders TurnstileWidget",
      loginPage.includes('import { TurnstileWidget } from "@/components/turnstile/TurnstileWidget"') &&
        loginPage.includes("<TurnstileWidget") &&
        loginPage.includes("onVerify={setTurnstileToken}")
    );
    check(
      "9b member login sends turnstileToken with the request",
      loginPage.includes("turnstileToken") &&
        /login\.mutate\(\s*\{[^}]*turnstileToken/.test(loginPage)
    );
    check(
      "9c member login remounts the widget after a consumed token",
      loginPage.includes("captchaKey") && /key=\{captchaKey\}/.test(loginPage)
    );
    check(
      "9d member register imports and renders TurnstileWidget",
      registerPage.includes('import { TurnstileWidget } from "@/components/turnstile/TurnstileWidget"') &&
        registerPage.includes("<TurnstileWidget") &&
        registerPage.includes("onVerify={setTurnstileToken}")
    );
    check(
      "9e member register sends turnstileToken with the request",
      /register\.mutate\(\s*\{[^}]*turnstileToken/.test(registerPage)
    );
    check(
      "9f the register hook accepts turnstileToken",
      /turnstileToken\?: string/.test(useUserSource)
    );
    check(
      "9g the login route still enforces the adaptive Turnstile gate",
      loginRouteSource.includes("shouldRequireTurnstile") &&
        loginRouteSource.includes("verifyTurnstileToken") &&
        loginRouteSource.includes("turnstileToken")
    );
    check(
      "9h the register route still enforces the adaptive Turnstile gate",
      registerRouteSource.includes("shouldRequireTurnstile") &&
        registerRouteSource.includes("verifyTurnstileToken") &&
        registerRouteSource.includes("turnstileToken")
    );
    check(
      "9i siteverify still fails closed on a missing token",
      turnstileSource.includes("if (!token)") &&
        turnstileSource.includes('"Verification token is missing."') &&
        turnstileSource.includes("return { configured: true, ok: false")
    );
    check(
      "9j admin login was not regressed",
      adminLayout.includes("<TurnstileWidget") && adminLayout.includes("turnstileToken")
    );
    check(
      "9k production requires the public site key so the widget can render",
      envSource.includes("NEXT_PUBLIC_TURNSTILE_SITE_KEY")
    );

    const directMissing = await turnstile.verifyTurnstileToken(null);
    check(
      "9l direct verification of a missing token is refused",
      directMissing.configured === true &&
        directMissing.ok === false &&
        directMissing.error === "Verification token is missing."
    );

    const savedSecret = process.env.TURNSTILE_SECRET_KEY;
    delete process.env.TURNSTILE_SECRET_KEY;
    const unconfigured = await turnstile.verifyTurnstileToken("anything");
    process.env.TURNSTILE_SECRET_KEY = savedSecret;
    check(
      "9m production refuses to skip verification when the secret is absent",
      unconfigured.configured === false &&
        unconfigured.ok === false &&
        unconfigured.error === "Human verification is unavailable."
    );
  } finally {
    for (const id of createdUserIds) {
      try {
        await db.execute("DELETE FROM user_notifications WHERE user_id = ?", [id]);
      } catch {
        // table/row may not exist; cleanup is best-effort
      }
      try {
        await db.execute("DELETE FROM users WHERE id = ?", [id]);
      } catch {
        // ignore
      }
    }
    try {
      await db.execute("DELETE FROM rate_limit_hits");
    } catch {
      // ignore
    }
  }

  console.log(
    `\n${failed === 0 ? "ALL LOGIN/TURNSTILE CHECKS PASSED" : "LOGIN/TURNSTILE FAILURES"} (passed=${passed} failed=${failed})`
  );
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
