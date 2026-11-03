import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/user-auth";
import {
  SAVED_ITEM_TYPES,
  listSavedItems,
  saveItem,
  removeSavedItem,
  setSavedItemState,
  isSavedItemType,
} from "@/lib/user-saved-items";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const ItemTypeSchema = z.enum(SAVED_ITEM_TYPES);

const SaveSchema = z.object({
  item_type: ItemTypeSchema,
  item_key: z.string().trim().min(1).max(120),
  label_ar: z.string().trim().max(160).optional().default(""),
  label_en: z.string().trim().max(160).optional().default(""),
  href: z.string().trim().min(1).max(500),
  pinned: z.boolean().optional().default(false),
  // Saving is a favourite action; callers that only want to pin use PATCH.
  favorite: z.boolean().optional().default(true),
  sort_order: z.number().int().min(0).max(100_000).optional().default(0),
});

const PatchSchema = z.object({
  item_type: ItemTypeSchema,
  item_key: z.string().trim().min(1).max(120),
  label_ar: z.string().trim().max(160).optional().default(""),
  label_en: z.string().trim().max(160).optional().default(""),
  // Details are only used when the patch creates a pin-only row.
  href: z.string().trim().min(1).max(500).optional().default("/"),
  pinned: z.boolean().optional(),
  favorite: z.boolean().optional(),
  sort_order: z.number().int().min(0).max(100_000).optional(),
});

const DeleteSchema = z.object({
  item_type: ItemTypeSchema,
  item_key: z.string().trim().min(1).max(120),
});

async function limited(request: NextRequest, userId: number, bucket: string, max: number) {
  const ip = getClientIp(request);
  const okUser = await checkDurableRateLimit(`saved-items:${bucket}:${userId}`, max, 60_000);
  const okIp = await checkDurableRateLimit(`saved-items-ip:${bucket}:${ip}`, max * 2, 60_000);
  return okUser && okIp;
}

export async function GET() {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ items: await listSavedItems(auth.user.id) });
}

export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  if (!(await limited(request, auth.user.id, "post", 60))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const parsed = SaveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid saved item", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const item = await saveItem(auth.user.id, parsed.data);
  if (!item) {
    return NextResponse.json(
      { error: "Could not save this item. The saved-items limit may have been reached." },
      { status: 409 }
    );
  }
  return NextResponse.json({ item, items: await listSavedItems(auth.user.id) }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  if (!(await limited(request, auth.user.id, "patch", 90))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const parsed = PatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid saved item", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const item = await setSavedItemState(auth.user.id, parsed.data, {
    pinned: parsed.data.pinned,
    favorite: parsed.data.favorite,
    sort_order: parsed.data.sort_order,
  });
  // `item` is null when clearing the last flag deleted the row; the fresh list
  // is still the authoritative response.
  return NextResponse.json({ item, items: await listSavedItems(auth.user.id) });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  if (!(await limited(request, auth.user.id, "delete", 90))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  // Accept both a JSON body and query parameters so a link-style removal works
  // from a plain anchor or bookmarklet without a preflight round trip.
  const url = new URL(request.url);
  const queryType = url.searchParams.get("item_type");
  const queryKey = url.searchParams.get("item_key");
  const body =
    queryType && queryKey
      ? { item_type: queryType, item_key: queryKey }
      : await request.json().catch(() => null);

  const parsed = DeleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid saved item", details: parsed.error.flatten() },
      { status: 400 }
    );
  }
  if (!isSavedItemType(parsed.data.item_type)) {
    return NextResponse.json({ error: "Invalid item type" }, { status: 400 });
  }

  const removed = await removeSavedItem(auth.user.id, parsed.data.item_type, parsed.data.item_key);
  return NextResponse.json({ removed, items: await listSavedItems(auth.user.id) });
}
