import type { Metadata } from "next";
import { getDb, ensureInitialized } from "@/lib/db";
import { fetchAndSyncPrices } from "@/lib/price-sync";
import { CALCULATORS, calculatorEnabled } from "@/lib/calculators";
import { requirePageEnabled } from "@/lib/page-guard";
import { getServerTranslator } from "@/lib/server-language";
import CalculatorsPageContent from "./calculators-page-content";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { lang, t } = await getServerTranslator();
  return {
    title: t("seo.calculators.title"),
    description: t("seo.calculators.description"),
    openGraph: {
      title: t("seo.calculators.title"),
      description: t("seo.calculators.description"),
      locale: lang === "ar" ? "ar_EG" : "en_US",
    },
  };
}

async function getPrices() {
  try {
    await ensureInitialized();
    // Trigger a live refresh in the background so the page renders with the
    // last cached prices instead of blocking on the external feed fetch.
    void fetchAndSyncPrices().catch(() => {});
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
  await requirePageEnabled("calculators");

  const [prices, settingsResult] = await Promise.all([
    getPrices(),
    getDb()
      .execute("SELECT * FROM settings")
      .catch(() => ({ rows: [] as Record<string, unknown>[] })),
  ]);
  const settingsMap: Record<string, string> = {};
  settingsResult.rows.forEach((row: Record<string, unknown>) => {
    settingsMap[row.key as string] = String(row.value);
  });
  const enabledSlugs = CALCULATORS.filter((c) => calculatorEnabled(settingsMap, c.slug)).map(
    (c) => c.slug
  );
  return <CalculatorsPageContent prices={prices} enabledSlugs={enabledSlugs} />;
}
