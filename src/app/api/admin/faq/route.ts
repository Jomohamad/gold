import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import {
  createFaqItem,
  deleteFaqItem,
  listFaqItems,
  normalizeFaqAlternates,
  normalizeFaqAudience,
  normalizeFaqCategory,
  normalizeFaqText,
  reorderFaqItems,
  seedFaqItemsIfEmpty,
  updateFaqItem,
  type FaqInput,
} from "@/lib/db";
import { DEFAULT_FAQ_SEED, FAQ_CATEGORIES } from "@/lib/faq";

export const dynamic = "force-dynamic";

const MAX_QUESTION = 300;

/** Normalises and validates one entry, returning safe client errors. */
function parseFaqInput(body: unknown, { requireQuestion }: { requireQuestion: boolean }):
  | { ok: true; value: FaqInput }
  | { ok: false; error: string } {
  const record = (body ?? {}) as Record<string, unknown>;

  const question_ar = normalizeFaqText(record.question_ar, MAX_QUESTION);
  const question_en = normalizeFaqText(record.question_en, MAX_QUESTION);
  const answer_ar = normalizeFaqText(record.answer_ar);
  const answer_en = normalizeFaqText(record.answer_en);

  if (requireQuestion && !question_ar && !question_en) {
    return { ok: false, error: "A question is required (Arabic or English)" };
  }
  if (!answer_ar && !answer_en) {
    return { ok: false, error: "An answer is required (Arabic or English)" };
  }

  const sortOrderRaw = Number(record.sort_order);
  const sortOrder = Number.isFinite(sortOrderRaw) ? Math.trunc(sortOrderRaw) : 0;

  // Alternate phrasings are validated by normalizeFaqAlternates (bounded JSON
  // array of short strings); malformed input degrades to "[]", never throws.
  const alternates =
    typeof record.alternates_json === "string"
      ? normalizeFaqAlternates(record.alternates_json)
      : Array.isArray(record.alternates)
        ? normalizeFaqAlternates(JSON.stringify(record.alternates))
        : undefined;

  return {
    ok: true,
    value: {
      question_ar,
      question_en,
      answer_ar,
      answer_en,
      category: normalizeFaqCategory(record.category),
      // Clamped so a crafted request cannot write an absurd ordering value.
      sort_order: Math.max(-100000, Math.min(100000, sortOrder)),
      is_active: record.is_active === false || record.is_active === 0 || record.is_active === "0" ? 0 : 1,
      audience: normalizeFaqAudience(record.audience),
      ...(alternates !== undefined ? { alternates_json: alternates } : {}),
    },
  };
}

/** All entries, including disabled ones, plus the category list for the form. */
export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "faq:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    // Seeds the previously hardcoded copy on first open so nothing disappears
    // and the owner starts from real, editable content.
    const seeded = await seedFaqItemsIfEmpty(DEFAULT_FAQ_SEED);

    const items = await listFaqItems(true);
    return NextResponse.json({
      items,
      categories: FAQ_CATEGORIES,
      seeded,
    });
  } catch (error) {
    console.error("[admin faq] GET failed:", {
      message: (error as Error).message,
      url: "/api/admin/faq",
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json({ error: "Failed to load questions" }, { status: 500 });
  }
}

/** Adds a new entry. */
export async function POST(request: NextRequest) {
  const authError = await requirePermission(request, "faq:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const body = await request.json().catch(() => null);
    if (body === null) {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = parseFaqInput(body, { requireQuestion: true });
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const id = await createFaqItem(parsed.value);
    return NextResponse.json({ id, message: "Question added" }, { status: 201 });
  } catch (error) {
    console.error("[admin faq] POST failed:", {
      message: (error as Error).message,
      url: "/api/admin/faq",
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json({ error: "Failed to add the question" }, { status: 500 });
  }
}

/** Updates one entry, or the display order when `order` is supplied. */
export async function PUT(request: NextRequest) {
  const authError = await requirePermission(request, "faq:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    // Reorder: { order: [3, 1, 2] }
    if (Array.isArray(body.order)) {
      const ids = body.order
        .map((v) => Number(v))
        .filter((v) => Number.isInteger(v) && v > 0);
      if (ids.length === 0) {
        return NextResponse.json({ error: "order must be a list of ids" }, { status: 400 });
      }
      await reorderFaqItems(ids);
      return NextResponse.json({ message: "Order updated" });
    }

    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "A valid id is required" }, { status: 400 });
    }

    const parsed = parseFaqInput(body, { requireQuestion: false });
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    await updateFaqItem(id, parsed.value);
    return NextResponse.json({ id, message: "Question updated" });
  } catch (error) {
    console.error("[admin faq] PUT failed:", {
      message: (error as Error).message,
      url: "/api/admin/faq",
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json({ error: "Failed to update the question" }, { status: 500 });
  }
}

/** Deletes one entry. */
export async function DELETE(request: NextRequest) {
  const authError = await requirePermission(request, "faq:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const id = Number(new URL(request.url).searchParams.get("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "A valid id is required" }, { status: 400 });
    }

    await deleteFaqItem(id);
    return NextResponse.json({ message: "Question deleted" });
  } catch (error) {
    console.error("[admin faq] DELETE failed:", {
      message: (error as Error).message,
      url: "/api/admin/faq",
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json({ error: "Failed to delete the question" }, { status: 500 });
  }
}
