// Seed helper for the HTTP runtime smoke test.
// Run only with RUNTIME_DB pointing at a throwaway temp database.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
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

const RUNTIME_DB = process.env.RUNTIME_DB ?? "";
const OUT = process.env.RUNTIME_SEED_OUT ?? "";
if (!RUNTIME_DB || !OUT) throw new Error("RUNTIME_DB and RUNTIME_SEED_OUT are required");

for (const suffix of ["", "-wal", "-shm"]) {
  try {
    rmSync(RUNTIME_DB + suffix);
  } catch {
    // missing is fine
  }
}
process.env.TURSO_DATABASE_URL = "file:" + RUNTIME_DB;
process.env.JWT_SECRET = "RUNTIME-STRONG-JWT-SECRET-0123456789ABCDEF";
process.env.ADMIN_PASSWORD = "Runtime-Admin-Password-987";
process.env.ADMIN_EMAIL = process.env.ADMIN_EMAIL || "owner@egoldlive.com";
process.env.ADMIN_MFA_SECRET_KEY = "0123456789abcdef".repeat(4);
delete process.env.ADMIN_SECOND_EMAIL;
delete process.env.ADMIN_SECOND_PASSWORD;

(globalThis as unknown as { fetch: () => Promise<Response> }).fetch = async () => {
  throw new Error("seed: network disabled");
};

async function main() {
  const dbMod = await import("../src/lib/db");
  const userAuth = await import("../src/lib/user-auth");
  const moderators = await import("../src/lib/moderators");

  await dbMod.ensureInitialized();
  const db = dbMod.getDb();

  // Keep the HTTP test focused on authorization, not the MFA step.
  await dbMod.setSetting("mfa_required_for_owner", "0");

  const userA = await userAuth.registerUser({
    name: "Runtime A",
    email: "runtime.a@example.com",
    password: "Runtime-User-1234567890",
  });
  const userB = await userAuth.registerUser({
    name: "Runtime B",
    email: "runtime.b@example.com",
    password: "Runtime-User-1234567890",
  });
  if (!userA.ok || !userB.ok) throw new Error("could not seed users");

  const mod = await moderators.createModerator({
    name: "Runtime Moderator",
    email: "runtime.mod@example.com",
    password: "Runtime-Mod-1234567890",
    permissions: ["pages"],
  });
  if (!mod.ok) throw new Error("could not seed moderator");

  const post = await db.execute(
    `INSERT INTO community_posts (title, content, author_name, status, is_hidden, created_at, updated_at)
     VALUES ('runtime-private-post', 'hidden body', 'author', 'pending', 0, datetime('now'), datetime('now'))`
  );
  const holding = await db.execute(
    `INSERT INTO portfolio_holdings
      (user_id, name, asset_type, brand, karat, weight_grams, quantity, purchase_basis,
       purchase_price, making_charges, purchase_date, notes, receipt_ref, created_at, updated_at)
     VALUES (?, 'Runtime holding', 'other', '', 21, 10, 1, 'total', 0, 0, NULL, '', '', datetime('now'), datetime('now'))`,
    [userA.user.id]
  );

  writeFileSync(
    OUT,
    JSON.stringify({
      userAId: userA.user.id,
      userBId: userB.user.id,
      holdingId: Number(holding.lastInsertRowid),
      privatePostId: Number(post.lastInsertRowid),
      modEmail: "runtime.mod@example.com",
    }),
    "utf8"
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
