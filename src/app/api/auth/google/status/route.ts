import { NextResponse } from "next/server";
import { googleOAuthConfig } from "@/lib/google-oauth";

export const dynamic = "force-dynamic";

/**
 * Public capability probe. It only reveals whether Google sign-in is usable
 * (credentials present AND a safe callback URL could be resolved); the client
 * ID is public anyway and secrets never leave the server.
 */
export async function GET() {
  const config = googleOAuthConfig();
  return NextResponse.json(
    { enabled: config.configured },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate",
      },
    }
  );
}
