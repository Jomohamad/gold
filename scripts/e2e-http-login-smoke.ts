// Production HTTP smoke test for member sign-in.
//
// Unlike scripts/e2e-user-login-turnstile.ts (which drives the real route
// handler with NextRequest), this script boots the actual built Next.js server
// (`next start`) with NODE_ENV=production and talks to it over HTTP. It proves
// the cookie is accepted on a later request and that the reported 403 is
// reproducible through the production server, not just in-process.
//
// Prerequisite: `npm run build`
// Run with:   npx tsx scripts/e2e-http-login-smoke.ts

import { spawn, type ChildProcess } from "node:child_process";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = 3317;
const BASE = `http://127.0.0.1:${PORT}`;
const E2E_DB = join(tmpdir(), "e2e-http-login-smoke.db");

for (const suffix of ["", "-wal", "-shm"]) {
  try {
    rmSync(E2E_DB + suffix);
  } catch {
    // missing is fine
  }
}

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

function cookieValue(response: Response): string {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  const cookies = typeof headers.getSetCookie === "function" ? headers.getSetCookie() : [];
  const cookie = cookies.find((value) => value.trim().startsWith("user_token="));
  if (!cookie) return "";
  const match = /^user_token=([^;]*)/.exec(cookie.trim());
  return match ? match[1] : "";
}

async function errorOf(response: Response): Promise<string> {
  try {
    const body = (await response.clone().json()) as { error?: unknown };
    return typeof body.error === "string" ? body.error : "";
  } catch {
    return "";
  }
}

async function waitForServer(child: ChildProcess): Promise<void> {
  let exited = false;
  child.once("exit", () => {
    exited = true;
  });
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (exited) throw new Error("next start exited before it became reachable");
    try {
      const response = await fetch(`${BASE}/api/auth/me`, { signal: AbortSignal.timeout(1000) });
      if (response.status < 500) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("next start did not become reachable in time");
}

async function main() {
  const child = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)],
    {
      cwd: process.cwd(),
      windowsHide: true,
      env: {
        ...process.env,
        NODE_ENV: "production",
        JWT_SECRET: "E2E-HTTP-SMOKE-STRONG-JWT-SECRET-0123456789",
        ADMIN_EMAIL: "owner@egoldlive.com",
        ADMIN_PASSWORD: "E2E-HTTP-SMOKE-ADMIN-PASSWORD-9876",
        ADMIN_MFA_SECRET_KEY: "0123456789abcdef".repeat(4),
        TURSO_DATABASE_URL: "file:" + E2E_DB,
        // Dummy values: the smoke test never asks Cloudflare to accept a token.
        TURNSTILE_SECRET_KEY: "E2E-DUMMY-TURNSTILE-SECRET-NOT-REAL",
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: "E2E-DUMMY-SITE-KEY-NOT-REAL",
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  let log = "";
  child.stdout?.on("data", (chunk: Buffer) => {
    log += chunk.toString();
    if (log.length > 4000) log = log.slice(-4000);
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    log += chunk.toString();
    if (log.length > 4000) log = log.slice(-4000);
  });

  try {
    await waitForServer(child);

    const stamp = Date.now().toString(36);
    const email = `http-smoke.${stamp}@example.com`;
    const password = "E2E-Http-Smoke-Password-1234567890";

    console.log("\n[Production HTTP member login]");
    const registerResponse = await fetch(`${BASE}/api/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.80" },
      body: JSON.stringify({ name: "HTTP Smoke", email, password }),
    });
    check("1 register over HTTP succeeds with 201", registerResponse.status === 201);

    const loginResponse = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.80" },
      body: JSON.stringify({ email, password }),
    });
    check("2 clean login over HTTP succeeds with 200", loginResponse.status === 200);
    const sessionToken = cookieValue(loginResponse);
    check("3 the session cookie is issued", sessionToken.length > 0);

    const meResponse = await fetch(`${BASE}/api/auth/me`, {
      headers: { cookie: `user_token=${sessionToken}` },
    });
    const meBody = (await meResponse.clone().json()) as { user?: { email?: string } };
    check(
      "4 the cookie authenticates a later production request",
      meResponse.status === 200 && meBody.user?.email === email
    );

    const failureStatuses: number[] = [];
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const response = await fetch(`${BASE}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.81" },
        body: JSON.stringify({ email, password: "Wrong-Password-0987654321" }),
      });
      failureStatuses.push(response.status);
    }
    check(
      "5 three wrong passwords over HTTP are rejected with 401",
      failureStatuses.every((status) => status === 401)
    );

    const gatedResponse = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.81" },
      body: JSON.stringify({ email, password }),
    });
    check("6 the correct password without a token is refused with 403", gatedResponse.status === 403);
    check(
      "7 the production error is exactly 'Verification token is missing.'",
      (await errorOf(gatedResponse)) === "Verification token is missing."
    );
    check("8 no session is issued while verification is missing", cookieValue(gatedResponse) === "");
  } finally {
    child.kill();
    // Give the server a moment to release the port before the process exits.
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (failed > 0 && log.trim().length > 0) {
      console.log("\n[server log tail]\n" + log.trim());
    }
  }

  console.log(
    `\n${failed === 0 ? "ALL HTTP SMOKE CHECKS PASSED" : "HTTP SMOKE FAILURES"} (passed=${passed} failed=${failed})`
  );
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
