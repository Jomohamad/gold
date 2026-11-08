import { NextRequest, NextResponse } from "next/server";
import { ensureInitialized, getDb } from "@/lib/db";
import { requireUser } from "@/lib/user-auth";
import { requireAnyPageDataEnabled } from "@/lib/page-guard";
import { checkDurableRateLimit } from "@/lib/rate-limit";
import {
  asHolding,
  loadPriceSnapshot,
  parseHoldingBody,
  valueHolding,
} from "@/lib/portfolio";

export const dynamic = "force-dynamic";

async function ownedHolding(userId: number, id: number) {
  const db = getDb();
  const result = await db.execute("SELECT * FROM portfolio_holdings WHERE id = ? AND user_id = ?", [
    id,
    userId,
  ]);
  const row = result.rows[0];
  return row ? asHolding(row as Record<string, unknown>) : null;
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await requireAnyPageDataEnabled(request, ["portfolio", "calculators"]);
  if (denied) return denied;

  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  if (!(await checkDurableRateLimit(`portfolio:write:${auth.user.id}`, 60, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  const { id } = await params;
  const holdingId = Number(id);
  if (!Number.isInteger(holdingId) || holdingId <= 0) {
    return NextResponse.json({ error: "Invalid holding id" }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = parseHoldingBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    await ensureInitialized();
    const existing = await ownedHolding(auth.user.id, holdingId);
    if (!existing) {
      return NextResponse.json({ error: "Holding not found" }, { status: 404 });
    }

    const input = parsed.value;
    const db = getDb();
    await db.execute(
      `UPDATE portfolio_holdings SET
        name = ?, asset_type = ?, brand = ?, karat = ?, weight_grams = ?, quantity = ?,
        purchase_basis = ?, purchase_price = ?, making_charges = ?, purchase_date = ?,
        notes = ?, receipt_ref = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        input.name,
        input.asset_type,
        input.brand,
        input.karat,
        input.weight_grams,
        input.quantity,
        input.purchase_basis,
        input.purchase_price,
        input.making_charges,
        input.purchase_date,
        input.notes,
        input.receipt_ref,
        new Date().toISOString(),
        holdingId,
        auth.user.id,
      ]
    );

    const updated = await ownedHolding(auth.user.id, holdingId);
    const snapshot = await loadPriceSnapshot();
    return NextResponse.json({
      holding: updated,
      valuation: updated ? valueHolding(updated, snapshot) : null,
    });
  } catch (error) {
    console.error("portfolio PATCH error:", error);
    return NextResponse.json({ error: "Failed to update holding" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await requireAnyPageDataEnabled(request, ["portfolio", "calculators"]);
  if (denied) return denied;

  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  if (!(await checkDurableRateLimit(`portfolio:write:${auth.user.id}`, 60, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  const { id } = await params;
  const holdingId = Number(id);
  if (!Number.isInteger(holdingId) || holdingId <= 0) {
    return NextResponse.json({ error: "Invalid holding id" }, { status: 400 });
  }

  try {
    await ensureInitialized();
    const existing = await ownedHolding(auth.user.id, holdingId);
    if (!existing) {
      return NextResponse.json({ error: "Holding not found" }, { status: 404 });
    }

    const db = getDb();
    await db.execute("DELETE FROM portfolio_holdings WHERE id = ? AND user_id = ?", [
      holdingId,
      auth.user.id,
    ]);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("portfolio DELETE error:", error);
    return NextResponse.json({ error: "Failed to delete holding" }, { status: 500 });
  }
}
