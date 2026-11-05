import { NextRequest, NextResponse } from "next/server";
import {
  requirePermission,
  requirePermissionSession,
  ensureDbInit,
} from "@/lib/admin-auth";
import { getDb, normalizeBlockFields } from "@/lib/db";
import { recordSecurityEvent } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";

/**
 * Gold-price administration.
 *
 * Reads need `prices:read` (satisfied by the legacy `prices` grant or a write
 * action); mutations need `prices:write`. Every mutation is audited with the
 * verified actor, never with a client-supplied role.
 */
export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "prices:read");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const result = await db.execute("SELECT * FROM gold_prices ORDER BY sort_order ASC");
    return NextResponse.json({ prices: result.rows });
  } catch (error) {
    console.error("admin prices GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await requirePermissionSession(request, "prices:write");
  if (auth instanceof NextResponse) return auth;

  try {
    await ensureDbInit();
    const db = getDb();

    const { karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order, block_mode, block_start, block_end } = await request.json();

    if (!karat || !name_ar || !name_en) {
      return NextResponse.json({ error: "karat, name_ar, name_en required" }, { status: 400 });
    }

    const bf = normalizeBlockFields({ block_mode, block_start, block_end });

    const result = await db.execute(
      "INSERT INTO gold_prices (karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order, block_mode, block_start, block_end) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [karat, name_ar, name_en, buy_price || 0, sell_price || 0, is_active !== undefined ? is_active : 1, sort_order || 0, bf.block_mode, bf.block_start, bf.block_end]
    );
    const id = Number(result.lastInsertRowid);

    await recordSecurityEvent({
      eventType: "gold_price_created",
      actor: auth.email,
      role: auth.role,
      ip: getClientIp(request),
      userAgent: request.headers.get("user-agent") ?? "",
      success: true,
      target: String(id),
      metadata: { karat: String(karat).slice(0, 40), sell_price: Number(sell_price) || 0 },
    });

    return NextResponse.json({ id, message: "Price added" }, { status: 201 });
  } catch (error) {
    console.error("admin prices POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requirePermissionSession(request, "prices:write");
  if (auth instanceof NextResponse) return auth;

  try {
    await ensureDbInit();
    const db = getDb();

    const { id, karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order, block_mode, block_start, block_end } = await request.json();

    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    const bf = normalizeBlockFields({ block_mode, block_start, block_end });

    await db.execute(
      "UPDATE gold_prices SET karat = ?, name_ar = ?, name_en = ?, buy_price = ?, sell_price = ?, is_active = ?, sort_order = ?, block_mode = ?, block_start = ?, block_end = ?, updated_at = datetime('now') WHERE id = ?",
      [karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order, bf.block_mode, bf.block_start, bf.block_end, id]
    );

    await recordSecurityEvent({
      eventType: "gold_price_updated",
      actor: auth.email,
      role: auth.role,
      ip: getClientIp(request),
      userAgent: request.headers.get("user-agent") ?? "",
      success: true,
      target: String(id),
      metadata: { karat: String(karat ?? "").slice(0, 40), sell_price: Number(sell_price) || 0 },
    });

    return NextResponse.json({ message: "Price updated" });
  } catch (error) {
    console.error("admin prices PUT error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requirePermissionSession(request, "prices:write");
  if (auth instanceof NextResponse) return auth;

  try {
    await ensureDbInit();
    const db = getDb();

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    await db.execute("DELETE FROM gold_prices WHERE id = ?", [id]);

    await recordSecurityEvent({
      eventType: "gold_price_deleted",
      actor: auth.email,
      role: auth.role,
      ip: getClientIp(request),
      userAgent: request.headers.get("user-agent") ?? "",
      success: true,
      target: String(id),
    });

    return NextResponse.json({ message: "Price deleted" });
  } catch (error) {
    console.error("admin prices DELETE error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
