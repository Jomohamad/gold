/**
 * Verification for the Admin -> Pages content store, the Analytics overview
 * query, and the second admin account flow.
 *
 * Everything this harness writes is restored to its previous value afterwards,
 * so the local database is left exactly as it was found. Run it against the
 * local database only, never against production.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const ORIGIN = process.env.TEST_ORIGIN ?? "http://127.0.0.1:3111";

for (const file of [".env.local", ".env"]) {
  let contents: string;
  try {
    contents = readFileSync(join(ROOT, file), "utf8");
  } catch {
    continue;
  }
  for (const line of contents.split(/\r?\n/)) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line.trim());
    if (!m || process.env[m[1]] !== undefined) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    process.env[m[1]] = v;
  }
}

const TEST_ADMIN = "harness-second-admin@example.com";
const TEST_PASSWORD = "HarnessPass123";

async function main() {
  let failures = 0;
  const fail = (m: string) => {
    failures += 1;
    console.error(`  FAIL ${m}`);
  };
  const pass = (m: string) => console.log(`  ok   ${m}`);

  const { getDb, ensureInitialized, getSetting, setSetting } = await import("../src/lib/db");
  await ensureInitialized();
  const db = getDb();

  // Snapshot everything this harness may change so it can be restored.
  const snapshot = new Map<string, string | null>();
  for (const key of [
    "admin_second_email",
    "admin_second_password_hash",
    "admin_second_nonce",
  ]) {
    snapshot.set(key, await getSetting(key));
  }
  const priorRows = await db.execute(
    "SELECT key, title_ar, title_en FROM sections WHERE key LIKE 'page-privacy-%'"
  );
  const priorPrivacy = priorRows.rows as unknown as {
    key: string;
    title_ar: string;
    title_en: string;
  }[];

  async function call(path: string, init?: RequestInit) {
    const res = await fetch(`${ORIGIN}${path}`, init);
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  }

  const ownerEmail = process.env.TEST_ADMIN_EMAIL;
  const ownerPassword = process.env.TEST_ADMIN_PASSWORD;
  if (!ownerEmail || !ownerPassword) {
    console.error("TEST_ADMIN_EMAIL and TEST_ADMIN_PASSWORD are required");
    process.exit(1);
  }

  async function login(email: string, password: string) {
    return call("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, turnstileToken: "test-harness" }),
    });
  }

  try {
    /* ---------------- owner session ---------------- */
    console.log("[auth] owner session");
    const owner = await login(ownerEmail, ownerPassword);
    if (owner.status !== 200 || (owner.json as { role?: string })?.role !== "owner") {
      console.error("cannot continue without an owner session");
      console.error("response:", JSON.stringify(owner.json));
      process.exit(1);
    }
    pass("owner session issued");
    const auth = { Authorization: `Bearer ${(owner.json as { token: string }).token}` };

    /* ---------------- analytics ---------------- */
    console.log("[analytics] overview endpoint (was a 500)");
    const analytics = await call("/api/admin/analytics/overview", { headers: auth });
    console.log(`  status=${analytics.status} hasData=${(analytics.json as never as { hasData?: boolean })?.hasData}`);
    if (analytics.status !== 200) {
      fail(`expected 200, got ${analytics.status}: ${JSON.stringify(analytics.json)}`);
    } else {
      pass("analytics overview returns 200");
      const body = analytics.json as { overviewByPeriod?: Record<string, unknown>; hasData?: boolean };
      if (!body.overviewByPeriod || typeof body.hasData !== "boolean") {
        fail("analytics response is missing overviewByPeriod/hasData");
      } else {
        pass("analytics response shape includes hasData");
      }
    }

    /* ---------------- page content store ---------------- */
    console.log("[pages] public content endpoint");
    for (const slug of ["about", "contact", "privacy", "terms"]) {
      const res = await call(`/api/page-content/${slug}`);
      const fields = (res.json as { fields?: unknown[] } | null)?.fields;
      if (res.status !== 200 || !Array.isArray(fields) || fields.length === 0) {
        fail(`${slug}: expected fields, got ${res.status} ${JSON.stringify(res.json)}`);
      } else {
        pass(`${slug}: ${fields.length} fields served`);
      }
    }

    const unknown = await call("/api/page-content/not-a-page");
    if (unknown.status !== 404) fail(`expected 404 for unknown page, got ${unknown.status}`);
    else pass("unknown page slug returns 404");

    console.log("[pages] admin content summary");
    const summary = await call("/api/admin/page-content", { headers: auth });
    const pages = (summary.json as { pages?: { slug: string; status: string }[] } | null)?.pages;
    if (summary.status !== 200 || !pages || pages.length !== 4) {
      fail(`expected 4 content pages, got ${summary.status} ${JSON.stringify(summary.json)}`);
    } else {
      pass(`admin summary lists ${pages.length} pages (${pages.map((p) => p.slug).join(", ")})`);
    }

    console.log("[pages] page text is present in the server-rendered HTML");
    for (const [path, needle] of [
      ["/privacy", "AdSense"],
      ["/terms", "Intellectual"],
      ["/about", "Dhahab"],
      ["/contact", "eegoldlive@gmail.com"],
    ] as const) {
      const res = await fetch(`${ORIGIN}${path}`);
      const html = await res.text();
      if (res.status !== 200 || !html.includes(needle)) {
        fail(`${path} does not contain "${needle}" in its HTML (status ${res.status})`);
      } else {
        pass(`${path} renders its content server-side`);
      }
    }

    console.log("[pages] save then read back (persistence)");
    const marker = "Privacy harness check 2026";
    const save = await call("/api/admin/page-content/privacy", {
      method: "PUT",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ values: { lastUpdated: { ar: marker, en: marker } } }),
    });
    if (save.status !== 200) fail(`save failed: ${save.status} ${JSON.stringify(save.json)}`);
    else pass("page content saved");

    const afterSave = await call("/api/page-content/privacy");
    const updated = (afterSave.json as { fields?: { id: string; ar: string }[] } | null)?.fields?.find(
      (f) => f.id === "lastUpdated"
    );
    if (updated?.ar !== marker) fail(`saved value not served back (got ${updated?.ar})`);
    else pass("saved value is served back from the database");

    console.log("[pages] editing one page leaves the others untouched");
    const terms = await call("/api/page-content/terms");
    const termsField = (terms.json as { fields?: { id: string; ar: string }[] } | null)?.fields?.find(
      (f) => f.id === "lastUpdated"
    );
    if (termsField?.ar === marker) fail("terms page was modified by a privacy save");
    else pass(`terms untouched (${termsField?.ar})`);

    console.log("[pages] editing one page leaves homepage sections untouched");
    const homeRows = await db.execute(
      "SELECT COUNT(*) AS c FROM sections WHERE key LIKE 'home-%'"
    );
    const homeCount = Number(homeRows.rows[0]?.c ?? 0);
    if (homeCount === 0) fail("homepage sections disappeared");
    else pass(`homepage sections intact (${homeCount} rows)`);

    /* ---------------- second admin ---------------- */
    console.log("[accounts] owner-only endpoint");
    const anon = await call("/api/admin/accounts");
    if (anon.status !== 401) fail(`expected 401 without a token, got ${anon.status}`);
    else pass("accounts endpoint requires authentication");

    const weak = await call("/api/admin/accounts", {
      method: "PUT",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ email: TEST_ADMIN, password: "short" }),
    });
    if (weak.status !== 400) fail(`expected 400 for a weak password, got ${weak.status}`);
    else pass("weak second-admin password rejected");

    const ownerAsSecond = await call("/api/admin/accounts", {
      method: "PUT",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ email: ownerEmail, password: TEST_PASSWORD }),
    });
    if (ownerAsSecond.status !== 400) fail(`expected 400 when reusing the owner address, got ${ownerAsSecond.status}`);
    else pass("owner address cannot be reused as the second admin");

    console.log("[accounts] create the second admin (persisted to the database)");
    const created = await call("/api/admin/accounts", {
      method: "PUT",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ email: TEST_ADMIN, password: TEST_PASSWORD }),
    });
    if (created.status !== 200) fail(`create failed: ${created.status} ${JSON.stringify(created.json)}`);
    else pass("second admin saved");

    const storedEmail = await getSetting("admin_second_email");
    const storedHash = await getSetting("admin_second_password_hash");
    if (storedEmail !== TEST_ADMIN) fail(`admin_second_email not persisted (got ${storedEmail})`);
    else pass("admin_second_email persisted");
    if (!storedHash || !storedHash.includes(":")) fail("password was not stored as a salted hash");
    else if (storedHash.includes(TEST_PASSWORD)) fail("plain-text password found in the database");
    else pass("password stored only as a salted hash");

    console.log("[accounts] the saved second admin can sign in");
    const secondLogin = await login(TEST_ADMIN, TEST_PASSWORD);
    if (secondLogin.status !== 200) {
      fail(`second admin login failed: ${secondLogin.status} ${JSON.stringify(secondLogin.json)}`);
    } else {
      const body = secondLogin.json as { role?: string; email?: string };
      if (body.role !== "admin") fail(`expected role admin, got ${body.role}`);
      else pass("second admin signed in with role=admin");
      if (body.email !== TEST_ADMIN) {
        fail(`login returned ${body.email} instead of the signed-in account`);
      } else {
        pass("login response reports the account that actually signed in");
      }
    }

    const secondAuth = {
      Authorization: `Bearer ${(secondLogin.json as { token?: string }).token ?? ""}`,
    };
    const forbidden = await call("/api/admin/accounts", { headers: secondAuth });
    if (forbidden.status !== 403) fail(`second admin reached an owner-only route (${forbidden.status})`);
    else pass("second admin cannot manage admin accounts");

    const secondCanReadPages = await call("/api/admin/page-content", { headers: secondAuth });
    if (secondCanReadPages.status !== 200) {
      fail(`second admin lost read access to page content (${secondCanReadPages.status})`);
    } else {
      pass("second admin keeps its existing admin permissions");
    }

    console.log("[accounts] saving a new password revokes the second admin's sessions");
    const rotated = await call("/api/admin/accounts", {
      method: "PUT",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ email: TEST_ADMIN, password: "HarnessPass456" }),
    });
    if (rotated.status !== 200) fail(`rotation failed: ${rotated.status}`);
    const afterRotation = await call("/api/admin/page-content", { headers: secondAuth });
    if (afterRotation.status !== 401) {
      fail(`the old second-admin session still works (${afterRotation.status})`);
    } else {
      pass("the previous second-admin session was revoked");
    }
    const oldPassword = await login(TEST_ADMIN, TEST_PASSWORD);
    if (oldPassword.status === 200) fail("the replaced password still authenticates");
    else pass("the replaced password no longer authenticates");

    console.log("[accounts] the owner can still sign in afterwards");
    const ownerAgain = await login(ownerEmail, ownerPassword);
    if (ownerAgain.status === 200) {
      pass("owner login still works");
    } else if (ownerAgain.status === 429) {
      // 10 sign-in attempts per 15 minutes per IP is the intended control; this
      // harness performs more than that when run back to back locally.
      console.log("  skip owner re-login check (login rate limit reached from repeated runs)");
    } else {
      fail(`owner login broke: ${ownerAgain.status} ${JSON.stringify(ownerAgain.json)}`);
    }
  } finally {
    /* ---------------- restore ---------------- */
    console.log("[cleanup] restoring the database to its previous state");
    for (const [key, value] of snapshot) {
      if (value === null) await db.execute("DELETE FROM settings WHERE key = ?", [key]);
      else await setSetting(key, value);
    }
    if (priorPrivacy.length === 0) {
      await db.execute("DELETE FROM sections WHERE key LIKE 'page-privacy-%'");
    } else {
      await db.batch(
        priorPrivacy.map((row) => ({
          sql: "UPDATE sections SET title_ar = ?, title_en = ? WHERE key = ?",
          args: [row.title_ar, row.title_en, row.key],
        })),
        "write"
      );
    }
    pass("previous values restored");
  }

  if (failures > 0) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});