import { NextRequest, NextResponse } from "next/server";
import { authenticate, ensureDbInit } from "@/lib/admin-auth";
import {
  checkAdminCredentials,
  createAdminPasswordRequest,
  getAdminEmail,
  listAdminPasswordRequests,
  updateAdminPassword,
} from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const PASSWORD_MIN_LENGTH = 8;

function isStrongPassword(password: string): boolean {
  if (password.length < PASSWORD_MIN_LENGTH) return false;
  if (!/[a-zA-Z]/.test(password)) return false;
  if (!/[0-9]/.test(password)) return false;
  return true;
}

export async function POST(request: NextRequest) {
  // The owner changes their own password immediately. The second admin must go
  // through the owner's review queue instead, so the endpoint below turns their
  // submission into a request rather than applying it.
  const auth = await authenticate(request);
  if (auth instanceof NextResponse) return auth;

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

    const isOwner = auth.role === "owner";
    const email = isOwner ? getAdminEmail() : auth.payload.email;

    if (!(await checkAdminCredentials(email, currentPassword))) {
      return NextResponse.json({ error: "Invalid current password" }, { status: 401 });
    }

    if (currentPassword === newPassword) {
      return NextResponse.json(
        { error: "New password must be different from the current password." },
        { status: 400 }
      );
    }

    if (!isOwner) {
      // One pending request per admin, so the owner always has a single item to
      // decide on instead of a queue of duplicates.
      const alreadyPending = (await listAdminPasswordRequests(true)).some(
        (r) => r.admin_email === email
      );
      if (alreadyPending) {
        return NextResponse.json(
          { error: "A password change request is already awaiting the owner's approval." },
          { status: 409 }
        );
      }

      const pending = await createAdminPasswordRequest(email, newPassword);
      return NextResponse.json(
        {
          message:
            "Your password change was submitted for the owner's approval. It takes effect once approved.",
          requestId: pending.id,
          status: pending.status,
        },
        { status: 202 }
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