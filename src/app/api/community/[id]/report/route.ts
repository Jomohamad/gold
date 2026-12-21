import { NextRequest, NextResponse } from "next/server";
import { getDb, ensureInitialized } from "@/lib/db";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { REPORT_REASON_MAX, sanitizeName, AUTHOR_NAME_MAX } from "@/lib/community";
import { requirePageDataEnabled } from "@/lib/page-guard";
import { safeEnqueueAutomationJob } from "@/lib/automation/queue";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Props) {
  const denied = await requirePageDataEnabled(request, "community");
  if (denied) return denied;

  const { id } = await params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return NextResponse.json({ error: "Invalid post id" }, { status: 400 });
  }

  const ip = getClientIp(request);
  if (!checkRateLimit(`community-report:${ip}`, 10, 15 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many reports. Try again later." }, { status: 429 });
  }

  try {
    await ensureInitialized();
    const db = getDb();

    const { reason, author_name, turnstileToken } = await request.json();
    const cleanReason = String(reason ?? "").trim().slice(0, REPORT_REASON_MAX);
    const cleanAuthor = sanitizeName(String(author_name ?? ""));

    if (!cleanReason) {
      return NextResponse.json({ error: "Report reason is required" }, { status: 400 });
    }

    const verify = await verifyTurnstileToken(
      typeof turnstileToken === "string" ? turnstileToken : undefined,
      ip || undefined
    );
    if (!verify.ok) {
      return NextResponse.json({ error: verify.error || "Human verification failed." }, { status: 403 });
    }

    const postResult = await db.execute(
      "SELECT id FROM community_posts WHERE id = ? AND status = 'approved' AND is_hidden = 0",
      [numId]
    );
    if (!postResult.rows[0]) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const reportInsert = await db.execute(
      "INSERT INTO community_reports (post_id, reason, author_name, created_at) VALUES (?, ?, ?, datetime('now'))",
      [numId, cleanReason, cleanAuthor.slice(0, AUTHOR_NAME_MAX)]
    );
    await db.execute(
      "UPDATE community_posts SET report_count = report_count + 1, updated_at = datetime('now') WHERE id = ?",
      [numId]
    );

    // Queue the report for classification; a queue failure never fails it.
    await safeEnqueueAutomationJob("report", Number(reportInsert.lastInsertRowid), 8);

    return NextResponse.json({ message: "Report submitted. Thank you for helping keep the community safe." }, { status: 201 });
  } catch (error) {
    console.error("community report POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}