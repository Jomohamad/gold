import { randomBytes } from "node:crypto";
import { ensureInitialized, getDb } from "./db";
import { generateNonce, sha256 } from "./password";
import { decryptSecret, encryptSecret } from "./mfa-crypto";
import { randomBase32Secret, totpToken, verifyTotp } from "./totp";

/**
 * Multi-factor authentication (TOTP, RFC 6238) for admin accounts and members.
 *
 * MFA is strictly opt-in for EVERY account type (owner, admin, moderator and
 * member): nothing is ever forced at registration or on a first login. An
 * account that has enrolled must pass the second step on every sign-in; an
 * account that has not signs in with its password alone and can enable (or
 * disable) 2FA at any time from Security settings. The legacy
 * `mfa_required_for_owner` / `mfa_required_for_moderators` settings are kept
 * for compatibility but are no longer consulted — they can never force an
 * enrollment.
 *
 * Secrets are encrypted at rest (AES-256-GCM) and recovery codes are stored as
 * single-use SHA-256 hashes. Login is two-step: `/login` returns a short-lived
 * challenge id after the password passes, and only a correct TOTP or untouched
 * recovery code completes the session. Every check here is server-side; the
 * routes only translate results into HTTP responses.
 */

export type MfaAccountType = "owner" | "admin" | "moderator" | "user";

export const MFA_ISSUER = "Gold Prices";
export const RECOVERY_CODE_COUNT = 8;

/**
 * Legacy settings keys. They still exist (owner-writable, seeded by
 * DEFAULT_SETTINGS) so old rows and integrations keep working, but the login
 * policy no longer reads them: no role can be forced into 2FA anymore.
 */
export const OWNER_MFA_REQUIRED_SETTING = "mfa_required_for_owner";
export const MODERATOR_MFA_REQUIRED_SETTING = "mfa_required_for_moderators";

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const CHALLENGE_MAX_FAILURES = 5;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

interface MfaRow {
  secret_encrypted: string;
  enabled: number;
}

interface ChallengeRow {
  id: string;
  account_type: string;
  account_email: string;
  purpose: "verify" | "enroll";
  expires_at: number;
  used: number;
  failed_attempts: number;
}

async function loadMfaRow(
  accountType: MfaAccountType,
  email: string,
  enabledOnly: boolean
): Promise<MfaRow | null> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT secret_encrypted, enabled FROM mfa_secrets
     WHERE account_type = ? AND account_email = ?${enabledOnly ? " AND enabled = 1" : ""}`,
    [accountType, normalizeEmail(email)]
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  return row
    ? { secret_encrypted: String(row.secret_encrypted), enabled: Number(row.enabled) }
    : null;
}

async function deleteMfaData(accountType: MfaAccountType, email: string): Promise<void> {
  const db = getDb();
  const instanceKey = [accountType, normalizeEmail(email)];
  await db.execute("DELETE FROM mfa_secrets WHERE account_type = ? AND account_email = ?", instanceKey);
  await db.execute("DELETE FROM mfa_recovery_codes WHERE account_type = ? AND account_email = ?", instanceKey);
  await db.execute("DELETE FROM mfa_challenges WHERE account_type = ? AND account_email = ?", instanceKey);
}

/** Whether an account has an ACTIVE TOTP enrollment. */
export async function isMfaEnrolled(
  accountType: MfaAccountType,
  email: string
): Promise<boolean> {
  return (await loadMfaRow(accountType, email, true)) !== null;
}

export interface MfaStatus {
  enrolled: boolean;
  pending: boolean;
}

export async function getMfaStatus(
  accountType: MfaAccountType,
  email: string
): Promise<MfaStatus> {
  const enrolled = await isMfaEnrolled(accountType, email);
  const active = await loadMfaRow(accountType, email, true);
  const pending = active === null ? (await loadMfaRow(accountType, email, false)) !== null : false;
  return { enrolled, pending };
}

/**
 * Decision the login routes need: must an MFA step be completed, and is one set up?
 *
 * Nothing is ever forced: the second step is demanded only when the account
 * has an ACTIVE enrollment that it enabled itself. A fresh owner, admin,
 * moderator or member signs in with the password alone.
 */
export async function loginMfaDecision(
  accountType: MfaAccountType,
  email: string
): Promise<{ required: boolean; enrolled: boolean }> {
  const enrolled = await isMfaEnrolled(accountType, email);
  return { required: enrolled, enrolled };
}

/** otpauth:// URI for QR provisioning / authenticator apps. */
export function otpauthUri(accountType: MfaAccountType, email: string, secret: string): string {
  const label = encodeURIComponent(`${MFA_ISSUER}:${normalizeEmail(email)}`);
  const issuer = encodeURIComponent(MFA_ISSUER);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  const codes: string[] = [];
  const seen = new Set<string>();
  const bytes = Buffer.from(randomBytes(count * 8));
  for (let i = 0; i < count; i += 1) {
    let code = "";
    do {
      code = bytes.subarray(i * 8, i * 8 + 8).toString("hex");
    } while (seen.has(code));
    seen.add(code);
    codes.push(code.toUpperCase());
  }
  return codes;
}

/** Recovery codes are stored hashed; the client-visible code is normalized before hashing. */
export function normalizeRecoveryCode(code: string): string {
  return code.replace(/[^0-9a-fA-F]/g, "").toLowerCase();
}

export function hashRecoveryCode(code: string): string {
  return sha256(normalizeRecoveryCode(code));
}

export interface MfaSetup {
  secret: string;
  otpauthUri: string;
  recoveryCodes: string[];
}

export type MfaResult = { ok: true } | { ok: false; error: string };

/**
 * Begins enrollment for an account:
 * - refuses when MFA is already active,
 * - replaces any abandoned pending enrollment,
 * - stores the ENCRYPTED secret plus the hashed recovery codes (inactive until
 *   `confirmMfaEnrollment` receives one valid code).
 *
 * Returns the plaintext secret, the otpauth URI and the one-time recovery codes.
 */
export async function startMfaEnrollment(
  accountType: MfaAccountType,
  email: string
): Promise<{ ok: true; setup: MfaSetup } | { ok: false; error: string }> {
  if (await isMfaEnrolled(accountType, email)) {
    return { ok: false, error: "Two-factor authentication is already enabled for this account." };
  }

  await ensureInitialized();
  const db = getDb();
  const instanceKey = [accountType, normalizeEmail(email)];

  // Replace any abandoned pending enrollment and its code hashes.
  await db.execute("DELETE FROM mfa_secrets WHERE account_type = ? AND account_email = ?", instanceKey);
  await db.execute("DELETE FROM mfa_recovery_codes WHERE account_type = ? AND account_email = ?", instanceKey);

  const secret = randomBase32Secret(20);
  const recoveryCodes = generateRecoveryCodes();
  const encrypted = encryptSecret(secret);

  await db.execute(
    `INSERT INTO mfa_secrets (account_type, account_email, secret_encrypted, enabled, created_at, updated_at)
     VALUES (?, ?, ?, 0, datetime('now'), datetime('now'))`,
    [...instanceKey, encrypted]
  );

  const codeHashes = recoveryCodes.map(hashRecoveryCode);
  for (const codeHash of codeHashes) {
    await db.execute(
      `INSERT INTO mfa_recovery_codes (account_type, account_email, code_hash, used)
       VALUES (?, ?, ?, 0)`,
      [...instanceKey, codeHash]
    );
  }

  return {
    ok: true,
    setup: {
      secret,
      otpauthUri: otpauthUri(accountType, email, secret),
      recoveryCodes,
    },
  };
}

/** A volatile timer used by tests to step the clock is not stored; TOTP reads Date.now directly. */
export function currentTotp(secret: string, now = Date.now()): string {
  return totpToken(secret, { now, period: 30, digits: 6 });
}

/** Activates a pending enrollment after one valid code is confirmed. */
export async function confirmMfaEnrollment(
  accountType: MfaAccountType,
  email: string,
  code: string
): Promise<MfaResult> {
  const pending = await loadMfaRow(accountType, email, false);
  if (!pending) return { ok: false, error: "No pending two-factor enrollment was found." };
  if (pending.enabled === 1) return { ok: true };

  const plaintext = decryptSecret(pending.secret_encrypted);
  if (!plaintext || !verifyTotp(plaintext, code)) {
    return { ok: false, error: "Invalid verification code." };
  }

  const db = getDb();
  await db.execute(
    "UPDATE mfa_secrets SET enabled = 1, updated_at = datetime('now') WHERE account_type = ? AND account_email = ?",
    [accountType, normalizeEmail(email)]
  );
  return { ok: true };
}

/**
 * Verifies a live TOTP code or a single-use recovery code for an ACTIVE
 * enrollment. A valid recovery code is consumed exactly once (atomic UPDATE).
 */
export async function verifyMfaCode(
  accountType: MfaAccountType,
  email: string,
  code: string
): Promise<boolean> {
  const row = await loadMfaRow(accountType, email, true);
  if (!row) return false;

  const plaintext = decryptSecret(row.secret_encrypted);
  if (plaintext && verifyTotp(plaintext, code)) return true;

  const db = getDb();
  const result = await db.execute(
    `UPDATE mfa_recovery_codes SET used = 1, used_at = datetime('now')
     WHERE account_type = ? AND account_email = ? AND code_hash = ? AND used = 0`,
    [accountType, normalizeEmail(email), hashRecoveryCode(code)]
  );
  return Number(result.rowsAffected) > 0;
}

/**
 * Disables MFA for the account. A current code (TOTP or an unused recovery
 * code) must be supplied, so a hijacked session alone cannot turn 2FA off.
 *
 * Every account type — including the owner — may disable its own enrollment:
 * 2FA is opt-in, never forced, so there is no policy gate to clear first.
 */
export async function disableMfa(
  accountType: MfaAccountType,
  email: string,
  code: string
): Promise<MfaResult> {
  if (!(await verifyMfaCode(accountType, email, code))) {
    return { ok: false, error: "Invalid verification code." };
  }
  await deleteMfaData(accountType, email);
  return { ok: true };
}

/**
 * Issues the short-lived login challenge for step 2 of sign-in. `purpose`:
 * - "verify": the account already has an enabled enrollment.
 * - "enroll": a pending enrollment was just created at the same call site.
 */
export async function createMfaChallenge(
  accountType: MfaAccountType,
  email: string,
  purpose: "verify" | "enroll"
): Promise<string> {
  const db = getDb();
  const instanceKey = [accountType, normalizeEmail(email)];
  const now = Date.now();

  await db.execute(
    `DELETE FROM mfa_challenges
     WHERE account_type = ? AND account_email = ?
       AND (used = 1 OR expires_at < ? OR failed_attempts >= ?)`,
    [...instanceKey, now, CHALLENGE_MAX_FAILURES]
  );

  const challengeId = generateNonce(24);
  await db.execute(
    `INSERT INTO mfa_challenges (id, account_type, account_email, purpose, created_at, expires_at, used, failed_attempts)
     VALUES (?, ?, ?, ?, ?, ?, 0, 0)`,
    [challengeId, ...instanceKey, purpose, now, now + CHALLENGE_TTL_MS]
  );
  return challengeId;
}

async function loadChallenge(challengeId: string): Promise<ChallengeRow | null> {
  const db = getDb();
  const result = await db.execute("SELECT * FROM mfa_challenges WHERE id = ?", [challengeId]);
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    account_type: String(row.account_type),
    account_email: String(row.account_email),
    purpose: String(row.purpose) === "enroll" ? "enroll" : "verify",
    expires_at: Number(row.expires_at),
    used: Number(row.used),
    failed_attempts: Number(row.failed_attempts),
  };
}

async function recordChallengeFailure(challengeId: string): Promise<void> {
  const db = getDb();
  await db.execute("UPDATE mfa_challenges SET failed_attempts = failed_attempts + 1 WHERE id = ?", [
    challengeId,
  ]);
}

export type ChallengeVerifyResult =
  | { ok: true; accountType: MfaAccountType; email: string; purpose: "verify" | "enroll" }
  | { ok: false; error: string; accountType?: MfaAccountType; email?: string };

/**
 * Completes (or, for enforced first-login enrollment, activates) the MFA step.
 * Success marks the challenge used so a code cannot be replayed.
 * - verify: TOTP or single-use recovery code.
 * - enroll: a TOTP code generated from the pending secret; confirms enrollment.
 */
export async function verifyChallengeCode(
  challengeId: string,
  code: string
): Promise<ChallengeVerifyResult> {
  const challenge = await loadChallenge(challengeId);
  if (!challenge) {
    return { ok: false, error: "Challenge not found. Please sign in again." };
  }

  const accountType = challenge.account_type as MfaAccountType;
  const email = challenge.account_email;

  if (challenge.used === 1 || challenge.expires_at <= Date.now()) {
    return { ok: false, error: "Challenge is no longer valid. Please sign in again.", accountType, email };
  }
  if (challenge.failed_attempts >= CHALLENGE_MAX_FAILURES) {
    return { ok: false, error: "Too many failed attempts. Please sign in again.", accountType, email };
  }

  if (challenge.purpose === "enroll") {
    // The caller already ran startMfaEnrollment; confirm it on this account.
    const confirmation = await confirmMfaEnrollment(accountType, email, code);
    if (!confirmation.ok) {
      await recordChallengeFailure(challengeId);
      return { ok: false, error: confirmation.error, accountType, email };
    }
  } else if (!(await verifyMfaCode(accountType, email, code))) {
    await recordChallengeFailure(challengeId);
    return { ok: false, error: "Invalid verification code.", accountType, email };
  }

  const db = getDb();
  await db.execute("UPDATE mfa_challenges SET used = 1 WHERE id = ?", [challengeId]);
  return { ok: true, accountType, email, purpose: challenge.purpose };
}