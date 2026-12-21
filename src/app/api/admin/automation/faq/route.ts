import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";
import { getAutomationSettings } from "@/lib/automation/settings";
import {
  matchApprovedFaq,
  buildLivePriceAnswer,
  isPriceQuestion,
} from "@/lib/automation/faq";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate" };

/**
 * Automation Center FAQ operations.
 *
 * GET  ?view=unanswered — questions the matcher could not answer (real rows).
 * GET  ?view=history    — usage log: which approved answer was used where.
 * GET  ?view=stats      — per-item usage counters (from faq_items).
 * POST { action:"test", question } — dry-run matching against the approved
 *       KB only: returns the match (or the price answer), never invents text,
 *       never records anything (source "test" does not bump counters).
 *
 * Read requires `faq:write` (same grant as the existing FAQ screen); the
 * test action is non-consequential so it shares that permission.
 */

interface UnansweredRow {
  id: number;
  subject_type: string;
  subject_id: number;
  question: string;
  lang: string;
  occurrences: number;
  created_at: string;
  updated_at: string;
}

interface UsageRow {
  id: number;
  faq_id: number;
  subject_type: string;
  subject_id: number;
  matched_question: string;
  match_score: number;
  source: string;
  created_at: string;
  question_ar: string;
  question_en: string;
}

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "faq:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();
    const view = new URL(request.url).searchParams.get("view") ?? "stats";

    if (view === "unanswered") {
      const result = await db.execute(
        `SELECT * FROM automation_unanswered ORDER BY updated_at DESC LIMIT 200`
      );
      return NextResponse.json(
        { items: result.rows as unknown as UnansweredRow[] },
        { headers: NO_STORE }
      );
    }

    if (view === "history") {
      const result = await db.execute(
        `SELECT u.*, f.question_ar, f.question_en
           FROM automation_faq_usage u
           LEFT JOIN faq_items f ON f.id = u.faq_id
          ORDER BY u.id DESC LIMIT 200`
      );
      return NextResponse.json(
        { items: result.rows as unknown as UsageRow[] },
        { headers: NO_STORE }
      );
    }

    // stats: per-item counters for the FAQ Management list.
    const result = await db.execute(
      `SELECT id, used_count, last_used_at FROM faq_items ORDER BY used_count DESC, id ASC`
    );
    const stats = (result.rows as unknown as { id: number; used_count: number; last_used_at: string | null }[])
      .map((row) => ({ id: row.id, usedCount: Number(row.used_count), lastUsedAt: row.last_used_at }));
    return NextResponse.json({ items: stats }, { headers: NO_STORE });
  } catch (error) {
    console.error("[automation faq] GET failed:", error);
    return NextResponse.json({ error: "Failed to load FAQ data" }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(request: NextRequest) {
  const authError = await requirePermission(request, "faq:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

    const action = String(body.action ?? "");
    if (action !== "test") {
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }

    const question = String(body.question ?? "").trim().slice(0, 1000);
    if (!question) return NextResponse.json({ error: "A question is required" }, { status: 400 });

    const settings = await getAutomationSettings();

    // Price questions are answered from internal data with a real timestamp.
    if (isPriceQuestion(question)) {
      const lang: "ar" | "en" = /[\u0600-\u06FF]/.test(question) ? "ar" : "en";
      const price = await buildLivePriceAnswer(lang);
      if (price) {
        return NextResponse.json(
          {
            kind: "price",
            matched: true,
            answer: price.text,
            stale: price.stale,
            updatedAt: price.updatedAt,
          },
          { headers: NO_STORE }
        );
      }
    }

    const match = await matchApprovedFaq(question, settings.faqMinScore);
    if (!match) {
      return NextResponse.json(
        {
          kind: "faq",
          matched: false,
          minScore: settings.faqMinScore,
          reason: "No approved FAQ matched above the threshold.",
        },
        { headers: NO_STORE }
      );
    }

    const lang: "ar" | "en" = /[\u0600-\u06FF]/.test(question) ? "ar" : "en";
    const answer = (lang === "ar" ? match.faq.answer_ar : match.faq.answer_en).trim();

    return NextResponse.json(
      {
        kind: "faq",
        matched: true,
        faqId: match.faq.id,
        score: match.score,
        matchedQuestion: match.matchedQuestion,
        answer,
        // Dry-run: no usage row, no counter bump.
        recorded: false,
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("[automation faq] POST (test) failed:", error);
    return NextResponse.json({ error: "Test failed" }, { status: 500, headers: NO_STORE });
  }
}
