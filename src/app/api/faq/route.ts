import { NextResponse } from "next/server";
import { listFaqItems, seedFaqItemsIfEmpty } from "@/lib/db";
import { DEFAULT_FAQ_SEED } from "@/lib/faq";

export const dynamic = "force-dynamic";

/**
 * Active FAQ entries for the public page.
 *
 * Read-only and unauthenticated: it exposes published questions and answers,
 * which are already visible on the page, and nothing else.
 */
export async function GET() {
  try {
    // First request on an empty database seeds the shipped copy so the public
    // page is never empty on a fresh install.
    await seedFaqItemsIfEmpty(DEFAULT_FAQ_SEED);

    const items = (await listFaqItems(false)).map((row) => ({
      id: row.id,
      question_ar: row.question_ar,
      question_en: row.question_en,
      answer_ar: row.answer_ar,
      answer_en: row.answer_en,
      category: row.category,
      sort_order: row.sort_order,
    }));

    return NextResponse.json(
      { items },
      { headers: { "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate" } }
    );
  } catch (error) {
    // Detailed diagnostics stay on the server; the browser gets a safe message.
    console.error("[API /faq] failed to load FAQ items:", {
      message: (error as Error).message,
      url: "/api/faq",
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json({ error: "Failed to load questions" }, { status: 500 });
  }
}
