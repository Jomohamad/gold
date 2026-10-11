import { NextRequest, NextResponse } from "next/server";
import { authenticate } from "@/lib/admin-auth";
import { getMfaStatus } from "@/lib/mfa";

export const dynamic = "force-dynamic";

/** Current MFA state for the signed-in admin account (never reveals the secret). */
export async function GET(request: NextRequest) {
  const auth = await authenticate(request);
  if (auth instanceof NextResponse) return auth;

  const status = await getMfaStatus(auth.role, auth.email);
  return NextResponse.json({ status });
}