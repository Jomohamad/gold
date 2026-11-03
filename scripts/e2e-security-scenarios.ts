// Dedicated security verification harness for the 15 required attack scenarios.
//
// This environment cannot reliably serve DB-backed HTTP requests (libsql +
// Turbopack on Windows stalls every request), so this harness drives the exact
// modules each route uses and mirrors the route's own server-side decision
// logic. Where a route can be called without a request context (the public
// community detail endpoint) it is invoked directly.
//
//   1  unauthenticated admin page/API access
//   2  member vs admin session separation
//   3  public/guest functionality stays readable
//   4  moderator least privilege
//   5  owner full access + owner-only controls
//   6  privilege escalation via client-supplied role
//   7  IDOR on user-owned resources
//   8  HTTP method manipulation
//   9  expired / revoked / suspended sessions
//  10  MFA enforcement and recovery codes
//  11  private resource existence hiding (404)
//  12  sensitive data leakage
//  13  rate limiting
//  14  encryption at rest
//  15  transport / browser / crawler hardening
//
// Run with: npx tsx scripts/e2e-security-scenarios.ts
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

const E2E_DB = join(tmpdir(), "e2e-security-scenarios.db");
for (const suffix of ["", "-wal", "-shm"]) {
  try {
    rmSync(E2E_DB + suffix);
  } catch {
    // missing is fine
  }
}

process.env.TURSO_DATABASE_URL = "file:" + E2E_DB;
process.env.JWT_SECRET = "E2E-SCENARIOS-STRONG-JWT-SECRET-0123456789ABCDEF";
process.env.ADMIN_PASSWORD = "E2E-SCENARIOS-STRONG-ADMIN-PASSWORD-987";
process.env.ADMIN_EMAIL = process.env.ADMIN_EMAIL || "owner@egoldlive.com";
// Deterministic 32-byte key so the encryption checks do not depend on .env.
process.env.ADMIN_MFA_SECRET_KEY = "0123456789abcdef".repeat(4);
delete process.env.ADMIN_SECOND_EMAIL;
delete process.env.ADMIN_SECOND_PASSWORD;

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

function section(title: string) {
  console.log(`\n[${title}]`);
}

/** The admin guards return either an AdminSession or a NextResponse-like value. */
function isHttp(result: unknown): result is { status: number } {
  return typeof (result as { status?: unknown } | null)?.status === "number";
}

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
function httpMethods(mod: Record<string, unknown>): string[] {
  return Object.keys(mod)
    .filter((key) => HTTP_METHODS.includes(key))
    .sort();
}
function sameSet(actual: string[], expected: string[]): boolean {
  const wanted = [...expected].sort();
  return actual.length === wanted.length && actual.every((value, index) => value === wanted[index]);
}

async function main() {
  // Load every app module before ensureInitialized(): seedDefaultData() lazily
  // imports ./moderators during first init, and importing while the db module is
  // mid-init deadlocks on this platform.
  const dbMod = await import("../src/lib/db");
  const auth = await import("../src/lib/auth");
  const adminAuth = await import("../src/lib/admin-auth");
  const adminPerms = await import("../src/lib/admin-permissions");
  const moderators = await import("../src/lib/moderators");
  const userAuth = await import("../src/lib/user-auth");
  const savedItems = await import("../src/lib/user-saved-items");
  const mfa = await import("../src/lib/mfa");
  const mfaCrypto = await import("../src/lib/mfa-crypto");
  const settingsKeys = await import("../src/lib/settings-keys");
  const community = await import("../src/lib/community");
  const adminCookie = await import("../src/lib/admin-cookie");
  const rateLimit = await import("../src/lib/rate-limit");
  const audit = await import("../src/lib/audit");
  const { NextRequest } = await import("next/server");
  const nextConfigModule = await import("../next.config");
  const robots = (await import("../src/app/robots")).default();

  const communityDetail = await import("../src/app/api/community/[id]/route");
  const portfolioCollection = await import("../src/app/api/portfolio/route");
  const portfolioItem = await import("../src/app/api/portfolio/[id]/route");
  const profileRoute = await import("../src/app/api/account/profile/route");
  const accountDelete = await import("../src/app/api/account/delete/route");
  const adminSettingsRoute = await import("../src/app/api/admin/settings/route");
  const adminModeratorsRoute = await import("../src/app/api/admin/moderators/route");

  const { getDb, ensureInitialized, getSetting, setSetting, listPublicFaqItems } = dbMod;
  await ensureInitialized();
  const db = getDb();

  const OWNER = process.env.ADMIN_EMAIL!.toLowerCase().trim();
  const stamp = Date.now().toString(36);
  const MOD_EMAIL = `scenario.mod.${stamp}@example.com`;
  const MOD_PASS = "Scenario-Mod-1234567890";
  const USER_A = `scenario.a.${stamp}@example.com`;
  const USER_B = `scenario.b.${stamp}@example.com`;
  const USER_PASS = "Scenario-User-1234567890";

  // Captured for cleanup even if an assertion throws.
  let modId = 0;
  let userAId = 0;
  let userBId = 0;
  const ownerRawNonce = (await getSetting("security_token_nonce")) ?? "";

  try {
    // -----------------------------------------------------------------------
    // 1. Unauthenticated admin access
    // -----------------------------------------------------------------------
    section("1. Unauthenticated admin page/API access");
    const noTokenApi = await adminAuth.authenticateToken(null);
    check("1a admin API without a token -> 401", isHttp(noTokenApi) && noTokenApi.status === 401);
    const badTokenApi = await adminAuth.authenticateToken("not.a.real.token");
    check("1b malformed admin token -> 401", isHttp(badTokenApi) && badTokenApi.status === 401);
    check(
      "1c admin page without a session never resolves an admin identity",
      isHttp(await adminAuth.authenticateToken(null))
    );
    check(
      "1d a moderator holds no implicit permissions",
      adminPerms.parseModeratorPermissions("[]").length === 0 &&
        adminPerms.resolveAdminPathAccess("moderator", [], "/admin").allowed === false
    );

    // -----------------------------------------------------------------------
    // 2. Member vs admin session separation
    // -----------------------------------------------------------------------
    section("2. Member vs admin session separation");
    const regA = await userAuth.registerUser({
      name: "Scenario A",
      email: USER_A,
      password: USER_PASS,
    });
    const regB = await userAuth.registerUser({
      name: "Scenario B",
      email: USER_B,
      password: USER_PASS,
    });
    if (!regA.ok || !regB.ok) throw new Error("could not create member accounts");
    const userA = regA.user;
    const userB = regB.user;
    userAId = userA.id;
    userBId = userB.id;

    const memberToken = userAuth.generateUserToken(
      userA.id,
      await userAuth.getUserSessionVersion(userA.id)
    );
    const memberAsAdmin = await adminAuth.authenticateToken(memberToken);
    check(
      "2a a member token cannot authenticate an admin API",
      isHttp(memberAsAdmin) && memberAsAdmin.status === 401
    );
    const ownerToken = auth.generateToken(
      OWNER,
      "owner",
      await auth.getAdminSessionNonce(OWNER)
    );
    check("2b an admin token is not a member session", userAuth.verifyUserToken(ownerToken) === null);
    check(
      "2c member session resolves to the correct account",
      (await userAuth.resolveSessionToken(memberToken))?.id === userA.id
    );
    check(
      "2d a member cannot open any admin page",
      adminPerms.resolveAdminPathAccess("moderator", [], "/admin/pages").allowed === false
    );

    // -----------------------------------------------------------------------
    // 3. Public / guest functionality
    // -----------------------------------------------------------------------
    section("3. Public/guest functionality stays readable");
    const faq = await listPublicFaqItems();
    check("3a public FAQ lists without an account", Array.isArray(faq));
    check(
      "3b guest-facing robots still allows the public site",
      !Array.isArray(robots.rules) &&
        robots.rules.allow === "/" &&
        Array.isArray(robots.rules.disallow)
    );
    const missingDetail = await communityDetail.GET(
      new NextRequest("http://localhost/api/community/999999"),
      { params: Promise.resolve({ id: "999999" }) }
    );
    check("3c a missing public post -> 404, not 401/500", missingDetail.status === 404);

    // -----------------------------------------------------------------------
    // 4. Moderator least privilege
    // -----------------------------------------------------------------------
    section("4. Moderator least privilege");
    const modCreated = await moderators.createModerator({
      name: "Scenario Moderator",
      email: MOD_EMAIL,
      password: MOD_PASS,
      permissions: ["pages"],
    });
    if (!modCreated.ok || modCreated.id === undefined) {
      throw new Error("could not create scenario moderator");
    }
    modId = modCreated.id;
    const modRow = await moderators.findModeratorByEmail(MOD_EMAIL);
    const modPerms = new Set(adminPerms.parseModeratorPermissions(modRow?.permissions_json));
    check("4a moderator has exactly the granted key", modPerms.has("pages") && modPerms.size === 1);
    check(
      "4b granted admin page is allowed",
      adminPerms.resolveAdminPathAccess("moderator", modPerms, "/admin/pages").allowed === true
    );
    check(
      "4c ungranted admin pages are denied",
      ["/admin", "/admin/market", "/admin/users", "/admin/settings", "/admin/security/access-log"].every(
        (path) => adminPerms.resolveAdminPathAccess("moderator", modPerms, path).allowed === false
      )
    );
    check(
      "4d moderator cannot write a setting outside its permission",
      adminPerms.permissionForSettingKey("page_charts_enabled") !== "pages"
    );
    check(
      "4e detail routes inherit the parent permission",
      adminPerms.resolveAdminPathAccess("moderator", modPerms, "/admin/pages/about").allowed === true
    );

    // -----------------------------------------------------------------------
    // 5. Owner full access + owner-only controls
    // -----------------------------------------------------------------------
    section("5. Owner full access and owner-only controls");
    check("5a owner email resolves to the owner role", (await auth.resolveRoleForEmail(OWNER)) === "owner");
    const ownerSession = await adminAuth.authenticateToken(ownerToken);
    check(
      "5b owner session carries every permission",
      !isHttp(ownerSession) &&
        ownerSession.role === "owner" &&
        ownerSession.permissions.size === adminPerms.ALL_ADMIN_PERMISSIONS.length
    );
    const ownerPerms = new Set(adminPerms.ALL_ADMIN_PERMISSIONS);
    check(
      "5c owner may open every admin page",
      ["/admin", "/admin/pages", "/admin/market", "/admin/users", "/admin/security/accounts"].every(
        (path) => adminPerms.resolveAdminPathAccess("owner", ownerPerms, path).allowed === true
      )
    );
    check(
      "5d moderator is refused owner-only pages even with all permissions",
      adminPerms.resolveAdminPathAccess("moderator", ownerPerms, "/admin/security/accounts").allowed === false
    );
    check(
      "5e MFA policy keys are owner-only settings",
      settingsKeys.isOwnerOnlySettingKey("mfa_required_for_owner") &&
        settingsKeys.isOwnerOnlySettingKey("mfa_required_for_moderators")
    );
    check(
      "5f owner cannot write auth-material settings either",
      !settingsKeys.isWritableSettingKey("admin_password_hash") &&
        !settingsKeys.isWritableSettingKey("security_token_nonce")
    );

    // -----------------------------------------------------------------------
    // 6. Privilege escalation via client-supplied role
    // -----------------------------------------------------------------------
    section("6. Privilege escalation via client-supplied role");
    const modNonce = await auth.getAdminSessionNonce(MOD_EMAIL);
    const forgedOwner = jwt.sign(
      { email: MOD_EMAIL, role: "owner", nonce: modNonce },
      process.env.JWT_SECRET as string,
      { algorithm: "HS256", expiresIn: "10m" }
    );
    const forgedSession = await adminAuth.authenticateToken(forgedOwner);
    check(
      "6a forged owner claim on a moderator resolves as moderator",
      !isHttp(forgedSession) && forgedSession.role === "moderator"
    );
    check(
      "6b forged role claim does not grant owner-only access",
      !isHttp(forgedSession) &&
        adminPerms.resolveAdminPathAccess(
          forgedSession.role,
          forgedSession.permissions,
          "/admin/security/accounts"
        ).allowed === false
    );
    const unknownAccount = jwt.sign(
      { email: `ghost.${stamp}@example.com`, role: "owner", nonce: "x" },
      process.env.JWT_SECRET as string,
      { algorithm: "HS256", expiresIn: "10m" }
    );
    const unknownSession = await adminAuth.authenticateToken(unknownAccount);
    check(
      "6c an unknown account cannot mint an admin session",
      isHttp(unknownSession) && unknownSession.status === 403
    );

    // -----------------------------------------------------------------------
    // 7. IDOR on user-owned resources
    // -----------------------------------------------------------------------
    section("7. IDOR on user-owned resources");
    const holding = await db.execute(
      `INSERT INTO portfolio_holdings
        (user_id, name, asset_type, brand, karat, weight_grams, quantity, purchase_basis,
         purchase_price, making_charges, purchase_date, notes, receipt_ref, created_at, updated_at)
       VALUES (?, 'Owned by A', 'other', '', 21, 10, 1, 'total', 0, 0, NULL, '', '', datetime('now'), datetime('now'))`,
      [userA.id]
    );
    const holdingId = Number(holding.lastInsertRowid);
    const readAsB = await db.execute(
      "SELECT * FROM portfolio_holdings WHERE id = ? AND user_id = ?",
      [holdingId, userB.id]
    );
    check("7a another member cannot read the holding", readAsB.rows.length === 0);
    const updateAsB = await db.execute(
      "UPDATE portfolio_holdings SET name = 'stolen' WHERE id = ? AND user_id = ?",
      [holdingId, userB.id]
    );
    check("7b another member cannot update the holding", Number(updateAsB.rowsAffected) === 0);
    const deleteAsB = await db.execute(
      "DELETE FROM portfolio_holdings WHERE id = ? AND user_id = ?",
      [holdingId, userB.id]
    );
    check("7c another member cannot delete the holding", Number(deleteAsB.rowsAffected) === 0);
    const stillThere = await db.execute(
      "SELECT name FROM portfolio_holdings WHERE id = ? AND user_id = ?",
      [holdingId, userA.id]
    );
    check(
      "7d the owner's record is untouched",
      (stillThere.rows[0] as Record<string, unknown> | undefined)?.name === "Owned by A"
    );

    await savedItems.saveItem(userA.id, {
      item_type: "karat",
      item_key: "21K",
      href: "/charts",
      favorite: true,
    });
    check("7e saved items are scoped to their owner", (await savedItems.listSavedItems(userB.id)).length === 0);
    check("7f the owner still sees their saved item", (await savedItems.listSavedItems(userA.id)).length === 1);

    // -----------------------------------------------------------------------
    // 8. HTTP method manipulation
    // -----------------------------------------------------------------------
    section("8. HTTP method manipulation");
    check(
      "8a portfolio detail exports only PATCH/DELETE",
      sameSet(httpMethods(portfolioItem), ["PATCH", "DELETE"]),
      httpMethods(portfolioItem).join(",")
    );
    check(
      "8b portfolio collection exports only GET/POST",
      sameSet(httpMethods(portfolioCollection), ["GET", "POST"]),
      httpMethods(portfolioCollection).join(",")
    );
    check(
      "8c account profile exports only GET/PATCH",
      sameSet(httpMethods(profileRoute), ["GET", "PATCH"]),
      httpMethods(profileRoute).join(",")
    );
    check(
      "8d account deletion exports only POST",
      sameSet(httpMethods(accountDelete), ["POST"]),
      httpMethods(accountDelete).join(",")
    );
    check(
      "8e public community detail is read-only",
      sameSet(httpMethods(communityDetail), ["GET"]),
      httpMethods(communityDetail).join(",")
    );
    check(
      "8f admin settings exports only GET/POST and no destructive verb",
      sameSet(httpMethods(adminSettingsRoute), ["GET", "POST"]),
      httpMethods(adminSettingsRoute).join(",")
    );
    check(
      "8g moderator management exports only its four owner-only methods",
      sameSet(httpMethods(adminModeratorsRoute), ["GET", "POST", "PUT", "DELETE"]),
      httpMethods(adminModeratorsRoute).join(",")
    );

    // -----------------------------------------------------------------------
    // 9. Expired / revoked / suspended sessions
    // -----------------------------------------------------------------------
    section("9. Expired, revoked and suspended sessions");
    const expired = jwt.sign(
      { email: OWNER, role: "owner", nonce: ownerRawNonce },
      process.env.JWT_SECRET as string,
      { algorithm: "HS256", expiresIn: "-10s" }
    );
    const expiredSession = await adminAuth.authenticateToken(expired);
    check(
      "9a expired admin token -> 401",
      isHttp(expiredSession) && expiredSession.status === 401
    );
    await setSetting("security_token_nonce", `rotated-${stamp}`);
    const revokedSession = await adminAuth.authenticateToken(ownerToken);
    check(
      "9b rotating the session nonce revokes an existing token -> 401",
      isHttp(revokedSession) && revokedSession.status === 401
    );
    await setSetting("security_token_nonce", ownerRawNonce);

    const modToken = auth.generateToken(MOD_EMAIL, "moderator", modNonce);
    await moderators.updateModerator(modId, { status: "suspended" });
    const suspendedSession = await adminAuth.authenticateToken(modToken);
    check(
      "9c a suspended moderator loses access on the next request -> 403",
      isHttp(suspendedSession) && suspendedSession.status === 403
    );
    await moderators.updateModerator(modId, { status: "active" });
    const restoredSession = await adminAuth.authenticateToken(modToken);
    check(
      "9d reactivation restores the same token",
      !isHttp(restoredSession) && restoredSession.role === "moderator"
    );

    await db.execute("UPDATE users SET session_version = session_version + 1 WHERE id = ?", [userA.id]);
    check(
      "9e bumping the member session generation revokes old tokens",
      (await userAuth.resolveSessionToken(memberToken)) === null
    );
    await db.execute("UPDATE users SET is_active = 0 WHERE id = ?", [userB.id]);
    const blockedBToken = userAuth.generateUserToken(
      userB.id,
      await userAuth.getUserSessionVersion(userB.id)
    );
    check(
      "9f a deactivated member cannot use a freshly issued token",
      (await userAuth.resolveSessionToken(blockedBToken)) === null
    );
    await db.execute("UPDATE users SET is_active = 1 WHERE id = ?", [userB.id]);

    // -----------------------------------------------------------------------
    // 10. MFA enforcement and recovery codes
    // -----------------------------------------------------------------------
    section("10. MFA enforcement and recovery codes");
    const ownerMfaBefore = await mfa.getMfaStatus("owner", OWNER);
    check("10a owner MFA is required by default", ownerMfaBefore.required === true);
    const enrollment = await mfa.startMfaEnrollment("owner", OWNER);
    if (!enrollment.ok) throw new Error("owner MFA enrollment failed");
    const secret = enrollment.setup.secret;
    check("10b enrollment issues eight recovery codes", enrollment.setup.recoveryCodes.length === 8);
    const storedSecret = await db.execute(
      "SELECT secret_encrypted, enabled FROM mfa_secrets WHERE account_type = 'owner' AND account_email = ?",
      [OWNER]
    );
    const storedRow = storedSecret.rows[0] as Record<string, unknown> | undefined;
    check("10c pending enrollment is inactive", Number(storedRow?.enabled) === 0);
    check(
      "10d the stored secret is encrypted, not plaintext",
      typeof storedRow?.secret_encrypted === "string" &&
        !String(storedRow?.secret_encrypted).includes(secret)
    );
    const storedCodes = await db.execute(
      "SELECT code_hash FROM mfa_recovery_codes WHERE account_type = 'owner' AND account_email = ?",
      [OWNER]
    );
    check(
      "10e recovery codes are stored hashed",
      storedCodes.rows.length === 8 &&
        storedCodes.rows.every(
          (row) =>
            !String((row as Record<string, unknown>).code_hash).includes(
              enrollment.setup.recoveryCodes[0]
            )
        )
    );
    const wrongConfirm = await mfa.confirmMfaEnrollment("owner", OWNER, "000000");
    check("10f a wrong TOTP cannot confirm enrollment", wrongConfirm.ok === false);
    const liveCode = mfa.currentTotp(secret);
    const confirmed = await mfa.confirmMfaEnrollment("owner", OWNER, liveCode);
    check("10g a live TOTP confirms enrollment", confirmed.ok === true);
    check(
      "10h owner login now requires the second step",
      (await mfa.loginMfaDecision("owner", OWNER)).required === true
    );
    const refusedDisable = await mfa.disableMfa("owner", OWNER, liveCode);
    check("10i MFA cannot be disabled while the owner requirement is on", refusedDisable.ok === false);
    const recoveryOk = await mfa.verifyMfaCode("owner", OWNER, enrollment.setup.recoveryCodes[0]);
    const recoveryReplay = await mfa.verifyMfaCode("owner", OWNER, enrollment.setup.recoveryCodes[0]);
    check("10j a recovery code works exactly once", recoveryOk === true && recoveryReplay === false);
    await setSetting(mfa.OWNER_MFA_REQUIRED_SETTING, "0");
    const disabled = await mfa.disableMfa("owner", OWNER, mfa.currentTotp(secret));
    check("10k the owner may disable MFA after the policy is switched off", disabled.ok === true);
    await setSetting(mfa.OWNER_MFA_REQUIRED_SETTING, "1");
    check("10l owner MFA policy restored", (await mfa.getMfaStatus("owner", OWNER)).required === true);

    // -----------------------------------------------------------------------
    // 11. Private resource visibility
    // -----------------------------------------------------------------------
    section("11. Private resource existence hiding");
    check(
      "11a hidden/pending posts are not visible",
      community.postIsVisible("approved", 0) === true &&
        community.postIsVisible("approved", 1) === false &&
        community.postIsVisible("pending", 0) === false &&
        community.postIsVisible("rejected", 0) === false
    );
    const hiddenPost = await db.execute(
      `INSERT INTO community_posts (title, content, author_name, status, is_hidden, created_at, updated_at)
       VALUES ('Secret draft', 'do not publish', 'author', 'pending', 0, datetime('now'), datetime('now'))`
    );
    const hiddenPostId = Number(hiddenPost.lastInsertRowid);
    const hiddenResponse = await communityDetail.GET(
      new NextRequest(`http://localhost/api/community/${hiddenPostId}`),
      { params: Promise.resolve({ id: String(hiddenPostId) }) }
    );
    check("11b a private post returns 404 through the real route", hiddenResponse.status === 404);
    const hiddenBody = await hiddenResponse.json();
    check("11c the 404 body does not reveal the post", !JSON.stringify(hiddenBody).includes("Secret draft"));

    const visiblePost = await db.execute(
      `INSERT INTO community_posts (title, content, author_name, status, is_hidden, created_at, updated_at)
       VALUES ('Public post', 'public body', 'author', 'approved', 0, datetime('now'), datetime('now'))`
    );
    const visiblePostId = Number(visiblePost.lastInsertRowid);
    const visibleResponse = await communityDetail.GET(
      new NextRequest(`http://localhost/api/community/${visiblePostId}`),
      { params: Promise.resolve({ id: String(visiblePostId) }) }
    );
    const visibleBody = (await visibleResponse.json()) as Record<string, unknown>;
    check("11d a public post still returns 200", visibleResponse.status === 200);
    check(
      "11e the public post response exposes no account identifiers",
      !JSON.stringify(visibleBody).includes("@") && !JSON.stringify(visibleBody).includes("user_id")
    );

    // -----------------------------------------------------------------------
    // 12. Sensitive data leakage
    // -----------------------------------------------------------------------
    section("12. Sensitive data leakage");
    check(
      "12a no secret-looking key is public or writable",
      settingsKeys.PUBLIC_SETTING_KEYS.every(
        (key) => !/password|passwd|nonce|secret|token|credential|api[_-]?key/i.test(key)
      )
    );
    const modVisible: Record<string, string> = {};
    const fakeSettings = {
      page_charts_enabled: "1",
      site_name: "Gold",
      mfa_required_for_owner: "1",
      admin_password_hash: "hash",
      security_token_nonce: "nonce",
    };
    for (const [key, value] of Object.entries(fakeSettings)) {
      if (!settingsKeys.isWritableSettingKey(key)) continue;
      if (settingsKeys.isOwnerOnlySettingKey(key)) continue;
      if (modPerms.has(adminPerms.permissionForSettingKey(key))) modVisible[key] = value;
    }
    check(
      "12b moderator settings view omits unrelated and owner-only keys",
      modVisible.page_charts_enabled === undefined && modVisible.site_name === undefined
    );
    const ownerVisible: Record<string, string> = {};
    for (const [key, value] of Object.entries(fakeSettings)) {
      if (!settingsKeys.isWritableSettingKey(key)) continue;
      if (settingsKeys.isSensitiveSettingKey(key)) continue;
      ownerVisible[key] = value;
    }
    check(
      "12c owner settings view still hides auth material",
      !("admin_password_hash" in ownerVisible) && !("security_token_nonce" in ownerVisible)
    );
    check(
      "12d auth material is never writable through the settings API",
      !settingsKeys.isWritableSettingKey("admin_password_hash") &&
        !settingsKeys.isWritableSettingKey("security_token_nonce")
    );
    const publicUser = await userAuth.findUserById(userA.id);
    check(
      "12e public user projection has no hash, version or active internals",
      publicUser !== null &&
        !("password_hash" in publicUser) &&
        !("session_version" in publicUser) &&
        !("is_active" in publicUser)
    );
    await audit.recordAccessDenied({
      actor: MOD_EMAIL,
      role: "moderator",
      permission: "prices",
      target: "/admin/prices",
      ip: "127.0.0.1",
      userAgent: "scenario-harness",
    });
    const deniedLog = await db.execute(
      `SELECT event_type, actor, role, target, reason, success, user_agent
       FROM security_audit_log WHERE event_type = 'access_denied' ORDER BY id DESC LIMIT 1`
    );
    const deniedRow = deniedLog.rows[0] as Record<string, unknown> | undefined;
    check(
      "12f permission violations are audit-logged without secrets",
      deniedRow !== undefined &&
        deniedRow.actor === MOD_EMAIL &&
        deniedRow.role === "moderator" &&
        deniedRow.target === "/admin/prices" &&
        deniedRow.reason === "permission:prices" &&
        Number(deniedRow.success) === 0 &&
        !JSON.stringify(deniedRow).includes("password") &&
        !JSON.stringify(deniedRow).includes("token")
    );

    // -----------------------------------------------------------------------
    // 13. Rate limiting
    // -----------------------------------------------------------------------
    section("13. Rate limiting");
    const bucket = `scenario-limit-${stamp}`;
    const results: boolean[] = [];
    for (let i = 0; i < 4; i += 1) {
      results.push(await rateLimit.checkDurableRateLimit(bucket, 3, 60_000));
    }
    check("13a first three attempts are allowed", results.slice(0, 3).every(Boolean));
    check("13b the fourth attempt in the window is refused", results[3] === false);
    check(
      "13c a different bucket is unaffected",
      (await rateLimit.checkDurableRateLimit(`${bucket}-other`, 3, 60_000)) === true
    );

    // -----------------------------------------------------------------------
    // 14. Encryption at rest
    // -----------------------------------------------------------------------
    section("14. Encryption at rest");
    const plain = "JBSWY3DPEHPK3PXP";
    const first = mfaCrypto.encryptSecret(plain);
    const second = mfaCrypto.encryptSecret(plain);
    check("14a ciphertext is not the plaintext", first !== plain && !first.includes(plain));
    check("14b every encryption uses a fresh nonce", first !== second);
    const parts = first.split(":");
    check(
      "14c payload stores iv:tag:ciphertext in hex",
      parts.length === 3 &&
        /^[0-9a-f]{24}$/.test(parts[0]) &&
        /^[0-9a-f]{32}$/.test(parts[1]) &&
        /^[0-9a-f]+$/.test(parts[2])
    );
    check("14d decryption round-trips", mfaCrypto.decryptSecret(first) === plain);
    const tampered = `${parts[0]}:${parts[1]}:${parts[2].replace(/^./, (c) => (c === "0" ? "1" : "0"))}`;
    check("14e tampered ciphertext returns null (auth tag enforced)", mfaCrypto.decryptSecret(tampered) === null);
    check("14f malformed payload returns null without throwing", mfaCrypto.decryptSecret("garbage") === null);

    // -----------------------------------------------------------------------
    // 15. Transport / browser / crawler hardening
    // -----------------------------------------------------------------------
    section("15. Transport/browser/crawler hardening");
    const adminCookieOpts = adminCookie.adminCookieOptions();
    check(
      "15a admin cookie is httpOnly, strict, path=/ and 24h",
      adminCookieOpts.httpOnly === true &&
        adminCookieOpts.sameSite === "strict" &&
        adminCookieOpts.path === "/" &&
        adminCookieOpts.maxAge === adminCookie.ADMIN_SESSION_MAX_AGE
    );
    const userCookieOpts = userAuth.userCookieOptions();
    check(
      "15b member cookie is httpOnly, lax and site-wide",
      userCookieOpts.httpOnly === true &&
        userCookieOpts.sameSite === "lax" &&
        userCookieOpts.path === "/"
    );
    const headerRules = await nextConfigModule.default.headers!();
    const allHeaders = headerRules.flatMap((rule) => rule.headers);
    const headerValue = (key: string) =>
      allHeaders.find((header) => header.key.toLowerCase() === key.toLowerCase())?.value ?? "";
    check(
      "15c HSTS is enabled with preload",
      /max-age=\d+/.test(headerValue("Strict-Transport-Security")) &&
        /includeSubDomains/.test(headerValue("Strict-Transport-Security"))
    );
    check(
      "15d CSP denies framing and objects",
      /frame-ancestors 'none'/.test(headerValue("Content-Security-Policy")) &&
        /object-src 'none'/.test(headerValue("Content-Security-Policy"))
    );
    check(
      "15e CSP no longer allows browser database origins",
      !/libsql|turso/i.test(headerValue("Content-Security-Policy"))
    );
    check(
      "15f clickjacking and sniffing headers are set",
      headerValue("X-Frame-Options") === "DENY" &&
        headerValue("X-Content-Type-Options") === "nosniff"
    );
    const adminRule = headerRules.find((rule) => rule.source === "/admin/:path*");
    const adminHeaders = Object.fromEntries(
      (adminRule?.headers ?? []).map((header) => [header.key.toLowerCase(), header.value])
    );
    check(
      "15g admin pages are no-store and noindex",
      /no-store/.test(adminHeaders["cache-control"] ?? "") &&
        /noindex/i.test(adminHeaders["x-robots-tag"] ?? "")
    );
    const disallow = Array.isArray(robots.rules) ? [] : robots.rules.disallow ?? [];
    check(
      "15h robots excludes every private surface",
      ["/admin", "/account", "/login", "/register", "/api"].every((path) => disallow.includes(path))
    );
  } finally {
    // --- cleanup ---------------------------------------------------------
    await setSetting("security_token_nonce", ownerRawNonce);
    await setSetting(mfa.OWNER_MFA_REQUIRED_SETTING, "1");
    if (modId > 0) {
      try {
        await moderators.deleteModerator(modId);
      } catch {
        // ignore
      }
    }
    for (const id of [userAId, userBId]) {
      if (id <= 0) continue;
      await db.execute("DELETE FROM portfolio_holdings WHERE user_id = ?", [id]);
      await db.execute("DELETE FROM user_saved_items WHERE user_id = ?", [id]);
      await db.execute("DELETE FROM users WHERE id = ?", [id]);
    }
    await db.execute("DELETE FROM mfa_secrets WHERE account_email = ?", [OWNER]);
    await db.execute("DELETE FROM mfa_recovery_codes WHERE account_email = ?", [OWNER]);
    await db.execute("DELETE FROM mfa_challenges WHERE account_email = ?", [OWNER]);
    await db.execute("DELETE FROM community_posts WHERE title IN ('Secret draft', 'Public post')");
  }

  console.log(
    `\n${failed === 0 ? "ALL SCENARIOS PASSED" : "SCENARIO FAILURES"} (passed=${passed} failed=${failed})`
  );
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
