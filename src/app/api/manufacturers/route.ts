import { NextRequest, NextResponse } from "next/server";
import { ensureInitialized, getDb } from "@/lib/db";
import { requireAnyPageDataEnabled } from "@/lib/page-guard";
import { loadPriceSnapshot } from "@/lib/portfolio";
import {
  asManufacturer,
  asManufacturerProduct,
  computeProductMetrics,
} from "@/lib/manufacturers";

export const dynamic = "force-dynamic";

/**
 * Public, read-only manufacturer directory. Only active manufacturers and
 * products explicitly marked `is_public = 1` are returned, so an admin can stage
 * a fee before publishing it.
 */
export async function GET(request: NextRequest) {
  // Serves both /manufacturers and /compare, so it stays up while either page
  // is visible.
  const denied = await requireAnyPageDataEnabled(request, ["manufacturers", "compare"]);
  if (denied) return denied;

  try {
    await ensureInitialized();
    const db = getDb();
    const [manufacturerRows, productRows, snapshot] = await Promise.all([
      db.execute(
        "SELECT * FROM gold_manufacturers WHERE is_active = 1 ORDER BY sort_order ASC, name_en ASC, id ASC"
      ),
      db.execute(
        `SELECT p.* FROM gold_manufacturer_products p
         JOIN gold_manufacturers m ON m.id = p.manufacturer_id
         WHERE p.is_public = 1 AND m.is_active = 1
         ORDER BY p.sort_order ASC, p.weight_grams ASC, p.id ASC`
      ),
      loadPriceSnapshot(),
    ]);

    const manufacturers = manufacturerRows.rows.map((row) =>
      asManufacturer(row as Record<string, unknown>)
    );
    const products = productRows.rows.map((row) =>
      asManufacturerProduct(row as Record<string, unknown>)
    );

    return NextResponse.json({
      manufacturers: manufacturers.map((manufacturer) => ({
        ...manufacturer,
        products: products
          .filter((product) => product.manufacturer_id === manufacturer.id)
          .map((product) => ({
            ...product,
            metrics: computeProductMetrics(product, snapshot),
          })),
      })),
      price: { lastUpdate: snapshot.lastUpdate, stale: snapshot.stale },
    });
  } catch (error) {
    console.error("manufacturers GET error:", error);
    return NextResponse.json({ error: "Failed to load manufacturers" }, { status: 500 });
  }
}
