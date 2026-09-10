import type { Metadata } from "next";
import { getDb, initDb, seedDefaultData, fetchLivePrices } from "@/lib/db";
import { CALCULATORS, calculatorEnabled } from "@/lib/calculators";
import CalculatorsPageContent from "./calculators-page-content";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "الحاسبات",
  description:
    "حاسبات ذهب المتقدمة - احسب سعر الذهب، تكلفة التصنيع، الذهب المستعمل، واستثماراتك.",
};

async function getPrices() {
  try {
    await initDb();
    await seedDefaultData();
    await fetchLivePrices().catch(() => {});
    const db = getDb();
    const result = await db.execute(
      "SELECT karat, buy_price, sell_price FROM gold_prices WHERE is_active = 1 ORDER BY sort_order ASC"
    );

    const allPrices: Record<string, { buy: number; sell: number }> = {};
    for (const row of result.rows) {
      allPrices[row.karat as string] = {
        buy: row.buy_price as number,
        sell: row.sell_price as number,
      };
    }

    const karat24 = allPrices["24K"] ?? { buy: 0, sell: 0 };
    const karat21 = allPrices["21K"] ?? { buy: 0, sell: 0 };

    return {
      karat24,
      karat21,
      allPrices,
    };
  } catch (error) {
    console.error("[calculators/getPrices] Error:", (error as Error).message);
    return {
      karat24: { buy: 0, sell: 0 },
      karat21: { buy: 0, sell: 0 },
      allPrices: {} as Record<string, { buy: number; sell: number }>,
    };
  }
}

export default async function CalculatorsPage() {
  const prices = await getPrices();
  const settingsMap: Record<string, string> = {};
  try {
    const db = getDb();
    const settingsResult = await db.execute("SELECT * FROM settings");
    settingsResult.rows.forEach((row: Record<string, unknown>) => {
      settingsMap[row.key as string] = String(row.value);
    });
  } catch (error) {
    console.error("[calculators/getSettings] Error:", (error as Error).message);
  }
  const enabledSlugs = CALCULATORS.filter((c) => calculatorEnabled(settingsMap, c.slug)).map(
    (c) => c.slug
  );
  return <CalculatorsPageContent prices={prices} enabledSlugs={enabledSlugs} />;
}
