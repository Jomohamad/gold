import { NextRequest, NextResponse } from "next/server";
import { ensureDbInit, requireOwner } from "@/lib/admin-auth";
import {
  getAdminEmail,
  getSecondAdminAccount,
  setSecondAdminAccount,
} from "@/lib/auth";
import { recordSecurityEvent } from "@/lib/audit";

export const dynamic = "force-dynamic";

/** Current second-admin state for the owner UI. Never returns the hash. */
export async function GET(request: NextRequest) {
  const authError = await requireOwner(request);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const { email, configured } = await getSecondAdminAccount();

    return NextResponse.json({
      ownerEmail: getAdminEmail(),
      secondAdmin: { email, configured },
      source: configured ? "database" : email ? "environment" : "none",
    });
  } catch (error) {
    console.error("admin accounts GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * Creates or replaces the second admin account. Owner only.
 * The password is hashed before storage and never returned.
 */
export async function PUT(request: NextRequest) {
  const authError = await requireOwner(request);
  if (authError) return authError;

  try {
    await ensureDbInit();

    const body = await request.json().catch(() => ({}));
    const email = typeof body?.email === "string" ? body.email : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
    }

    const result = await setSecondAdminAccount(email, password);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    await recordSecurityEvent({
      eventType: "admin_second_account_saved",
      actor: getAdminEmail(),
      role: "owner",
      target: email.trim().toLowerCase(),
      success: true,
    });

    return NextResponse.json({
      message: "Second admin saved",
      secondAdmin: { email: email.trim().toLowerCase(), configured: true },
      source: "database",
    });
  } catch (error) {
    console.error("admin accounts PUT error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}