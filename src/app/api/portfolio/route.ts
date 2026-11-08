import { NextRequest, NextResponse } from "next/server";
import { ensureInitialized, getDb } from "@/lib/db";
import { requireUser } from "@/lib/user-auth";
import { requireAnyPageDataEnabled } from "@/lib/page-guard";
import { checkDurableRateLimit } from "@/lib/rate-limit";
import {
  asHolding,
  loadPriceSnapshot,
  parseHoldingBody,
  summarizeValuations,
  valueHolding,
} from "@/lib/portfolio";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  // The calculators page renders the Zakat calculator from this data, so it
  // stays available while either /portfolio or /calculators is visible.
  const denied = await requireAnyPageDataEnabled(request, ["portfolio", "calculators"]);
  if (denied) return denied;

  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  try {
    await ensureInitialized();
    const db = getDb();
    const [rows, snapshot] = await Promise.all([
      db.execute(
        "SELECT * FROM portfolio_holdings WHERE user_id = ? ORDER BY created_at DESC, id DESC",
        [auth.user.id]
      ),
      loadPriceSnapshot(),
    ]);
    const holdings = rows.rows.map((row) => asHolding(row as Record<string, unknown>));
    const valuations = holdings.map((holding) => valueHolding(holding, snapshot));

    return NextResponse.json({
      holdings,
      valuations,
      summary: summarizeValuations(valuations),
      price: { lastUpdate: snapshot.lastUpdate, stale: snapshot.stale },
    });
  } catch (error) {
    console.error("portfolio GET error:", error);
    return NextResponse.json({ error: "Failed to load portfolio" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;

  if (!(await checkDurableRateLimit(`portfolio:write:${auth.user.id}`, 60, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const parsed = parseHoldingBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    await ensureInitialized();
    const db = getDb();
    const now = new Date().toISOString();
    const input = parsed.value;
    const result = await db.execute(
      `INSERT INTO portfolio_holdings
        (user_id, name, asset_type, brand, karat, weight_grams, quantity, purchase_basis,
         purchase_price, making_charges, purchase_date, notes, receipt_ref, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        auth.user.id,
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
        now,
        now,
      ]
    );
    const id = Number(result.lastInsertRowid);
    const row = await db.execute("SELECT * FROM portfolio_holdings WHERE id = ? AND user_id = ?", [
      id,
      auth.user.id,
    ]);
    const holding = asHolding(row.rows[0] as Record<string, unknown>);
    const snapshot = await loadPriceSnapshot();

    return NextResponse.json({ holding, valuation: valueHolding(holding, snapshot) }, { status: 201 });
  } catch (error) {
    console.error("portfolio POST error:", error);
    return NextResponse.json({ error: "Failed to save holding" }, { status: 500 });
  }
}
