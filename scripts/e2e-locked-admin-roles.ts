// E2E verification for the locked Admin Panel permission system.
//
// This environment cannot serve DB-backed HTTP requests (libsql + Turbopack on
// Windows stalls every request >= 60-120s), so this harness drives the exact
// modules the routes use and mirrors each guard's decision logic:
//   - login            -> checkAdminCredentials + getAdminSessionNonce + generateToken/verifyToken
//   - authenticate     -> resolveRoleFromPayload + nonce + moderatorIsBlocked (== authenticatePayload)
//   - requirePermission/requireOwner -> same session, then permission/role check
//   - /admin/access    -> resolveAdminPathAccess (the same helper the route uses)
//   - /admin/settings  -> permissionForSettingKey + writable/sensitive keys
//   - httpOnly cookie  -> adminCookieOptions (same options login/logout use)
//   - /admin/users     -> the same SELECT/PATCH SQL the route runs
//   - /admin/faq       -> seed/list/update through db.ts
//
// Run with: npx tsx scripts/e2e-locked-admin-roles.ts
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import jwt from "jsonwebtoken";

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
//   market-page toggles -> market, other page toggles -> pages,
//   everything else -> settings.
// (Imported from the shared module below; no local copy is kept here.)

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
  const { listFaqItems, listPublicFaqItems, updateFaqItem, seedFaqItemsIfEmpty, getDb, ensureInitialized } = await import("../src/lib/db");
  const { DEFAULT_FAQ_SEED } = await import("../src/lib/faq");
  const { checkAdminCredentials, generateToken, verifyToken, getAdminSessionNonce, resolveRoleFromPayload, updateAdminPassword, createModeratorPasswordRequest, listAdminPasswordRequests, approveAdminPasswordRequest, rejectAdminPasswordRequest } =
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
  const {
    ALL_ADMIN_PERMISSIONS,
    parseModeratorPermissions,
    permissionForAdminPath,
    permissionForSettingKey,
    isOwnerOnlyAdminPath,
    resolveAdminPathAccess,
    hasPermission,
  } = await import("../src/lib/admin-permissions");
  const { ADMIN_COOKIE_NAME, ADMIN_SESSION_MAX_AGE, adminCookieOptions } = await import("../src/lib/admin-cookie");
  const { isWritableSettingKey, isSensitiveSettingKey, isOwnerOnlySettingKey } = await import("../src/lib/settings-keys");
  const { MARKET_PAGE_SLUGS, MARKET_PAGES, isMarketPage } = await import("../src/lib/pages");

  await ensureInitialized();

  const OWNER_EMAIL = process.env.ADMIN_EMAIL!.toLowerCase().trim();
  const OWNER_PASS = process.env.ADMIN_PASSWORD!;
  const MOD_EMAIL = "e2e.mod.cli@example.com";
  const MOD_PASS = "Mod-1234567890-abc";
  const MOD_NEW = "Mod-0987654321-xyz";
  const USR_EMAIL = "e2e.usr.cli@example.com";
  const USR_PASS = "User-1234567890-abc";

  /** Signs a token whose `role` claim is attacker-controlled (must be ignored). */
  async function forgeRoleToken(email: string, role: string): Promise<string> {
    const nonce = await getAdminSessionNonce(email);
    return jwt.sign({ email, role, nonce }, process.env.JWT_SECRET as string, {
      algorithm: "HS256",
      expiresIn: "10m",
    });
  }
  function jwtExpiredToken(email: string): string {
    return jwt.sign(
      { email, role: "owner", nonce: "expired" },
      process.env.JWT_SECRET as string,
      { algorithm: "HS256", expiresIn: "-10s" }
    );
  }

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
    const verdict = resolveAdminPathAccess(
      s.role as "owner" | "moderator",
      [...s.perms!] as never,
      path
    );
    return { status: 200, allowed: verdict.allowed };
  }
  function settingsDecision(key: string, isOwner: boolean, perms: Set<string>): number {
    if (isSensitiveSettingKey(key) || !isWritableSettingKey(key)) return 400;
    // Owner-only security policy keys (2FA requirements) even for a moderator
    // holding the `settings` permission.
    if (!isOwner && isOwnerOnlySettingKey(key)) return 403;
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
  // MFA policy keys: a moderator who holds `settings` still cannot change them.
  check(
    "S15e owner-only MFA key rejected for moderator with settings perm",
    settingsDecision("mfa_required_for_owner", false, new Set(["settings"])) === 403 &&
      settingsDecision("mfa_required_for_moderators", false, new Set(["settings"])) === 403
  );
  check(
    "S15f owner may write MFA policy keys",
    settingsDecision("mfa_required_for_owner", true, new Set<string>(ALL_ADMIN_PERMISSIONS)) === 200 &&
      settingsDecision("mfa_required_for_moderators", true, new Set<string>(ALL_ADMIN_PERMISSIONS)) === 200
  );
  check("S15g MFA keys are writable, non-sensitive settings", isOwnerOnlySettingKey("mfa_required_for_owner") && isWritableSettingKey("mfa_required_for_owner") && !isSensitiveSettingKey("mfa_required_for_owner"));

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
      audience: it.audience,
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
      audience: it.audience,
    });
  }
  const publicRestored = await listFaqItems(false);
  check("S20c public FAQ restored", publicRestored.length === allItems.length, "items=" + publicRestored.length);

  // S20d — internal entries are active in the admin list but never public.
  const publicView = await listPublicFaqItems();
  const internalCount = publicView.filter((i) => i.audience === "internal").length;
  check(
    "S20d public list contains no internal entries",
    internalCount === 0 && publicView.every((i) => i.is_active === 1 && i.audience === "public"),
    "public=" + publicView.length
  );
  const forcedInternal = allItems[0];
  await updateFaqItem(forcedInternal.id, {
    question_ar: forcedInternal.question_ar,
    question_en: forcedInternal.question_en,
    answer_ar: forcedInternal.answer_ar,
    answer_en: forcedInternal.answer_en,
    category: forcedInternal.category,
    sort_order: forcedInternal.sort_order,
    is_active: 1,
    audience: "internal",
  });
  const afterInternal = await listPublicFaqItems();
  check(
    "S20e marking an entry internal hides it from the public list",
    !afterInternal.some((i) => i.id === forcedInternal.id),
    "public=" + afterInternal.length
  );
  await updateFaqItem(forcedInternal.id, {
    question_ar: forcedInternal.question_ar,
    question_en: forcedInternal.question_en,
    answer_ar: forcedInternal.answer_ar,
    answer_en: forcedInternal.answer_en,
    category: forcedInternal.category,
    sort_order: forcedInternal.sort_order,
    is_active: 1,
    audience: forcedInternal.audience,
  });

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

  // S26 — Delegated-admin (moderator) password changes require OWNER approval.
  // A moderator's change-password request must NOT touch the live password; it
  // only becomes effective after the owner approves it.
  const REQ_PW = "Mod-Pending-1234567890-abc";
  const reqCreated = await createModeratorPasswordRequest(MOD_EMAIL, REQ_PW);
  check("S26a moderator can queue a password-change request", reqCreated.ok === true, reqCreated.ok ? "" : "error=" + reqCreated.error);
  check("S26b live password unchanged while pending", (await checkAdminCredentials(MOD_EMAIL, MOD_PASS)) === "moderator");
  check("S26c requested password not active while pending", (await checkAdminCredentials(MOD_EMAIL, REQ_PW)) === null);

  const pending = await listAdminPasswordRequests(true);
  const mine = pending.find((r) => r.admin_email === MOD_EMAIL && r.status === "PENDING");
  check("S26d request is listed as a moderator request", !!mine && mine.target_type === "moderator");

  const dup = await createModeratorPasswordRequest(MOD_EMAIL, "Mod-Pending-1234567890-zzz");
  check("S26e duplicate pending request refused", dup.ok === false);

  const weak = await createModeratorPasswordRequest(MOD_EMAIL, "short");
  check("S26f weak requested password refused", weak.ok === false);

  const ownerReq = await createModeratorPasswordRequest(OWNER_EMAIL, "Owner-Should-1234567890-abc");
  check("S26g owner account cannot use the moderator request path", ownerReq.ok === false);

  if (mine) {
    const approved = await approveAdminPasswordRequest(mine.id, OWNER_EMAIL);
    check("S26h owner approves request", approved !== null && approved.status === "APPROVED");
    check("S26i approved password now active", (await checkAdminCredentials(MOD_EMAIL, REQ_PW)) === "moderator");
    check("S26j previous moderator password rejected after approval", (await checkAdminCredentials(MOD_EMAIL, MOD_PASS)) === null);
  } else {
    console.log("  FAIL  S26h-i-j setup (pending request missing)");
    failed += 3;
  }

  // Reject path: password stays exactly as it was.
  const req2 = await createModeratorPasswordRequest(MOD_EMAIL, "Mod-Reject-1234567890-abc");
  if (req2.ok) {
    const rejected = await rejectAdminPasswordRequest(req2.request.id, OWNER_EMAIL);
    check("S26k owner rejects request", rejected !== null && rejected.status === "REJECTED");
    check("S26l rejected password not active", (await checkAdminCredentials(MOD_EMAIL, "Mod-Reject-1234567890-abc")) === null);
  } else {
    console.log("  FAIL  S26k-l setup (second request)  error=" + req2.error);
    failed += 2;
  }

  // Restore the moderator to the original password via the owner reset path so
  // repeated runs stay deterministic.
  await changeModeratorPassword(OWNER_EMAIL, MOD_EMAIL, MOD_PASS);
  check("S26m owner restores moderator password", (await checkAdminCredentials(MOD_EMAIL, MOD_PASS)) === "moderator");

  // S27 — Market-data hub: the five market pages are managed together by the
  // dedicated `market` permission. It is deliberately NOT the same grant as
  // `pages`, so a Comparisons moderator cannot reach the page-content editor.
  const hubPerm = permissionForAdminPath("/admin/market");
  check("S27a /admin/market requires the market permission", hubPerm === "market");
  check("S27a2 /admin/pages still requires the pages permission", permissionForAdminPath("/admin/pages") === "pages");
  const expectedMarket = ["charts", "compare", "history", "currency", "analytics"];
  check(
    "S27b every market page is registered",
    expectedMarket.every((s) => MARKET_PAGE_SLUGS.includes(s)) && MARKET_PAGE_SLUGS.length === expectedMarket.length
  );
  check(
    "S27c market pages carry a visibility setting + hub link",
    MARKET_PAGES.every((p) => p.togglable && p.setting === `page_${p.slug}_enabled` && p.manageHref === "/admin/market")
  );
  check("S27d isMarketPage classifies correctly", isMarketPage("charts") && !isMarketPage("news"));
  check(
    "S27e market visibility settings belong to the market permission",
    expectedMarket.every((s) => permissionForSettingKey(`page_${s}_enabled`) === "market")
  );
  check(
    "S27f other page visibility stays with pages",
    permissionForSettingKey("page_faq_enabled") === "pages" &&
      permissionForSettingKey("page_news_enabled") === "pages"
  );
  check(
    "S27g calculators/analytics/general mappings unchanged",
    permissionForSettingKey("page_calculators_enabled") === "calculators" &&
      permissionForSettingKey("admin_analytics_enabled") === "analytics" &&
      permissionForSettingKey("site_title") === "settings"
  );

  // S28 — Comparisons moderator: `market` only. The exact scenario from the
  // bug report: it must reach the market hub and nothing else.
  const CMP_EMAIL = "e2e.compare.cli@example.com";
  const CMP_PASS = "Compare-1234567890-abc";
  const cmpCreated = await createModerator({
    name: "E2E Comparisons Mod",
    email: CMP_EMAIL,
    password: CMP_PASS,
    permissions: ["market"],
  });
  if (!cmpCreated.ok || cmpCreated.id === undefined) {
    console.log(`  FAIL  S28 setup create comparisons moderator  error=${cmpCreated.ok ? "missing id" : cmpCreated.error}`);
    failed += 1;
    return;
  }
  const cmpTok = generateToken(CMP_EMAIL, "moderator", await getAdminSessionNonce(CMP_EMAIL));
  check("S28a comparisons moderator login", (await checkAdminCredentials(CMP_EMAIL, CMP_PASS)) === "moderator");
  const cmpMarket = await accessDecision(cmpTok, "/admin/market");
  check("S28b /admin/market allowed", cmpMarket.status === 200 && cmpMarket.allowed === true, "allowed=" + cmpMarket.allowed);
  for (const denied of [
    "/admin/pages",
    "/admin/pages/faq",
    "/admin/prices",
    "/admin/settings",
    "/admin/news",
    "/admin/announcements",
    "/admin",
  ]) {
    const d = await accessDecision(cmpTok, denied);
    check(`S28c ${denied} denied`, d.status === 200 && d.allowed === false, "allowed=" + d.allowed);
  }
  const cmpChangePw = await accessDecision(cmpTok, "/admin/security/change-password");
  check("S28d ordinary admin page still allowed", cmpChangePw.status === 200 && cmpChangePw.allowed === true);
  check("S28e market API 200", (await emulateRequirePermission(cmpTok, "market")) === 200);
  check("S28f pages API 403", (await emulateRequirePermission(cmpTok, "pages")) === 403);
  check("S28g prices API 403", (await emulateRequirePermission(cmpTok, "prices")) === 403);
  check("S28h can write market visibility setting", settingsDecision("page_compare_enabled", false, new Set(["market"])) === 200);
  check("S28i cannot write a page-content setting", settingsDecision("page_faq_enabled", false, new Set(["market"])) === 403);
  check("S28j cannot write a general setting", settingsDecision("site_title", false, new Set(["market"])) === 403);
  check("S28k cannot write owner-only policy", settingsDecision("mfa_required_for_owner", false, new Set(["market"])) === 403);
  const cmpOwnerOnly = await accessDecision(cmpTok, "/admin/security/accounts");
  check("S28l owner-only page denied", cmpOwnerOnly.status === 200 && cmpOwnerOnly.allowed === false);

  // S29 — A `pages` moderator must not receive the market hub for free.
  const PGS_EMAIL = "e2e.pages.cli@example.com";
  const PGS_PASS = "Pages-1234567890-abc";
  const pgsCreated = await createModerator({
    name: "E2E Pages Mod",
    email: PGS_EMAIL,
    password: PGS_PASS,
    permissions: ["pages"],
  });
  if (!pgsCreated.ok || pgsCreated.id === undefined) {
    console.log(`  FAIL  S29 setup create pages moderator  error=${pgsCreated.ok ? "missing id" : pgsCreated.error}`);
    failed += 1;
    return;
  }
  const pgsTok = generateToken(PGS_EMAIL, "moderator", await getAdminSessionNonce(PGS_EMAIL));
  const pgsPages = await accessDecision(pgsTok, "/admin/pages");
  const pgsMarket = await accessDecision(pgsTok, "/admin/market");
  check("S29a pages moderator can open /admin/pages", pgsPages.status === 200 && pgsPages.allowed === true);
  check("S29b pages moderator cannot open /admin/market", pgsMarket.status === 200 && pgsMarket.allowed === false);
  check("S29c pages moderator can write page-content setting", settingsDecision("page_faq_enabled", false, new Set(["pages"])) === 200);
  check("S29d pages moderator cannot write market setting", settingsDecision("page_compare_enabled", false, new Set(["pages"])) === 403);
  check("S29e market API 403 for pages moderator", (await emulateRequirePermission(pgsTok, "market")) === 403);

  // S30 — Owner has every page and every setting, including owner-only pages.
  const ownerPaths = [
    "/admin",
    "/admin/market",
    "/admin/pages",
    "/admin/pages/faq",
    "/admin/news",
    "/admin/settings",
    "/admin/prices",
    "/admin/users",
    "/admin/analytics",
    "/admin/security/accounts",
    "/admin/security/password-requests",
  ];
  check(
    "S30a owner allowed on every admin page",
    ownerPaths.every((p) => resolveAdminPathAccess("owner", new Set(), p).allowed === true)
  );
  check(
    "S30b owner may write every setting (market, pages, general, policy)",
    settingsDecision("page_compare_enabled", true, new Set<string>(ALL_ADMIN_PERMISSIONS)) === 200 &&
      settingsDecision("page_faq_enabled", true, new Set<string>(ALL_ADMIN_PERMISSIONS)) === 200 &&
      settingsDecision("site_title", true, new Set<string>(ALL_ADMIN_PERMISSIONS)) === 200 &&
      settingsDecision("mfa_required_for_owner", true, new Set<string>(ALL_ADMIN_PERMISSIONS)) === 200
  );
  check(
    "S30c owner still cannot read/write sensitive keys",
    settingsDecision("security_token_nonce", true, new Set<string>(ALL_ADMIN_PERMISSIONS)) === 400
  );
  check(
    "S30d existing moderator grants were not rewritten",
    JSON.stringify(parseModeratorPermissions((await findModeratorByEmail(MOD_EMAIL))?.permissions_json)) ===
      JSON.stringify(["announcements", "faq"])
  );

  // S31 — Cookie/session contract: the httpOnly cookie is what lets the proxy
  // verify direct URL requests; it must stay httpOnly, strict and path-wide,
  // and logout must expire it.
  const cookieOpts = adminCookieOptions();
  check(
    "S31a admin cookie is httpOnly + sameSite=strict + path=/",
    cookieOpts.httpOnly === true && cookieOpts.sameSite === "strict" && cookieOpts.path === "/"
  );
  check(
    "S31b cookie lifetime matches the JWT",
    cookieOpts.maxAge === ADMIN_SESSION_MAX_AGE && ADMIN_SESSION_MAX_AGE === 24 * 60 * 60
  );
  check(
    "S31c logout expires the same cookie",
    adminCookieOptions(0).maxAge === 0 && ADMIN_COOKIE_NAME === "admin_token"
  );

  // S32 — Direct URL / document request: exercise the real proxy guard with a
  // cookie, exactly as a typed URL or an RSC navigation would arrive.
  const { proxy } = await import("../src/proxy");
  const { NextRequest } = await import("next/server");
  async function directUrl(token: string | null, path: string) {
    const headers = new Headers();
    if (token) headers.set("cookie", `${ADMIN_COOKIE_NAME}=${token}`);
    const response = await proxy(new NextRequest(new URL(path, "http://localhost"), { headers }));
    return response;
  }
  const dCmpMarket = await directUrl(cmpTok, "/admin/market");
  const dCmpPages = await directUrl(cmpTok, "/admin/pages");
  const dCmpOwnerOnly = await directUrl(cmpTok, "/admin/security/accounts");
  const dPgsMarket = await directUrl(pgsTok, "/admin/market");
  const dOwnerOwnerOnly = await directUrl(ownerTok, "/admin/security/accounts");
  check("S32a direct URL /admin/market allowed for comparisons mod", dCmpMarket.status === 200);
  check("S32b direct URL /admin/pages denied for comparisons mod", dCmpPages.status === 403);
  check(
    "S32c denial is a no-store HTML 403",
    dCmpPages.headers.get("content-type")?.includes("text/html") === true &&
      (dCmpPages.headers.get("cache-control") ?? "").includes("no-store")
  );
  check("S32d direct URL owner-only page denied for moderator", dCmpOwnerOnly.status === 403);
  check("S32e direct URL market hub denied for pages moderator", dPgsMarket.status === 403);
  check("S32f direct URL owner-only page allowed for owner", dOwnerOwnerOnly.status === 200);
  const dNoCookie = await directUrl(null, "/admin/market");
  check("S32g no cookie renders the sign-in shell (200, no admin content)", dNoCookie.status === 200);
  const dBadCookie = await directUrl("not-a-real-token", "/admin/market");
  check("S32h invalid cookie is discarded and falls back to sign-in", dBadCookie.status === 200);

  // S33 — Direct URL is re-checked live: suspending the account revokes page
  // access even though the token itself is unchanged.
  await updateModerator(cmpCreated.id, { status: "suspended", suspension_reason: "e2e-s28", suspension_expires_at: null });
  const dSuspended = await directUrl(cmpTok, "/admin/market");
  check("S33a suspended comparisons mod loses direct URL access", dSuspended.status === 403);
  check("S33b suspended comparisons mod loses API access", (await emulateRequirePermission(cmpTok, "market")) === 403);
  await updateModerator(cmpCreated.id, { status: "active" });
  check("S33c reactivated account regains access", (await directUrl(cmpTok, "/admin/market")).status === 200);

  // S34 — Comment moderation requires the `community` permission. A moderator
  // who can manage announcements (or anything else) must not be able to delete
  // arbitrary forum comments just because they are signed in.
  const annTok = generateToken(MOD_EMAIL, "moderator", await getAdminSessionNonce(MOD_EMAIL));
  check(
    "S34a moderator without community permission cannot moderate comments",
    (await emulateRequirePermission(annTok, "community")) === 403
  );
  const CMT_EMAIL = "e2e.community.cli@example.com";
  const CMT_PASS = "Community-1234567890-abc";
  const cmtCreated = await createModerator({
    name: "E2E Community Mod",
    email: CMT_EMAIL,
    password: CMT_PASS,
    permissions: ["community"],
  });
  if (!cmtCreated.ok || cmtCreated.id === undefined) {
    console.log(`  FAIL  S34 setup create community moderator  error=${cmtCreated.ok ? "missing id" : cmtCreated.error}`);
    failed += 1;
    return;
  }
  const cmtTok = generateToken(CMT_EMAIL, "moderator", await getAdminSessionNonce(CMT_EMAIL));
  const ownerTokFresh = generateToken(OWNER_EMAIL, "owner", await getAdminSessionNonce(OWNER_EMAIL));
  check("S34b community moderator may moderate comments", (await emulateRequirePermission(cmtTok, "community")) === 200);
  check(
    "S34c community moderator does not inherit other permissions",
    (await emulateRequirePermission(cmtTok, "announcements")) === 403 &&
      (await emulateRequirePermission(cmtTok, "prices")) === 403
  );
  check(
    "S34d owner always holds the community permission",
    (await emulateRequirePermission(ownerTokFresh, "community")) === 200
  );

  // S35 — Price refresh requires the `prices` permission. Viewing/managing the
  // market hub or announcements must not let an account spend the feed budget.
  const PRC_EMAIL = "e2e.prices.cli@example.com";
  const PRC_PASS = "Prices-1234567890-abc";
  const prcCreated = await createModerator({
    name: "E2E Prices Mod",
    email: PRC_EMAIL,
    password: PRC_PASS,
    permissions: ["prices"],
  });
  if (!prcCreated.ok || prcCreated.id === undefined) {
    console.log(`  FAIL  S35 setup create prices moderator  error=${prcCreated.ok ? "missing id" : prcCreated.error}`);
    failed += 1;
    return;
  }
  const prcTok = generateToken(PRC_EMAIL, "moderator", await getAdminSessionNonce(PRC_EMAIL));
  check("S35a prices moderator may refresh prices", (await emulateRequirePermission(prcTok, "prices")) === 200);
  check(
    "S35b market/announcements moderators cannot refresh prices",
    (await emulateRequirePermission(cmpTok, "prices")) === 403 &&
      (await emulateRequirePermission(annTok, "prices")) === 403
  );
  check("S35c owner may always refresh prices", (await emulateRequirePermission(ownerTokFresh, "prices")) === 200);
  check(
    "S35d prices moderator cannot moderate comments",
    (await emulateRequirePermission(prcTok, "community")) === 403
  );

  // S36 — Expired token is refused exactly like a missing one.
  const expiredTok = jwtExpiredToken(OWNER_EMAIL);
  check("S36a expired admin token -> 401", (await emulateRequirePermission(expiredTok, "announcements")) === 401);

  // S37 — A client-supplied role claim cannot escalate a moderator or invent an
  // owner. The live role is always re-resolved from server configuration.
  const forgedRole = await forgeRoleToken(MOD_EMAIL, "owner");
  check(
    "S37a forged owner role claim still resolves as moderator",
    (await resolveRoleFromPayload(verifyToken(forgedRole)!)) === "moderator"
  );
  check(
    "S37b forged owner claim does not grant an owner-only action",
    (await emulateRequireOwner(forgedRole)) === 403
  );
  const unknownTok = await forgeRoleToken("nobody@example.com", "owner");
  check("S37c unknown account token -> 403", (await emulateRequirePermission(unknownTok, "announcements")) === 403);

  // S38 — The robots policy covers every non-public surface, as defence in
  // depth only (authorization remains server-side).
  const robots = (await import("../src/app/robots")).default();
  const disallow = Array.isArray(robots.rules)
    ? robots.rules.flatMap((r) => r.disallow ?? [])
    : robots.rules.disallow ?? [];
  check(
    "S38a robots disallows admin, account, auth and API routes",
    ["/admin", "/account", "/login", "/register", "/api"].every((p) => disallow.includes(p)),
    JSON.stringify(disallow)
  );

  console.log("\n" + (failed === 0 ? "ALL CHECKS PASSED" : `${failed} CHECK(S) FAILED`) + ` (passed=${passed} failed=${failed})`);
  process.exitCode = failed === 0 ? 0 : 1;
}

main().catch((e) => {
  console.error("harness error:", e);
  process.exitCode = 1;
});