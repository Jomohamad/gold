import { NextRequest, NextResponse } from "next/server";
import { ensureDbInit } from "@/lib/admin-auth";
import { checkAdminCredentials, generateToken, getAdminSessionNonce } from "@/lib/auth";
import { createAdminSession } from "@/lib/admin-sessions";
import { ADMIN_COOKIE_NAME, adminCookieOptions } from "@/lib/admin-cookie";

import { verifyTurnstileToken } from "@/lib/turnstile";
import {
  checkDurableRateLimit,
  getClientIp,
  recordDurableHit,
  resetDurableRateLimit,
  shouldRequireTurnstile,
} from "@/lib/rate-limit";
import { createMfaChallenge, loginMfaDecision } from "@/lib/mfa";
import { describeSecretProblems } from "@/lib/env";
import { recordAdminLoginAttempt } from "@/lib/audit";
import { ensureDeviceId } from "@/lib/device-id";

const WINDOW_MS = 15 * 60 * 1000;
const CAPTCHA_THRESHOLD = 3;

const loginKeys = (email: string, ip: string) => ({
  ip: `admin-login-ip:${ip}`,
  account: `admin-login-account:${String(email).trim().toLowerCase()}`,
  ipFailures: `admin-login-fail-ip:${ip}`,
  accountFailures: `admin-login-fail-account:${String(email).trim().toLowerCase()}`,
});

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
  // Mint (or reuse) this browser's random first-party device id before any
  // outcome is recorded, so even rate-limited and CAPTCHA failures carry it.
  const deviceId = await ensureDeviceId();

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
    if (!(await checkDurableRateLimit(`admin-login-ip:${ip}`, 10, WINDOW_MS))) {
      await recordAdminLoginAttempt({
        email: "",
        role: null,
        ip,
        userAgent,
        deviceId,
        success: false,
        reason: "rate_limited",
      });
      return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
    }

    const { email, password, turnstileToken } = await request.json().catch(() => ({}));

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password required" }, { status: 400 });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const accountKeys = loginKeys(email, ip);

    // Adaptive CAPTCHA: the first attempt is never gated; only after repeated
    // failures (per IP or per account) must a valid Turnstile token be shown.
    const captchaRequired =
      (await shouldRequireTurnstile(accountKeys.ipFailures, CAPTCHA_THRESHOLD, WINDOW_MS)) ||
      (await shouldRequireTurnstile(accountKeys.accountFailures, CAPTCHA_THRESHOLD, WINDOW_MS));

    if (captchaRequired) {
      const verify = await verifyTurnstileToken(turnstileToken, ip || undefined);
      if (!verify.ok) {
        await recordAdminLoginAttempt({
          email: normalizedEmail,
          role: null,
          ip,
          userAgent,
        deviceId,
          success: false,
          reason: "turnstile",
        });
        return NextResponse.json(
          { error: verify.error || "Human verification failed." },
          { status: 403 }
        );
      }
    }

    const role = await checkAdminCredentials(email, password);
    if (!role) {
      await recordDurableHit(accountKeys.ipFailures, WINDOW_MS);
      await recordDurableHit(accountKeys.accountFailures, WINDOW_MS);
      await recordAdminLoginAttempt({
        email: normalizedEmail,
        role: null,
        ip,
        userAgent,
        deviceId,
        success: false,
        reason: "invalid_credentials",
      });
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    // A valid password only stages the login; the session token is issued on
    // the MFA step — but only for accounts that opted into 2FA themselves.
    // Nothing is ever forced: a fresh owner/admin/moderator signs in with the
    // password alone, and can enable 2FA later from Security settings.
    const decision = await loginMfaDecision(role, email);
    if (decision.enrolled) {
      const challengeId = await createMfaChallenge(role, email, "verify");
      await recordAdminLoginAttempt({
        email: normalizedEmail,
        role,
        ip,
        userAgent,
        deviceId,
        success: false,
        reason: "mfa_pending",
      });
      return NextResponse.json({
        mfaRequired: true,
        mfaEnrolled: true,
        challengeId,
        email: normalizedEmail,
        role,
      });
    }

    // No MFA step is needed for this session: issue the token and reset the
    // failed-attempt counters for this IP and account (successful login wipes
    // the relevant rate-limit and CAPTCHA state).
    const nonce = await getAdminSessionNonce(email);
    // A fresh random session id is issued at every login (session-fixation
    // protection) and can be revoked by logout without waiting for JWT expiry.
    const session = await createAdminSession({ email, role, nonce, ip, userAgent });
    const token = generateToken(email, role, nonce, session.id);

    await recordAdminLoginAttempt({
      email: normalizedEmail,
      role,
      ip,
      userAgent,
      deviceId,
      success: true,
      reason: "ok",
    });

    await resetDurableRateLimit(
      `admin-login-ip:${ip}`,
      `admin-login-account:${normalizedEmail}`,
      accountKeys.ipFailures,
      accountKeys.accountFailures
    );

    // Return the address that actually authenticated, so the client can render
    // the right "signed in as" identity. The same token is mirrored in an
    // httpOnly cookie so server-rendered admin page requests can be authorised
    // by the proxy before the panel is rendered.
    const response = NextResponse.json({ token, email: normalizedEmail, role });
    response.cookies.set(ADMIN_COOKIE_NAME, token, adminCookieOptions());
    return response;
  } catch (error) {
    console.error("login route error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}