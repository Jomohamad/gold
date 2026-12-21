import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { getAutomationSettings } from "@/lib/automation/settings";
import { getQueueStats } from "@/lib/automation/queue";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate" };

async function count(db: ReturnType<typeof getDb>, sql: string, args: unknown[] = []): Promise<number> {
  const result = await db.execute(sql, args as never);
  return Number((result.rows[0] as unknown as { count: number } | undefined)?.count ?? 0);
}

/**
 * Overview statistics. Every number is a live COUNT over real tables —
 * nothing is estimated, averaged or invented. Failures return 500 rather
 * than fabricating zeros that would look like real metrics.
 */
export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "automation");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const settings = await getAutomationSettings();

    const [
      queue,
      byCategory,
      byAction,
      openReviews,
      failedRows,
      lastRun,
      totalClassified,
      faqUsed,
      unanswered,
      contactSummaries,
    ] = await Promise.all([
      getQueueStats(),
      db.execute(
        `SELECT category, COUNT(*) AS count FROM automation_classifications
          GROUP BY category ORDER BY count DESC`
      ),
      db.execute(
        `SELECT final_action, COUNT(*) AS count FROM automation_classifications
          GROUP BY final_action`
      ),
      count(db, "SELECT COUNT(*) AS count FROM automation_review_queue WHERE status = 'open'"),
      count(db, "SELECT COUNT(*) AS count FROM automation_queue WHERE status = 'failed'"),
      db.execute(
        `SELECT id, status, processed, succeeded, failed, mode, triggered_by, started_at, finished_at, duration_ms, error
           FROM automation_runs ORDER BY id DESC LIMIT 1`
      ),
      count(db, "SELECT COUNT(*) AS count FROM automation_classifications"),
      count(db, "SELECT COALESCE(SUM(used_count), 0) AS count FROM faq_items"),
      count(db, "SELECT COUNT(*) AS count FROM automation_unanswered"),
      count(
        db,
        "SELECT COUNT(*) AS count FROM automation_classifications WHERE subject_type = 'contact' AND summary <> ''"
      ),
    ]);

    const categories: Record<string, number> = {};
    for (const raw of byCategory.rows) {
      const row = raw as unknown as { category: string; count: number };
      categories[row.category] = Number(row.count);
    }

    const actions: Record<string, number> = {};
    for (const raw of byAction.rows) {
      const row = raw as unknown as { final_action: string; count: number };
      actions[row.final_action] = Number(row.count);
    }

    const runRow = lastRun.rows[0] as unknown as Record<string, unknown> | undefined;

    return NextResponse.json(
      {
        mode: settings.mode,
        switches: {
          moderation: settings.moderationEnabled,
          faq: settings.faqEnabled,
          contact: settings.contactEnabled,
        },
        thresholds: {
          hideScore: settings.hideScore,
          reviewScore: settings.reviewScore,
          faqMinScore: settings.faqMinScore,
        },
        queue,
        totalClassified,
        openReviews,
        failedRows,
        categories,
        actions,
        faqUsed,
        unanswered,
        contactSummaries,
        lastRun: runRow
          ? {
              id: Number(runRow.id),
              status: String(runRow.status),
              processed: Number(runRow.processed),
              succeeded: Number(runRow.succeeded),
              failed: Number(runRow.failed),
              mode: String(runRow.mode),
              triggeredBy: String(runRow.triggered_by),
              startedAt: String(runRow.started_at),
              finishedAt: runRow.finished_at ? String(runRow.finished_at) : null,
              durationMs: runRow.duration_ms === null || runRow.duration_ms === undefined ? null : Number(runRow.duration_ms),
              error: String(runRow.error ?? ""),
            }
          : null,
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("[automation overview] failed:", error);
    return NextResponse.json({ error: "Failed to load overview" }, { status: 500, headers: NO_STORE });
  }
}
