import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/user-auth";

export const dynamic = "force-dynamic";

/**
 * Current member, or `null`.
 *
 * Always 200 so the header can render its signed-in/signed-out state on an
 * anonymous page without treating "not signed in" as an error. The password
 * hash is never part of the response.
 */
export async function GET() {
  try {
    const user = await getCurrentUser();
    return NextResponse.json({ user });
  } catch (error) {
    console.error("user session error:", error);
    return NextResponse.json({ user: null });
  }
}