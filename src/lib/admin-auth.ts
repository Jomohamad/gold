import { NextRequest, NextResponse } from "next/server";
import { cookies, headers } from "next/headers";
import { verifyToken, checkAdminCredentials, generateToken } from "@/lib/auth";
import { getDb, initDb, seedDefaultData } from "@/lib/db";

export { checkAdminCredentials, generateToken };

let dbInitialized = false;

export async function ensureDbInit(): Promise<void> {
  if (!dbInitialized) {
    await initDb();
    await seedDefaultData();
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

  return null;
}
