import { NextRequest, NextResponse } from "next/server";
import {
  checkDurableRateLimit,
  getClientIp,
  recordDurableHit,
  resetDurableRateLimit,
  shouldRequireTurnstile,
} from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { createMfaChallenge, loginMfaDecision } from "@/lib/mfa";
import {
  authenticateUser,
  generateUserToken,
  getUserSessionVersion,
  normalizeEmail,
  USER_COOKIE,
  userCookieOptions,
} from "@/lib/user-auth";

export const dynamic = "force-dynamic";

const WINDOW_MS = 15 * 60 * 1000;
const CAPTCHA_THRESHOLD = 3;

/**
 * Signs a member in.
 *
 * Throttling is durable (per IP and per account) so one visitor cannot
 * brute-force an account, and a successful login resets those counters. The
 * failure message is identical for an unknown address and a wrong password, so
 * the endpoint cannot be used to discover which emails exist.
 *
 * Human verification is adaptive: the first attempt is never gated; only after
 * repeated failures (per IP or account) must a valid Turnstile token be shown.
 * When the account has MFA enabled, a short-lived challenge is issued and the
 * session cookie is only set on the /api/auth/login/mfa step.
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);

  let email = "";
  let password = "";
  let turnstileToken: unknown;
  try {
    const body = await request.json();
    email = typeof body.email === "string" ? body.email : "";
    password = typeof body.password === "string" ? body.password : "";
    turnstileToken = body.turnstileToken;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (!email.trim() || !password) {
    return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
  }

  const normalized = normalizeEmail(email);

  if (!(await checkDurableRateLimit(`user-login-ip:${ip}`, 20, WINDOW_MS))) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again later." },
      { status: 429 }
    );
  }
  if (!(await checkDurableRateLimit(`user-login:${normalized}`, 10, WINDOW_MS))) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again later." },
      { status: 429 }
    );
  }

  const failureKeys = {
    ip: `user-login-fail-ip:${ip}`,
    account: `user-login-fail-account:${normalized}`,
  };

  try {
    if (
      (await shouldRequireTurnstile(failureKeys.ip, CAPTCHA_THRESHOLD, WINDOW_MS)) ||
      (await shouldRequireTurnstile(failureKeys.account, CAPTCHA_THRESHOLD, WINDOW_MS))
    ) {
      const verify = await verifyTurnstileToken(
        typeof turnstileToken === "string" ? turnstileToken : null,
        ip || undefined
      );
      if (!verify.ok) {
        return NextResponse.json(
          { error: verify.error || "Human verification failed." },
          { status: 403 }
        );
      }
    }

    const user = await authenticateUser(email, password);
    if (!user) {
      await recordDurableHit(failureKeys.ip, WINDOW_MS);
      await recordDurableHit(failureKeys.account, WINDOW_MS);
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    // Optional MFA for members: if enabled, stage the login behind a challenge.
    const decision = await loginMfaDecision("user", user.email);
    if (decision.required) {
      const challengeId = await createMfaChallenge("user", user.email, "verify");
      return NextResponse.json({
        mfaRequired: true,
        mfaEnrolled: true,
        challengeId,
        email: user.email,
      });
    }

    const response = NextResponse.json({ user });
    response.cookies.set(
      USER_COOKIE,
      generateUserToken(user.id, await getUserSessionVersion(user.id)),
      userCookieOptions()
    );
    try {
      const { notifyWelcomeBack } = await import("@/lib/notifications-dual");
      const { cookies } = await import("next/headers");
      const c = await cookies();
      const last = c.get("egold_last_logout")?.value;
      if (last) {
        const lang = (user as { lang?: string })?.lang === "en" ? "en" : "ar";
        await notifyWelcomeBack(user.id, lang);
        response.cookies.set("egold_last_logout", "", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0 });
      }
    } catch {}
    await resetDurableRateLimit(
      `user-login-ip:${ip}`,
      `user-login:${normalized}`,
      failureKeys.ip,
      failureKeys.account
    );
    return response;
  } catch (error) {
    console.error("user login error:", error);
    return NextResponse.json({ error: "Could not sign in" }, { status: 500 });
  }
}