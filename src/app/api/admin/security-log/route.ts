import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/admin-auth";
import { listSecurityEvents } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * Admin access log.
 *
 * Reads the existing `security_audit_log` table. Any authenticated admin may
 * view it; entries contain no passwords or tokens.
 */
export async function GET(request: NextRequest) {
  const denied = await requirePermission(request, "securityLog:read");
  if (denied) return denied;

  try {
    const { searchParams } = request.nextUrl;
    const limit = Number.parseInt(searchParams.get("limit") ?? "100", 10);
    const eventType = searchParams.get("event") || undefined;

    const entries = await listSecurityEvents(
      Number.isFinite(limit) ? limit : 100,
      eventType
    );

    return NextResponse.json(
      { entries, count: entries.length },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("security-log route error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
