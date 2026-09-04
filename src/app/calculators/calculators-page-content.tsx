"use client";

import { Calculator } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import GoldCalculator from "@/components/calculators/GoldCalculator";
import ManufacturingCalculator from "@/components/calculators/ManufacturingCalculator";
import UsedGoldCalculator from "@/components/calculators/UsedGoldCalculator";
import InvestmentCalculator from "@/components/calculators/InvestmentCalculator";
import GoldWeightConverter from "@/components/calculators/GoldWeightConverter";
import { useLanguage } from "@/contexts/language-context";

interface Prices {
  karat24: { buy: number; sell: number };
  karat21: { buy: number; sell: number };
  allPrices: Record<string, { buy: number; sell: number }>;
}

export default function CalculatorsPageContent({ prices }: { prices: Prices }) {
  const { t } = useLanguage();

  const pricesAvailable = prices.karat24.sell > 0 || prices.karat21.sell > 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-xl bg-gold/10">
          <Calculator className="size-5 text-gold" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t("calc.pageTitle")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("calc.pageSubtitle")}
          </p>
        </div>
      </div>

      {!pricesAvailable ? (
        <Card className="glass">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <p className="text-muted-foreground">{t("calc.noPrices")}</p>
          </CardContent>
        </Card>
      ) : (
        <>
      <Tabs defaultValue="gold">
        <TabsList className="glass mb-6 w-full justify-start">
          <TabsTrigger value="gold">{t("calc.tabGold")}</TabsTrigger>
          <TabsTrigger value="manufacturing">{t("calc.tabManufacturing")}</TabsTrigger>
          <TabsTrigger value="used">{t("calc.tabUsed")}</TabsTrigger>
          <TabsTrigger value="investment">{t("calc.tabInvestment")}</TabsTrigger>
          <TabsTrigger value="weight">{t("calc.tabWeight")}</TabsTrigger>
        </TabsList>

        <TabsContent value="gold">
          <Card className="glass">
            <CardHeader>
              <CardTitle>{t("calc.goldTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
              <GoldCalculator sellPrice={prices.karat24.sell} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="manufacturing">
          <Card className="glass">
            <CardHeader>
              <CardTitle>{t("calc.mfgTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
              <ManufacturingCalculator sellPrice={prices.karat24.sell} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="used">
          <Card className="glass">
            <CardHeader>
              <CardTitle>{t("calc.usedTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
              <UsedGoldCalculator
                prices={{ buy: prices.karat21.buy, sell: prices.karat21.sell }}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="investment">
          <Card className="glass">
            <CardHeader>
              <CardTitle>{t("calc.investTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
              <InvestmentCalculator />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="weight">
          <Card className="glass">
            <CardHeader>
              <CardTitle>{t("calc.weightTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
              <GoldWeightConverter />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      </>
      )}

      <p className="mx-auto mt-8 max-w-3xl text-center text-sm leading-relaxed text-muted-foreground">
        {t("calc.guide")}
      </p>
    </div>
  );
}
