import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { listAutomationAudit } from "@/lib/automation/audit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate" };

/**
 * Automation Audit Log (read-only, append-only upstream).
 *
 * Query params: `limit` (1-200, default 50), `offset`, optional `action`
 * exact filter. Each row carries actor, previous/resulting state JSON and
 * the reversible flag so the UI can offer an inverse action where one
 * exists. Nothing here can delete or edit log rows.
 */
export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "automation");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get("limit") ?? 50) || 50;
    const offset = Number(url.searchParams.get("offset") ?? 0) || 0;
    const action = url.searchParams.get("action") ?? undefined;

    const { rows, total } = await listAutomationAudit({ limit, offset, action });

    return NextResponse.json(
      {
        total,
        items: rows.map((row) => ({
          id: row.id,
          actor: row.actor,
          action: row.action,
          subjectType: row.subject_type,
          subjectId: row.subject_id,
          previousState: safeJson(row.previous_state),
          resultingState: safeJson(row.resulting_state),
          reversible: row.reversible === 1,
          createdAt: row.created_at,
        })),
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("[automation audit] GET failed:", error);
    return NextResponse.json({ error: "Failed to load the audit log" }, { status: 500, headers: NO_STORE });
  }
}

function safeJson(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
