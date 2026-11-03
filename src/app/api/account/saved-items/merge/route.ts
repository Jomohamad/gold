import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/user-auth";
import { mergeSavedItems } from "@/lib/user-saved-items";
import { SAVED_ITEM_TYPES } from "@/lib/user-saved-items";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const MergeSchema = z.object({
  items: z
    .array(
      z.object({
        item_type: z.enum(SAVED_ITEM_TYPES),
        item_key: z.string().trim().min(1).max(120),
        label_ar: z.string().trim().max(160).optional().default(""),
        label_en: z.string().trim().max(160).optional().default(""),
        href: z.string().trim().min(1).max(500),
        pinned: z.boolean().optional().default(false),
        // Older cached clients omit this field; a missing value means the item
        // was saved as a favourite, never that it should lose favourite status.
        favorite: z.boolean().optional(),
        sort_order: z.number().int().min(0).max(100_000).optional().default(0),
      })
    )
    .max(200),
});

/**
 * Merges the visitor's local (guest) favourites into their account.
 *
 * Idempotent: repeating the call cannot duplicate an item. Only used after a
 * successful sign-in/registration, from the browser that owns the local list.
 */
export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  const ip = getClientIp(request);
  if (
    !(await checkDurableRateLimit(`saved-items-merge:${auth.user.id}`, 10, 60_000)) ||
    !(await checkDurableRateLimit(`saved-items-merge-ip:${ip}`, 20, 60_000))
  ) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const parsed = MergeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid saved items", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const result = await mergeSavedItems(auth.user.id, parsed.data.items);
  return NextResponse.json(result);
}
