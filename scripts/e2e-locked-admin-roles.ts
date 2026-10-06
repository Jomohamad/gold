// E2E verification for the locked Admin Panel permission system.
//
// This environment cannot serve DB-backed HTTP requests (libsql + Turbopack on
// Windows stalls every request >= 60-120s), so this harness drives the exact
// modules the routes use and mirrors each guard's decision logic:
//   - login            -> checkAdminCredentials + getAdminSessionNonce + generateToken/verifyToken
//   - authenticate     -> resolveRoleFromPayload + nonce + moderatorIsBlocked (== authenticatePayload)
//   - requirePermission/requireOwner -> same session, then permission/role check
//   - /admin/access    -> isOwnerOnlyAdminPath + permissionForAdminPath
//   - /admin/settings  -> permissionForSettingKey (route's own mapping) + writable/sensitive keys
//   - /admin/users     -> the same SELECT/PATCH SQL the route runs
//   - /admin/faq       -> seed/list/update through db.ts
//
// Run with: npx tsx scripts/e2e-locked-admin-roles.ts
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Resolve .env files next to the script. `process.cwd()` keeps this portable
// across tsx (ESM) and plain-node CJS bundles (neither guarantees import.meta/__dirname).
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
    if (!match) continue;
    if (process.env[match[1]] !== undefined) continue;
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

// Fresh, throwaway database in the OS temp dir every run: never touches
// local.db, any live server file, or the repository. Removed first so
// repeated runs stay deterministic.
const E2E_DB = join(tmpdir(), "e2e-locked-admin-roles.db");
for (const suffix of ["", "-wal", "-shm"]) {
  try {
    rmSync(E2E_DB + suffix);
  } catch {
    // missing is fine
  }
}

// Isolated, throwaway database: never touches local.db or any live server file.
process.env.TURSO_DATABASE_URL = "file:" + E2E_DB;
process.env.JWT_SECRET = "E2E-LOCAL-STRONG-JWT-SECRET-0123456789ABCDEF-xyz";
process.env.ADMIN_PASSWORD = "E2E-LOCAL-STRONG-ADMIN-PASSWORD-987";
process.env.ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@egoldlive.com";
delete process.env.ADMIN_SECOND_EMAIL;
delete process.env.ADMIN_SECOND_PASSWORD;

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

// Copies /api/admin/settings/route.ts permissionForSettingKey exactly.
// - analytics toggle -> analytics, calculator toggles -> calculators,
//   page toggles -> pages, everything else -> settings.
function permissionForSettingKey(key: string): string {
  if (key === "admin_analytics_enabled") return "analytics";
  if (key === "page_calculators_enabled" || (key.startsWith("calculator_") && key.endsWith("_enabled"))) {
    return "calculators";
  }
  if (/^page_[a-z0-9_]+_enabled$/.test(key)) return "pages";
  return "settings";
}

interface AuthDecision {
  status: number;
  role?: string;
  email?: string;
  perms?: Set<string>;
}

async function main() {
  // Load every app module BEFORE any ensureInitialized() call. seedDefaultData()
  // dynamically imports "./moderators" on first init; if that import runs while
  // the db module is still mid-init it deadlocks on this box (the import hangs
  // forever and Node exits cleanly with no pending handles). Pre-importing the
  // modules here guarantees the dynamic import resolves from the module cache.
  const { registerUser, authenticateUser, emailIsTaken, userIsBlocked } = await import("../src/lib/user-auth");
  const { listFaqItems, updateFaqItem, seedFaqItemsIfEmpty, getDb, ensureInitialized } = await import("../src/lib/db");
  const { DEFAULT_FAQ_SEED } = await import("../src/lib/faq");
  const { checkAdminCredentials, generateToken, verifyToken, getAdminSessionNonce, resolveRoleFromPayload, updateAdminPassword } =
    await import("../src/lib/auth");
  const {
    createModerator,
    updateModerator,
    deleteModerator,
    listModerators,
    findModeratorByEmail,
    changeModeratorPassword,
    moderatorIsBlocked,
  } = await import("../src/lib/moderators");
  const { ALL_ADMIN_PERMISSIONS, parseModeratorPermissions, permissionForAdminPath, isOwnerOnlyAdminPath, hasPermission } =
    await import("../src/lib/admin-permissions");
  const { isWritableSettingKey, isSensitiveSettingKey } = await import("../src/lib/settings-keys");

  await ensureInitialized();

  const OWNER_EMAIL = process.env.ADMIN_EMAIL!.toLowerCase().trim();
  const OWNER_PASS = process.env.ADMIN_PASSWORD!;
  const MOD_EMAIL = "e2e.mod.cli@example.com";
  const MOD_PASS = "Mod-1234567890-abc";
  const MOD_NEW = "Mod-0987654321-xyz";
  const USR_EMAIL = "e2e.usr.cli@example.com";
  const USR_PASS = "User-1234567890-abc";

  // Mirror of authenticatePayload() in admin-auth.ts (minus headers/cookies).
  async function emulateAuthenticate(token: string | null): Promise<AuthDecision> {
    if (!token) return { status: 401 };
    const payload = verifyToken(token);
    if (!payload) return { status: 401 };
    const role = await resolveRoleFromPayload(payload);
    if (!role) return { status: 403 };
    const expectedNonce = await getAdminSessionNonce(payload.email);
    if (expectedNonce && payload.nonce !== expectedNonce) return { status: 401 };
    let perms: Set<string>;
    if (role === "owner") {
      perms = new Set<string>(ALL_ADMIN_PERMISSIONS);
    } else {
      const mod = await findModeratorByEmail(payload.email);
      if (!mod || moderatorIsBlocked(mod)) return { status: 403 };
      perms = new Set<string>(parseModeratorPermissions(mod.permissions_json));
    }
    return { status: 200, role, email: payload.email, perms };
  }

  async function emulateRequirePermission(token: string | null, permission: string): Promise<number> {
    const s = await emulateAuthenticate(token);
    if (s.status !== 200) return s.status;
    if (s.role === "owner") return 200;
    return s.perms!.has(permission) ? 200 : 403;
  }
  async function emulateRequireOwner(token: string | null): Promise<number> {
    const s = await emulateAuthenticate(token);
    if (s.status !== 200) return s.status;
    return s.role === "owner" ? 200 : 403;
  }
  async function accessDecision(token: string | null, path: string): Promise<{ status: number; allowed?: boolean }> {
    const s = await emulateAuthenticate(token);
    if (s.status !== 200) return { status: s.status };
    if (s.role === "owner") return { status: 200, allowed: true };
    if (isOwnerOnlyAdminPath(path)) return { status: 200, allowed: false };
    const required = permissionForAdminPath(path);
    if (required === null) return { status: 200, allowed: true };
    return { status: 200, allowed: s.perms!.has(required) };
  }
  function settingsDecision(key: string, isOwner: boolean, perms: Set<string>): number {
    if (isSensitiveSettingKey(key) || !isWritableSettingKey(key)) return 400;
    if (!isOwner && !perms.has(permissionForSettingKey(key))) return 403;
    return 200;
  }

  // S1 — Owner login
  const ownerRole = await checkAdminCredentials(OWNER_EMAIL, OWNER_PASS);
  check("S1 owner login resolves role", ownerRole === "owner", "role=" + ownerRole);
  const ownerNonce = await getAdminSessionNonce(OWNER_EMAIL);
  const ownerTok = generateToken(OWNER_EMAIL, "owner", ownerNonce);
  check("S1 owner token issues + verifies", verifyToken(ownerTok) !== null);

  // S2 — Owner page access /admin
  const aRoot = await accessDecision(ownerTok, "/admin");
  check("S2 owner /admin access allowed", aRoot.status === 200 && aRoot.allowed === true, "allowed=" + aRoot.allowed);

  // S3 — Owner can list moderators
  check("S3 moderators listed", Array.isArray(await listModerators()));

  // S4 — Owner creates a moderator
  const created = await createModerator({ name: "E2E Mod", email: MOD_EMAIL, password: MOD_PASS, permissions: ["announcements", "faq"] });
  if (!created.ok) {
    console.log(`  FAIL  S4 create moderator  error=${created.error}`);
    failed += 1;
    return;
  }
  if (created.id === undefined) {
    console.log("  FAIL  S4 create moderator  missing id");
    failed += 1;
    return;
  }
  const createdId = created.id;
  console.log(`  PASS  S4 create moderator  id=${createdId}`);

  // S5 — Moderator login
  const modRole = await checkAdminCredentials(MOD_EMAIL, MOD_PASS);
  check("S5 moderator login", modRole === "moderator", "role=" + modRole);
  const modNonce = await getAdminSessionNonce(MOD_EMAIL);
  const modTok = generateToken(MOD_EMAIL, "moderator", modNonce);

  // S6 — Has announcements access / S7 — lacks news + dashboard
  const aAn = await accessDecision(modTok, "/admin/announcements");
  check("S6 mod announcements allowed", aAn.status === 200 && aAn.allowed === true, "allowed=" + aAn.allowed);
  const aNews = await accessDecision(modTok, "/admin/news");
  check("S7a mod news denied", aNews.status === 200 && aNews.allowed === false, "allowed=" + aNews.allowed);
  const aDash = await accessDecision(modTok, "/admin");
  check("S7b mod dashboard denied", aDash.status === 200 && aDash.allowed === false, "allowed=" + aDash.allowed);

  // S8/S9/S10 — direct API permissions
  check("S8 mod news API 403", (await emulateRequirePermission(modTok, "news")) === 403);
  check("S9 mod announcements API 200", (await emulateRequirePermission(modTok, "announcements")) === 200);
  check("S10 mod users API 403", (await emulateRequirePermission(modTok, "users")) === 403);

  // S11 — Owner suspends -> immediate revoke on the existing token
  const susp = await updateModerator(createdId, { status: "suspended", suspension_reason: "e2e", suspension_expires_at: null });
  check("S11a suspend moderator", susp.ok === true);
  check("S11b suspended mod token revoked immediately", (await emulateRequirePermission(modTok, "announcements")) === 403);

  // S12 — Suspended moderator login denied
  check("S12 suspended mod login rejected", (await checkAdminCredentials(MOD_EMAIL, MOD_PASS)) === null);

  // S13 — Expired suspension auto-restores
  const past = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  await updateModerator(createdId, { status: "suspended", suspension_reason: "e2e-expired", suspension_expires_at: past });
  check("S13a mod login after expiry", (await checkAdminCredentials(MOD_EMAIL, MOD_PASS)) === "moderator");
  check("S13b mod token works after expiry", (await emulateRequirePermission(modTok, "announcements")) === 200);

  // S14 — Moderator changes own password -> own nonce rotates, old token dies
  const pw = await changeModeratorPassword(MOD_EMAIL, MOD_EMAIL, MOD_NEW);
  check("S14a change password ok", pw.ok === true);
  check("S14b new password login", (await checkAdminCredentials(MOD_EMAIL, MOD_NEW)) === "moderator");
  check("S14c old password rejected", (await checkAdminCredentials(MOD_EMAIL, MOD_PASS)) === null);
  check("S14d old token revoked (nonce rotated)", (await emulateRequirePermission(modTok, "announcements")) === 401);
  const modTok2 = generateToken(MOD_EMAIL, "moderator", await getAdminSessionNonce(MOD_EMAIL));
  check("S14e new session works", (await emulateRequirePermission(modTok2, "announcements")) === 200);
  await changeModeratorPassword(MOD_EMAIL, MOD_EMAIL, MOD_PASS);
  check("S14f revert password", (await checkAdminCredentials(MOD_EMAIL, MOD_PASS)) === "moderator");

  // S15 — Settings permission gate
  const modNow = await findModeratorByEmail(MOD_EMAIL);
  const modPerm = new Set<string>(modNow ? parseModeratorPermissions(modNow.permissions_json) : []);
  check("S15a mod settings POST 403", settingsDecision("page_calculators_enabled", false, modPerm) === 403);
  check("S15b owner settings POST accepted", settingsDecision("page_calculators_enabled", true, new Set<string>(ALL_ADMIN_PERMISSIONS)) === 200);
  check("S15c writable keys visible to owner", isWritableSettingKey("page_calculators_enabled") && !isSensitiveSettingKey("page_calculators_enabled"));
  check("S15d sensitive key rejected for owner too", settingsDecision("security_token_nonce", true, new Set<string>(ALL_ADMIN_PERMISSIONS)) === 400);

  // S16 — Permission change takes effect immediately
  const modTokS16 = generateToken(MOD_EMAIL, "moderator", await getAdminSessionNonce(MOD_EMAIL));
  await updateModerator(createdId, { permissions: ["announcements", "faq", "news"] });
  const aNews2 = await accessDecision(modTokS16, "/admin/news");
  check("S16a grant news -> allowed", aNews2.status === 200 && aNews2.allowed === true, "allowed=" + aNews2.allowed);
  check("S16b news API 200", (await emulateRequirePermission(modTokS16, "news")) === 200);
  await updateModerator(createdId, { permissions: ["announcements", "faq"] });
  const aNews3 = await accessDecision(modTokS16, "/admin/news");
  check("S16c revoke news -> denied again", aNews3.status === 200 && aNews3.allowed === false, "allowed=" + aNews3.allowed);

  // S17 — Unauthenticated + destroyed account
  check("S17a missing token -> 401", (await emulateRequirePermission(null, "announcements")) === 401);
  check("S17b owner-only guard on unauthenticated -> 401", (await emulateRequireOwner(null)) === 401);
  await deleteModerator(createdId);
  check("S17c deleted moderator token -> 403 (no longer authorized)", (await emulateRequirePermission(modTok2, "announcements")) === 403);
  check("S17d deleted moderator login rejected", (await checkAdminCredentials(MOD_EMAIL, MOD_PASS)) === null);

  // S18 — Moderator cannot manage moderators / owner-only pages (recreate first)
  const recreated = await createModerator({ name: "E2E Mod", email: MOD_EMAIL, password: MOD_PASS, permissions: ["announcements", "faq"] });
  if (!recreated.ok) {
    console.log(`  FAIL  S18a recreate moderator  error=${recreated.error}`);
    failed += 1;
    return;
  }
  if (recreated.id === undefined) {
    console.log("  FAIL  S18a recreate moderator  missing id");
    failed += 1;
    return;
  }
  console.log(`  PASS  S18a recreate moderator  id=${recreated.id}`);
  const modTok3 = generateToken(MOD_EMAIL, "moderator", await getAdminSessionNonce(MOD_EMAIL));
  check("S18b requireOwner on moderator -> 403", (await emulateRequireOwner(modTok3)) === 403);
  const aSec = await accessDecision(modTok3, "/admin/security/accounts");
  check("S18c owner-only page denied for moderator", aSec.status === 200 && aSec.allowed === false, "allowed=" + aSec.allowed);
  check("S18d owner-only path flagged", isOwnerOnlyAdminPath("/admin/security/accounts") === true);

  // S19 — Users management flow (same SQL the users route runs)
  const u = await registerUser({ name: "E2E User", email: USR_EMAIL, password: USR_PASS });
  check("S19a register user", u.ok === true && u.user.id > 0, "id=" + (u.ok ? u.user.id : "?"));
  const usrId = u.ok ? u.user.id : 0;
  const db = getDb();
  const listed = await db.execute("SELECT u.id, u.name, u.email, u.status FROM users u WHERE u.email = ?", [USR_EMAIL] as never[]);
  check("S19b users list finds the user", listed.rows.length === 1 && Number(listed.rows[0].id) === usrId);
  check("S19c user login before block", (await authenticateUser(USR_EMAIL, USR_PASS)) !== null);
  await db.execute(
    `UPDATE users SET status = 'suspended', is_active = 1, suspension_reason = ?, suspension_expires_at = NULL, updated_at = datetime('now') WHERE id = ?`,
    ["e2e", usrId] as never[]
  );
  check("S19d suspended user login rejected", (await authenticateUser(USR_EMAIL, USR_PASS)) === null);
  const suspendedRow = (await db.execute("SELECT * FROM users WHERE id = ?", [usrId] as never[])).rows[0];
  check("S19e userIsBlocked for suspended (token revokes)", userIsBlocked(suspendedRow as never) === true);
  await db.execute(
    `UPDATE users SET status = 'deleted', is_active = 0, suspension_reason = '', suspension_expires_at = NULL,
            email = 'deleted-' || id || '@invalid.local', name = name || ' (removed)', updated_at = datetime('now') WHERE id = ?`,
    [usrId] as never[]
  );
  check("S19f deleted user login rejected", (await authenticateUser(USR_EMAIL, USR_PASS)) === null);
  check("S19g deleted email freed", (await emailIsTaken(USR_EMAIL)) === false);
  const reg2 = await registerUser({ name: "E2E User 2", email: USR_EMAIL, password: USR_PASS });
  check("S19h re-register freed email", reg2.ok === true);

  // S20 — FAQ all hidden -> public shows none; restore brings them back
  const seeded = await seedFaqItemsIfEmpty(DEFAULT_FAQ_SEED);
  const allItems = await listFaqItems(true);
  check("S20a faq items exist", allItems.length > 0, "items=" + allItems.length + " seeded=" + seeded);
  for (const it of allItems) {
    await updateFaqItem(it.id, {
      question_ar: it.question_ar,
      question_en: it.question_en,
      answer_ar: it.answer_ar,
      answer_en: it.answer_en,
      category: it.category,
      sort_order: it.sort_order,
      is_active: 0,
    });
  }
  const publicHidden = await listFaqItems(false);
  check("S20b public FAQ empty when all hidden", publicHidden.length === 0, "items=" + publicHidden.length);
  for (const it of allItems) {
    await updateFaqItem(it.id, {
      question_ar: it.question_ar,
      question_en: it.question_en,
      answer_ar: it.answer_ar,
      answer_en: it.answer_en,
      category: it.category,
      sort_order: it.sort_order,
      is_active: 1,
    });
  }
  const publicRestored = await listFaqItems(false);
  check("S20c public FAQ restored", publicRestored.length === allItems.length, "items=" + publicRestored.length);

  // S21 — Owner change-password rotates the global nonce (all sessions die)
  check("S21a owner current password ok", (await checkAdminCredentials(OWNER_EMAIL, OWNER_PASS)) === "owner");
  await updateAdminPassword(OWNER_EMAIL, "E2E-LOCAL-STRONG-ADMIN-PASSWORD-456");
  check("S21b owner old token revoked after change", (await emulateRequirePermission(ownerTok, "announcements")) === 401);
  check("S21c owner login with new password", (await checkAdminCredentials(OWNER_EMAIL, "E2E-LOCAL-STRONG-ADMIN-PASSWORD-456")) === "owner");
  await updateAdminPassword(OWNER_EMAIL, OWNER_PASS);
  check("S21d owner restored to original password", (await checkAdminCredentials(OWNER_EMAIL, OWNER_PASS)) === "owner");

  // Invariants
  check("S22 permissionForAdminPath maps routes", permissionForAdminPath("/admin/faq") === "faq" && permissionForAdminPath("/admin/settings") === "settings");
  check("S23 hasPermission works", hasPermission(["announcements"], "announcements") === true && hasPermission(["announcements"], "news") === false);

  // S24 — Owner resets/restores a moderator password (Owner -> lower staff).
  const resetPw = await updateModerator(recreated.id, { password: "Mod-Reset-1234567890-zz" });
  check("S24a owner resets moderator password", resetPw.ok === true);
  check("S24b old moderator password rejected after owner reset", (await checkAdminCredentials(MOD_EMAIL, MOD_PASS)) === null);
  check("S24c new moderator password login", (await checkAdminCredentials(MOD_EMAIL, "Mod-Reset-1234567890-zz")) === "moderator");
  const restorePw = await updateModerator(recreated.id, { password: MOD_PASS });
  check("S24d owner restores moderator password", restorePw.ok === true);

  // S25 — A moderator must never steer a password mutation at the owner or at
  // a colleague, even when calling the library functions directly (the exact
  // "direct API / modified target / modified parameters" bypasses in the task).
  const ownerViaDirect = await updateAdminPassword(MOD_EMAIL, "E2E-LOCAL-STRONG-ADMIN-PASSWORD-789");
  check("S25a moderator direct call cannot overwrite owner password", ownerViaDirect.ok === false, "error=" + (ownerViaDirect.error ?? ""));
  const ownerViaModPath = await changeModeratorPassword(MOD_EMAIL, OWNER_EMAIL, "Mod-Owner-1234567890-xx");
  check("S25b moderator cannot change owner password through moderator path", ownerViaModPath.ok === false, "error=" + (ownerViaModPath.ok ? "" : ownerViaModPath.error ?? ""));
  check("S25c owner password untouched by moderator attempts", (await checkAdminCredentials(OWNER_EMAIL, OWNER_PASS)) === "owner");

  const MOD2_EMAIL = "e2e.mod2.cli@example.com";
  const secondCreated = await createModerator({ name: "E2E Mod 2", email: MOD2_EMAIL, password: "Mod2-1234567890-abc", permissions: ["news"] });
  if (secondCreated.ok && secondCreated.id !== undefined) {
    const crossPeer = await changeModeratorPassword(MOD_EMAIL, MOD2_EMAIL, "Mod2-1234567890-cba");
    check("S25d moderator cannot change another moderator's password", crossPeer.ok === false, "error=" + (crossPeer.ok ? "" : crossPeer.error ?? ""));
    await deleteModerator(secondCreated.id);
  } else {
    console.log("  FAIL  S25d setup (second moderator)");
    failed += 1;
  }

  console.log("\n" + (failed === 0 ? "ALL CHECKS PASSED" : `${failed} CHECK(S) FAILED`) + ` (passed=${passed} failed=${failed})`);
  process.exitCode = failed === 0 ? 0 : 1;
}

main().catch((e) => {
  console.error("harness error:", e);
  process.exitCode = 1;
});