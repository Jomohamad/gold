import { listFaqItems, seedFaqItemsIfEmpty } from "@/lib/db";
import { DEFAULT_FAQ_SEED, FAQ_CATEGORY_META, faqCategoryLabel } from "@/lib/faq";
import { FaqClient } from "./faq-client";

export const dynamic = "force-dynamic";

export interface FaqViewItem {
  id: number;
  category: string;
  categoryAr: string;
  categoryEn: string;
  questionAr: string;
  questionEn: string;
  answerAr: string;
  answerEn: string;
}

export interface FaqGroup {
  category: string;
  ar: string;
  en: string;
  items: FaqViewItem[];
}

/**
 * Reads the FAQ on the server so the answers are present in the rendered HTML.
 *
 * The rows are the owner's editable content. When the table is still empty (or
 * unreadable) the shipped copy is used instead, so the page is never blank and
 * the ten answers that used to be hardcoded stay reachable.
 */
async function loadFaq(): Promise<FaqGroup[]> {
  let rows: Awaited<ReturnType<typeof listFaqItems>> = [];
  try {
    await seedFaqItemsIfEmpty(DEFAULT_FAQ_SEED);
    rows = await listFaqItems(false);
  } catch (error) {
    console.error("[faq] falling back to shipped questions:", {
      message: (error as Error).message,
      url: "/faq",
      timestamp: new Date().toISOString(),
    });
  }

  const usable =
    rows.length > 0
      ? rows
      : DEFAULT_FAQ_SEED.map((item, index) => ({
          ...item,
          id: index + 1,
          is_active: 1,
          created_at: "",
          updated_at: "",
        }));

  // Group in the declared category order so the page reads in a fixed,
  // predictable sequence regardless of how the rows are stored.
  const order = new Map<string, number>(FAQ_CATEGORY_META.map((c, i) => [c.key, i]));
  const groups = new Map<string, FaqViewItem[]>();

  for (const row of usable) {
    if (!row.question_ar && !row.question_en) continue;
    const meta = FAQ_CATEGORY_META.find((c) => c.key === row.category);
    const list = groups.get(row.category) ?? [];
    list.push({
      id: row.id,
      category: row.category,
      categoryAr: meta?.ar ?? faqCategoryLabel(row.category, "ar"),
      categoryEn: meta?.en ?? faqCategoryLabel(row.category, "en"),
      questionAr: row.question_ar,
      questionEn: row.question_en,
      answerAr: row.answer_ar,
      answerEn: row.answer_en,
    });
    groups.set(row.category, list);
  }

  return [...groups.entries()]
    .sort((a, b) => (order.get(a[0]) ?? 99) - (order.get(b[0]) ?? 99))
    .map(([category, items]) => ({
      category,
      ar: faqCategoryLabel(category, "ar"),
      en: faqCategoryLabel(category, "en"),
      items: items.sort((a, b) => a.id - b.id),
    }));
}

export async function FaqContent() {
  const groups = await loadFaq();
  const total = groups.reduce((sum, g) => sum + g.items.length, 0);
  return <FaqClient groups={groups} total={total} />;
}
