// tsx does not load .env.local, so mirror what Next.js does at startup. Values
// are never printed.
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
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line.trim());
    if (!match) continue;
    const key = match[1];
    if (process.env[key] !== undefined) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

// Strong values override the insecure local defaults for this test run.
process.env.JWT_SECRET = "kJ8vQz2mNpXwR4tYbC7dF1gH6sA0uE3iO5nL8pW9qR2tY";
process.env.ADMIN_PASSWORD = "Str0ng-Admin-Pass!2026";
process.env.ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@egoldlive.com";

async function main() {
  let failures = 0;
  const fail = (m: string) => {
    failures += 1;
    console.error(`  FAIL ${m}`);
  };
  const pass = (m: string) => console.log(`  ok   ${m}`);

  const { checkAdminCredentials, generateToken, getAdminSessionNonce } =
    await import("../src/lib/auth");
  const { recordAdminLoginAttempt, listSecurityEvents, classifyDevice, classifyBrowser, classifyOs } =
    await import("../src/lib/audit");
  const { ensureInitialized } = await import("../src/lib/db");

  await ensureInitialized();

  console.log("[creds] wrong password");
  const badRole = await checkAdminCredentials(process.env.ADMIN_EMAIL!, "wrong-password-here");
  if (badRole !== null) fail(`wrong password returned a role: ${badRole}`);
  else pass("wrong password rejected (returns null)");

  console.log("[creds] correct password");
  const role = await checkAdminCredentials(
    process.env.ADMIN_EMAIL!,
    process.env.ADMIN_PASSWORD!
  );
  console.log(`  role=${role}`);
  if (!role) fail("correct password did not authenticate");
  else pass(`correct password authenticated as ${role}`);

  console.log("[creds] token issue + verify round trip");
  const { verifyToken } = await import("../src/lib/auth");
  const nonce = await getAdminSessionNonce(process.env.ADMIN_EMAIL!);
  const token = generateToken(process.env.ADMIN_EMAIL!, role!, nonce);
  const payload = verifyToken(token);
  console.log(`  payload=${JSON.stringify(payload)}`);
  if (!payload) fail("issued token did not verify");
  else if (payload.role !== role) fail(`token role ${payload.role} != ${role}`);
  else pass("issued token verifies with correct role");

  console.log("[audit] record failed + successful attempts");
  await recordAdminLoginAttempt({
    email: process.env.ADMIN_EMAIL!,
    role: null,
    ip: "203.0.113.45",
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
    success: false,
    reason: "invalid_credentials",
  });
  await recordAdminLoginAttempt({
    email: process.env.ADMIN_EMAIL!,
    role: role!,
    ip: "198.51.100.7",
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    success: true,
    reason: "ok",
  });
  pass("recorded one failure and one success");

  console.log("[audit] user-agent classification");
  const desktopUa =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";
  const mobileUa =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
  console.log(`  desktop -> ${classifyDevice(desktopUa)}/${classifyBrowser(desktopUa)}/${classifyOs(desktopUa)}`);
  console.log(`  mobile  -> ${classifyDevice(mobileUa)}/${classifyBrowser(mobileUa)}/${classifyOs(mobileUa)}`);
  if (classifyDevice(desktopUa) !== "desktop") fail("desktop UA misclassified");
  if (classifyDevice(mobileUa) !== "mobile") fail("mobile UA misclassified");
  if (classifyOs(mobileUa) !== "ios") fail("iOS misclassified");
  if (classifyBrowser(desktopUa) !== "chrome") fail("chrome misclassified");

  console.log("[audit] read back from security_audit_log");
  const entries = await listSecurityEvents(20, "admin_login");
  console.log(`  entries=${entries.length}`);
  if (entries.length < 2) fail(`expected >=2 admin_login entries, got ${entries.length}`);
  else {
    const okEntry = entries.find((e) => e.success === 1);
    const badEntry = entries.find((e) => e.success === 0);
    if (okEntry) {
      console.log(
        `  success: actor=${okEntry.actor} role=${okEntry.role} ip=${okEntry.ip_address} device=${okEntry.device} browser=${okEntry.browser} os=${okEntry.os} at=${okEntry.created_at}`
      );
      if (!okEntry.ip_address) fail("success entry missing ip");
      if (!okEntry.browser) fail("success entry missing browser");
      if (!okEntry.created_at) fail("success entry missing timestamp");
    } else fail("no successful entry persisted");
    if (badEntry) {
      console.log(`  failure: reason=${badEntry.reason} ip=${badEntry.ip_address}`);
      if (badEntry.reason !== "invalid_credentials") fail("failure reason not stored");
    } else fail("no failed entry persisted");

    const leaks = entries.some((e) => e.actor.includes(process.env.ADMIN_PASSWORD!));
    if (leaks) fail("password found in access log!");
    else pass("no password material in access log");
    pass(`${entries.length} admin_login rows read back`);
  }

  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("harness error:", e);
  process.exit(1);
});
