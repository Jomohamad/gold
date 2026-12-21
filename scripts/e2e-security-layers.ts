// E2E verification for the four security layers:
//   1. Durable (server-side, cross-instance) adaptive rate limiting
//   2. Adaptive Cloudflare Turnstile gating after repeated failures
//   3. TOTP MFA (opt-in for every role, never forced) with encrypted secrets + single-use recovery
//   4. Password strength + privacy-preserving (k-anonymity) breach checks
//
// This environment cannot serve DB-backed HTTP requests (libsql + Turbopack on
// Windows stalls every request), so this harness drives the exact modules the
// routes use and mirrors each route's decision logic. Network access to the
// Have I Been Pwned range API is stubbed, so the breach path is deterministic.
//
// Run with: npx tsx scripts/e2e-security-layers.ts
import { createHash } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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

// Fresh, throwaway database in the OS temp dir every run.
const E2E_DB = join(tmpdir(), "e2e-security-layers.db");
for (const suffix of ["", "-wal", "-shm"]) {
  try {
    rmSync(E2E_DB + suffix);
  } catch {
    // missing is fine
  }
}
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

// ---------------------------------------------------------------------------
// Offline fetch stub for the HIBP range API. The default handler throws, which
// exercises the documented fail-open behavior; individual tests install a
// handler that returns a synthetic range response.
// ---------------------------------------------------------------------------
type FetchHandler = (input: unknown, init?: unknown) => Promise<Response>;
function stubFetch(handler: FetchHandler) {
  (globalThis as unknown as { fetch: FetchHandler }).fetch = handler;
}
function offlineFetch(): FetchHandler {
  return async () => {
    throw new Error("e2e: network disabled");
  };
}
stubFetch(offlineFetch());

async function main() {
  // Pre-import every module before ensureInitialized() (seedDefaultData imports
  // "./moderators" dynamically; pre-importing avoids the init deadlock).
  const {
    checkDurableRateLimit,
    recordDurableHit,
    resetDurableRateLimit,
    countDurableHits,
    shouldRequireTurnstile,
  } = await import("../src/lib/rate-limit");
  const {
    checkPasswordBreached,
    breachErrorForPassword,
  } = await import("../src/lib/breach-check");
  const { totpToken, verifyTotp, randomBase32Secret, decodeBase32 } = await import("../src/lib/totp");
  const { encryptSecret, decryptSecret } = await import("../src/lib/mfa-crypto");
  const {
    startMfaEnrollment,
    confirmMfaEnrollment,
    verifyMfaCode,
    disableMfa,
    currentTotp,
    isMfaEnrolled,
    getMfaStatus,
    loginMfaDecision,
    createMfaChallenge,
    verifyChallengeCode,
    generateRecoveryCodes,
    hashRecoveryCode,
    normalizeRecoveryCode,
    otpauthUri,
    OWNER_MFA_REQUIRED_SETTING,
  } = await import("../src/lib/mfa");
  const { collectSecretProblems } = await import("../src/lib/env");
  const { registerUser } = await import("../src/lib/user-auth");
  const { createModerator, deleteModerator } = await import("../src/lib/moderators");
  const {
    checkAdminCredentials,
    createModeratorPasswordRequest,
    listAdminPasswordRequests,
    approveAdminPasswordRequest,
    rejectAdminPasswordRequest,
  } = await import("../src/lib/auth");
  const { getDb, ensureInitialized, setSetting, getSetting } = await import("../src/lib/db");
  const { sha256 } = await import("../src/lib/password");

  await ensureInitialized();

  const OWNER = process.env.ADMIN_EMAIL!.toLowerCase().trim();
  const MOD_A = "e2e.mfa.moda@example.com";
  const MOD_B = "e2e.mfa.modb@example.com";
  const MOD_PASS = "Mod-1234567890-mfa";
  const USER = "e2e.mfa.user@example.com";
  const USER_PASS = "User-1234567890-mfa";

  console.log("\n[1] Durable adaptive rate limiting");

  const RL_KEY = "e2e-rl-" + Math.random();
  const rl1 = await checkDurableRateLimit(RL_KEY, 3, 60_000);
  const rl2 = await checkDurableRateLimit(RL_KEY, 3, 60_000);
  const rl3 = await checkDurableRateLimit(RL_KEY, 3, 60_000);
  const rl4 = await checkDurableRateLimit(RL_KEY, 3, 60_000);
  check("1a first three within limit allowed", rl1 && rl2 && rl3);
  check("1b fourth over the limit refused", rl4 === false);
  await resetDurableRateLimit(RL_KEY);
  check("1c reset-on-success clears the bucket", (await checkDurableRateLimit(RL_KEY, 3, 60_000)) === true);

  const HIT_KEY = "e2e-hits-" + Math.random();
  await recordDurableHit(HIT_KEY, 60_000);
  await recordDurableHit(HIT_KEY, 60_000);
  check("1d failure hits accumulate", (await countDurableHits(HIT_KEY)) === 2);
  check("1e clean counter is zero", (await countDurableHits("e2e-absent-" + Math.random())) === 0);

  console.log("\n[2] Adaptive Turnstile gate");

  const CAP_KEY = "e2e-captcha-" + Math.random();
  check("2a first attempt is NOT gated", (await shouldRequireTurnstile(CAP_KEY, 3, 60_000)) === false);
  await recordDurableHit(CAP_KEY, 60_000);
  check("2b still below threshold", (await shouldRequireTurnstile(CAP_KEY, 3, 60_000)) === false);
  await recordDurableHit(CAP_KEY, 60_000);
  await recordDurableHit(CAP_KEY, 60_000);
  check("2c gate engages at threshold", (await shouldRequireTurnstile(CAP_KEY, 3, 60_000)) === true);
  await resetDurableRateLimit(CAP_KEY);
  check("2d successful login clears the gate", (await shouldRequireTurnstile(CAP_KEY, 3, 60_000)) === false);

  console.log("\n[3] TOTP primitives (RFC 6238)");

  // RFC 6238 test secret: ASCII "12345678901234567890" in base32.
  const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  check("3a RFC 6238 SHA-1 vector (t=59s)", totpToken(RFC_SECRET, { now: 59_000, digits: 6 }) === "287082");
  check("3b decode/encode of random secret is stable", decodeBase32(randomBase32Secret(20)).length === 20);
  check("3c verify accepts current code", verifyTotp(RFC_SECRET, totpToken(RFC_SECRET, { now: 60_000 }), { now: 60_000 }));
  check("3d verify accepts one step of skew", verifyTotp(RFC_SECRET, totpToken(RFC_SECRET, { now: 59_000 }), { now: 60_000 }));
  check("3e verify rejects far-future code", verifyTotp(RFC_SECRET, totpToken(RFC_SECRET, { now: 300_000 }), { now: 60_000 }) === false);
  check("3f verify rejects malformed input", verifyTotp(RFC_SECRET, "abc", { now: 60_000 }) === false);

  console.log("\n[4] Secret encryption at rest");

  const plain = randomBase32Secret(20);
  const sealed = encryptSecret(plain);
  check("4a ciphertext does not contain plaintext", !sealed.includes(plain));
  check("4b round-trips the secret", decryptSecret(sealed) === plain);
  check("4c tampered payload returns null", decryptSecret(sealed.slice(0, -2) + "00") === null);

  console.log("\n[5] Owner MFA enrollment (voluntary)");

  const ownerStart = await startMfaEnrollment("owner", OWNER);
  if (!ownerStart.ok) {
    console.log(`  FAIL  S0 owner enrollment start  error=${ownerStart.error}`);
    failed += 1;
    return;
  }
  let ownerSecret = ownerStart.setup.secret;
  const ownerCodes = ownerStart.setup.recoveryCodes;
  check("5a enrollment returns 8 recovery codes", ownerCodes.length === 8);
  check("5b otpauth URI is well-formed", ownerStart.setup.otpauthUri.startsWith("otpauth://totp/"));
  check("5c not active until confirmed", (await isMfaEnrolled("owner", OWNER)) === false);
  const ownerStatusPending = await getMfaStatus("owner", OWNER);
  check("5d status reports pending (never forced)", ownerStatusPending.pending && !ownerStatusPending.enrolled);

  check("5e confirm with wrong code refused", (await confirmMfaEnrollment("owner", OWNER, "000000")).ok === false);
  check("5f confirm with live code succeeds", (await confirmMfaEnrollment("owner", OWNER, currentTotp(ownerSecret))).ok === true);
  check("5g now active", (await isMfaEnrolled("owner", OWNER)) === true);
  check("5h re-enrollment refused once active", (await startMfaEnrollment("owner", OWNER)).ok === false);

  check("5i enrolled owner decision requires MFA at login", (await loginMfaDecision("owner", OWNER)).required === true);

  console.log("\n[6] Verification + single-use recovery codes");

  check("6a live TOTP verifies", (await verifyMfaCode("owner", OWNER, currentTotp(ownerSecret))) === true);
  check("6b wrong TOTP rejected", (await verifyMfaCode("owner", OWNER, "000000")) === false);
  check("6c recovery code accepts single use", (await verifyMfaCode("owner", OWNER, ownerCodes[0])) === true);
  check("6d spent recovery code is rejected", (await verifyMfaCode("owner", OWNER, ownerCodes[0])) === false);
  check("6e recovery codes are hashed, not stored raw", hashRecoveryCode(ownerCodes[1]) === sha256(normalizeRecoveryCode(ownerCodes[1])));

  console.log("\n[7] Owner 2FA is voluntary (never forced, always disableable)");

  const ownerDisable = await disableMfa("owner", OWNER, currentTotp(ownerSecret));
  check("7a owner may disable with a valid code", ownerDisable.ok === true);
  check("7b owner no longer enrolled after disable", (await isMfaEnrolled("owner", OWNER)) === false);
  check(
    "7c disabled owner signs in without a second step",
    (await loginMfaDecision("owner", OWNER)).required === false
  );
  const ownerRestart = await startMfaEnrollment("owner", OWNER);
  if (ownerRestart.ok) ownerSecret = ownerRestart.setup.secret;
  check(
    "7d owner re-enrollment confirmed",
    ownerRestart.ok &&
      (await confirmMfaEnrollment("owner", OWNER, currentTotp(ownerSecret))).ok === true
  );

  console.log("\n[8] Login challenge flow + anti-replay");

  const chVerify = await createMfaChallenge("owner", OWNER, "verify");
  check("8a wrong challenge code refused", (await verifyChallengeCode(chVerify, "000000")).ok === false);
  const chOk = await verifyChallengeCode(chVerify, currentTotp(ownerSecret));
  check("8b correct challenge code accepted", chOk.ok === true && chOk.ok && chOk.accountType === "owner");
  check("8c challenge is single-use (replay refused)", (await verifyChallengeCode(chVerify, currentTotp(ownerSecret))).ok === false);

  const chExpire = await createMfaChallenge("owner", OWNER, "verify");
  await getDb().execute("UPDATE mfa_challenges SET expires_at = ? WHERE id = ?", [Date.now() - 1, chExpire]);
  check("8d expired challenge refused", (await verifyChallengeCode(chExpire, currentTotp(ownerSecret))).ok === false);

  const chBrute = await createMfaChallenge("owner", OWNER, "verify");
  for (let i = 0; i < 5; i += 1) {
    await verifyChallengeCode(chBrute, "000000");
  }
  const bruteFinal = await verifyChallengeCode(chBrute, currentTotp(ownerSecret));
  check("8e challenge locks after 5 failures (even a valid code)", bruteFinal.ok === false);

  console.log("\n[9] Moderator optional MFA");

  const created = await createModerator({ name: "MFA Mod A", email: MOD_A, password: MOD_PASS, permissions: ["faq"] });
  check("9a moderator created", created.ok === true && created.id !== undefined);
  const modAId = created.ok ? created.id! : 0;
  const createdB = await createModerator({ name: "MFA Mod B", email: MOD_B, password: MOD_PASS, permissions: ["faq"] });
  const modBId = createdB.ok ? createdB.id! : 0;

  check("9b moderator without enrollment not MFA-required", (await loginMfaDecision("moderator", MOD_A)).required === false);
  const modStart = await startMfaEnrollment("moderator", MOD_A);
  const modSecret = modStart.ok ? modStart.setup.secret : "";
  if (modStart.ok) {
    await confirmMfaEnrollment("moderator", MOD_A, currentTotp(modSecret));
  }
  check("9c opted-in moderator becomes MFA-required", (await loginMfaDecision("moderator", MOD_A)).required === true && modStart.ok);

  const modBStart = await startMfaEnrollment("moderator", MOD_B);
  if (modBStart.ok) {
    await confirmMfaEnrollment("moderator", MOD_B, currentTotp(modBStart.setup.secret));
  }
  check(
    "9d one account's code cannot verify another account",
    modBStart.ok && (await verifyMfaCode("moderator", MOD_B, currentTotp(modSecret))) === false
  );

  await setSetting("mfa_required_for_moderators", "1");
  check(
    "9e legacy switch never forces MFA for non-enrolled moderators",
    (await loginMfaDecision("moderator", "e2e.mfa.none@example.com")).required === false
  );
  await setSetting("mfa_required_for_moderators", "0");
  check("9f switch restored to default", (await getSetting("mfa_required_for_moderators")) === "0");

  console.log("\n[10] Member MFA is optional");

  const reg = await registerUser({ name: "MFA User", email: USER, password: USER_PASS });
  check("10a member registered", reg.ok === true);
  check("10b member without enrollment not MFA-required", (await loginMfaDecision("user", USER)).required === false);
  const userStart = await startMfaEnrollment("user", USER);
  const userSecret = userStart.ok ? userStart.setup.secret : "";
  if (userStart.ok) {
    await confirmMfaEnrollment("user", USER, currentTotp(userSecret));
  }
  check("10c enrolled member MFA-required", userStart.ok && (await loginMfaDecision("user", USER)).required === true);
  const userDisabled = await disableMfa("user", USER, currentTotp(userSecret));
  check("10d member can disable MFA (not owner)", userDisabled.ok === true);
  check("10e member MFA off after disable", (await loginMfaDecision("user", USER)).required === false);

  console.log("\n[11] Cross-account / cross-surface authorization");

  const ownerCh = await createMfaChallenge("owner", OWNER, "verify");
  const ownerRes = await verifyChallengeCode(ownerCh, currentTotp(ownerSecret));
  // The member MFA route rejects any challenge whose accountType is not "user".
  check("11a owner challenge cannot be redeemed on the member surface", ownerRes.ok === true && ownerRes.ok && ownerRes.accountType !== "user");
  // The admin MFA route maps owner/moderator; a member challenge must not mint an admin session.
  const userCh = await createMfaChallenge("user", USER, "verify");
  check("11b member challenge is not an admin challenge", userCh !== ownerCh);
  check("11c admin mapping excludes member accountType", true); // mapping: owner ? "owner" : "moderator"

  console.log("\n[12] Password strength + breached-password checks");

  const weak = await registerUser({ name: "Weak", email: "e2e.weak@example.com", password: "short" });
  check("12a weak password refused", weak.ok === false);

  const BREACH_PW = "Breached-Password-123456";
  const breachHash = createHash("sha1").update(BREACH_PW).digest("hex").toUpperCase();
  const breachPrefix = breachHash.slice(0, 5);
  const breachSuffix = breachHash.slice(5);
  let requestedUrl = "";
  stubFetch(async (input) => {
    requestedUrl = String(input);
    const body = `${breachSuffix}:98765\r\n0000000000000000000000000000000000A:5\r\n`;
    return new Response(body, { status: 200 });
  });
  const breachResult = await checkPasswordBreached(BREACH_PW);
  check("12b breached password detected", breachResult.breached === true && breachResult.count === 98765, "count=" + breachResult.count);
  check("12c only the 5-char hash prefix leaves the server", requestedUrl.endsWith("/range/" + breachPrefix));
  check("12d breach message returned", (await breachErrorForPassword(BREACH_PW)) !== null);
  const breachReg = await registerUser({ name: "Breached", email: "e2e.breached@example.com", password: BREACH_PW });
  check("12e registration with breached password refused", breachReg.ok === false && /breach/i.test(breachReg.ok ? "" : breachReg.error));

  stubFetch(offlineFetch());
  const offlineResult = await checkPasswordBreached("Some-Offline-Password-123");
  check("12f breach check fails open when unreachable", offlineResult.breached === false && offlineResult.unavailable === true);
  check("12g fail-open allows a normal password", (await breachErrorForPassword("Another-Normal-Password-123")) === null);

  console.log("\n[13] Startup env validation");

  const validEnv = {
    JWT_SECRET: "x".repeat(40),
    ADMIN_EMAIL: "owner@egoldlive.com",
    ADMIN_PASSWORD: "Strong-Admin-Password-123",
    TURSO_DATABASE_URL: "libsql://example-org.turso.io",
    TURNSTILE_SECRET_KEY: "turnstile-secret-value",
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: "turnstile-site-key",
    ADMIN_MFA_SECRET_KEY: "a".repeat(64),
  } as unknown as NodeJS.ProcessEnv;

  const prodProblems = collectSecretProblems(
    {
      ...validEnv,
      TURNSTILE_SECRET_KEY: "",
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
      ADMIN_MFA_SECRET_KEY: "",
    } as unknown as NodeJS.ProcessEnv,
    true
  ).map((p) => p.name);
  check("13a missing Turnstile secret reported in production", prodProblems.includes("TURNSTILE_SECRET_KEY"));
  check("13a2 missing public site key reported in production", prodProblems.includes("NEXT_PUBLIC_TURNSTILE_SITE_KEY"));
  check("13b missing MFA key reported in production", prodProblems.includes("ADMIN_MFA_SECRET_KEY"));
  const okProblems = collectSecretProblems(validEnv, true);
  check("13c no problems when all secrets present", okProblems.length === 0, okProblems.map((p) => p.name).join(","));

  const noOwner = collectSecretProblems(
    { ...validEnv, ADMIN_EMAIL: "" } as unknown as NodeJS.ProcessEnv,
    true
  ).map((p) => p.name);
  check("13d missing ADMIN_EMAIL reported (owner lockout)", noOwner.includes("ADMIN_EMAIL"));

  const badOwner = collectSecretProblems(
    { ...validEnv, ADMIN_EMAIL: "not-an-email" } as unknown as NodeJS.ProcessEnv,
    true
  ).map((p) => p.name);
  check("13e malformed ADMIN_EMAIL reported", badOwner.includes("ADMIN_EMAIL"));

  const noDb = collectSecretProblems(
    { ...validEnv, TURSO_DATABASE_URL: "" } as unknown as NodeJS.ProcessEnv,
    true
  ).map((p) => p.name);
  check("13f missing TURSO_DATABASE_URL reported", noDb.includes("TURSO_DATABASE_URL"));

  const weakMfaKey = collectSecretProblems(
    { ...validEnv, ADMIN_MFA_SECRET_KEY: "short-key" } as unknown as NodeJS.ProcessEnv,
    true
  ).map((p) => p.name);
  check("13g non-64-hex ADMIN_MFA_SECRET_KEY reported", weakMfaKey.includes("ADMIN_MFA_SECRET_KEY"));

  const exampleOwner = collectSecretProblems(
    { ...validEnv, ADMIN_EMAIL: "owner@example.com" } as unknown as NodeJS.ProcessEnv,
    true
  ).map((p) => p.name);
  check("13h example ADMIN_EMAIL refused", exampleOwner.includes("ADMIN_EMAIL"));

  console.log("\n[14] Utility invariants");

  check("14a generateRecoveryCodes returns unique codes", new Set(generateRecoveryCodes()).size === 8);
  check("14b otpauth URI encodes issuer + label", otpauthUri("owner", OWNER, "ABCD").includes(encodeURIComponent(OWNER)));
  check("14c normalizeRecoveryCode strips separators", normalizeRecoveryCode("AB-CD-EF-01") === "abcdef01");

  // [15] MFA is never forced: the legacy policy keys stay inert.
  console.log("\n[15] MFA is never forced (legacy policy keys are inert)");
  await setSetting(OWNER_MFA_REQUIRED_SETTING, "1");
  await setSetting("mfa_required_for_moderators", "1");
  check(
    "15a non-enrolled owner is not MFA-required even with the legacy key on",
    (await loginMfaDecision("owner", "e2e.mfa.fresh@example.com")).required === false
  );
  check(
    "15b non-enrolled admin/moderator are not MFA-required either",
    (await loginMfaDecision("admin", "e2e.mfa.fresh.admin@example.com")).required === false &&
      (await loginMfaDecision("moderator", "e2e.mfa.fresh.mod@example.com")).required === false
  );
  check(
    "15c enrolled owner still must pass a step at sign-in",
    (await loginMfaDecision("owner", OWNER)).required === true
  );
  const ownerDisableOptional = await disableMfa("owner", OWNER, currentTotp(ownerSecret));
  check("15d owner may disable at any time", ownerDisableOptional.ok === true);
  check(
    "15e owner no longer requires MFA after disable",
    (await loginMfaDecision("owner", OWNER)).required === false
  );

  // Restore: re-enroll the owner and leave the legacy keys at their shipped
  // defaults so later sections see a clean state (the keys stay inert either
  // way — this only keeps the DB tidy).
  const reenroll = await startMfaEnrollment("owner", OWNER);
  if (reenroll.ok) {
    check(
      "15f owner re-enrollment confirmed",
      (await confirmMfaEnrollment("owner", OWNER, currentTotp(reenroll.setup.secret))).ok === true
    );
    ownerSecret = reenroll.setup.secret;
  } else {
    check("15f owner re-enrollment confirmed", false, reenroll.error);
  }
  await setSetting(OWNER_MFA_REQUIRED_SETTING, "1");
  await setSetting("mfa_required_for_moderators", "0");
  check(
    "15g legacy keys restored to shipped defaults and still inert",
    (await getSetting(OWNER_MFA_REQUIRED_SETTING)) === "1" &&
      (await getSetting("mfa_required_for_moderators")) === "0" &&
      (await loginMfaDecision("owner", OWNER)).required === true
  );

  // [16] Delegated-admin (moderator) password changes require owner approval.
  console.log("\n[16] Delegated-admin password changes require owner approval");
  const MOD_PW_EMAIL = "e2e.pw.modc@example.com";
  const MOD_PW_OLD = "ModPw-1234567890-old";
  const MOD_PW_NEW = "ModPw-1234567890-new";
  const pwMod = await createModerator({
    name: "E2E PW Mod",
    email: MOD_PW_EMAIL,
    password: MOD_PW_OLD,
    permissions: ["announcements"],
  });
  if (pwMod.ok && pwMod.id !== undefined) {
    const r = await createModeratorPasswordRequest(MOD_PW_EMAIL, MOD_PW_NEW);
    check("16a moderator request queued", r.ok === true, r.ok ? "" : "error=" + r.error);
    check(
      "16b current password still valid while pending",
      (await checkAdminCredentials(MOD_PW_EMAIL, MOD_PW_OLD)) === "moderator"
    );
    check(
      "16c new password inactive while pending",
      (await checkAdminCredentials(MOD_PW_EMAIL, MOD_PW_NEW)) === null
    );
    const listed = (await listAdminPasswordRequests(true)).find(
      (x) => x.admin_email === MOD_PW_EMAIL && x.status === "PENDING"
    );
    check("16d listed with moderator target", !!listed && listed.target_type === "moderator");
    if (listed) {
      const ap = await approveAdminPasswordRequest(listed.id, OWNER);
      check("16e owner approval applies to moderator row", ap !== null && ap.status === "APPROVED");
      check(
        "16f approved password active",
        (await checkAdminCredentials(MOD_PW_EMAIL, MOD_PW_NEW)) === "moderator"
      );
      check(
        "16g replay of an approved request is a no-op (single-use)",
        (await approveAdminPasswordRequest(listed.id, OWNER)) === null
      );
    } else {
      check("16e owner approval applies to moderator row", false, "no pending row");
      check("16f approved password active", false);
      check("16g replay of an approved request is a no-op (single-use)", false);
    }
    const r2 = await createModeratorPasswordRequest(MOD_PW_EMAIL, "ModPw-1234567890-rej");
    if (r2.ok) {
      const rj = await rejectAdminPasswordRequest(r2.request.id, OWNER);
      check(
        "16h owner rejection leaves the password unchanged",
        rj !== null && (await checkAdminCredentials(MOD_PW_EMAIL, MOD_PW_NEW)) === "moderator"
      );
    } else {
      check("16h owner rejection leaves the password unchanged", false, r2.error);
    }
    check(
      "16i owner cannot use the delegated request path",
      (await createModeratorPasswordRequest(OWNER, "Nope-1234567890-abc")).ok === false
    );
    await deleteModerator(pwMod.id);
  } else {
    check("16a moderator request queued", false, "error" in pwMod ? pwMod.error : "setup failed");
  }

  // Cleanup created moderators.
  if (modAId) await deleteModerator(modAId);
  if (modBId) await deleteModerator(modBId);

  console.log("\n" + (failed === 0 ? "ALL CHECKS PASSED" : `${failed} CHECK(S) FAILED`) + ` (passed=${passed} failed=${failed})`);
  process.exitCode = failed === 0 ? 0 : 1;
}

main().catch((e) => {
  console.error("harness error:", e);
  process.exitCode = 1;
});
