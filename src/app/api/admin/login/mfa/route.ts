import { NextRequest, NextResponse } from "next/server";
import { ensureDbInit } from "@/lib/admin-auth";
import { generateToken, getAdminSessionNonce, resolveRoleForEmail } from "@/lib/auth";
import { createAdminSession } from "@/lib/admin-sessions";
import { ADMIN_COOKIE_NAME, adminCookieOptions } from "@/lib/admin-cookie";
import { verifyChallengeCode } from "@/lib/mfa";
import { checkDurableRateLimit, getClientIp, recordDurableHit, resetDurableRateLimit } from "@/lib/rate-limit";
import { recordAdminLoginAttempt } from "@/lib/audit";
import { ensureDeviceId } from "@/lib/device-id";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const userAgent = request.headers.get("user-agent") || "";
  // The password step already set this cookie; reuse it so the MFA step
  // attributes the completed sign-in to the same browser.
  const deviceId = await ensureDeviceId();

  try {
    await ensureDbInit();
  } catch (error) {
    console.error("admin login/mfa: database unavailable:", error);
    return NextResponse.json(
      { error: "Server is temporarily unable to verify credentials", code: "db_unavailable" },
      { status: 503 }
    );
  }

  try {
    if (!(await checkDurableRateLimit(`admin-login-mfa-ip:${ip}`, 10, 15 * 60 * 1000))) {
      return NextResponse.json(
        { error: "Too many attempts. Try again later." },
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

    const result = await verifyChallengeCode(challengeId, code);
    if (!result.ok) {
      await recordDurableHit(`admin-login-mfa-ip:${ip}`, 15 * 60 * 1000);
      await recordAdminLoginAttempt({
        email: result.email ?? "",
        role: null,
        ip,
        userAgent,
        deviceId,
        success: false,
        reason: "mfa_invalid",
      });
      return NextResponse.json({ error: result.error }, { status: 401 });
    }

    // Re-resolve the live role instead of inferring it from the challenge's
    // account_type, so an admin promoted/demoted between steps gets the correct
    // server-side role and a removed account cannot complete sign-in.
    const role = await resolveRoleForEmail(result.email);
    if (!role) {
      return NextResponse.json({ error: "Account is no longer authorized" }, { status: 403 });
    }
    const nonce = await getAdminSessionNonce(result.email);
    const session = await createAdminSession({
      email: result.email,
      role,
      nonce,
      ip,
      userAgent,
    });
    const token = generateToken(result.email, role, nonce, session.id);

    await recordAdminLoginAttempt({
      email: result.email,
      role,
      ip,
      userAgent,
      deviceId,
      success: true,
      reason: "ok",
    });

    // The password step already passed, and the MFA step just completed: the
    // failed-attempt and login counters for this IP and account no longer apply.
    await resetDurableRateLimit(
      `admin-login-mfa-ip:${ip}`,
      `admin-login-ip:${ip}`,
      `admin-login-account:${result.email}`,
      `admin-login-fail-ip:${ip}`,
      `admin-login-fail-account:${result.email}`
    );

    const response = NextResponse.json({ token, email: result.email, role });
    response.cookies.set(ADMIN_COOKIE_NAME, token, adminCookieOptions());
    return response;
  } catch (error) {
    console.error("admin login/mfa error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}