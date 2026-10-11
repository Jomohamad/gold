import { NextRequest, NextResponse } from "next/server";
import { authenticate } from "@/lib/admin-auth";
import { confirmMfaEnrollment } from "@/lib/mfa";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Activates a pending enrollment once the authenticator produced a valid code. */
export async function POST(request: NextRequest) {
  const auth = await authenticate(request);
  if (auth instanceof NextResponse) return auth;

  const ip = getClientIp(request);
  if (!(await checkDurableRateLimit(`admin-mfa-confirm-ip:${ip}`, 10, 15 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  const { code } = await request.json().catch(() => ({}));
  if (typeof code !== "string" || !code) {
    return NextResponse.json({ error: "Verification code is required." }, { status: 400 });
  }

  const confirmation = await confirmMfaEnrollment(auth.role, auth.email, code);
  if (!confirmation.ok) {
    return NextResponse.json({ error: confirmation.error }, { status: 400 });
  }

  return NextResponse.json({ ok: true, mfaEnrolled: true });
}