import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { drainAutomationQueue } from "@/lib/automation/processor";
import { recordAutomationAudit } from "@/lib/automation/audit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate" };

interface ClassificationRow {
  id: number;
  subject_type: string;
  subject_id: number;
  category: string;
  confidence: number | null;
  reason: string;
  signals_json: string;
  classifier_type: string;
  classifier_version: string;
  proposed_action: string;
  final_action: string;
  status: string;
  mode: string;
  summary: string;
  urgency: string;
  draft_response: string;
  created_at: string;
  processed_at: string | null;
}

interface ReviewRow {
  id: number;
  classification_id: number;
  subject_type: string;
  subject_id: number;
  status: string;
  resolved_action: string;
  resolved_by: string;
  resolution_note: string;
  created_at: string;
  resolved_at: string | null;
  // Joined classification fields
  category?: string;
  confidence?: number | null;
  reason?: string;
  signals_json?: string;
  classifier_type?: string;
  proposed_action?: string;
  summary?: string;
  urgency?: string;
  subject_preview?: string;
}

/** Pulls a short preview of the original subject text for the queue card. */
async function subjectPreview(
  db: ReturnType<typeof getDb>,
  type: string,
  id: number
): Promise<string> {
  const table =
    type === "post"
      ? "community_posts"
      : type === "comment"
        ? "post_comments"
        : type === "contact"
          ? "contact_messages"
          : type === "suggestion"
            ? "suggestions"
            : type === "report"
              ? "community_reports"
              : null;
  if (!table) return "";
  const column = type === "contact" ? "message" : type === "post" ? "content" : type === "comment" ? "content" : type === "suggestion" ? "content" : "reason";
  try {
    const result = await db.execute(
      `SELECT ${column} AS text FROM ${table} WHERE id = ?`,
      [id]
    );
    const row = result.rows[0] as unknown as { text?: string } | undefined;
    return String(row?.text ?? "").slice(0, 400);
  } catch {
    return "";
  }
}

/**
 * GET  — the review queue (level-C items) with previews, or `?tab=recent`
 *        for the newest classifications of every level.
 * POST — process now (bounded batch). Requires `automation:review`.
 * PATCH— resolve one review item with an explicit action (confirm-on-client).
 */
export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "automation");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const url = new URL(request.url);
    const tab = url.searchParams.get("tab") ?? "review";
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit") ?? 50) || 50));

    if (tab === "recent") {
      const result = await db.execute(
        `SELECT * FROM automation_classifications ORDER BY id DESC LIMIT ?`,
        [limit]
      );
      const rows = await Promise.all(
        (result.rows as unknown as ClassificationRow[]).map(async (row) => ({
          ...row,
          signals: safeParseArray(row.signals_json),
          subjectPreview: await subjectPreview(db, row.subject_type, row.subject_id),
        }))
      );
      return NextResponse.json({ tab, items: rows }, { headers: NO_STORE });
    }

    const result = await db.execute(
      `SELECT r.*, c.category, c.confidence, c.reason, c.signals_json,
              c.classifier_type, c.proposed_action, c.summary, c.urgency
         FROM automation_review_queue r
         JOIN automation_classifications c ON c.id = r.classification_id
        WHERE r.status = ?
        ORDER BY r.id DESC
        LIMIT ?`,
      [tab === "resolved" ? "resolved" : "open", limit]
    );

    const rows = await Promise.all(
      (result.rows as unknown as ReviewRow[]).map(async (row) => ({
        ...row,
        signals: safeParseArray(row.signals_json ?? "[]"),
        subjectPreview: await subjectPreview(db, row.subject_type, row.subject_id),
      }))
    );
    return NextResponse.json({ tab, items: rows }, { headers: NO_STORE });
  } catch (error) {
    console.error("[automation queue] GET failed:", error);
    return NextResponse.json({ error: "Failed to load the queue" }, { status: 500, headers: NO_STORE });
  }
}

function safeParseArray(raw: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Process now: one bounded batch, returns the real run result. */
export async function POST(request: NextRequest) {
  const authError = await requirePermission(request, "automation:review");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const batchSizeRaw = Number(body.batchSize);
    const batchSize = Number.isFinite(batchSizeRaw) ? Math.min(100, Math.max(1, batchSizeRaw)) : undefined;

    const result = await drainAutomationQueue({
      triggeredBy: "admin_button",
      batchSize,
      budgetMs: 15_000,
    });

    await recordAutomationAudit({
      actor: "admin",
      action: "process_now",
      previousState: {},
      resultingState: { ...result },
      reversible: false,
    });

    return NextResponse.json({ ok: true, ...result }, { headers: NO_STORE });
  } catch (error) {
    console.error("[automation queue] POST (process) failed:", error);
    return NextResponse.json({ error: "Processing failed" }, { status: 500, headers: NO_STORE });
  }
}

/**
 * Resolves one review item. Actions:
 *  - "hide"       → temporary hide of the subject (never delete/ban)
 *  - "restore"    → remove a hide (the reverse of the above)
 *  - "approve"    → keep visible, close the review
 *  - "dismiss"    → close without touching content
 * The client must send `confirm: true` for hide/restore — the UI uses it to
 * drive its confirmation dialog, and the server refuses without it.
 */
export async function PATCH(request: NextRequest) {
  const authError = await requirePermission(request, "automation:review");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

    const reviewId = Number(body.reviewId);
    const action = String(body.action ?? "");
    const confirm = body.confirm === true;
    const note = String(body.note ?? "").slice(0, 500);
    const ALLOWED = new Set(["hide", "restore", "approve", "dismiss"]);
    if (!Number.isInteger(reviewId) || reviewId <= 0 || !ALLOWED.has(action)) {
      return NextResponse.json({ error: "Invalid reviewId or action" }, { status: 400 });
    }
    if ((action === "hide" || action === "restore") && !confirm) {
      return NextResponse.json(
        { error: "Confirmation is required for hide/restore actions" },
        { status: 400 }
      );
    }

    const reviewResult = await db.execute(
      "SELECT * FROM automation_review_queue WHERE id = ? AND status = 'open'",
      [reviewId]
    );
    const review = reviewResult.rows[0] as unknown as ReviewRow | undefined;
    if (!review) {
      return NextResponse.json({ error: "Review item not found or already resolved" }, { status: 404 });
    }

    const { subject_type: type, subject_id: subjectId, classification_id: classificationId } = review;
    const previousState: Record<string, unknown> = { reviewStatus: "open" };
    const resultingState: Record<string, unknown> = { reviewAction: action };

    if (action === "hide" || action === "restore") {
      const target = hideTarget(type);
      if (!target) {
        return NextResponse.json({ error: "That subject type cannot be hidden" }, { status: 400 });
      }
      const before = await db.execute(
        `SELECT ${target.flagColumn} AS value FROM ${target.table} WHERE id = ?`,
        [subjectId]
      );
      const row = before.rows[0] as unknown as { value: unknown } | undefined;
      if (!row) return NextResponse.json({ error: "Subject no longer exists" }, { status: 404 });
      previousState[target.flagColumn] = target.read(row.value);

      if (action === "hide") {
        await db.execute(
          `UPDATE ${target.table} SET ${target.flagColumn} = ?, updated_at = datetime('now') WHERE id = ?`,
          [target.hideValue, subjectId]
        );
        resultingState[target.flagColumn] = target.hideValue;
      } else {
        await db.execute(
          `UPDATE ${target.table} SET ${target.flagColumn} = ?, updated_at = datetime('now') WHERE id = ?`,
          [target.restoreValue, subjectId]
        );
        resultingState[target.flagColumn] = target.restoreValue;
      }
      await db.execute(
        `UPDATE automation_classifications SET final_action = ?, status = 'applied' WHERE id = ?`,
        [action === "hide" ? "hide" : "allow", classificationId]
      );
    } else {
      await db.execute(
        `UPDATE automation_classifications SET final_action = ?, status = 'recorded' WHERE id = ?`,
        [action === "approve" ? "allow" : "dismissed", classificationId]
      );
      resultingState.classificationFinalAction = action === "approve" ? "allow" : "dismissed";
    }

    await db.execute(
      `UPDATE automation_review_queue
          SET status = 'resolved', resolved_action = ?, resolution_note = ?,
              resolved_by = 'admin', resolved_at = datetime('now')
        WHERE id = ?`,
      [action, note, reviewId]
    );

    await recordAutomationAudit({
      actor: "admin",
      action: `review_${action}`,
      subjectType: type,
      subjectId,
      previousState,
      resultingState: { ...resultingState, note, reviewId },
      reversible: action === "hide" || action === "restore",
    });

    return NextResponse.json({ ok: true, reviewId, action }, { headers: NO_STORE });
  } catch (error) {
    console.error("[automation queue] PATCH failed:", error);
    return NextResponse.json({ error: "Resolution failed" }, { status: 500, headers: NO_STORE });
  }
}

function hideTarget(type: string): {
  table: string;
  flagColumn: string;
  hideValue: number | string;
  restoreValue: number | string;
  read: (value: unknown) => unknown;
} | null {
  if (type === "post") {
    return {
      table: "community_posts",
      flagColumn: "is_hidden",
      hideValue: 1,
      restoreValue: 0,
      read: (v) => Number(v ?? 0),
    };
  }
  if (type === "comment") {
    return {
      table: "post_comments",
      flagColumn: "status",
      hideValue: "hidden",
      restoreValue: "approved",
      read: (v) => String(v ?? "approved"),
    };
  }
  return null;
}
