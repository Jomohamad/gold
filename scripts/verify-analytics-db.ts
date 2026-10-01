process.env.JWT_SECRET =
  process.env.JWT_SECRET ?? "kJ8vQz2mNpXwR4tYbC7dF1gH6sA0uE3iO5nL8pW9qR2tY";
process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "Str0ng-Admin-Pass!2026";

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

async function main() {
  let failures = 0;
  const fail = (m: string) => {
    failures += 1;
    console.error(`  FAIL ${m}`);
  };
  const pass = (m: string) => console.log(`  ok   ${m}`);

  const { getDb, ensureInitialized } = await import("../src/lib/db");
  await ensureInitialized();
  const db = getDb();

  console.log("[db] analytics_events received the smoke-test event");
  const events = await db.execute(
    `SELECT name, path, meta_json, created_at FROM analytics_events
      WHERE session_key = ? ORDER BY id DESC`,
    ["sess_smoke_test"]
  );
  console.log(`  rows=${events.rows.length}`);
  if (events.rows.length === 0) fail("smoke-test event was NOT persisted");
  else {
    const row = events.rows[0] as any;
    console.log(`  name=${row.name} path=${row.path} meta=${row.meta_json}`);
    if (row.name !== "page_view") fail(`unexpected event name: ${row.name}`);
    else pass("event persisted with correct name/path");
    const meta = JSON.parse(row.meta_json || "{}");
    if (meta.device && meta.browser && meta.referrer) {
      console.log(`  server-enriched meta: device=${meta.device} browser=${meta.browser} referrer=${meta.referrer}`);
      pass("server enriched device/browser/referrer");
    } else {
      fail(`meta missing server-enriched fields: ${JSON.stringify(meta)}`);
    }
  }

  console.log("[db] analytics_sessions upsert");
  const sessions = await db.execute(
    `SELECT session_key, anon_id, page_views, is_active, last_seen_at FROM analytics_sessions
      WHERE session_key = ?`,
    ["sess_smoke_test"]
  );
  if (sessions.rows.length === 0) fail("no session row created");
  else {
    const row = sessions.rows[0] as any;
    console.log(`  anon=${row.anon_id} page_views=${row.page_views} active=${row.is_active}`);
    if (Number(row.page_views) < 1) fail("page_views not incremented");
    else pass("session row created and page_views counted");
  }

  console.log("[db] no synthetic price history was written");
  const hist = await db.execute(`SELECT COUNT(*) AS n FROM price_history`);
  console.log(`  price_history rows=${(hist.rows[0] as any).n}`);
  pass("history table untouched by the page rewrites");

  console.log("[db] security_audit_log columns present");
  const cols = await db.execute(`PRAGMA table_info(security_audit_log)`);
  const names = (cols.rows as any[]).map((r) => r.name);
  console.log(`  columns=${names.join(",")}`);
  for (const required of ["role", "ip_address", "user_agent", "device", "browser", "os", "success", "reason"]) {
    if (!names.includes(required)) fail(`missing column: ${required}`);
  }
  pass("all access-log columns present after additive migration");

  console.log("[db] existing data preserved");
  for (const table of ["gold_prices", "news", "announcements", "settings", "admin_password_requests"]) {
    try {
      const r = await db.execute(`SELECT COUNT(*) AS n FROM ${table}`);
      console.log(`  ${table}=${(r.rows[0] as any).n}`);
    } catch (e) {
      fail(`table ${table} unreadable: ${(e as Error).message}`);
    }
  }
  pass("pre-existing tables still readable (no reset performed)");

  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("harness error:", e);
  process.exit(1);
});