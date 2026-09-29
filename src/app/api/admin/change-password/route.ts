import { NextRequest, NextResponse } from "next/server";
import { authCheck, requireOwner, ensureDbInit } from "@/lib/admin-auth";
import { checkAdminCredentials, getAdminEmail, updateAdminPassword } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const PASSWORD_MIN_LENGTH = 8;

function isStrongPassword(password: string): boolean {
  if (password.length < PASSWORD_MIN_LENGTH) return false;
  if (!/[a-zA-Z]/.test(password)) return false;
  if (!/[0-9]/.test(password)) return false;
  return true;
}

export async function POST(request: NextRequest) {
  const authError = await requireOwner(request);
  if (authError) return authError;

  try {
    await ensureDbInit();

    const ip = getClientIp(request);
    if (!checkRateLimit(`change-password:${ip}`, 5, 15 * 60 * 1000)) {
      return NextResponse.json(
        { error: "Too many attempts. Try again later." },
        { status: 429 }
      );
    }

    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    if (origin && host && !origin.replace(/^https?:\/\//, "").split(/[/:]/)[0].includes(host.split(":")[0])) {
      return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
    }

    const { currentPassword, newPassword } = await request.json();

    if (!currentPassword || !newPassword) {
      return NextResponse.json({ error: "Current and new password required" }, { status: 400 });
    }

    if (!isStrongPassword(newPassword)) {
      return NextResponse.json(
        { error: `New password must be at least ${PASSWORD_MIN_LENGTH} characters and include letters and numbers.` },
        { status: 400 }
      );
    }

    const email = getAdminEmail();
    if (!(await checkAdminCredentials(email, currentPassword))) {
      return NextResponse.json({ error: "Invalid current password" }, { status: 401 });
    }

    if (currentPassword === newPassword) {
      return NextResponse.json(
        { error: "New password must be different from the current password." },
        { status: 400 }
      );
    }

    await updateAdminPassword(newPassword);

    return NextResponse.json({
      message:
        "Password updated successfully. All previous sessions have been signed out. Please sign in again with the new password.",
    });
  } catch (error) {
    console.error("admin change-password error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}