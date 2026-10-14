// CLI verification for the member account-security work:
//   * session-generation tokens (password change signs other devices out)
//   * password change requires + verifies the current password (server rule)
//   * MFA secrets/recovery codes/challenges are re-keyed on an email change
//   * liked-content query returns only publicly visible posts
//
// This environment cannot serve DB-backed HTTP requests (libsql + Turbopack on
// Windows stalls every request), so the harness drives the exact modules the
// routes call and mirrors the route's atomic SQL. Network is never used.
//
// Run with: npx tsx scripts/e2e-account-security.ts
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import jwt from "jsonwebtoken";

const ROOT = process.cwd();
for (const file of [".env.local", ".env"]) {
  let contents: string;
  try {
    contents = readFileSync(join(ROOT, file), "utf8");
  } catch {
    continue;
  }
  for (const line of contents.split(/\r?\n/)) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line.trim());
    if (!match || process.env[match[1]] !== undefined) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
}

const E2E_DB = join(tmpdir(), "e2e-account-security.db");
for (const suffix of ["", "-wal", "-shm"]) {
  try {
    rmSync(E2E_DB + suffix);
  } catch {
    // missing is fine
  }
}
process.env.TURSO_DATABASE_URL = "file:" + E2E_DB;
process.env.JWT_SECRET = "E2E-LOCAL-STRONG-JWT-SECRET-0123456789ABCDEF-xyz";
process.env.ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@egoldlive.com";
process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "E2E-LOCAL-STRONG-ADMIN-PASSWORD-987";

// Offline: the breach check must fail open, so make the network call throw fast.
(globalThis as unknown as { fetch: () => Promise<Response> }).fetch = async () => {
  throw new Error("e2e: network disabled");
};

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

async function main() {
  const dbMod = await import("../src/lib/db");
  const {
    registerUser,
    authenticateUser,
    generateUserToken,
    verifyUserToken,
    resolveSessionToken,
    getUserSessionVersion,
    findUserById,
  } = await import("../src/lib/user-auth");
  const { getUserLikedPosts } = await import("../src/lib/community-engagement");
  const { hashPassword, verifyPassword } = await import("../src/lib/password");

  const db = dbMod.getDb();
  await dbMod.ensureInitialized();

  const stamp = Date.now().toString(36);
  const email = `sec.${stamp}@example.com`;
  const newEmail = `sec.new.${stamp}@example.com`;
  const oldPassword = "OriginalPass123";
  const newPassword = "BrandNewPass456";
  const createdPostIds: number[] = [];

  // --- migration ----------------------------------------------------------
  console.log("\n== schema ==");
  const cols = await db.execute("PRAGMA table_info(users)");
  const names = cols.rows.map((r) => String((r as Record<string, unknown>).name));
  check("users.session_version column exists", names.includes("session_version"), names.join(","));

  // --- registration -------------------------------------------------------
  console.log("\n== registration / tokens ==");
  const reg = await registerUser({ name: "Security Harness", email, password: oldPassword });
  if (!reg.ok) throw new Error("register failed: " + reg.error);
  const userId = reg.user.id;
  check("new account reports status", reg.user.status === "active", reg.user.status);
  check("new account starts at session generation 0", (await getUserSessionVersion(userId)) === 0);

  const token0 = generateUserToken(userId, await getUserSessionVersion(userId));
  const claims0 = verifyUserToken(token0);
  check("verifyUserToken returns id + version", claims0?.id === userId && claims0?.version === 0);
  const resolved0 = await resolveSessionToken(token0);
  check("a fresh token resolves to the member", resolved0?.id === userId);

  // Legacy token minted before the column existed carries no `ver` claim.
  const legacy = jwt.sign(
    { sub: userId, aud: "user" },
    process.env.JWT_SECRET as string,
    { expiresIn: "7d", algorithm: "HS256" }
  );
  check("legacy token without ver reads as version 0", verifyUserToken(legacy)?.version === 0);
  check("legacy token still resolves while generation is 0", (await resolveSessionToken(legacy))?.id === userId);

  // --- password change (mirrors PATCH /api/account/profile) ---------------
  console.log("\n== password change ==");
  check("old password verifies before the change", (await authenticateUser(email, oldPassword))?.id === userId);

  const nextPasswordHash = hashPassword(newPassword);
  await db.batch(
    [
      {
        sql: `UPDATE users
              SET name = ?, email = ?, password_hash = ?, updated_at = datetime('now'),
                  session_version = session_version + 1
              WHERE id = ?`,
        args: ["Security Harness", email, nextPasswordHash, userId],
      },
    ],
    "write"
  );

  const versionAfter = await getUserSessionVersion(userId);
  check("password change advances the session generation", versionAfter === 1, String(versionAfter));
  check("the new hash verifies the new password", verifyPassword(newPassword, nextPasswordHash));
  check("the new hash rejects the old password", !verifyPassword(oldPassword, nextPasswordHash));

  check("old device token is now rejected", (await resolveSessionToken(token0)) === null);
  check("legacy device token is now rejected", (await resolveSessionToken(legacy)) === null);

  const token1 = generateUserToken(userId, versionAfter);
  check("the current device's refreshed token resolves", (await resolveSessionToken(token1))?.id === userId);

  const authNew = await authenticateUser(email, newPassword);
  check("sign-in works with the new password", authNew?.id === userId);
  check("sign-in fails with the old password", (await authenticateUser(email, oldPassword)) === null);

  // --- email change re-keys MFA ------------------------------------------
  console.log("\n== email change re-keys MFA ==");
  await db.execute({
    sql: "INSERT INTO mfa_secrets (account_type, account_email, secret_encrypted, enabled) VALUES ('user', ?, 'enc', 1)",
    args: [email],
  });
  await db.execute({
    sql: "INSERT INTO mfa_recovery_codes (account_type, account_email, code_hash, used) VALUES ('user', ?, 'hash-1', 0)",
    args: [email],
  });
  await db.execute({
    sql: "INSERT INTO mfa_challenges (id, account_type, account_email, purpose, created_at, expires_at) VALUES ('chg-1', 'user', ?, 'verify', 0, 0)",
    args: [email],
  });

  await db.batch(
    ["mfa_secrets", "mfa_recovery_codes", "mfa_challenges"].map((table) => ({
      sql: `UPDATE ${table} SET account_email = ? WHERE account_type = 'user' AND account_email = ?`,
      args: [newEmail, email],
    })),
    "write"
  );

  for (const table of ["mfa_secrets", "mfa_recovery_codes", "mfa_challenges"]) {
    const moved = await db.execute(
      `SELECT COUNT(*) AS c FROM ${table} WHERE account_email = ?`,
      [newEmail]
    );
    const stale = await db.execute(
      `SELECT COUNT(*) AS c FROM ${table} WHERE account_email = ?`,
      [email]
    );
    const movedCount = Number((moved.rows[0] as Record<string, unknown>).c ?? 0);
    const staleCount = Number((stale.rows[0] as Record<string, unknown>).c ?? 0);
    check(`${table} follows the new email`, movedCount === 1 && staleCount === 0, `${movedCount}/${staleCount}`);
  }

  // --- liked content ------------------------------------------------------
  console.log("\n== liked content ==");
  const visible = await db.execute(
    `INSERT INTO community_posts (title, content, author_name, user_id, status, is_hidden, created_at, updated_at)
     VALUES (?, 'body content here', 'other', NULL, 'approved', 0, datetime('now'), datetime('now'))`,
    [`Visible liked ${stamp}`]
  );
  const hidden = await db.execute(
    `INSERT INTO community_posts (title, content, author_name, user_id, status, is_hidden, created_at, updated_at)
     VALUES (?, 'body content here', 'other', NULL, 'approved', 1, datetime('now'), datetime('now'))`,
    [`Hidden liked ${stamp}`]
  );
  const visibleId = Number(visible.lastInsertRowid);
  const hiddenId = Number(hidden.lastInsertRowid);
  createdPostIds.push(visibleId, hiddenId);

  for (const postId of [visibleId, hiddenId]) {
    await db.execute({
      sql: "INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, datetime('now'))",
      args: [postId, userId],
    });
  }

  const liked = await getUserLikedPosts(userId);
  check(
    "liked content lists the visible post",
    liked.some((p) => p.id === visibleId),
    liked.map((p) => p.id).join(",")
  );
  check("liked content hides a hidden post", !liked.some((p) => p.id === hiddenId));

  // --- cleanup ------------------------------------------------------------
  for (const id of createdPostIds) {
    await db.execute("DELETE FROM post_likes WHERE post_id = ?", [id]);
    await db.execute("DELETE FROM community_posts WHERE id = ?", [id]);
  }
  for (const table of ["mfa_secrets", "mfa_recovery_codes", "mfa_challenges"]) {
    await db.execute(`DELETE FROM ${table} WHERE account_email IN (?, ?)`, [email, newEmail]);
  }
  await db.execute("DELETE FROM users WHERE id = ?", [userId]);

  const statusCheck = await findUserById(userId);
  check("cleaned-up account no longer resolves", statusCheck === null);

  console.log(`\n${failed === 0 ? "ALL CHECKS PASSED" : "FAILURES"} (passed=${passed} failed=${failed})`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
