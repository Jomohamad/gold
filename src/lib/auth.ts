import jwt from "jsonwebtoken";
import { getSetting, setSetting } from "./db";
import { hashPassword, verifyPassword, generateNonce, validatePasswordStrength } from "./password";
import { breachErrorForPassword } from "./breach-check";
import { safeEqual } from "./safe-compare";
import { revokeAdminSessionsForEmail } from "./admin-sessions";

const JWT_SECRET = process.env.JWT_SECRET || "";

if (!JWT_SECRET) {
  throw new Error(
    "JWT_SECRET is not configured. Authentication is disabled because signing tokens with a predictable, hardcoded secret is unsafe. Set JWT_SECRET in the environment."
  );
}

/** Only ever sign/verify with HMAC-SHA256. Pinned so no other alg is accepted. */
const JWT_ALGORITHM = "HS256" as const;
const TOKEN_EXPIRY = "24h";

export type AdminRole = "owner" | "admin" | "moderator";

export interface JwtPayload {
  email: string;
  role: AdminRole;
  nonce?: string;
  /** Random, revocable session id. Absent only on pre-upgrade tokens. */
  sid?: string;
  iat?: number;
  exp?: number;
}

const normalize = (email: string) => email.trim().toLowerCase();

/**
 * Role of an email according to server-side configuration only.
 *
 * - OWNER: the account identified by ADMIN_EMAIL (the original account).
 * - ADMIN / MODERATOR: granted from the moderators table only; no environment
 *   variable can ever mint a staff role.
 * - null: unrecognized account.
 */
export function roleForEmail(email: string): AdminRole | null {
  if (!email) return null;
  const ownerEmail = process.env.ADMIN_EMAIL;
  const normalized = normalize(email);
  if (ownerEmail && normalized === normalize(ownerEmail)) return "owner";
  return null;
}

/**
 * Role of an email including the moderators table.
 *
 * The OWNER is always resolved from `ADMIN_EMAIL`, so no moderator row can ever
 * take over the owner account; every other resolved account is an `admin` or
 * `moderator` according to its stored row (unrecognised values fall back to the
 * least-privileged staff role).
 */
export async function resolveRoleForEmail(email: string): Promise<AdminRole | null> {
  if (!email) return null;

  const ownerEmail = process.env.ADMIN_EMAIL;
  if (ownerEmail && normalize(email) === normalize(ownerEmail)) return "owner";

  try {
    const { findModeratorByEmail } = await import("./moderators");
    const moderator = await findModeratorByEmail(email);
    if (!moderator) return null;
    return moderator.role === "admin" ? "admin" : "moderator";
  } catch {
    // Database unavailable: no staff account can sign in.
  }

  return null;
}

export function generateToken(
  email: string,
  role: AdminRole,
  nonce = "",
  sessionId?: string
): string {
  const payload: JwtPayload = { email, role, nonce };
  if (sessionId) payload.sid = sessionId;
  return jwt.sign(payload, JWT_SECRET, {
    expiresIn: TOKEN_EXPIRY,
    algorithm: JWT_ALGORITHM,
  });
}

export function verifyToken(token: string): JwtPayload | null {
  try {
    // Pin the algorithm and require the claims this app depends on, so a token
    // signed with a different algorithm (or without an expiry) is rejected.
    const payload = jwt.verify(token, JWT_SECRET, {
      algorithms: [JWT_ALGORITHM],
      maxAge: TOKEN_EXPIRY,
      complete: false,
    }) as JwtPayload | string;

    if (typeof payload === "string" || !payload || typeof payload !== "object") {
      return null;
    }
    if (typeof payload.email !== "string" || payload.email.length === 0) {
      return null;
    }
    if (typeof payload.exp !== "number") {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

/**
 * Returns the CURRENT server-side role for a verified token payload, including
 * the second admin account saved in the database. The role always comes from
 * server-side configuration, never from the request body, query, headers or
 * localStorage.
 *
 * The signed `role` claim is deliberately ignored: it is only a hint issued at
 * login time. Trusting it would let an old token keep owner rights after the
 * account behind it was removed or demoted. If the email no longer resolves to
 * any account, the token is treated as unauthorised and the caller clears it.
 */
export async function resolveRoleFromPayload(payload: JwtPayload): Promise<AdminRole | null> {
  return resolveRoleForEmail(payload?.email ?? "");
}

/**
 * Validates admin credentials:
 *
 * - OWNER: persists its password hash under "admin_password_hash" (set via the
 *   Owner "Change Password" flow) and falls back to the ADMIN_PASSWORD
 *   environment variable for the initial login.
 * - MODERATOR: a row in the moderators table; verifies the salted hash on that
 *   row, and refuses sign-in when the account is disabled or suspended.
 *
 * Returns the matched role, or null when the credentials are invalid.
 */
export async function checkAdminCredentials(
  email: string,
  password: string
): Promise<AdminRole | null> {
  const role = await resolveRoleForEmail(email);
  if (!role) return null;

  if (role === "owner") {
    try {
      const storedHash = await getSetting("admin_password_hash");
      if (storedHash) {
        return verifyPassword(password, storedHash) ? "owner" : null;
      }
    } catch {
      // Fall through to the environment variable path below.
    }
    const envPassword = process.env.ADMIN_PASSWORD;
    return envPassword && safeEqual(password, envPassword) ? "owner" : null;
  }

  // MODERATOR: the moderators table is the single source of truth for these
  // accounts (email, salted hash, suspension state).
  try {
    const { findModeratorByEmail, moderatorIsBlocked } = await import("./moderators");
    const moderator = await findModeratorByEmail(email);
    if (!moderator || moderatorIsBlocked(moderator)) return null;
    if (!verifyPassword(password, moderator.password_hash)) return null;
    return moderator.role === "admin" ? "admin" : "moderator";
  } catch {
    return null;
  }
}

/**
 * Persists a new OWNER password as a salted hash and rotates the token nonce so
 * every previously-issued session (both Owner and Moderator) is revoked.
 *
 * The OWNER password is only ever changed by the OWNER account itself. The
 * caller must supply the authenticated actor's email; if that address does not
 * resolve to the owner role the change is refused, so no moderator (or any
 * future route that reaches this helper) can overwrite the main admin password.
 */
export async function updateAdminPassword(
  actorEmail: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const actorRole = await resolveRoleForEmail(actorEmail);
  if (actorRole !== "owner") {
    return {
      ok: false,
      error: "Only the owner can change the owner password.",
    };
  }

  // k-anonymity breach check; fails open on network errors (see breach-check).
  const breachError = await breachErrorForPassword(newPassword);
  if (breachError) return { ok: false, error: breachError };

  await setSetting("admin_password_hash", hashPassword(newPassword));
  await setSetting("security_token_nonce", generateNonce());
  try {
    await revokeAdminSessionsForEmail(actorEmail, "owner_password_changed");
  } catch {
    // The nonce rotation above already invalidated every token; session
    // bookkeeping must not turn a successful password change into a failure.
  }
  return { ok: true };
}

export function getAdminEmail(): string {
  return process.env.ADMIN_EMAIL || "";
}

/**
 * Current session nonce for an admin account. Rotating it revokes the account's
 * outstanding tokens (e.g. after a password change).
 *
 * - OWNER: the "security_token_nonce" setting, shared with all earlier tokens.
 * - MODERATOR: that moderator's row nonce.
 */
export async function getAdminSessionNonce(email: string): Promise<string> {
  const role = await resolveRoleForEmail(email);
  if (role === "owner") {
    // An empty stored nonce is the documented pre-password-change state. A
    // database failure is deliberately NOT swallowed: the caller must fail
    // closed instead of treating an unreadable nonce as "no nonce required".
    return (await getSetting("security_token_nonce")) ?? "";
  }
  if (role === "admin" || role === "moderator") {
    const { getModeratorNonceByEmail } = await import("./moderators");
    return await getModeratorNonceByEmail(email);
  }
  return "";
}

// ---------------------------------------------------------------------------
// ADMIN password change via OWNER approval
// ---------------------------------------------------------------------------
//
// The ADMIN password is never changed directly. When the ADMIN requests a new
// password, a PENDING request row is created with the salted hash of the
// requested password and the CURRENT password remains in effect. The OWNER
// must review the request; only when OWNER approves does the ADMIN password
// hash actually change. Requests that were already approved, rejected or
// expired can never be processed again (server-side guard below).

export type PasswordRequestStatus = "PENDING" | "APPROVED" | "REJECTED";

/**
 * Which account a password request targets.
 * - `legacy_admin`: the original single "second admin" stored in settings.
 * - `moderator`: a delegated admin row in the `moderators` table.
 */
export type PasswordRequestTarget = "legacy_admin" | "moderator";

export interface PasswordRequestRow {
  id: number;
  admin_email: string;
  new_password_hash: string;
  target_type: PasswordRequestTarget;
  status: PasswordRequestStatus;
  created_at: string;
  expires_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
}

interface DbRow {
  [key: string]: unknown;
}

const isUsableStatus = (s: unknown): s is "PENDING" | "APPROVED" | "REJECTED" =>
  s === "PENDING" || s === "APPROVED" || s === "REJECTED";

const normalizeTarget = (t: unknown): PasswordRequestTarget =>
  t === "moderator" ? "moderator" : "legacy_admin";

async function execute(sql: string, args: unknown[] = []) {
  const { getDb, ensureInitialized } = await import("./db");
  await ensureInitialized();
  const db = getDb();
  return db.execute(sql, args as never[]);
}

/** Shared insertion used by both the legacy admin and the moderator request paths. */
async function insertPasswordRequest(
  targetEmail: string,
  newPassword: string,
  targetType: PasswordRequestTarget
): Promise<PasswordRequestRow> {
  const result = await execute(
    `INSERT INTO admin_password_requests (admin_email, new_password_hash, target_type, status, created_at, expires_at)
     VALUES (?, ?, ?, 'PENDING', datetime('now'), datetime('now', '+1 day'))
     RETURNING id, admin_email, target_type, status, created_at, expires_at, reviewed_at, reviewed_by`,
    [normalize(targetEmail), hashPassword(newPassword), targetType]
  );
  const row = result.rows?.[0] as DbRow | undefined;
  if (!row) throw new Error("Could not create password request.");
  return {
    id: Number(row.id),
    admin_email: String(row.admin_email),
    new_password_hash: "",
    target_type: normalizeTarget(row.target_type),
    status: isUsableStatus(row.status) ? row.status : "PENDING",
    created_at: String(row.created_at),
    expires_at: String(row.expires_at),
    reviewed_at: row.reviewed_at ? String(row.reviewed_at) : null,
    reviewed_by: row.reviewed_by ? String(row.reviewed_by) : null,
  };
}

/**
 * Creates a PENDING password-change request for the legacy ADMIN account. The
 * current password is left untouched. Returns the new request row (never exposes
 * the hash).
 */
export async function createAdminPasswordRequest(
  requesterEmail: string,
  newPassword: string
): Promise<PasswordRequestRow> {
  return insertPasswordRequest(requesterEmail, newPassword, "legacy_admin");
}

/**
 * Creates a PENDING password-change request for a DELEGATED (moderator)
 * account. The requested password is only hashed and stored on the request; the
 * moderator's live password does not change until the OWNER approves. Strength
 * and breach checks run here so a weak or breached password is refused before a
 * request is ever queued.
 */
export async function createModeratorPasswordRequest(
  requesterEmail: string,
  newPassword: string
): Promise<{ ok: true; request: PasswordRequestRow } | { ok: false; error: string }> {
  const strength = validatePasswordStrength(newPassword);
  if (!strength.ok) return { ok: false, error: String(strength.error) };
  const breachError = await breachErrorForPassword(newPassword);
  if (breachError) return { ok: false, error: breachError };

  const role = await resolveRoleForEmail(requesterEmail);
  if (role !== "moderator" && role !== "admin") {
    return { ok: false, error: "Only a staff account can request a password change here." };
  }

  const email = normalize(requesterEmail);
  const existing = await execute(
    `SELECT id FROM admin_password_requests
     WHERE admin_email = ? AND target_type = 'moderator' AND status = 'PENDING' AND expires_at > datetime('now')`,
    [email]
  );
  if ((existing.rows?.length ?? 0) > 0) {
    return {
      ok: false,
      error: "You already have a pending password-change request awaiting owner approval.",
    };
  }

  const request = await insertPasswordRequest(email, newPassword, "moderator");
  return { ok: true, request };
}

/**
 * Lists password requests for OWNER review (server-side authorized).
 */
export async function listAdminPasswordRequests(
  onlyPending = true
): Promise<PasswordRequestRow[]> {
  const where = onlyPending ? `WHERE status = 'PENDING' AND expires_at > datetime('now')` : "";
  const result = await execute(
    `SELECT id, admin_email, target_type, status, created_at, expires_at, reviewed_at, reviewed_by
     FROM admin_password_requests ${where} ORDER BY created_at DESC`
  );
  return (result.rows ?? []).map((r) => {
    const row = r as DbRow;
    return {
      id: Number(row.id),
      admin_email: String(row.admin_email ?? ""),
      new_password_hash: "",
      target_type: normalizeTarget(row.target_type),
      status: isUsableStatus(row.status) ? row.status : "PENDING",
      created_at: String(row.created_at ?? ""),
      expires_at: String(row.expires_at ?? ""),
      reviewed_at: row.reviewed_at ? String(row.reviewed_at) : null,
      reviewed_by: row.reviewed_by ? String(row.reviewed_by) : null,
    };
  });
}

/**
 * Applies the OWNER decision to a single password request. Only PENDING and
 * non-expired requests may be processed; already-approved/rejected/expired
 * requests return null and are never re-processed (no password change occurs).
 *
 * The target decides what changes on approval:
 * - `legacy_admin`: the original settings-backed second admin.
 * - `moderator`: the matching row in the `moderators` table (its password hash
 *   and session nonce are updated, revoking that account's sessions).
 */
async function reviewPasswordRequestCore(
  id: number,
  decision: "APPROVED" | "REJECTED",
  reviewerEmail: string
): Promise<PasswordRequestRow | null> {
  const result = await execute(
    `UPDATE admin_password_requests
     SET status = ?, reviewed_by = ?, reviewed_at = datetime('now')
     WHERE id = ? AND status = 'PENDING' AND expires_at > datetime('now')
     RETURNING id, admin_email, new_password_hash, target_type, status, created_at, expires_at, reviewed_at, reviewed_by`,
    [decision, reviewerEmail, id]
  );
  const row = result.rows?.[0] as DbRow | undefined;
  if (!row) return null;

  if (decision === "APPROVED") {
    const targetType = normalizeTarget(row.target_type);
    if (targetType === "moderator") {
      // Only now that the Owner has approved do we change the moderator's live
      // password, and we rotate that account's nonce so its other sessions stop.
      await execute(
        `UPDATE moderators SET password_hash = ?, nonce = ?, updated_at = datetime('now') WHERE email = ?`,
        [String(row.new_password_hash), generateNonce(), normalize(String(row.admin_email))]
      );
      try {
        const { revokeAdminSessionsForEmail } = await import("./admin-sessions");
        await revokeAdminSessionsForEmail(String(row.admin_email), "password_request_approved");
      } catch {
        // The nonce rotation above is the authoritative revocation.
      }
    } else {
      // Legacy second-admin path: the requested password hash was stored on the
      // request row. Rotate only that account's nonce so the OWNER session stays
      // valid.
      await setSetting("admin_second_password_hash", String(row.new_password_hash));
      const securityNonce = await getSetting("security_token_nonce");
      await setSetting("admin_second_nonce", securityNonce || generateNonce());
    }
  }

  return {
    id: Number(row.id),
    admin_email: String(row.admin_email),
    new_password_hash: "",
    target_type: normalizeTarget(row.target_type),
    status: decision,
    created_at: String(row.created_at),
    expires_at: String(row.expires_at),
    reviewed_at: row.reviewed_at ? String(row.reviewed_at) : null,
    reviewed_by: row.reviewed_by ? String(row.reviewed_by) : null,
  };
}

/**
 * OWNER approves a request (server-side only). Returns null when the request is
 * no longer actionable (already processed or expired).
 */
export async function approveAdminPasswordRequest(
  id: number,
  reviewerEmail: string
): Promise<PasswordRequestRow | null> {
  return reviewPasswordRequestCore(id, "APPROVED", reviewerEmail);
}

/**
 * OWNER rejects a request (server-side only). The ADMIN password never changes.
 * Returns null when the request is no longer actionable.
 */
export async function rejectAdminPasswordRequest(
  id: number,
  reviewerEmail: string
): Promise<PasswordRequestRow | null> {
  return reviewPasswordRequestCore(id, "REJECTED", reviewerEmail);
}
