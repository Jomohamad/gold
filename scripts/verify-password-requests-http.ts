/**
 * HTTP-level checks for the Owner password-request review API and the access
 * log. Verifies real owner-only authorization over the wire.
 *
 * Turnstile is skipped here only because this harness talks to the API
 * directly; the browser login form still enforces it when configured.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const ORIGIN = process.env.TEST_ORIGIN ?? "http://127.0.0.1:3111";

// The cleanup step writes to the same database as the server, so this process
// needs the same environment the server was started with.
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

async function main() {
  let failures = 0;
  // Only the rows this harness created are removed at the end.
  const createdRequestIds: number[] = [];
  const fail = (m: string) => {
    failures += 1;
    console.error(`  FAIL ${m}`);
  };
  const pass = (m: string) => console.log(`  ok   ${m}`);

  const email = process.env.TEST_ADMIN_EMAIL;
  const password = process.env.TEST_ADMIN_PASSWORD;
  if (!email || !password) {
    console.error("TEST_ADMIN_EMAIL and TEST_ADMIN_PASSWORD are required");
    process.exit(1);
  }

  async function call(path: string, init?: RequestInit) {
    const res = await fetch(`${ORIGIN}${path}`, init);
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  }

  console.log("[auth] obtain an owner session");
  const login = await call("/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, turnstileToken: "test-harness" }),
  });
  console.log(`  status=${login.status} role=${(login.json as any)?.role ?? "-"}`);
  if (login.status !== 200) {
    console.error("  cannot continue without an owner session");
    console.error("  response:", JSON.stringify(login.json));
    process.exit(1);
  }
  const token = (login.json as any).token as string;
  if ((login.json as any).role !== "owner") {
    fail(`expected owner role, got ${(login.json as any).role}`);
  } else {
    pass("owner session issued");
  }
  const auth = { Authorization: `Bearer ${token}` };

  console.log("[security] password-requests requires authentication");
  const anon = await call("/api/admin/password-requests");
  console.log(`  status=${anon.status}`);
  if (anon.status !== 401) fail(`expected 401 without a token, got ${anon.status}`);
  else pass("unauthenticated request rejected");

  console.log("[security] a forged/forged-shaped token is rejected");
  const forged = await call("/api/admin/password-requests", {
    headers: { Authorization: "Bearer not.a.real.jwt" },
  });
  console.log(`  status=${forged.status}`);
  if (forged.status !== 401 && forged.status !== 403) {
    fail(`expected 401/403 for an invalid token, got ${forged.status}`);
  } else {
    pass("invalid token rejected");
  }

  console.log("[password-requests] owner can list requests");
  const list = await call("/api/admin/password-requests", { headers: auth });
  console.log(`  status=${list.status} count=${(list.json as any)?.count}`);
  if (list.status !== 200) fail(`expected 200 for owner, got ${list.status}`);
  else pass("owner can list password requests");
  if ((list.json as any)?.requests?.some((r: any) => r.new_password_hash)) {
    fail("API response leaked a password hash");
  } else {
    pass("API response contains no password hashes");
  }

  console.log("[password-requests] invalid review input is rejected");
  const badAction = await call("/api/admin/password-requests", {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ id: 1, action: "DELETE_EVERYTHING" }),
  });
  if (badAction.status === 400) pass("unknown action rejected with 400");
  else fail(`expected 400 for a bad action, got ${badAction.status}`);

  const badId = await call("/api/admin/password-requests", {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ id: -5, action: "APPROVE" }),
  });
  if (badId.status === 400) pass("invalid id rejected with 400");
  else fail(`expected 400 for a bad id, got ${badId.status}`);

  console.log("[password-requests] reviewing a missing request returns 409");
  const missing = await call("/api/admin/password-requests", {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ id: 999999, action: "APPROVE" }),
  });
  console.log(`  status=${missing.status}`);
  if (missing.status === 409) pass("non-existent request returns 409 (not a silent success)");
  else fail(`expected 409, got ${missing.status}`);

  console.log("[change-password] an admin cannot bypass owner approval");
  // The second admin's own password change must be turned into a pending
  // request (202) rather than applied directly.
  const adminEmail = process.env.TEST_ADMIN_SECOND_EMAIL;
  const adminPassword = process.env.TEST_ADMIN_SECOND_PASSWORD;
  if (adminEmail && adminPassword) {
    const adminLogin = await call("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: adminEmail,
        password: adminPassword,
        turnstileToken: "test-harness",
      }),
    });
    console.log(`  admin login status=${adminLogin.status}`);
    if (adminLogin.status !== 200) {
      fail(`second admin could not sign in: ${adminLogin.status} ${JSON.stringify(adminLogin.json)}`);
    } else {
      const adminAuth = { Authorization: `Bearer ${(adminLogin.json as any).token}` };

      const denied = await call("/api/admin/password-requests", { headers: adminAuth });
      if (denied.status === 403) pass("second admin cannot read the review queue");
      else fail(`expected 403 for a non-owner, got ${denied.status}`);

      const requested = await call("/api/admin/change-password", {
        method: "POST",
        headers: { ...adminAuth, "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: adminPassword,
          newPassword: "Second-Admin-New-2026!",
        }),
      });
      console.log(`  change-password status=${requested.status} body=${JSON.stringify(requested.json)}`);
      if (requested.status === 202) {
        pass("admin password change returned 202 (queued for approval)");
        const id = (requested.json as any)?.requestId as number | undefined;
        if (id) {
          await call("/api/admin/password-requests", {
            method: "POST",
            headers: { ...auth, "Content-Type": "application/json" },
            body: JSON.stringify({ id, action: "REJECT" }),
          });
          const after = await call("/api/admin/password-requests", { headers: auth });
          const stillPending = (after.json as any)?.requests?.some(
            (r: any) => r.id === id && r.status === "PENDING"
          );
          if (stillPending) fail("owner rejection did not take effect");
          else pass("owner rejected the queued request");
          createdRequestIds.push(id);
        }
      } else {
        fail(`expected 202 for an admin change, got ${requested.status}`);
      }
    }
  } else {
    console.log("  skipped: set TEST_ADMIN_SECOND_EMAIL / TEST_ADMIN_SECOND_PASSWORD to run");
  }

  console.log("[access-log] the owner login attempt was recorded");
  const log = await call("/api/admin/security-log?limit=20", { headers: auth });
  console.log(`  status=${log.status} entries=${(log.json as any)?.count}`);
  if (log.status !== 200) fail(`expected 200 for the access log, got ${log.status}`);
  else {
    const entries = (log.json as any).entries ?? [];
    const logins = entries.filter((e: any) => e.event_type === "admin_login");
    console.log(`  admin_login entries=${logins.length}`);
    if (logins.length === 0) fail("this login was not recorded");
    else {
      const mine = logins.find((e: any) => e.success === 1 && e.role === "owner");
      if (!mine) fail("no successful owner login in the access log");
      else {
        console.log(
          `  actor=${mine.actor} role=${mine.role} ip=${mine.ip_address} device=${mine.device} browser=${mine.browser} os=${mine.os}`
        );
        if (!mine.ip_address) fail("access log entry has no IP");
        if (!mine.created_at) fail("access log entry has no timestamp");
        pass("successful owner login recorded with real client details");
      }
      const leaked = entries.some((e: any) => JSON.stringify(e).includes(password));
      if (leaked) fail("password material present in the access log response");
      else pass("access log response contains no password material");
    }
  }

  console.log("[access-log] unauthenticated read is rejected");
  const logAnon = await call("/api/admin/security-log");
  if (logAnon.status === 401) pass("access log requires authentication");
  else fail(`expected 401, got ${logAnon.status}`);

  if (createdRequestIds.length > 0) {
    // Targeted cleanup: only this run's request ids, never the whole table.
    const { getDb, ensureInitialized } = await import("../src/lib/db");
    await ensureInitialized();
    const db = getDb();
    for (const id of createdRequestIds) {
      await db.execute(`DELETE FROM admin_password_requests WHERE id = ?`, [id]);
    }
    console.log(`\n[cleanup] removed this run's ${createdRequestIds.length} request(s)`);
  }

  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("harness error:", e);
  process.exit(1);
});