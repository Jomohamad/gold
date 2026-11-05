import { randomBytes } from "node:crypto";
import { ensureInitialized, getDb } from "./db";

/**
 * Revocable admin sessions.
 *
 * A JWT alone cannot be withdrawn before it expires, so every newly issued
 * admin token also carries a random `sid`. The session row is checked on every
 * authenticated admin request. Logout revokes exactly that session; password
 * changes / account state changes rotate the account nonce, which invalidates
 * every token for that account at once.
 *
 * Tokens issued before this module existed have no `sid`. They keep working via
 * the legacy nonce check until they expire, so deploying the upgrade does not
 * sign anybody out immediately.
 */

/** Matches the JWT / cookie lifetime. */
export const ADMIN_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export interface AdminSessionRecord {
  id: string;
  email: string;
  role: string;
  nonce: string;
  expires_at: number;
  revoked_at: string | null;
  revoked_reason: string;
}

export interface CreateAdminSessionInput {
  email: string;
  role: string;
  nonce: string;
  ip?: string;
  userAgent?: string;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Creates a fresh session id. Called at login so a fixed token cannot be reused. */
export async function createAdminSession(
  input: CreateAdminSessionInput
): Promise<{ id: string; expiresAt: number }> {
  await ensureInitialized();
  const db = getDb();
  const id = randomBytes(32).toString("base64url");
  const expiresAt = Date.now() + ADMIN_SESSION_TTL_MS;

  await db.execute(
    `INSERT INTO admin_sessions
       (id, email, role, nonce, created_at, last_seen_at, expires_at, ip_address, user_agent)
     VALUES (?, ?, ?, ?, datetime('now'), datetime('now'), ?, ?, ?)`,
    [
      id,
      normalizeEmail(input.email),
      input.role,
      input.nonce,
      expiresAt,
      String(input.ip ?? "").slice(0, 64),
      String(input.userAgent ?? "").replace(/\s+/g, " ").trim().slice(0, 300),
    ]
  );

  // Best-effort pruning of expired rows. Never let housekeeping fail a login.
  try {
    await db.execute("DELETE FROM admin_sessions WHERE expires_at < ?", [Date.now() - 7 * 24 * 60 * 60 * 1000]);
  } catch {
    // Ignore: pruning is optional.
  }

  return { id, expiresAt };
}

/**
 * True only when the session exists, belongs to the same account, is unexpired
 * and has not been revoked. Database errors propagate so the caller can fail
 * closed instead of treating an unreadable session as valid.
 */
export async function validateAdminSession(
  sessionId: string,
  email: string
): Promise<boolean> {
  if (!sessionId || !email) return false;
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT id FROM admin_sessions
     WHERE id = ? AND email = ? AND revoked_at IS NULL AND expires_at > ?`,
    [sessionId, normalizeEmail(email), Date.now()]
  );
  if (result.rows.length === 0) return false;
  // Touch last_seen_at without making every request wait on a write failure.
  try {
    await db.execute("UPDATE admin_sessions SET last_seen_at = datetime('now') WHERE id = ?", [
      sessionId,
    ]);
  } catch {
    // Non-fatal.
  }
  return true;
}

/** Revokes one session. Returns true when a live session was changed. */
export async function revokeAdminSession(
  sessionId: string,
  reason: string,
  actor = ""
): Promise<boolean> {
  if (!sessionId) return false;
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `UPDATE admin_sessions
     SET revoked_at = datetime('now'), revoked_reason = ?
     WHERE id = ? AND revoked_at IS NULL`,
    [String(reason || "logout").slice(0, 120), sessionId]
  );
  void actor;
  return Number(result.rowsAffected) > 0;
}

/** Revokes every live session for an account (password change, suspension). */
export async function revokeAdminSessionsForEmail(
  email: string,
  reason: string
): Promise<number> {
  if (!email) return 0;
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `UPDATE admin_sessions
     SET revoked_at = datetime('now'), revoked_reason = ?
     WHERE email = ? AND revoked_at IS NULL`,
    [String(reason || "revoked").slice(0, 120), normalizeEmail(email)]
  );
  return Number(result.rowsAffected);
}

/** Lists live sessions for the owner's account-management screen. */
export async function listAdminSessions(email: string): Promise<AdminSessionRecord[]> {
  if (!email) return [];
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT id, email, role, nonce, expires_at, revoked_at, revoked_reason
     FROM admin_sessions
     WHERE email = ? AND revoked_at IS NULL AND expires_at > ?
     ORDER BY created_at DESC`,
    [normalizeEmail(email), Date.now()]
  );
  return (result.rows as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    email: String(row.email),
    role: String(row.role),
    nonce: "",
    expires_at: Number(row.expires_at),
    revoked_at: row.revoked_at ? String(row.revoked_at) : null,
    revoked_reason: String(row.revoked_reason ?? ""),
  }));
}
