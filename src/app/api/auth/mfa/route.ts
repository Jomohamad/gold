import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { requireUser } from "@/lib/user-auth";
import { getMfaStatus, startMfaEnrollment, confirmMfaEnrollment, disableMfa } from "@/lib/mfa";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const WINDOW_MS = 15 * 60 * 1000;

async function verifyCurrentPassword(userId: number, password: string): Promise<boolean> {
  const db = getDb();
  const result = await db.execute(
    "SELECT password_hash FROM users WHERE id = ? AND is_active = 1",
    [userId]
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  const stored = String(row?.password_hash ?? "");
  return stored.length > 0 && verifyPassword(password, stored);
}

/** MFA state for the signed-in member (never reveals the secret). */
export async function GET() {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const status = await getMfaStatus("user", auth.user.email);
  return NextResponse.json({ status });
}

/** Starts optional member MFA enrollment. Requires the current password. */
export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const ip = getClientIp(request);
  if (!(await checkDurableRateLimit(`user-mfa-enroll-ip:${ip}`, 10, WINDOW_MS))) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  const { currentPassword } = await request.json().catch(() => ({}));
  if (typeof currentPassword !== "string" || !currentPassword) {
    return NextResponse.json({ error: "Current password is required." }, { status: 400 });
  }

  if (!(await verifyCurrentPassword(auth.user.id, currentPassword))) {
    return NextResponse.json({ error: "Current password is incorrect" }, { status: 401 });
  }

  const started = await startMfaEnrollment("user", auth.user.email);
  if (!started.ok) {
    return NextResponse.json({ error: started.error }, { status: 409 });
  }

  return NextResponse.json({
    secret: started.setup.secret,
    otpauthUri: started.setup.otpauthUri,
    recoveryCodes: started.setup.recoveryCodes,
  });
}

export type MemberMfaAction = "confirm" | "disable";

/**
 * Confirm (activate a pending enrollment) or disable MFA. Disabling requires a
 * valid TOTP/recovery code and re-verifies the password.
 */
export async function PATCH(request: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const ip = getClientIp(request);
  if (!(await checkDurableRateLimit(`user-mfa-patch-ip:${ip}`, 10, WINDOW_MS))) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  const body = await request.json().catch(() => ({}));
  const action = body.action;
  const code = typeof body.code === "string" ? body.code : "";

  if (action === "confirm") {
    if (!code) {
      return NextResponse.json({ error: "Verification code is required." }, { status: 400 });
    }
    const confirmation = await confirmMfaEnrollment("user", auth.user.email, code);
    if (!confirmation.ok) {
      return NextResponse.json({ error: confirmation.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true, mfaEnrolled: true });
  }

  if (action === "disable") {
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
    if (!code || !currentPassword) {
      return NextResponse.json(
        { error: "Current password and verification code are required." },
        { status: 400 }
      );
    }
    if (!(await verifyCurrentPassword(auth.user.id, currentPassword))) {
      return NextResponse.json({ error: "Current password is incorrect" }, { status: 401 });
    }
    const disabled = await disableMfa("user", auth.user.email, code);
    if (!disabled.ok) {
      return NextResponse.json({ error: disabled.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true, mfaEnrolled: false });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}