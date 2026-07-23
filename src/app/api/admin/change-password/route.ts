import { NextRequest, NextResponse } from "next/server";
import { authCheck, ensureDbInit } from "@/lib/admin-auth";

export async function POST(request: NextRequest) {
  const authError = await authCheck(request);
  if (authError) return authError;

  try {
    await ensureDbInit();

    const { currentPassword, newPassword } = await request.json();

    if (!currentPassword || !newPassword) {
      return NextResponse.json({ error: "Current and new password required" }, { status: 400 });
    }

    const adminPass = process.env.ADMIN_PASSWORD || "";

    if (currentPassword !== adminPass) {
      return NextResponse.json({ error: "Invalid current password" }, { status: 401 });
    }

    return NextResponse.json({
      message: "Password change requires environment variable update. Please update ADMIN_PASSWORD in your Vercel environment variables.",
    });
  } catch (error) {
    console.error("admin change-password error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
