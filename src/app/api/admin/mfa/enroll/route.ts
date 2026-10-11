import { NextRequest, NextResponse } from "next/server";
import { authenticate } from "@/lib/admin-auth";
import { checkAdminCredentials } from "@/lib/auth";
import { startMfaEnrollment } from "@/lib/mfa";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Starts two-factor enrollment for the SIGNED-IN account only. Requires the
 * current password, so a stolen session alone cannot enroll an attacker's
 * authenticator. The returned secret, otpauth URI and single-use recovery codes
 * are shown exactly once; the confirmation step activates the enrollment.
 */
export async function POST(request: NextRequest) {
  const auth = await authenticate(request);
  if (auth instanceof NextResponse) return auth;

  const ip = getClientIp(request);
  if (!(await checkDurableRateLimit(`admin-mfa-enroll-ip:${ip}`, 10, 15 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  const { currentPassword } = await request.json().catch(() => ({}));
  if (typeof currentPassword !== "string" || !currentPassword) {
    return NextResponse.json({ error: "Current password is required." }, { status: 400 });
  }

  if (!(await checkAdminCredentials(auth.email, currentPassword))) {
    return NextResponse.json({ error: "Invalid current password" }, { status: 401 });
  }

  const started = await startMfaEnrollment(auth.role, auth.email);
  if (!started.ok) {
    return NextResponse.json({ error: started.error }, { status: 409 });
  }

  return NextResponse.json({
    secret: started.setup.secret,
    otpauthUri: started.setup.otpauthUri,
    recoveryCodes: started.setup.recoveryCodes,
  });
}