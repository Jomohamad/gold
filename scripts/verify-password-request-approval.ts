/**
 * HTTP checks for the second-admin approval flow, end to end:
 * request -> owner approval -> new password works -> old password rejected.
 *
 * Unlike verify-password-requests-http.ts this harness needs a writable database
 * and mutates the second admin's password hash, so it restores the previous hash
 * before exiting.
 *
 *   npx next dev -p 3111
 *   TEST_ORIGIN=http://127.0.0.1:3111 \
 *   TEST_ADMIN_EMAIL=... TEST_ADMIN_PASSWORD=... \
 *   TEST_ADMIN_SECOND_EMAIL=... TEST_ADMIN_SECOND_PASSWORD=... \
 *   npx tsx scripts/verify-password-request-approval.ts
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

const ORIGIN = process.env.TEST_ORIGIN ?? "http://127.0.0.1:3111";
const NEW_PASSWORD = "Approved-Second-Pass-2026!";

async function main() {
  let failures = 0;
  const createdIds: number[] = [];
  const fail = (m: string) => {
    failures += 1;
    console.error(`  FAIL ${m}`);
  };
  const pass = (m: string) => console.log(`  ok   ${m}`);

  const ownerEmail = process.env.TEST_ADMIN_EMAIL;
  const ownerPassword = process.env.TEST_ADMIN_PASSWORD;
  const adminEmail = process.env.TEST_ADMIN_SECOND_EMAIL;
  const adminPassword = process.env.TEST_ADMIN_SECOND_PASSWORD;
  if (!ownerEmail || !ownerPassword || !adminEmail || !adminPassword) {
    console.error(
      "TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD, TEST_ADMIN_SECOND_EMAIL and TEST_ADMIN_SECOND_PASSWORD are required"
    );
    process.exit(1);
  }

  const { getDb, ensureInitialized, getSetting, setSetting } = await import("../src/lib/db");
  await ensureInitialized();
  const db = getDb();
  const hashBefore = (await getSetting("admin_second_password_hash")) ?? "";

  async function call(path: string, token: string, init?: RequestInit) {
    const res = await fetch(`${ORIGIN}${path}`, {
      ...init,
      headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${token}` },
    });
    return { status: res.status, json: await res.json().catch(() => null) };
  }

  async function login(email: string, password: string) {
    const res = await fetch(`${ORIGIN}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, turnstileToken: "test-harness" }),
    });
    return { status: res.status, json: (await res.json().catch(() => null)) as any };
  }

  try {
    console.log("[setup] sign in as owner and second admin");
    const owner = await login(ownerEmail, ownerPassword);
    if (owner.status !== 200) {
      console.error(`  owner login failed: ${owner.status} ${JSON.stringify(owner.json)}`);
      process.exit(1);
    }
    const admin = await login(adminEmail, adminPassword);
    if (admin.status !== 200) {
      console.error(`  second admin login failed: ${admin.status} ${JSON.stringify(admin.json)}`);
      process.exit(1);
    }
    pass("both accounts authenticated");
    const ownerToken = owner.json.token as string;
    const adminToken = admin.json.token as string;

    console.log("[request] the second admin submits a new password");
    const requested = await call("/api/admin/change-password", adminToken, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: adminPassword, newPassword: NEW_PASSWORD }),
    });
    console.log(`  status=${requested.status}`);
    if (requested.status !== 202) {
      fail(`expected 202 while queued, got ${requested.status} ${JSON.stringify(requested.json)}`);
      console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
      process.exit(1);
    }
    const requestId = requested.json.requestId as number;
    createdIds.push(requestId);
    pass("change queued as a pending request");

    console.log("[approval] a duplicate request is refused");
    const duplicate = await call("/api/admin/change-password", adminToken, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: adminPassword, newPassword: NEW_PASSWORD }),
    });
    if (duplicate.status === 409) pass("a second pending request is rejected with 409");
    else fail(`expected 409 for a duplicate request, got ${duplicate.status}`);

    console.log("[approval] the owner approves the request");
    const approved = await call("/api/admin/password-requests", ownerToken, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: requestId, action: "APPROVE" }),
    });
    console.log(`  status=${approved.status}`);
    if (approved.status !== 200 || approved.json?.request?.status !== "APPROVED") {
      fail(`approval failed: ${approved.status} ${JSON.stringify(approved.json)}`);
    } else {
      pass("owner approved the request");
    }

    console.log("[effect] the approved password authenticates");
    const relogin = await login(adminEmail, NEW_PASSWORD);
    if (relogin.status !== 200) {
      fail(`approved password rejected: ${relogin.status} ${JSON.stringify(relogin.json)}`);
    } else {
      pass("new password signs in");
    }

    console.log("[effect] the previous password no longer works");
    const stale = await login(adminEmail, adminPassword);
    if (stale.status === 401) pass("old password rejected after approval");
    else fail(`expected 401 for the old password, got ${stale.status}`);

    console.log("[audit] the decision was recorded in the access log");
    const log = await call("/api/admin/security-log?limit=40", ownerToken);
    const entries = (log.json?.entries ?? []) as any[];
    const decision = entries.find((e) => e.event_type === "admin_password_approved");
    if (!decision) {
      const types = Array.from(new Set(entries.map((e) => e.event_type))).join(", ");
      fail(`no admin_password_approved audit entry (saw: ${types})`);
    } else {
      console.log(
        `  event=${decision.event_type} actor=${decision.actor} target=${decision.target} reason=${decision.reason}`
      );
      pass("approval recorded in the access log");
    }
  } finally {
    console.log("[cleanup] restore the previous second-admin password hash");
    if (hashBefore) {
      await setSetting("admin_second_password_hash", hashBefore);
      const check = await login(adminEmail, adminPassword);
      if (check.status === 200) pass("previous password restored");
      else fail(`could not restore the previous password (login ${check.status})`);
    } else {
      await db.execute(`DELETE FROM settings WHERE key = 'admin_second_password_hash'`);
      pass("no previous hash existed; test hash removed");
    }
    for (const id of createdIds) {
      await db.execute(`DELETE FROM admin_password_requests WHERE id = ?`, [id]);
    }
    console.log(`[cleanup] removed this run's ${createdIds.length} request(s)`);
  }

  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("harness error:", e);
  process.exit(1);
});