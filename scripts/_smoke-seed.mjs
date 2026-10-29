import { createClient } from "@libsql/client";

const url = "file:" + process.env.TEMP.replace(/\\/g, "/") + "/egold-smoke/smoke.db";
const db = createClient({ url });

const snapshots = [
  { date: "2026-10-26", rates: { egp: 55.4, usd: 1, sar: 3.75, aed: 3.6725, eur: 0.855 } },
  { date: "2026-10-27", rates: { egp: 55.75, usd: 1, sar: 3.75, aed: 3.6725, eur: 0.856 } },
  { date: "2026-10-28", rates: { egp: 56.0, usd: 1, sar: 3.75, aed: 3.6725, eur: 0.857 } },
  { date: "2026-10-29", rates: { egp: 56.12, usd: 1, sar: 3.75, aed: 3.6725, eur: 0.858 } },
];

await db.execute(
  `INSERT INTO settings (key, value, updated_at) VALUES ('currency_history_cached_json', ?, datetime('now'))
   ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
  [JSON.stringify(snapshots)]
);

const check = await db.execute(
  "SELECT key, length(value) AS len FROM settings WHERE key = 'currency_history_cached_json'"
);
console.log(check.rows);
