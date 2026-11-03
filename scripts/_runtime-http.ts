// HTTP runtime smoke test against a production `next start` server.
// Validates the proxy page guard and API guards over real HTTP (not just modules).
import { readFileSync } from "node:fs";

const BASE = process.env.RUNTIME_BASE || "http://127.0.0.1:3214";
const OUT = process.env.RUNTIME_SEED_OUT ?? "";
if (!OUT) throw new Error("RUNTIME_SEED_OUT is required");
const seed = JSON.parse(readFileSync(OUT, "utf8")) as {
  holdingId: number;
  privatePostId: number;
  modEmail: string;
};

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passed += 1;
    console.log(`  PASS  ${name}  ${detail}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}  ${detail}`);
  }
}
function cookieFrom(response: Response, name: string): string {
  const all = response.headers.getSetCookie?.() ?? [];
  const raw = [...all, response.headers.get("set-cookie") ?? ""].join(";");
  const match = new RegExp(`${name}=([^;]+)`).exec(raw);
  return match ? match[1] : "";
}

async function waitForServer(): Promise<void> {
  for (let i = 0; i < 60; i += 1) {
    try {
      const response = await fetch(`${BASE}/robots.txt`);
      if (response.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("server did not become ready");
}

async function main() {
  await waitForServer();

  console.log("\n[1] Anonymous requests");
  const anonSettings = await fetch(`${BASE}/api/admin/settings`);
  check("1a anonymous admin API -> 401", anonSettings.status === 401);
  check(
    "1b admin API response is no-store and noindex",
    /no-store/.test(anonSettings.headers.get("cache-control") ?? "") &&
      /noindex/i.test(anonSettings.headers.get("x-robots-tag") ?? "")
  );
  const anonWrite = await fetch(`${BASE}/api/admin/settings`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ settings: { site_name: "pwned" } }),
  });
  check("1c anonymous admin write -> 401", anonWrite.status === 401);
  const anonAdminPage = await fetch(`${BASE}/admin`);
  const anonAdminBody = await anonAdminPage.text();
  check("1d anonymous /admin renders no admin content", anonAdminPage.status === 200 && !anonAdminBody.includes("runtime.mod@example.com"));
  check(
    "1e admin page is no-store + noindex",
    /no-store/.test(anonAdminPage.headers.get("cache-control") ?? "") &&
      /noindex/i.test(anonAdminPage.headers.get("x-robots-tag") ?? "")
  );
  check(
    "1f CSP and HSTS are present",
    /frame-ancestors 'none'/.test(anonAdminPage.headers.get("content-security-policy") ?? "") &&
      /max-age=/.test(anonAdminPage.headers.get("strict-transport-security") ?? "")
  );
  const anonPortfolio = await fetch(`${BASE}/api/portfolio`);
  check("1g anonymous member API -> 401", anonPortfolio.status === 401);
  const methodProbe = await fetch(`${BASE}/api/portfolio`, { method: "PUT" });
  check("1h unsupported method on member API -> 405", methodProbe.status === 405);

  console.log("\n[2] Admin login and RBAC");
  const ownerLogin = await fetch(`${BASE}/api/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }),
  });
  const ownerJson = (await ownerLogin.json()) as { token?: string; role?: string };
  check("2a owner login succeeds", ownerLogin.status === 200 && ownerJson.role === "owner" && !!ownerJson.token);
  const modLogin = await fetch(`${BASE}/api/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: seed.modEmail, password: "Runtime-Mod-1234567890" }),
  });
  const modJson = (await modLogin.json()) as { token?: string; role?: string };
  check("2b moderator login succeeds", modLogin.status === 200 && modJson.role === "moderator" && !!modJson.token);

  const ownerToken = ownerJson.token ?? "";
  const modToken = modJson.token ?? "";

  const ownerSettings = await fetch(`${BASE}/api/admin/settings`, {
    headers: { authorization: `Bearer ${ownerToken}` },
  });
  const ownerSettingsJson = (await ownerSettings.json()) as Record<string, string>;
  check("2c owner reads settings", ownerSettings.status === 200);
  check(
    "2d owner response hides auth material",
    !("admin_password_hash" in ownerSettingsJson) &&
      !("security_token_nonce" in ownerSettingsJson) &&
      !("mfa_secret" in ownerSettingsJson)
  );

  const modSettings = await fetch(`${BASE}/api/admin/settings`, {
    headers: { authorization: `Bearer ${modToken}` },
  });
  const modSettingsJson = (await modSettings.json()) as Record<string, string>;
  check("2e moderator reads only its settings scope", modSettings.status === 200);
  check(
    "2f moderator response omits other and owner-only settings",
    !("site_name" in modSettingsJson) &&
      !("mfa_required_for_owner" in modSettingsJson) &&
      !("admin_password_hash" in modSettingsJson)
  );

  const modOwnerWrite = await fetch(`${BASE}/api/admin/settings`, {
    method: "POST",
    headers: { authorization: `Bearer ${modToken}`, "content-type": "application/json" },
    body: JSON.stringify({ settings: { mfa_required_for_owner: "0" } }),
  });
  check("2g moderator cannot weaken the owner MFA policy -> 403", modOwnerWrite.status === 403);

  const modScopedWrite = await fetch(`${BASE}/api/admin/settings`, {
    method: "POST",
    headers: { authorization: `Bearer ${modToken}`, "content-type": "application/json" },
    body: JSON.stringify({ settings: { page_faq_enabled: "0" } }),
  });
  check("2h moderator may write within its pages scope", modScopedWrite.status === 200);
  await fetch(`${BASE}/api/admin/settings`, {
    method: "POST",
    headers: { authorization: `Bearer ${ownerToken}`, "content-type": "application/json" },
    body: JSON.stringify({ settings: { page_faq_enabled: "1" } }),
  });

  const modOwnerOnlyApi = await fetch(`${BASE}/api/admin/moderators`, {
    headers: { authorization: `Bearer ${modToken}` },
  });
  check("2i moderator cannot list moderator accounts -> 403", modOwnerOnlyApi.status === 403);
  const ownerMods = await fetch(`${BASE}/api/admin/moderators`, {
    headers: { authorization: `Bearer ${ownerToken}` },
  });
  check("2j owner can list moderator accounts", ownerMods.status === 200);

  console.log("\n[3] Direct page access (proxy)");
  const modPages = await fetch(`${BASE}/admin/pages`, {
    headers: { cookie: `admin_token=${modToken}` },
  });
  check("3a moderator can open its granted page", modPages.status === 200);
  const modMarket = await fetch(`${BASE}/admin/market`, {
    headers: { cookie: `admin_token=${modToken}` },
  });
  const modMarketBody = await modMarket.text();
  check("3b moderator denied an ungranted page -> 403", modMarket.status === 403);
  check("3c denial page leaks no admin content", !modMarketBody.includes("runtime.mod@example.com"));
  const ownerMarket = await fetch(`${BASE}/admin/market`, {
    headers: { cookie: `admin_token=${ownerToken}` },
  });
  check("3d owner allowed the same page", ownerMarket.status === 200);
  const forgedCookie = await fetch(`${BASE}/admin/pages`, {
    headers: { cookie: "admin_token=forged.token.value" },
  });
  const forgedBody = await forgedCookie.text();
  check("3e invalid admin cookie does not render admin content", forgedCookie.status === 200 && !forgedBody.includes("runtime.mod@example.com"));

  console.log("\n[4] Member sessions and IDOR");
  const loginA = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "runtime.a@example.com", password: "Runtime-User-1234567890" }),
  });
  const cookieA = cookieFrom(loginA, "user_token");
  check("4a member A signs in", loginA.status === 200 && !!cookieA);
  const loginB = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "runtime.b@example.com", password: "Runtime-User-1234567890" }),
  });
  const cookieB = cookieFrom(loginB, "user_token");
  check("4b member B signs in", loginB.status === 200 && !!cookieB);

  const memberTokenAsAdmin = await fetch(`${BASE}/api/admin/settings`, {
    headers: { authorization: `Bearer ${cookieA}` },
  });
  check("4c a member token cannot call an admin API -> 401", memberTokenAsAdmin.status === 401);

  const readAsA = await fetch(`${BASE}/api/portfolio`, { headers: { cookie: `user_token=${cookieA}` } });
  check("4d owner can read their portfolio", readAsA.status === 200);
  const idorPatch = await fetch(`${BASE}/api/portfolio/${seed.holdingId}`, {
    method: "PATCH",
    headers: { cookie: `user_token=${cookieB}`, "content-type": "application/json" },
    // A fully valid body, so the only thing that can reject it is ownership
    // (the route validates the payload before it checks the owner).
    body: JSON.stringify({
      name: "stolen",
      asset_type: "other",
      brand: "",
      karat: 21,
      weight_grams: 10,
      quantity: 1,
      purchase_basis: "total",
      purchase_price: 0,
      making_charges: 0,
      purchase_date: null,
      notes: "",
      receipt_ref: "",
    }),
  });
  check("4e another member cannot PATCH the holding -> 404", idorPatch.status === 404);
  const idorDelete = await fetch(`${BASE}/api/portfolio/${seed.holdingId}`, {
    method: "DELETE",
    headers: { cookie: `user_token=${cookieB}` },
  });
  check("4f another member cannot DELETE the holding -> 404", idorDelete.status === 404);

  const profileB = await fetch(`${BASE}/api/account/profile`, {
    headers: { cookie: `user_token=${cookieB}` },
  });
  const profileBJson = (await profileB.json()) as { user?: { email?: string } };
  check(
    "4g profile returns only the signed-in member",
    profileB.status === 200 && profileBJson.user?.email === "runtime.b@example.com"
  );

  console.log("\n[5] Private resource + crawler policy");
  const privatePost = await fetch(`${BASE}/api/community/${seed.privatePostId}`);
  const privateBody = await privatePost.text();
  check("5a private post -> 404 over HTTP", privatePost.status === 404);
  check("5b private post body leaks nothing", !privateBody.includes("runtime-private-post"));
  const robots = await (await fetch(`${BASE}/robots.txt`)).text();
  check("5c robots.txt disallows private surfaces", ["/admin", "/account", "/login", "/register", "/api"].every((path) => robots.includes(`Disallow: ${path}`)));

  console.log(
    `\n${failed === 0 ? "ALL HTTP CHECKS PASSED" : "HTTP FAILURES"} (passed=${passed} failed=${failed})`
  );
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
