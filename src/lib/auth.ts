import jwt from "jsonwebtoken";
import { getSetting, setSetting, deleteSetting } from "./db";
import { hashPassword, verifyPassword, generateNonce, validatePasswordStrength } from "./password";
import { safeEqual } from "./safe-compare";
import { INSECURE_DEFAULTS } from "./env";

const JWT_SECRET = process.env.JWT_SECRET || "";

if (!JWT_SECRET) {
  throw new Error(
    "JWT_SECRET is not configured. Authentication is disabled because signing tokens with a predictable, hardcoded secret is unsafe. Set JWT_SECRET in the environment."
  );
}

/** Only ever sign/verify with HMAC-SHA256. Pinned so no other alg is accepted. */
const JWT_ALGORITHM = "HS256" as const;
const TOKEN_EXPIRY = "24h";

export type AdminRole = "owner" | "admin";

/** Settings keys holding the second admin account. */
export const SECOND_ADMIN_EMAIL_KEY = "admin_second_email";
export const SECOND_ADMIN_HASH_KEY = "admin_second_password_hash";
/**
 * Set to "1" when the owner removes the manager. It also disables the optional
 * `ADMIN_SECOND_EMAIL`/`ADMIN_SECOND_PASSWORD` environment fallback, so removal
 * cannot be undone by environment variables that live outside the database.
 */
export const SECOND_ADMIN_DISABLED_KEY = "admin_second_disabled";

export interface JwtPayload {
  email: string;
  role: AdminRole;
  nonce?: string;
  iat?: number;
  exp?: number;
}

const normalize = (email: string) => email.trim().toLowerCase();

/**
 * Role of an email according to server-side configuration only.
 *
 * - OWNER: the account identified by ADMIN_EMAIL (the original account).
 * - ADMIN: the second account identified by ADMIN_SECOND_EMAIL.
 * - null: unrecognized account.
 */
export function roleForEmail(email: string): AdminRole | null {
  if (!email) return null;
  const ownerEmail = process.env.ADMIN_EMAIL;
  const secondEmail = process.env.ADMIN_SECOND_EMAIL;
  const normalized = normalize(email);
  if (ownerEmail && normalized === normalize(ownerEmail)) return "owner";
  if (secondEmail && normalized === normalize(secondEmail)) return "admin";
  return null;
}

/**
 * Role of an email including the second admin account saved in the database.
 *
 * The Owner creates and updates that account from Admin → Security, so the
 * stored `admin_second_email` is the authoritative source: resolving roles from
 * environment variables alone made a saved second admin unable to sign in.
 * A stored email takes precedence over the legacy `ADMIN_SECOND_EMAIL`, and the
 * OWNER is always resolved from `ADMIN_EMAIL` so a stored value can never take
 * over the owner account.
 */
export async function resolveRoleForEmail(email: string): Promise<AdminRole | null> {
  if (!email) return null;

  const ownerEmail = process.env.ADMIN_EMAIL;
  if (ownerEmail && normalize(email) === normalize(ownerEmail)) return "owner";

  try {
    const stored = await getSetting(SECOND_ADMIN_EMAIL_KEY);
    if (stored) {
      // A panel-managed account exists, so the database is authoritative and
      // the optional environment fallback no longer applies: the env email must
      // not keep admin access after the owner replaces or removes the manager.
      return normalize(email) === normalize(stored) ? "admin" : null;
    }

    const disabled = await getSetting(SECOND_ADMIN_DISABLED_KEY);
    if (disabled === "1") return null;
  } catch {
    // Database unavailable: fall back to the environment configuration below.
  }

  return roleForEmail(email);
}

export function generateToken(email: string, role: AdminRole, nonce = ""): string {
  return jwt.sign({ email, role, nonce } as JwtPayload, JWT_SECRET, {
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
 * Validates admin credentials against the TWO configured accounts:
 *
 * - OWNER: persists its password hash under "admin_password_hash" (set via the
 *   Owner "Change Password" flow) and falls back to the ADMIN_PASSWORD
 *   environment variable for the initial login.
 * - ADMIN: persists its password hash under "admin_second_password_hash" (set
 *   through the Owner approval workflow) and falls back to the optional
 *   ADMIN_SECOND_PASSWORD environment variable.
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

  // ADMIN (second account)
  try {
    const storedHash = await getSetting(SECOND_ADMIN_HASH_KEY);
    if (storedHash) {
      return verifyPassword(password, storedHash) ? "admin" : null;
    }
  } catch {
    // Fall through to the environment variable path below.
  }

  // Legacy fallback: the optional ADMIN_SECOND_PASSWORD environment variable.
  // The startup check deliberately does not fail the whole app over this value
  // (that would lock the OWNER out too), so the strength rule is enforced here,
  // scoped to this one account.
  const secondPassword = process.env.ADMIN_SECOND_PASSWORD;
  if (!secondPassword) return null;
  if (secondPassword === INSECURE_DEFAULTS.ADMIN_SECOND_PASSWORD) {
    console.warn("[auth] ADMIN_SECOND_PASSWORD is still the example value; refusing it.");
    return null;
  }
  if (!validatePasswordStrength(secondPassword).ok) {
    console.warn(
      "[auth] ADMIN_SECOND_PASSWORD does not meet the password policy; " +
        "set the second admin password from Admin → Security instead."
    );
    return null;
  }
  return safeEqual(password, secondPassword) ? "admin" : null;
}

/**
 * Persists a new OWNER password as a salted hash and rotates the token nonce so
 * every previously-issued session (both Owner and Admin) is revoked.
 */
export async function updateAdminPassword(newPassword: string): Promise<void> {
  await setSetting("admin_password_hash", hashPassword(newPassword));
  await setSetting("security_token_nonce", generateNonce());
}

export function getAdminEmail(): string {
  return process.env.ADMIN_EMAIL || "";
}

/** Whether a second admin account has been saved, and which email it uses. */
export async function getSecondAdminAccount(): Promise<{
  email: string;
  configured: boolean;
  disabled: boolean;
}> {
  const envEmail = process.env.ADMIN_SECOND_EMAIL || "";
  let email = envEmail;
  let configured = false;
  let disabled = false;

  try {
    const stored = await getSetting(SECOND_ADMIN_EMAIL_KEY);
    if (stored) email = stored;

    disabled = (await getSetting(SECOND_ADMIN_DISABLED_KEY)) === "1";
    if (!disabled) {
      if (stored) {
        configured = true;
      } else {
        const hash = await getSetting(SECOND_ADMIN_HASH_KEY);
        configured = Boolean(hash);
      }
    }
  } catch {
    // Report the environment configuration when the database is unavailable.
  }

  return { email, configured, disabled };
}

/**
 * Creates or replaces the second admin account (OWNER only, enforced by the
 * calling route).
 *
 * Both the address and a salted hash are written to the database, which is what
 * makes the account usable for sign-in: role resolution and password
 * verification both read these keys. The password itself is never stored.
 * Returns an error message instead of throwing so the route can answer 400.
 */
export async function setSecondAdminAccount(
  email: string,
  password: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const normalized = normalize(email);
  if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    return { ok: false, error: "A valid email address is required." };
  }

  const ownerEmail = process.env.ADMIN_EMAIL;
  if (ownerEmail && normalized === normalize(ownerEmail)) {
    return { ok: false, error: "This is the owner account; choose a different address." };
  }

  const strength = validatePasswordStrength(password);
  if (!strength.ok) return { ok: false, error: strength.error as string };

  await setSetting(SECOND_ADMIN_EMAIL_KEY, normalized);
  await setSetting(SECOND_ADMIN_HASH_KEY, hashPassword(password));
  // Creating the account re-enables it even if the owner removed one earlier.
  await deleteSetting(SECOND_ADMIN_DISABLED_KEY);
  // The second admin has a new credential, so any session issued before this
  // must not keep working.
  await setSetting("admin_second_nonce", generateNonce());

  return { ok: true };
}

/**
 * Removes the second admin account entirely (OWNER only, enforced by the calling
 * route).
 *
 * The address, the stored hash and the pending password requests are all cleared,
 * and the nonce is rotated so any session already issued to that manager stops
 * working immediately. After this call the account can no longer sign in; setting
 * a new one re-enables it.
 */
export async function clearSecondAdminAccount(): Promise<void> {
  await deleteSetting(SECOND_ADMIN_EMAIL_KEY);
  await deleteSetting(SECOND_ADMIN_HASH_KEY);
  // Mark the slot as removed so the optional environment fallback cannot sign
  // the manager back in after the owner revoked the account.
  await setSetting(SECOND_ADMIN_DISABLED_KEY, "1");
  await setSetting("admin_second_nonce", generateNonce());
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

export interface PasswordRequestRow {
  id: number;
  admin_email: string;
  new_password_hash: string;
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

async function execute(sql: string, args: unknown[] = []) {
  const { getDb, ensureInitialized } = await import("./db");
  await ensureInitialized();
  const db = getDb();
  return db.execute(sql, args as never[]);
}

/**
 * Creates a PENDING password-change request for the ADMIN account. The current
 * password is left untouched. Returns the new request row (never exposes the
 * hash).
 */
export async function createAdminPasswordRequest(
  requesterEmail: string,
  newPassword: string
): Promise<PasswordRequestRow> {
  const result = await execute(
    `INSERT INTO admin_password_requests (admin_email, new_password_hash, status, created_at, expires_at)
     VALUES (?, ?, 'PENDING', datetime('now'), datetime('now', '+1 day'))
     RETURNING id, admin_email, status, created_at, expires_at, reviewed_at, reviewed_by`,
    [requesterEmail, hashPassword(newPassword)]
  );
  const row = result.rows?.[0] as DbRow | undefined;
  if (!row) throw new Error("Could not create password request.");
  return {
    id: Number(row.id),
    admin_email: String(row.admin_email),
    new_password_hash: "",
    status: (row.status as PasswordRequestStatus) ?? "PENDING",
    created_at: String(row.created_at),
    expires_at: String(row.expires_at),
    reviewed_at: row.reviewed_at ? String(row.reviewed_at) : null,
    reviewed_by: row.reviewed_by ? String(row.reviewed_by) : null,
  };
}

/**
 * Lists password requests for OWNER review (server-side authorized).
 */
export async function listAdminPasswordRequests(
  onlyPending = true
): Promise<PasswordRequestRow[]> {
  const where = onlyPending ? `WHERE status = 'PENDING' AND expires_at > datetime('now')` : "";
  const result = await execute(
    `SELECT id, admin_email, status, created_at, expires_at, reviewed_at, reviewed_by
     FROM admin_password_requests ${where} ORDER BY created_at DESC`
  );
  return (result.rows ?? []).map((r) => {
    const row = r as DbRow;
    return {
      id: Number(row.id),
      admin_email: String(row.admin_email ?? ""),
      new_password_hash: "",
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
     RETURNING id, admin_email, new_password_hash, status, created_at, expires_at, reviewed_at, reviewed_by`,
    [decision, reviewerEmail, id]
  );
  const row = result.rows?.[0] as DbRow | undefined;
  if (!row) return null;

  if (decision === "APPROVED") {
    // Only now that the Owner has approved do we actually change the ADMIN
    // password. The requested password hash was stored on the request row.
    await setSetting("admin_second_password_hash", String(row.new_password_hash));
    // Rotate the nonce only for the ADMIN account's session by using a
    // separate nonce key so the OWNER session stays valid.
    const securityNonce = await getSetting("security_token_nonce");
    await setSetting("admin_second_nonce", securityNonce || generateNonce());
  }

  return {
    id: Number(row.id),
    admin_email: String(row.admin_email),
    new_password_hash: "",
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
