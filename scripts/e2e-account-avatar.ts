// Regression harness for database-backed member avatars.
//
// Verifies that an uploaded avatar is stored persistently, that replacing it
// invalidates the old token, that removing it restores the initials fallback,
// and that one account can never replace another account's picture.
//
// Run with: npx tsx scripts/e2e-account-avatar.ts
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`FAIL: ${message}`);
  console.log(`PASS ${message}`);
}

async function main() {
  const dbPath = join(tmpdir(), "opencode-avatar-e2e.db");
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      rmSync(dbPath + suffix);
    } catch {}
  }

  process.env.TURSO_DATABASE_URL = "file:" + dbPath;
  process.env.JWT_SECRET = "E2E-AVATAR-STRONG-JWT-SECRET-0123456789abcdef";
  process.env.ADMIN_MFA_SECRET_KEY = "0123456789abcdef".repeat(4);
  process.env.ADMIN_EMAIL = "owner@example.com";
  process.env.ADMIN_PASSWORD = "E2E-STRONG-ADMIN-PASSWORD-987";

  const { ensureInitialized, getDb } = await import("../src/lib/db");
  const { registerUser } = await import("../src/lib/user-auth");
  const { saveUserAvatar, removeUserAvatar, getUserAvatar } = await import(
    "../src/lib/user-avatars"
  );
  const { AVATAR_URL_PREFIX } = await import("../src/lib/user-avatars");

  await ensureInitialized();
  const stamp = Date.now().toString(36);
  const a = await registerUser({
    name: "Avatar One",
    email: `avatar-a.${stamp}@example.com`,
    password: "AvatarPass123",
  });
  const b = await registerUser({
    name: "Avatar Two",
    email: `avatar-b.${stamp}@example.com`,
    password: "AvatarPass123",
  });
  if (!a.ok || !b.ok) throw new Error("could not seed accounts");

  const savedA = await saveUserAvatar(a.user.id, JPEG, "image/jpeg");
  assert(savedA.ok, "avatar A saves");
  if (!savedA.ok) return;

  const row = await getDb().execute("SELECT avatar_url FROM users WHERE id = ?", [a.user.id]);
  assert(
    String(row.rows[0]?.avatar_url).startsWith(AVATAR_URL_PREFIX),
    "profile stores the same-origin avatar URL"
  );
  const tokenA = String(row.rows[0]?.avatar_url).slice(AVATAR_URL_PREFIX.length);
  const loadedA = await getUserAvatar(tokenA);
  assert(loadedA !== null, "stored avatar can be loaded by its token");
  assert(loadedA.mime === "image/jpeg", "stored avatar keeps its real MIME type");
  assert(
    loadedA.bytes.length === JPEG.length && loadedA.bytes[0] === 0xff,
    "stored avatar bytes are returned unchanged"
  );

  const savedB = await saveUserAvatar(b.user.id, PNG, "image/png");
  assert(savedB.ok, "avatar B saves independently");
  const bToken = String(
    (await getDb().execute("SELECT avatar_url FROM users WHERE id = ?", [b.user.id])).rows[0]
      ?.avatar_url
  ).slice(AVATAR_URL_PREFIX.length);
  assert(bToken !== tokenA, "each account gets its own random token");
  assert((await getUserAvatar(tokenA)) !== null, "saving B does not disturb A");

  // Replacing A must delete/overwrite the old row and produce a new token.
  const replaced = await saveUserAvatar(a.user.id, PNG, "image/png");
  assert(replaced.ok, "avatar A can be replaced");
  if (!replaced.ok) return;
  const newTokenA = replaced.url.slice(AVATAR_URL_PREFIX.length);
  assert(newTokenA !== tokenA, "replacement uses a new unguessable token");
  assert((await getUserAvatar(tokenA)) === null, "replaced token stops resolving");
  const replacedRow = await getUserAvatar(newTokenA);
  assert(replacedRow?.mime === "image/png", "replacement serves the new image");

  // A fresh client proves the bytes are in the database, not process memory.
  const fresh = createClient({ url: "file:" + dbPath });
  try {
    const persisted = await fresh.execute(
      "SELECT user_id, mime, length(bytes) AS size FROM user_avatars WHERE user_id = ?",
      [a.user.id]
    );
    assert(persisted.rows.length === 1, "exactly one avatar row per account");
    assert(Number(persisted.rows[0]?.size) === PNG.length, "avatar bytes persist on disk");
  } finally {
    fresh.close();
  }

  const removed = await removeUserAvatar(a.user.id);
  assert(removed.ok, "avatar A can be removed");
  const afterRemove = await getDb().execute(
    "SELECT avatar_url FROM users WHERE id = ?",
    [a.user.id]
  );
  assert(afterRemove.rows[0]?.avatar_url === "", "removal clears the profile avatar URL");
  assert((await getUserAvatar(newTokenA)) === null, "removed token stops resolving");
  assert((await getUserAvatar(bToken)) !== null, "removing A leaves B untouched");

  const orphan = await getDb().execute(
    "SELECT COUNT(*) AS count FROM user_avatars WHERE user_id = ?",
    [a.user.id]
  );
  assert(Number(orphan.rows[0]?.count) === 0, "removal deletes the stored bytes");

  console.log("All avatar storage checks passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
