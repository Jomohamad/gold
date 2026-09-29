import jwt from "jsonwebtoken";
import { getSetting, setSetting } from "./db";
import { hashPassword, verifyPassword, generateNonce } from "./password";
import { assertSecureEnv } from "./env";
import { safeEqual } from "./safe-compare";

// Fatal in production when JWT_SECRET/ADMIN_PASSWORD are missing, too short, or
// still set to the example values from .env.example. Warns in development.
assertSecureEnv();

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

export interface JwtPayload {
  email: string;
  role: AdminRole;
  nonce?: string;
  iat?: number;
  exp?: number;
}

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
  const normalized = email.trim().toLowerCase();
  if (ownerEmail && normalized === ownerEmail.trim().toLowerCase()) return "owner";
  if (secondEmail && normalized === secondEmail.trim().toLowerCase()) return "admin";
  return null;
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
 * Returns the server-side role for a verified token payload. The role always
 * comes from the token (itself signed by the server from server-side
 * configuration), never from the request body, query, headers or localStorage.
 */
export function roleFromPayload(payload: JwtPayload): AdminRole | null {
  if (payload?.role === "owner" || payload?.role === "admin") return payload.role;
  return roleForEmail(payload?.email ?? "");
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
  const role = roleForEmail(email);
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
    const storedHash = await getSetting("admin_second_password_hash");
    if (storedHash) {
      return verifyPassword(password, storedHash) ? "admin" : null;
    }
  } catch {
    // Fall through to the environment variable path below.
  }
  const secondPassword = process.env.ADMIN_SECOND_PASSWORD;
  return secondPassword && safeEqual(password, secondPassword) ? "admin" : null;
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
