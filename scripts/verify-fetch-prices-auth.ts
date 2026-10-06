/**
 * HTTP checks for the price-refresh authorization gate on GET /api/fetch-prices.
 *
 * This endpoint spends our upstream API budget and writes to the database, so
 * in production it must only accept a valid cron secret or a verified admin
 * session. These assertions are skipped when NODE_ENV is not production because
 * the route deliberately does not gate local development.
 *
 * Start a production server first:
 *   npm run build
 *   npx next start -p 3112
 *   TEST_ORIGIN=http://127.0.0.1:3112 \
 *   TEST_CRON_SECRET=... TEST_ADMIN_EMAIL=... TEST_ADMIN_PASSWORD=... \
 *   npx tsx scripts/verify-fetch-prices-auth.ts
 *
 * With Turnstile configured, logging in over HTTP needs a real browser token,
 * so the harness mints an admin JWT instead. That token authenticates but must
 * still be stopped by the Turnstile gate. Pass TEST_JWT_SECRET when the running
 * server uses a secret that differs from the one in .env.local.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");

for (const file of [".env.local", ".env"]) {
  let contents: string;
  try {
    contents = readFileSync(join(ROOT, file), "utf8");
  } catch {
    continue;
  }
  for (const line of contents.split(/\r?\n/)) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line.trim());
    if (!m || process.env[m[1]] !== undefined) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    process.env[m[1]] = v;
  }
}

const ORIGIN = process.env.TEST_ORIGIN ?? "http://127.0.0.1:3112";

async function main() {
  let failures = 0;
  const fail = (m: string) => {
    failures += 1;
    console.error(`  FAIL ${m}`);
  };
  const pass = (m: string) => console.log(`  ok   ${m}`);

  async function get(headers: Record<string, string>) {
    const res = await fetch(`${ORIGIN}/api/fetch-prices`, { headers, redirect: "manual" });
    const text = await res.text();
    return { status: res.status, text };
  }

  const cronSecret = process.env.TEST_CRON_SECRET;
  if (!cronSecret) {
    console.error("TEST_CRON_SECRET is required");
    process.exit(1);
  }

  console.log(`[refresh] unauthenticated request is refused`);
  const none = await get({});
  console.log(`  status=${none.status}`);
  if (none.status !== 403) fail(`expected 403 without credentials, got ${none.status}`);
  else pass("anonymous refresh refused");

  console.log(`[refresh] an arbitrary bearer string is refused`);
  const forged = await get({ Authorization: "Bearer not.a.real.jwt" });
  console.log(`  status=${forged.status}`);
  if (forged.status !== 403) fail(`expected 403 for a forged token, got ${forged.status}`);
  else pass("forged bearer refused");

  console.log(`[refresh] an empty bearer string is refused`);
  const empty = await get({ Authorization: "Bearer " });
  if (empty.status !== 403) fail(`expected 403 for an empty token, got ${empty.status}`);
  else pass("empty bearer refused");

  console.log(`[refresh] a wrong cron secret is refused`);
  const wrong = await get({ "x-cron-secret": `${cronSecret}-wrong` });
  console.log(`  status=${wrong.status}`);
  if (wrong.status !== 403) fail(`expected 403 for a wrong secret, got ${wrong.status}`);
  else pass("wrong cron secret refused");

  console.log(`[refresh] the real cron secret is accepted without a browser`);
  const ok = await get({ "x-cron-secret": cronSecret });
  console.log(`  status=${ok.status} ${ok.text.slice(0, 120)}`);
  if (ok.status !== 200) fail(`expected 200 for the cron, got ${ok.status}`);
  else pass("cron secret refreshes prices (no Turnstile required)");

  // The server may have been started with a JWT_SECRET that overrides the one in
// .env.local, so an explicit value wins over the loaded file.
const jwtSecret = process.env.TEST_JWT_SECRET ?? process.env.JWT_SECRET;
  const adminEmail = process.env.TEST_ADMIN_EMAIL;
  if (jwtSecret && adminEmail) {
    console.log(`[refresh] a real admin session is still stopped by Turnstile`);
    const { default: jwt } = await import("jsonwebtoken");
    // The token must carry the current security nonce, otherwise
    // `authenticate` rejects it as revoked and the route returns its generic
    // 403 before ever reaching the verification gate.
    const { getAdminSessionNonce } = await import("../src/lib/auth");
    const nonce = await getAdminSessionNonce(adminEmail);
    console.log(`  security nonce present=${nonce.length > 0}`);
    const token = jwt.sign(
      { email: adminEmail, role: "owner", type: "admin", nonce },
      jwtSecret,
      { algorithm: "HS256", expiresIn: "10m" }
    );
    const admin = await get({ Authorization: `Bearer ${token}` });
    console.log(`  status=${admin.status} ${admin.text.slice(0, 160)}`);
    // The response body is what separates "authenticated but still gated" from
    // "the token never validated". Accepting any non-200 here would let a
    // rejected token masquerade as a passing check.
    const gatedByVerification =
      admin.status === 403 && /verification|turnstile/i.test(admin.text);
    if (admin.status === 200) {
      fail("an admin token bypassed the human-verification gate");
    } else if (gatedByVerification) {
      pass("admin session authenticates but still requires verification");
    } else {
      fail(`expected the Turnstile gate to stop a valid admin token, got ${admin.status} ${admin.text.slice(0, 120)}`);
    }
  } else {
    console.log("  skipped: set JWT_SECRET and TEST_ADMIN_EMAIL to check the admin path");
  }

  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("harness error:", e);
  process.exit(1);
});