import { cache } from "react";
import { getDb, ensureInitialized } from "@/lib/db";
import type { StoreView, StoreProductView, StoreProduct } from "@/types";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

interface GoldBasis {
  sell: number;
  name_ar?: string;
  name_en?: string;
  unit: string;
}

function withPrice(product: StoreProduct, basis: GoldBasis | null): StoreProductView {
  if (product.price_type === "manual") {
    return { ...product, display_price: product.price };
  }

  if (!basis || !product.gold_amount || product.gold_amount <= 0) {
    return { ...product, display_price: null };
  }

  const factor = product.gold_amount * (1 + product.gold_markup_percent / 100);
  return {
    ...product,
    display_price: round2(basis.sell * factor),
    gold_basis_ar: basis.name_ar,
    gold_basis_en: basis.name_en,
    gold_unit_ar: basis.unit === "gram" ? "جرام" : basis.name_ar,
    gold_unit_en: basis.unit === "gram" ? "grams" : basis.name_en,
  };
}

async function loadStoresData(onlyId?: number): Promise<StoreView[]> {
  await ensureInitialized();
  const db = getDb();

  const idFilter = onlyId ? `AND id = ${Number(onlyId)}` : "";

  const [priceResult, storesResult] = await Promise.all([
    db.execute(
      "SELECT karat, name_ar, name_en, sell_price, unit FROM gold_prices WHERE is_active = 1"
    ),
    db.execute(
      `SELECT * FROM stores WHERE is_active = 1 ${idFilter} ORDER BY sort_order ASC, id ASC`
    ),
  ]);

  const goldBasis = new Map<string, GoldBasis>();
  for (const row of priceResult.rows) {
    goldBasis.set(row.karat as string, {
      sell: Number(row.sell_price),
      name_ar: row.name_ar as string,
      name_en: row.name_en as string,
      unit: (row.unit as string) || "gram",
    });
  }

  const storeIds = storesResult.rows.map((r) => Number(r.id));

  const productsResult =
    storeIds.length > 0
      ? await db.execute(
          `SELECT * FROM store_products WHERE is_active = 1 AND store_id IN (${storeIds.join(",")}) ORDER BY store_id ASC, sort_order ASC, name_en ASC`
        )
      : { rows: [] as Record<string, unknown>[] };

  const productsByStore = new Map<number, StoreProductView[]>();
  for (const row of productsResult.rows) {
    const sid = Number(row.store_id);
    const product: StoreProduct = {
      id: Number(row.id),
      store_id: sid,
      name_ar: row.name_ar as string,
      name_en: row.name_en as string,
      description_ar: row.description_ar as string,
      description_en: row.description_en as string,
      image_url: row.image_url as string,
      category_ar: row.category_ar as string,
      category_en: row.category_en as string,
      price_type: (row.price_type as "manual" | "gold") || "manual",
      price: Number(row.price),
      gold_karat: row.gold_karat as string,
      gold_amount: Number(row.gold_amount),
      gold_markup_percent: Number(row.gold_markup_percent),
      is_active: Number(row.is_active),
      sort_order: Number(row.sort_order),
      created_at: row.created_at as string,
      updated_at: row.updated_at as string,
    };

    const basis = product.gold_karat ? goldBasis.get(product.gold_karat) ?? null : null;
    const list = productsByStore.get(sid) ?? [];
    list.push(withPrice(product, basis));
    productsByStore.set(sid, list);
  }

  return storesResult.rows.map((row) => {
    const id = Number(row.id);
    return {
      id,
      name_ar: row.name_ar as string,
      name_en: row.name_en as string,
      image_url: row.image_url as string,
      description_ar: row.description_ar as string,
      description_en: row.description_en as string,
      is_active: Number(row.is_active),
      sort_order: Number(row.sort_order),
      created_at: row.created_at as string,
      updated_at: row.updated_at as string,
      products: productsByStore.get(id) ?? [],
    };
  });
}

export const getStoresData = cache(loadStoresData);