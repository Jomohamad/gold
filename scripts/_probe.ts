console.log("probe start");
import { readFileSync } from "node:fs";
import { join } from "node:path";
const ROOT = join(import.meta.dirname, "..");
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
    process.env[match[1]] = match[2].trim().replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
  }
}
process.env.TURSO_DATABASE_URL = "file:e2e-cli.db";
process.env.JWT_SECRET = "E2E-LOCAL-STRONG-JWT-SECRET-0123456789ABCDEF-xyz";
process.env.ADMIN_PASSWORD = "E2E-LOCAL-STRONG-ADMIN-PASSWORD-987";
console.log("env set; importing db...");
const db = await import("../src/lib/db");
console.log("db import ok");
await db.ensureInitialized();
console.log("ensureInitialized ok");
const auth = await import("../src/lib/auth");
console.log("auth import ok");
const mod = await import("../src/lib/moderators");
console.log("moderators ok");
const adm = await import("../src/lib/admin-permissions");
console.log("admin-permissions ok");
const sk = await import("../src/lib/settings-keys");
console.log("settings-keys ok");
const ua = await import("../src/lib/user-auth");
console.log("user-auth ok");
const faq = await import("../src/lib/faq");
console.log("faq ok");
console.log("ALL IMPORTS OK");
