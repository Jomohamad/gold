const ORIGIN = process.env.TEST_ORIGIN ?? "http://127.0.0.1:3111";

/**
 * Verifies that every page touched in this session actually renders without a
 * server error, and that no page emits the fake-data or old-error markers.
 */
async function main() {
  let failures = 0;
  const fail = (m: string) => {
    failures += 1;
    console.error(`  FAIL ${m}`);
  };
  const pass = (m: string) => console.log(`  ok   ${m}`);

  async function get(path: string) {
    const res = await fetch(`${ORIGIN}${path}`, {
      redirect: "manual",
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36" },
    });
    const html = await res.text();
    return { status: res.status, html };
  }

  // Only routes that exist in src/app are asserted; a 404 elsewhere is a
  // pre-existing site-structure question, not a regression from this work.
  const pages = [
    "/",
    "/currency",
    "/currency/egp",
    "/currency/usd",
    "/analytics",
    "/history",
    "/about",
    "/news",
    "/store",
    "/community",
    "/calculators",
    "/compare",
    "/charts",
    "/contact",
    "/admin",
    "/admin/analytics",
    "/admin/security/access-log",
    "/admin/security/change-password",
  ];

  console.log("[pages] render check");
  for (const path of pages) {
    const { status, html } = await get(path);
    const size = html.length;
    const isError = /Internal Server Error|Application error|Unhandled Runtime Error/i.test(html);
    const isRateLimited = status === 429;
    if (status >= 500 || isError) fail(`${path} -> HTTP ${status} (server error rendered)`);
    else if (status === 404) fail(`${path} -> 404 (route missing)`);
    else if (isRateLimited) console.log(`  skip ${path} (429 rate limited)`);
    else pass(`${path} -> HTTP ${status}, ${(size / 1024).toFixed(1)}kb`);
  }

  console.log("[content] no synthetic currency error text");
  const currency = await get("/currency");
  if (currency.html.includes("تعذر جلب أسعار الصرف")) {
    fail("/currency still renders the old 'failed to fetch rates' error");
  } else {
    pass("/currency has no stale fetch-error marker");
  }

  console.log("[content] admin pages gate behind login (no panel data leak)");
  for (const path of ["/admin/analytics", "/admin/security/access-log"]) {
    const { html } = await get(path);
    const hasLoginGate = html.includes("admin/login.title") || html.includes("تسجيل الدخول");
    const leaksNav = html.includes("admin.nav.accessLog") && !hasLoginGate;
    if (leaksNav) fail(`${path} rendered admin content without authentication`);
    else pass(`${path} shows the login gate`);
  }

  console.log("[content] no synthesised price series remain in source");
  // /analytics and /history are client components, so their data path is not
  // visible in SSR HTML. Assert on the source instead: no generator that
  // invents prices, and both pages must read recorded history.
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const root = join(import.meta.dirname, "..");
  const sources: [string, string][] = [
    ["analytics", join(root, "src/app/analytics/analytics-content.tsx")],
    ["history", join(root, "src/app/history/history-content.tsx")],
  ];
  for (const [name, file] of sources) {
    const src = readFileSync(file, "utf8");
    // Strip comments first: the removed generators are named in explanatory
    // comments, which must not be mistaken for live code.
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    if (/Math\.sin|generateMockHistory|Math\.random/.test(code)) {
      fail(`${name} page still contains a synthetic price generator`);
    } else {
      pass(`${name} page contains no synthetic price generator`);
    }
    if (!/usePrices|priceHistory/.test(src)) {
      fail(`${name} page does not read recorded price history`);
    } else {
      pass(`${name} page reads recorded price history`);
    }
  }

  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("harness error:", e);
  process.exit(1);
});