import { NextRequest, NextResponse } from "next/server";
import { ensureDbInit } from "@/lib/admin-auth";
import { checkAdminCredentials, generateToken, getAdminEmail } from "@/lib/auth";

export async function POST(request: NextRequest) {
  try {
    await ensureDbInit();

    const { email, password } = await request.json();

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password required" }, { status: 400 });
    }

    if (!checkAdminCredentials(email, password)) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const token = generateToken(email);

    return NextResponse.json({ token, email: getAdminEmail() });
  } catch (error) {
    console.error("login route error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
