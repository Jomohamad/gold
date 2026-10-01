import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
process.env.JWT_SECRET =
  process.env.JWT_SECRET ?? "kJ8vQz2mNpXwR4tYbC7dF1gH6sA0uE3iO5nL8pW9qR2tY";
process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "Str0ng-Admin-Pass!2026";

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
  const fail = (m: string) => {
    failures += 1;
    console.error(`  FAIL ${m}`);
  };
  const pass = (m: string) => console.log(`  ok   ${m}`);

  const { getDb, ensureInitialized, getSetting } = await import("../src/lib/db");
  const {
    createAdminPasswordRequest,
    listAdminPasswordRequests,
    approveAdminPasswordRequest,
    rejectAdminPasswordRequest,
    checkAdminCredentials,
  } = await import("../src/lib/auth");

  await ensureInitialized();
  const db = getDb();

  // roleForEmail only recognises ADMIN_EMAIL (owner) and ADMIN_SECOND_EMAIL
  // (admin). The second account must be configured for its password to be
  // testable, otherwise checkAdminCredentials correctly returns null.
  const ownerEmail = process.env.ADMIN_EMAIL || "admin@goldprices.eg";
  const managerEmail = process.env.ADMIN_SECOND_EMAIL || "manager@goldprices.eg";
  process.env.ADMIN_SECOND_EMAIL = managerEmail;
  console.log(`[config] owner=${ownerEmail} second=${managerEmail}`);

  // Snapshot the current manager hash so we can prove rejection does not change it.
  const hashBefore = (await getSetting("admin_second_password_hash")) ?? "";

  // Only these request ids are deleted during cleanup.
  const createdIds: number[] = [];

  console.log("[requests] create a pending request");
  const created = await createAdminPasswordRequest(managerEmail, "Manager-New-Pass-2026!");
  createdIds.push(created.id);
  console.log(`  id=${created.id} email=${created.admin_email} status=${created.status}`);
  if (created.status !== "PENDING") fail(`expected PENDING, got ${created.status}`);
  else pass("request created as PENDING");
  if (created.new_password_hash !== "") fail("hash leaked in the returned row");
  else pass("password hash never exposed");

  console.log("[requests] pending list excludes history by default");
  const pending = await listAdminPasswordRequests(true);
  console.log(`  pending=${pending.length}`);
  if (!pending.some((r) => r.id === created.id)) fail("new request missing from pending list");
  else pass("new request appears in the pending list");

  console.log("[requests] reject must not change the stored password");
  const rejected = await rejectAdminPasswordRequest(created.id, ownerEmail);
  console.log(`  status=${rejected?.status} by=${rejected?.reviewed_by}`);
  if (rejected?.status !== "REJECTED") fail(`expected REJECTED, got ${rejected?.status}`);
  else pass("request rejected");
  const hashAfterReject = (await getSetting("admin_second_password_hash")) ?? "";
  if (hashAfterReject !== hashBefore) fail("rejecting a request modified the password hash!");
  else pass("rejection left the password hash untouched");

  console.log("[requests] approve applies the new password");
  const created2 = await createAdminPasswordRequest(managerEmail, "Manager-New-Pass-2026!");
  createdIds.push(created2.id);
  const approved = await approveAdminPasswordRequest(created2.id, ownerEmail);
  console.log(`  status=${approved?.status}`);
  if (approved?.status !== "APPROVED") fail(`expected APPROVED, got ${approved?.status}`);
  else pass("request approved");

  const hashAfterApprove = (await getSetting("admin_second_password_hash")) ?? "";
  if (hashAfterApprove === hashBefore) fail("approval did not change the stored hash");
  else pass("approval applied a new password hash");

  console.log("[auth] the approved password actually authenticates");
  const managerRole = await checkAdminCredentials(managerEmail, "Manager-New-Pass-2026!");
  console.log(`  role=${managerRole}`);
  if (!managerRole) fail("approved password does not authenticate");
  else pass("approved password authenticates");

  console.log("[requests] a reviewed request cannot be replayed");
  const replay = await approveAdminPasswordRequest(created2.id, ownerEmail);
  if (replay !== null) fail("an already-approved request was processed a second time");
  else pass("already-reviewed request is not re-processed");

  console.log("[requests] expired/non-existent ids are refused");
  const missing = await approveAdminPasswordRequest(999999, ownerEmail);
  if (missing !== null) fail("a non-existent request id was approved");
  else pass("non-existent request id returns null");

  // Audit logging for review decisions lives in the API route (it records the
  // authenticated requester), not in the lib functions exercised above. That is
  // covered by the HTTP-level check in verify-password-requests-http.ts.

  console.log("[cleanup] restore the previous manager hash");
  const { setSetting } = await import("../src/lib/db");
  if (hashBefore) {
    await setSetting("admin_second_password_hash", hashBefore);
    const restored = await checkAdminCredentials(managerEmail, "Manager-New-Pass-2026!");
    if (restored) fail("restored hash still accepts the test password");
    else pass("previous hash restored and test password rejected again");
  } else {
    await db.execute(`DELETE FROM settings WHERE key = 'admin_second_password_hash'`);
    pass("no previous hash existed; test hash removed");
  }

  // Only the rows this harness created are removed, so a real pending request
  // in the same database is never destroyed by a verification run.
  for (const id of createdIds) {
    await db.execute(`DELETE FROM admin_password_requests WHERE id = ?`, [id]);
  }
  pass(`removed only this run's ${createdIds.length} request(s)`);

  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("harness error:", e);
  process.exit(1);
});