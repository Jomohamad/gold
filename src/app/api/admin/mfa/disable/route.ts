import { NextRequest, NextResponse } from "next/server";
import { authenticate } from "@/lib/admin-auth";
import { checkAdminCredentials } from "@/lib/auth";
import { disableMfa } from "@/lib/mfa";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Disables MFA for the signed-in account. Requires the current password AND a
 * valid TOTP/recovery code. The OWNER account cannot be disabled (mandatory 2FA);
 * the library refuses it, so a compromised request cannot switch it off.
 */
export async function POST(request: NextRequest) {
  const auth = await authenticate(request);
  if (auth instanceof NextResponse) return auth;

  const ip = getClientIp(request);
  if (!(await checkDurableRateLimit(`admin-mfa-disable-ip:${ip}`, 10, 15 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  const { currentPassword, code } = await request.json().catch(() => ({}));
  if (typeof currentPassword !== "string" || !currentPassword || typeof code !== "string" || !code) {
    return NextResponse.json({ error: "Current password and verification code are required." }, { status: 400 });
  }

  if (!(await checkAdminCredentials(auth.email, currentPassword))) {
    return NextResponse.json({ error: "Invalid current password" }, { status: 401 });
  }

  const disabled = await disableMfa(auth.role, auth.email, code);
  if (!disabled.ok) {
    return NextResponse.json({ error: disabled.error }, { status: 400 });
  }

  return NextResponse.json({ ok: true, mfaEnrolled: false });
}