import { NextRequest, NextResponse } from "next/server";
import {
  checkDurableRateLimit,
  getClientIp,
  recordDurableHit,
  resetDurableRateLimit,
} from "@/lib/rate-limit";
import { verifyChallengeCode } from "@/lib/mfa";
import {
  findUserByEmail,
  generateUserToken,
  getUserSessionVersion,
  USER_COOKIE,
  userCookieOptions,
} from "@/lib/user-auth";

export const dynamic = "force-dynamic";

/**
 * MFA step for member sign-in. Completes the challenge issued by
 * /api/auth/login and sets the session cookie only on a valid TOTP/recovery
 * code. Wrong codes are capped per challenge, so a 6-digit space cannot be
 * brute-forced within the 5-minute lifetime.
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);

  if (!(await checkDurableRateLimit(`user-login-mfa-ip:${ip}`, 10, 15 * 60 * 1000))) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again later." },
      { status: 429 }
    );
  }

  const { challengeId, code } = await request.json().catch(() => ({}));
  if (typeof challengeId !== "string" || !challengeId || typeof code !== "string" || !code) {
    return NextResponse.json(
      { error: "Challenge id and verification code are required." },
      { status: 400 }
    );
  }

  try {
    const result = await verifyChallengeCode(challengeId, code);
    if (!result.ok) {
      await recordDurableHit(`user-login-mfa-ip:${ip}`, 15 * 60 * 1000);
      return NextResponse.json({ error: result.error }, { status: 401 });
    }

    if (result.accountType !== "user") {
      return NextResponse.json({ error: "Invalid challenge" }, { status: 400 });
    }

    const user = await findUserByEmail(result.email);
    if (!user) {
      return NextResponse.json({ error: "Account is no longer active" }, { status: 403 });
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
      `user-login-mfa-ip:${ip}`,
      `user-login-ip:${ip}`,
      `user-login:${user.email}`,
      `user-login-fail-ip:${ip}`,
      `user-login-fail-account:${user.email}`
    );
    return response;
  } catch (error) {
    console.error("user login/mfa error:", error);
    return NextResponse.json({ error: "Could not sign in" }, { status: 500 });
  }
}