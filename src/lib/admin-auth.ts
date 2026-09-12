import { NextRequest, NextResponse } from "next/server";
import { cookies, headers } from "next/headers";
import { verifyToken, checkAdminCredentials, generateToken } from "@/lib/auth";
import { getSecurityNonce, ensureInitialized } from "@/lib/db";

export { checkAdminCredentials, generateToken };

let dbInitialized = false;

export async function ensureDbInit(): Promise<void> {
  if (!dbInitialized) {
    await ensureInitialized();
    dbInitialized = true;
  }
}

export async function authCheck(
  request: NextRequest
): Promise<NextResponse | null> {
  const authHeader = (await headers()).get("authorization");

  let token: string | null = null;

  if (authHeader?.startsWith("Bearer ")) {
    token = authHeader.substring(7);
  }

  if (!token) {
    const cookieStore = await cookies();
    token = cookieStore.get("admin_token")?.value || null;
  }

  if (!token) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    );
  }

  const payload = verifyToken(token);
  if (!payload) {
    return NextResponse.json(
      { error: "Invalid or expired token" },
      { status: 401 }
    );
  }

  try {
    const nonce = await getSecurityNonce();
    const payloadNonce = (payload as { nonce?: string }).nonce ?? "";
    if (nonce && payloadNonce !== nonce) {
      return NextResponse.json(
        { error: "Session revoked. Please sign in again." },
        { status: 401 }
      );
    }
  } catch {
    return NextResponse.json(
      { error: "Authentication error" },
      { status: 500 }
    );
  }

  return null;
}
