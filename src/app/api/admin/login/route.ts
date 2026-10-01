import { NextRequest, NextResponse } from "next/server";
import { ensureDbInit } from "@/lib/admin-auth";
import { checkAdminCredentials, generateToken } from "@/lib/auth";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { getAdminSecondNonce, getSecurityNonce } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { describeSecretProblems } from "@/lib/env";
import { recordAdminLoginAttempt } from "@/lib/audit";

export async function POST(request: NextRequest) {
  // A misconfigured secret must not surface as an opaque 500 from an unhandled
  // import-time throw. Report it as a clear, actionable 503 and refuse to issue
  // a token, which keeps the authentication rules intact.
  const configProblems = describeSecretProblems();
  if (configProblems.length > 0) {
    console.error("[admin login] server configuration invalid:", configProblems);
    return NextResponse.json(
      {
        error: "Server configuration is incomplete",
        code: "server_misconfigured",
        details: configProblems,
      },
      { status: 503 }
    );
  }

  const ip = getClientIp(request);
  const userAgent = request.headers.get("user-agent") || "";

  try {
    await ensureDbInit();
  } catch (error) {
    console.error("admin login: database unavailable:", error);
    return NextResponse.json(
      { error: "Server is temporarily unable to verify credentials", code: "db_unavailable" },
      { status: 503 }
    );
  }

  try {
    if (!checkRateLimit(`login:${ip}`, 10, 15 * 60 * 1000)) {
      await recordAdminLoginAttempt({
        email: "",
        role: null,
        ip,
        userAgent,
        success: false,
        reason: "rate_limited",
      });
      return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
    }

    const { email, password, turnstileToken } = await request.json().catch(() => ({}));

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password required" }, { status: 400 });
    }

    const remoteIp = ip || undefined;
    const verify = await verifyTurnstileToken(turnstileToken, remoteIp);
    if (!verify.ok) {
      await recordAdminLoginAttempt({
        email: String(email),
        role: null,
        ip,
        userAgent,
        success: false,
        reason: "turnstile",
      });
      return NextResponse.json(
        { error: verify.error || "Human verification failed." },
        { status: 403 }
      );
    }

    const role = await checkAdminCredentials(email, password);
    if (!role) {
      await recordAdminLoginAttempt({
        email: String(email),
        role: null,
        ip,
        userAgent,
        success: false,
        reason: "invalid_credentials",
      });
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    // The token carries the nonce for the role that signed in, which is what
    // `authenticate` later compares against to revoke that account's sessions.
    const nonce = role === "admin" ? await getAdminSecondNonce() : await getSecurityNonce();
    const token = generateToken(email, role, nonce);

    await recordAdminLoginAttempt({
      email: String(email),
      role,
      ip,
      userAgent,
      success: true,
      reason: "ok",
    });

    // Return the address that actually authenticated. Returning the owner's email
    // for every role made the second admin's account appear to be the owner's.
    return NextResponse.json({ token, email: String(email).trim().toLowerCase(), role });
  } catch (error) {
    console.error("login route error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}