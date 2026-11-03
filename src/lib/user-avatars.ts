import { randomBytes } from "node:crypto";
import { getDb, ensureInitialized } from "./db";
import { AVATAR_ALLOWED_MIMES, type AvatarMime } from "./avatar-image";

export const AVATAR_URL_PREFIX = "/api/avatar/";

/** Generated tokens are 43 base64url characters; keep the route strict. */
const AVATAR_TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

export type AvatarSaveResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

export type StoredAvatar = {
  mime: AvatarMime;
  bytes: Uint8Array;
};

/**
 * Persists one avatar for one account and points `users.avatar_url` at it.
 *
 * The table is keyed by user id, so replacing an avatar overwrites the previous
 * row instead of leaving orphaned bytes behind. The row update and the profile
 * pointer are written as one batch: if either statement fails, the previous
 * avatar and URL stay untouched.
 */
export async function saveUserAvatar(
  userId: number,
  bytes: Uint8Array,
  mime: AvatarMime
): Promise<AvatarSaveResult> {
  await ensureInitialized();
  const db = getDb();
  const token = randomBytes(32).toString("base64url");
  const url = `${AVATAR_URL_PREFIX}${token}`;

  try {
    await db.batch(
      [
        {
          sql: `INSERT INTO user_avatars (user_id, token, mime, bytes, updated_at)
                VALUES (?, ?, ?, ?, datetime('now'))
                ON CONFLICT(user_id) DO UPDATE SET
                  token = excluded.token,
                  mime = excluded.mime,
                  bytes = excluded.bytes,
                  updated_at = excluded.updated_at`,
          args: [userId, token, mime, bytes],
        },
        {
          sql: `UPDATE users SET avatar_url = ?, updated_at = datetime('now') WHERE id = ?`,
          args: [url, userId],
        },
      ],
      "write"
    );
    return { ok: true, url };
  } catch (error) {
    console.error("avatar save error:", error);
    return { ok: false, error: "Could not save the photo. Please try again." };
  }
}

/** Deletes the stored bytes and returns the account to the initials avatar. */
export async function removeUserAvatar(userId: number): Promise<AvatarSaveResult> {
  await ensureInitialized();
  const db = getDb();
  try {
    await db.batch(
      [
        { sql: "DELETE FROM user_avatars WHERE user_id = ?", args: [userId] },
        {
          sql: `UPDATE users SET avatar_url = '', updated_at = datetime('now') WHERE id = ?`,
          args: [userId],
        },
      ],
      "write"
    );
    return { ok: true, url: "" };
  } catch (error) {
    console.error("avatar remove error:", error);
    return { ok: false, error: "Could not remove the photo. Please try again." };
  }
}

/** Resolves the public token to its bytes. Unknown tokens return null. */
export async function getUserAvatar(token: string): Promise<StoredAvatar | null> {
  if (!AVATAR_TOKEN_RE.test(token)) return null;
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    "SELECT mime, bytes FROM user_avatars WHERE token = ?",
    [token]
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;

  const mime = String(row.mime ?? "");
  if (!(AVATAR_ALLOWED_MIMES as readonly string[]).includes(mime)) return null;

  const raw = row.bytes;
  let bytes: Uint8Array;
  if (raw instanceof Uint8Array) {
    bytes = raw;
  } else if (raw instanceof ArrayBuffer) {
    bytes = new Uint8Array(raw);
  } else {
    return null;
  }
  return { mime: mime as AvatarMime, bytes };
}
