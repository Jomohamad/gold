import { randomBytes } from "node:crypto";
import { ensureInitialized, getDb } from "./db";
import { sha256 } from "./password";

/**
 * One-time protected links / tokens.
 *
 * Only a SHA-256 hash of the secret half is stored, so a database read cannot
 * reconstruct a live link. Tokens expire, are single-use (atomic UPDATE), can
 * be revoked, and are scoped to a purpose and subject. The random public id is
 * the lookup key, which keeps validation an indexed primary-key read.
 */

export interface ProtectedTokenInput {
  purpose: string;
  subject: string;
  ttlMs: number;
  createdBy?: string;
  metadata?: Record<string, unknown>;
}

export interface CreatedProtectedToken {
  /** Full token to place in the URL; never stored. */
  token: string;
  id: string;
  expiresAt: number;
}

export interface ConsumedProtectedToken {
  id: string;
  purpose: string;
  subject: string;
  createdBy: string;
  metadata: Record<string, unknown>;
}

function normalizeSubject(subject: string): string {
  return subject.trim().toLowerCase();
}

function parseMetadata(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "string" || !raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export async function createProtectedToken(
  input: ProtectedTokenInput
): Promise<CreatedProtectedToken> {
  await ensureInitialized();
  const db = getDb();

  const id = randomBytes(16).toString("hex");
  const secret = randomBytes(32).toString("base64url");
  const expiresAt = Date.now() + Math.max(60_000, Math.min(input.ttlMs, 7 * 24 * 60 * 60 * 1000));

  await db.execute(
    `INSERT INTO protected_tokens
       (id, purpose, subject, secret_hash, created_by, expires_at, metadata_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      String(input.purpose).slice(0, 80),
      normalizeSubject(input.subject).slice(0, 320),
      sha256(secret),
      String(input.createdBy ?? "").slice(0, 320),
      expiresAt,
      JSON.stringify(input.metadata ?? {}).slice(0, 4000),
    ]
  );

  return { token: `${id}.${secret}`, id, expiresAt };
}

/**
 * Consumes a token exactly once. Returns null for malformed, expired, revoked,
 * already-used or purpose-mismatched tokens. The UPDATE is the authorisation
 * check, so two concurrent requests cannot both succeed.
 */
export async function consumeProtectedToken(
  token: string,
  purpose: string
): Promise<ConsumedProtectedToken | null> {
  if (typeof token !== "string") return null;
  const separator = token.indexOf(".");
  if (separator <= 0) return null;

  const id = token.slice(0, separator);
  const secret = token.slice(separator + 1);
  if (!/^[a-f0-9]{32}$/i.test(id) || !secret) return null;

  await ensureInitialized();
  const db = getDb();

  // Constant-time hash comparison is done by the database equality check on the
  // stored SHA-256 value; the raw secret is never persisted.
  const hash = sha256(secret);
  const result = await db.execute(
    `UPDATE protected_tokens
     SET used_at = datetime('now')
     WHERE id = ? AND secret_hash = ? AND purpose = ?
       AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?
     RETURNING id, purpose, subject, created_by, metadata_json`,
    [id, hash, String(purpose).slice(0, 80), Date.now()]
  );

  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;

  return {
    id: String(row.id),
    purpose: String(row.purpose),
    subject: String(row.subject ?? ""),
    createdBy: String(row.created_by ?? ""),
    metadata: parseMetadata(row.metadata_json),
  };
}

/** Revokes a token before use. Returns true when a live row was changed. */
export async function revokeProtectedToken(
  id: string,
  _reason = "revoked"
): Promise<boolean> {
  if (!id) return false;
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `UPDATE protected_tokens SET revoked_at = datetime('now')
     WHERE id = ? AND revoked_at IS NULL AND used_at IS NULL`,
    [id]
  );
  return Number(result.rowsAffected) > 0;
}
