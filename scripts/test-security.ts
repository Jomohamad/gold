// Security integration harness for the RBAC / session / token / CSRF upgrade.
//
// Runs against a throwaway libSQL file database so it can never touch the real
// workspace data. Every secret is a test-only value set before the application
// modules are loaded; nothing here reads or writes production settings.
//
// Run with: node node_modules/jiti/lib/jiti-cli.mjs scripts/test-security.ts

import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const TEST_DB = join(tmpdir(), "gold-security-upgrade-test.db");
for (const suffix of ["", "-wal", "-shm"]) {
  try {
    rmSync(TEST_DB + suffix);
  } catch {
    // Missing file is fine.
  }
}

process.env.TURSO_DATABASE_URL = "file:" + TEST_DB;
delete process.env.TURSO_AUTH_TOKEN;
process.env.JWT_SECRET = "security-test-jwt-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner@security-test.example";
process.env.ADMIN_PASSWORD = "Owner-Test-Password-1";
process.env.ADMIN_MFA_SECRET_KEY = "0123456789abcdef".repeat(4);
delete process.env.ADMIN_SECOND_EMAIL;
delete process.env.ADMIN_SECOND_PASSWORD;

// The breach check calls an external API. Fail open offline, exactly as the
// production helper does when the network is unavailable.
(globalThis as unknown as { fetch: () => Promise<Response> }).fetch = async () => {
  throw new Error("security test: network disabled");
};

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

function isHttp(value: unknown): value is { status: number } {
  return typeof (value as { status?: unknown } | null)?.status === "number";
}

function fakeRequest(input: {
  method?: string;
  origin?: string;
  host?: string;
  authorization?: string;
  secFetchSite?: string;
  referer?: string;
}) {
  const headers = new Headers();
  if (input.origin !== undefined) headers.set("origin", input.origin);
  if (input.authorization) headers.set("authorization", input.authorization);
  if (input.secFetchSite) headers.set("sec-fetch-site", input.secFetchSite);
  if (input.referer) headers.set("referer", input.referer);
  if (input.host) headers.set("host", input.host);
  return {
    method: input.method ?? "POST",
    headers,
    nextUrl: { host: input.host ?? "egoldlive.com" },
  };
}

async function main() {
  const dbMod = await import("../src/lib/db.ts");
  const password = await import("../src/lib/password.ts");
  const tokens = await import("../src/lib/protected-tokens.ts");
  const sessions = await import("../src/lib/admin-sessions.ts");
  const moderators = await import("../src/lib/moderators.ts");
  const auth = await import("../src/lib/auth.ts");
  const adminAuth = await import("../src/lib/admin-auth.ts");
  const perms = await import("../src/lib/admin-permissions.ts");
  const csrf = await import("../src/lib/csrf.ts");
  const audit = await import("../src/lib/audit.ts");
  const mfa = await import("../src/lib/mfa.ts");

  await dbMod.ensureInitialized();
  const db = dbMod.getDb();

  /* ------------------------------------------------------------------ */
  console.log("\n[Protected one-time tokens]");

  const created = await tokens.createProtectedToken({
    purpose: "admin_password_reset",
    subject: "Staff.Member@Example.com",
    ttlMs: 60_000,
    createdBy: "owner@security-test.example",
    metadata: { public_id: "abc" },
  });

  check("token contains an id and a secret", /^[a-f0-9]{32}\.[A-Za-z0-9_-]+$/.test(created.token));
  const stored = await db.execute(
    "SELECT secret_hash, subject, used_at FROM protected_tokens WHERE id = ?",
    [created.id]
  );
  const secret = created.token.slice(created.token.indexOf(".") + 1);
  check("only a hash of the secret is stored", String(stored.rows[0]?.secret_hash) !== secret);
  check("subject is normalised", String(stored.rows[0]?.subject) === "staff.member@example.com");

  const consumed = await tokens.consumeProtectedToken(created.token, "admin_password_reset");
  check("a valid token is consumed once", consumed?.subject === "staff.member@example.com");
  check(
    "a consumed token cannot be reused",
    (await tokens.consumeProtectedToken(created.token, "admin_password_reset")) === null
  );

  const wrongPurpose = await tokens.createProtectedToken({
    purpose: "admin_password_reset",
    subject: "wrong@example.com",
    ttlMs: 60_000,
  });
  check(
    "a token cannot be used for another purpose",
    (await tokens.consumeProtectedToken(wrongPurpose.token, "member_email_verify")) === null
  );
  check(
    "a wrong-purpose attempt does not burn the token",
    (await tokens.consumeProtectedToken(wrongPurpose.token, "admin_password_reset")) !== null
  );

  const revoked = await tokens.createProtectedToken({
    purpose: "admin_password_reset",
    subject: "revoked@example.com",
    ttlMs: 60_000,
  });
  check("revoking a live token succeeds", (await tokens.revokeProtectedToken(revoked.id)) === true);
  check(
    "a revoked token is rejected",
    (await tokens.consumeProtectedToken(revoked.token, "admin_password_reset")) === null
  );

  const expired = await tokens.createProtectedToken({
    purpose: "admin_password_reset",
    subject: "expired@example.com",
    ttlMs: 60_000,
  });
  await db.execute("UPDATE protected_tokens SET expires_at = ? WHERE id = ?", [
    Date.now() - 1,
    expired.id,
  ]);
  check(
    "an expired token is rejected",
    (await tokens.consumeProtectedToken(expired.token, "admin_password_reset")) === null
  );
  check("malformed tokens are rejected", (await tokens.consumeProtectedToken("nope", "x")) === null);

  /* ------------------------------------------------------------------ */
  console.log("\n[Revocable admin sessions]");

  const session = await sessions.createAdminSession({
    email: "Session.User@Example.com",
    role: "admin",
    nonce: "nonce-1",
  });
  check("a session id is random and opaque", session.id.length >= 32);
  check(
    "a live session validates",
    (await sessions.validateAdminSession(session.id, "session.user@example.com")) === true
  );
  check(
    "a session cannot be used by another account",
    (await sessions.validateAdminSession(session.id, "other@example.com")) === false
  );
  check("revoking one session succeeds", (await sessions.revokeAdminSession(session.id, "logout")) === true);
  check(
    "a revoked session is rejected",
    (await sessions.validateAdminSession(session.id, "session.user@example.com")) === false
  );

  const bulkA = await sessions.createAdminSession({
    email: "bulk@example.com",
    role: "moderator",
    nonce: "n",
  });
  const bulkB = await sessions.createAdminSession({
    email: "bulk@example.com",
    role: "moderator",
    nonce: "n",
  });
  check("account-wide revocation marks every session", (await sessions.revokeAdminSessionsForEmail("bulk@example.com", "test")) >= 2);
  check(
    "all revoked sessions are rejected",
    !(await sessions.validateAdminSession(bulkA.id, "bulk@example.com")) &&
      !(await sessions.validateAdminSession(bulkB.id, "bulk@example.com"))
  );

  /* ------------------------------------------------------------------ */
  console.log("\n[Staff accounts, roles and owner protection]");

  const adminCreated = await moderators.createModerator({
    name: "Admin One",
    email: "Admin.One@Example.com",
    password: "Admin-Password-1",
    permissions: ["news:write", "prices"],
    role: "admin",
    actorEmail: "owner@security-test.example",
  });
  check("owner can create an admin account", adminCreated.ok === true);
  check(
    "created account gets a random public id (not a DB id)",
    adminCreated.ok && /^[a-f0-9]{36}$/.test(adminCreated.publicId ?? "")
  );

  const adminRow = await moderators.findModeratorByEmail("admin.one@example.com");
  check("stored role is admin", adminRow?.role === "admin");
  check(
    "action and legacy grants are stored exactly",
    JSON.stringify(perms.parseModeratorPermissions(adminRow?.permissions_json)) ===
      JSON.stringify(["news:write", "prices"])
  );
  check(
    "admin credentials resolve to the admin role",
    (await auth.checkAdminCredentials("admin.one@example.com", "Admin-Password-1")) === "admin"
  );
  check(
    "wrong credentials are rejected",
    (await auth.checkAdminCredentials("admin.one@example.com", "wrong")) === null
  );
  check(
    "database role resolution matches",
    (await auth.resolveRoleForEmail("admin.one@example.com")) === "admin"
  );

  const forbiddenAdmin = await moderators.createModerator({
    name: "Escalation",
    email: "escalation@example.com",
    password: "Escalation-Password-1",
    permissions: ["news"],
    role: "admin",
    actorEmail: "admin.one@example.com",
  });
  check("an admin cannot create another admin", forbiddenAdmin.ok === false);

  const ownerClash = await moderators.createModerator({
    name: "Owner Clash",
    email: "owner@security-test.example",
    password: "Owner-Clash-Password-1",
    permissions: ["news"],
    actorEmail: "owner@security-test.example",
  });
  check("the owner address cannot become a staff row", ownerClash.ok === false);

  const plainMod = await moderators.createModerator({
    name: "Plain Mod",
    email: "plain.mod@example.com",
    password: "Moderator-Password-1",
    permissions: ["pages"],
    actorEmail: "owner@security-test.example",
  });
  check("owner can create a moderator", plainMod.ok === true);
  check(
    "a moderator keeps the moderator role",
    (await auth.checkAdminCredentials("plain.mod@example.com", "Moderator-Password-1")) ===
      "moderator"
  );

  if (adminCreated.ok && adminCreated.id !== undefined) {
    const promoted = await moderators.updateModerator(
      adminCreated.id,
      { role: "moderator", permissions: ["prices:read"] },
      "owner@security-test.example"
    );
    check("owner can change role and permissions", promoted.ok === true);
    check(
      "role change takes effect on the next lookup",
      (await auth.resolveRoleForEmail("admin.one@example.com")) === "moderator"
    );

    const adminSession = await sessions.createAdminSession({
      email: "admin.one@example.com",
      role: "moderator",
      nonce: await auth.getAdminSessionNonce("admin.one@example.com"),
    });

    const suspended = await moderators.updateModerator(
      adminCreated.id,
      { status: "suspended", suspension_reason: "test" },
      "owner@security-test.example"
    );
    check("owner can suspend staff", suspended.ok === true);
    check(
      "suspension immediately blocks sign-in",
      (await auth.checkAdminCredentials("admin.one@example.com", "Admin-Password-1")) === null
    );
    check(
      "suspension revokes existing sessions",
      (await sessions.validateAdminSession(adminSession.id, "admin.one@example.com")) === false
    );

    await moderators.updateModerator(
      adminCreated.id,
      { status: "active", suspension_reason: "", suspension_expires_at: null },
      "owner@security-test.example"
    );
  }

  // Backward-compatible library contract: existing tests/scripts call
  // updateModerator(id, patch) and deleteModerator(id) without an actor.
  if (plainMod.ok && plainMod.id !== undefined) {
    const noActor = await moderators.updateModerator(plainMod.id, { name: "Renamed Mod" });
    check("direct update without an actor remains supported", noActor.ok === true);
  }

  const disposable = await moderators.createModerator({
    name: "Disposable",
    email: "disposable@example.com",
    password: "Disposable-Password-1",
    permissions: ["faq"],
    actorEmail: "owner@security-test.example",
  });
  if (disposable.ok && disposable.id !== undefined) {
    const deleted = await moderators.deleteModerator(
      disposable.id,
      "owner@security-test.example"
    );
    check("owner can delete staff", deleted.ok === true);
    check(
      "deleted staff can no longer resolve",
      (await moderators.findModeratorByEmail("disposable@example.com")) === null
    );
  }

  // Defensive owner protection: even a legacy row carrying the owner address
  // cannot be edited or deleted through the account-management helpers.
  await db.execute(
    `INSERT INTO moderators
       (public_id, role, name, email, password_hash, permissions_json, is_active, status, nonce, created_at, updated_at)
     VALUES (?, 'moderator', 'Legacy Owner', ?, ?, '["news"]', 1, 'active', ?, datetime('now'), datetime('now'))`,
    [
      "f".repeat(36),
      "owner@security-test.example",
      password.hashPassword("Legacy-Owner-Password-1"),
      password.generateNonce(),
    ]
  );
  const legacyOwner = await moderators.findModeratorByEmail("owner@security-test.example");
  check("legacy owner row is present for the protection test", legacyOwner !== null);
  if (legacyOwner) {
    check(
      "owner row cannot be deleted through the staff path",
      (await moderators.deleteModerator(legacyOwner.id, "owner@security-test.example")).ok === false
    );
    check(
      "owner row cannot be edited through the staff path",
      (await moderators.updateModerator(
        legacyOwner.id,
        { name: "Hijack" },
        "owner@security-test.example"
      )).ok === false
    );
    await db.execute("DELETE FROM moderators WHERE id = ?", [legacyOwner.id]);
  }

  /* ------------------------------------------------------------------ */
  console.log("\n[Token payloads and live session checks]");

  const plainRow = await moderators.findModeratorByEmail("plain.mod@example.com");
  if (plainRow) {
    const nonce = await auth.getAdminSessionNonce("plain.mod@example.com");
    const live = await sessions.createAdminSession({
      email: "plain.mod@example.com",
      role: "moderator",
      nonce,
    });
    const token = auth.generateToken("plain.mod@example.com", "moderator", nonce, live.id);

    const verified = await adminAuth.authenticateToken(token);
    check(
      "a signed token resolves to the live server-side session",
      !isHttp(verified) && verified.role === "moderator" && verified.email === "plain.mod@example.com"
    );
    check(
      "tokens carry a revocable session id",
      auth.verifyToken(token)?.sid === live.id
    );

    const legacyToken = auth.generateToken("plain.mod@example.com", "moderator", nonce);
    const legacyVerified = await adminAuth.authenticateToken(legacyToken);
    check(
      "pre-upgrade tokens without a session id still work through the nonce",
      !isHttp(legacyVerified) && legacyVerified.role === "moderator"
    );

    await sessions.revokeAdminSession(live.id, "test");
    const dead = await adminAuth.authenticateToken(token);
    check("a revoked session id is rejected", isHttp(dead) && dead.status === 401);
  }

  const ownerNonce = await auth.getAdminSessionNonce("owner@security-test.example");
  const ownerToken = auth.generateToken("owner@security-test.example", "owner", ownerNonce);
  const ownerVerified = await adminAuth.authenticateToken(ownerToken);
  check(
    "the environment owner resolves with the full resource permission set",
    !isHttp(ownerVerified) &&
      ownerVerified.role === "owner" &&
      ownerVerified.permissions.size === perms.ALL_ADMIN_PERMISSIONS.length
  );

  // A token cannot mint a role: the email must still resolve server-side.
  const forged = auth.generateToken("ghost@example.com", "owner", "");
  const ghost = await adminAuth.authenticateToken(forged);
  check("an unknown email cannot become owner via a token claim", isHttp(ghost) && ghost.status === 403);

  /* ------------------------------------------------------------------ */
  console.log("\n[CSRF / origin enforcement]");

  check(
    "same-origin unsafe requests are allowed",
    csrf.checkApiRequestOrigin(
      fakeRequest({ origin: "https://egoldlive.com", host: "egoldlive.com" }) as never,
      "/api/admin/prices"
    ) === null
  );
  const crossOrigin = csrf.checkApiRequestOrigin(
    fakeRequest({ origin: "https://evil.example", host: "egoldlive.com" }) as never,
    "/api/admin/prices"
  );
  check("cross-origin unsafe requests are rejected", crossOrigin?.status === 403);
  const nullOrigin = csrf.checkApiRequestOrigin(
    fakeRequest({ origin: "null", host: "egoldlive.com" }) as never,
    "/api/admin/prices"
  );
  check("a null Origin is rejected", nullOrigin?.status === 403);
  const fetchSite = csrf.checkApiRequestOrigin(
    fakeRequest({ secFetchSite: "cross-site", host: "egoldlive.com" }) as never,
    "/api/admin/prices"
  );
  check("Sec-Fetch-Site cross-site is rejected", fetchSite?.status === 403);
  const referer = csrf.checkApiRequestOrigin(
    fakeRequest({ referer: "https://evil.example/x", host: "egoldlive.com" }) as never,
    "/api/admin/prices"
  );
  check("a cross-origin Referer is rejected", referer?.status === 403);
  check(
    "Bearer-token requests are exempt",
    csrf.checkApiRequestOrigin(
      fakeRequest({
        origin: "https://evil.example",
        host: "egoldlive.com",
        authorization: "Bearer abc.def.ghi",
      }) as never,
      "/api/admin/prices"
    ) === null
  );
  check(
    "safe methods are exempt",
    csrf.checkApiRequestOrigin(
      fakeRequest({ method: "GET", origin: "https://evil.example", host: "egoldlive.com" }) as never,
      "/api/admin/prices"
    ) === null
  );
  check(
    "cron/webhook callbacks are exempt",
    csrf.checkApiRequestOrigin(
      fakeRequest({ origin: "https://evil.example", host: "egoldlive.com" }) as never,
      "/api/cron/reports"
    ) === null
  );

  /* ------------------------------------------------------------------ */
  console.log("\n[Audit log sanitisation]");

  await audit.recordSecurityEvent({
    eventType: "security_test_event",
    actor: "admin.one@example.com",
    role: "moderator",
    success: true,
    target: "public-id",
    metadata: { password: "must-not-persist", sessionToken: "must-not-persist", action: "ok" },
  });
  const log = await audit.listSecurityEvents(20, "security_test_event");
  const entry = log[0];
  check("audit events are persisted", entry?.event_type === "security_test_event");
  check("the audit row records the actor and role", entry?.actor === "admin.one@example.com" && entry?.role === "moderator");
  check(
    "secret-looking metadata is stripped",
    !String(entry?.metadata_json ?? "").includes("must-not-persist") &&
      String(entry?.metadata_json ?? "").includes('"action":"ok"')
  );

  /* ------------------------------------------------------------------ */
  console.log("\n[MFA is opt-in — never forced]");

  // Even with the legacy policy keys flipped ON, no role may be forced into
  // enrolling: only an ACTIVE enrollment demands the second step at login.
  const prevOwnerReq = await dbMod.getSetting("mfa_required_for_owner");
  const prevModReq = await dbMod.getSetting("mfa_required_for_moderators");
  await dbMod.setSetting("mfa_required_for_owner", "1");
  await dbMod.setSetting("mfa_required_for_moderators", "1");

  const freshOwner = "mfa.fresh.owner@security-test.example";
  const freshAdmin = "mfa.fresh.admin@security-test.example";
  const freshMod = "mfa.fresh.mod@security-test.example";
  check(
    "fresh owner is not MFA-required even with the legacy key on",
    (await mfa.loginMfaDecision("owner", freshOwner)).required === false
  );
  check(
    "fresh admin and moderator are not MFA-required either",
    (await mfa.loginMfaDecision("admin", freshAdmin)).required === false &&
      (await mfa.loginMfaDecision("moderator", freshMod)).required === false
  );
  check(
    "fresh member is not MFA-required",
    (await mfa.loginMfaDecision("user", "mfa.fresh.user@security-test.example")).required === false
  );

  const freshStatus = await mfa.getMfaStatus("owner", freshOwner);
  check("MFA status carries no forcing flag", !("required" in freshStatus));

  const ownerStart = await mfa.startMfaEnrollment("owner", freshOwner);
  check("voluntary owner enrollment starts", ownerStart.ok === true, ownerStart.ok ? "" : ownerStart.error);
  if (ownerStart.ok) {
    const ownerCode = mfa.currentTotp(ownerStart.setup.secret);
    check(
      "pending enrollment does not demand a step yet",
      (await mfa.loginMfaDecision("owner", freshOwner)).required === false
    );
    check(
      "confirm activates the enrollment",
      (await mfa.confirmMfaEnrollment("owner", freshOwner, ownerCode)).ok === true
    );
    check(
      "enrolled owner must pass the second step at login",
      (await mfa.loginMfaDecision("owner", freshOwner)).required === true
    );
    check(
      "owner may disable their own enrollment at any time",
      (await mfa.disableMfa("owner", freshOwner, ownerCode)).ok === true
    );
    check(
      "disabled owner signs in with the password alone",
      (await mfa.loginMfaDecision("owner", freshOwner)).required === false
    );
  }

  await dbMod.setSetting("mfa_required_for_owner", prevOwnerReq ?? "1");
  await dbMod.setSetting("mfa_required_for_moderators", prevModReq ?? "0");

  /* ------------------------------------------------------------------ */
  console.log("\n[Existing data compatibility]");

  const tableCheck = await db.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('moderators','settings','gold_prices','users','security_audit_log','admin_sessions','protected_tokens')"
  );
  const tables = new Set(tableCheck.rows.map((row) => String(row.name)));
  for (const name of [
    "moderators",
    "settings",
    "gold_prices",
    "users",
    "security_audit_log",
    "admin_sessions",
    "protected_tokens",
  ]) {
    check(`existing table preserved: ${name}`, tables.has(name));
  }

  const publicIdIndex = await db.execute(
    "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_moderators_public_id'"
  );
  check("staff public-id index exists", publicIdIndex.rows.length === 1);

  return { passed, failed };
}

main()
  .then(({ passed: ok, failed: bad }) => {
    console.log(`\n${ok} passed, ${bad} failed`);
    if (bad > 0) process.exitCode = 1;
  })
  .catch((error) => {
    console.error("security harness crashed:", error);
    process.exitCode = 1;
  });
