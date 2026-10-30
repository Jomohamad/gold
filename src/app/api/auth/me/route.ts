import { NextResponse } from "next/server";
import { renewUserSession } from "@/lib/user-auth";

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
    // Sliding renewal: a valid session keeps its full lifetime while the member
    // is active. Revoked/suspended accounts are rejected before any new token.
    const user = await renewUserSession();
    return NextResponse.json({ user });
  } catch (error) {
    console.error("user session error:", error);
    return NextResponse.json({ user: null });
  }
}