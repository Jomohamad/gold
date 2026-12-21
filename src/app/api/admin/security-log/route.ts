import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { querySecurityEvents, type SecurityLogTab } from "@/lib/audit";

export const dynamic = "force-dynamic";

const TABS = new Set<SecurityLogTab>(["success", "failed", "all"]);

/**
 * Access-log read API.
 *
 * `tab` selects the two sign-in views (successful vs failed attempts) or the
 * complete log; `q`/`from`/`to`/`role` narrow every view; `page`/`limit`
 * paginate. Timestamps are compared as UTC strings in the same format the
 * table stores, so the caller converts its local date range to UTC first.
 * The response never includes `metadata_json`, only the typed device fields.
 */
export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "securityLog:read");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const { searchParams } = new URL(request.url);

    const rawTab = (searchParams.get("tab") ?? "all").toLowerCase();
    const tab: SecurityLogTab = TABS.has(rawTab as SecurityLogTab)
      ? (rawTab as SecurityLogTab)
      : "all";

    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const limit = Math.min(200, Math.max(1, Number(searchParams.get("limit")) || 50));

    const result = await querySecurityEvents({
      tab,
      q: searchParams.get("q") ?? "",
      from: searchParams.get("from") ?? "",
      to: searchParams.get("to") ?? "",
      role: searchParams.get("role") ?? "",
      page,
      limit,
    });

    // `count` is kept as an alias of `total` for older callers of this API.
    return NextResponse.json(
      { ...result, count: result.total },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("admin security-log GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
