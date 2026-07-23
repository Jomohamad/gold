import type { Metadata } from "next";
import { Calculator } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import GoldCalculator from "@/components/calculators/GoldCalculator";
import ManufacturingCalculator from "@/components/calculators/ManufacturingCalculator";
import UsedGoldCalculator from "@/components/calculators/UsedGoldCalculator";
import InvestmentCalculator from "@/components/calculators/InvestmentCalculator";
import { getDb, initDb, seedDefaultData } from "@/lib/db";

export const metadata: Metadata = {
  title: "الحاسبات",
  description:
    "حاسبات ذهب المتقدمة - احسب سعر الذهب، تكلفة التصنيع، الذهب المستعمل، واستثماراتك.",
};

async function getPrices() {
  try {
    await initDb();
    await seedDefaultData();
    const db = getDb();
    const result = await db.execute(
      "SELECT karat, buy_price, sell_price FROM gold_prices WHERE karat IN ('21K', '24K')"
    );

    const karat21 = result.rows.find((r: Record<string, unknown>) => r.karat === "21K");
    return {
      buy: (karat21?.buy_price as number) ?? 3500,
      sell: (karat21?.sell_price as number) ?? 3580,
    };
  } catch {
    return { buy: 3500, sell: 3580 };
  }
}

export default async function CalculatorsPage() {
  const prices = await getPrices();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-xl bg-gold/10">
          <Calculator className="size-5 text-gold" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-foreground">الحاسبات</h1>
          <p className="text-sm text-muted-foreground">
            حاسبات ذهب المتقدمة لحساب أسعار الذهب والاستثمارات
          </p>
        </div>
      </div>

      <Tabs defaultValue="gold">
        <TabsList className="glass mb-6 w-full justify-start">
          <TabsTrigger value="gold">الذهب</TabsTrigger>
          <TabsTrigger value="manufacturing">التصنيع</TabsTrigger>
          <TabsTrigger value="used">الذهب المستعمل</TabsTrigger>
          <TabsTrigger value="investment">الاستثمار</TabsTrigger>
        </TabsList>

        <TabsContent value="gold">
          <Card className="glass">
            <CardHeader>
              <CardTitle>حاسبة سعر الذهب</CardTitle>
            </CardHeader>
            <CardContent>
              <GoldCalculator sellPrice={prices.sell} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="manufacturing">
          <Card className="glass">
            <CardHeader>
              <CardTitle>حاسبة تكلفة التصنيع</CardTitle>
            </CardHeader>
            <CardContent>
              <ManufacturingCalculator sellPrice={prices.sell} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="used">
          <Card className="glass">
            <CardHeader>
              <CardTitle>حاسبة الذهب المستعمل</CardTitle>
            </CardHeader>
            <CardContent>
              <UsedGoldCalculator prices={{ buy: prices.buy, sell: prices.sell }} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="investment">
          <Card className="glass">
            <CardHeader>
              <CardTitle>حاسبة الاستثمار</CardTitle>
            </CardHeader>
            <CardContent>
              <InvestmentCalculator />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
