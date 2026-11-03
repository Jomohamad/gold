"use client";

import { useMemo } from "react";
import { Calculator, Settings2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import GoldCalculator from "@/components/calculators/GoldCalculator";
import ManufacturingCalculator from "@/components/calculators/ManufacturingCalculator";
import UsedGoldCalculator from "@/components/calculators/UsedGoldCalculator";
import InvestmentCalculator from "@/components/calculators/InvestmentCalculator";
import GoldWeightConverter from "@/components/calculators/GoldWeightConverter";
import ZakatCalculator from "@/components/calculators/ZakatCalculator";
import PremiumComparison from "@/components/premium/premium-comparison";
import { trackEvent } from "@/lib/analytics";
import { useLanguage } from "@/contexts/language-context";

interface Prices {
  karat24: { buy: number; sell: number };
  karat21: { buy: number; sell: number };
  allPrices: Record<string, { buy: number; sell: number }>;
}

const CALCULATOR_COMPONENTS: Record<string, (prices: Prices) => React.ReactNode> = {
  gold: (p) => <GoldCalculator sellPrice={p.karat24.sell} />,
  manufacturing: (p) => <ManufacturingCalculator sellPrice={p.karat24.sell} />,
  used: (p) => <UsedGoldCalculator prices={{ buy: p.karat21.buy, sell: p.karat21.sell }} />,
  investment: () => <InvestmentCalculator />,
  weight: () => <GoldWeightConverter />,
  zakat: (p) => <ZakatCalculator prices={p.allPrices} />,
  premium: (p) => <PremiumComparison prices={p.allPrices} />,
};

export default function CalculatorsPageContent({
  prices,
  enabledSlugs,
}: {
  prices: Prices;
  enabledSlugs: string[];
}) {
  const { t } = useLanguage();

  const pricesAvailable = prices.karat24.sell > 0 || prices.karat21.sell > 0;

  const enabledDefs = useMemo(
    () =>
      [
        {
          slug: "gold",
          tabKey: "calc.tabGold",
          titleKey: "calc.goldTitle",
        },
        {
          slug: "manufacturing",
          tabKey: "calc.tabManufacturing",
          titleKey: "calc.mfgTitle",
        },
        {
          slug: "used",
          tabKey: "calc.tabUsed",
          titleKey: "calc.usedTitle",
        },
        {
          slug: "investment",
          tabKey: "calc.tabInvestment",
          titleKey: "calc.investTitle",
        },
        {
          slug: "weight",
          tabKey: "calc.tabWeight",
          titleKey: "calc.weightTitle",
        },
        {
          slug: "zakat",
          tabKey: "calc.zakatTab",
          titleKey: "calc.zakatTitle",
        },
        {
          slug: "premium",
          tabKey: "calc.premiumTab",
          titleKey: "calc.premiumTitle",
        },
      ].filter((c) => enabledSlugs.includes(c.slug) || c.slug === "zakat" || c.slug === "premium"),
    [enabledSlugs]
  );

  if (!pricesAvailable) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <CalculatorHeader />
        <Card className="bg-card">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <p className="text-muted-foreground">{t("calc.noPrices")}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (enabledDefs.length === 0) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <CalculatorHeader />
        <Card className="bg-card">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <Settings2 className="mb-3 size-8 text-muted-foreground/40" />
            <p className="text-muted-foreground">{t("calc.allHidden")}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <CalculatorHeader />
      <Tabs
        defaultValue={enabledDefs[0].slug}
        onValueChange={(value) => {
          // The visitor opening a calculator is a real tool use, so it is
          // recorded here rather than counted on every render.
          trackEvent({
            name: "calculator_open",
            path: "/calculators",
            meta: { tool: value },
          });
        }}
      >
        <TabsList className="bg-card mb-6 max-w-full w-full justify-start overflow-x-auto overscroll-x-contain">
          {enabledDefs.map((def) => (
            <TabsTrigger key={def.slug} value={def.slug}>
              {t(def.tabKey)}
            </TabsTrigger>
          ))}
        </TabsList>

        {enabledDefs.map((def) => (
          <TabsContent key={def.slug} value={def.slug}>
            <Card className="bg-card">
              <CardHeader>
                <CardTitle>{t(def.titleKey)}</CardTitle>
              </CardHeader>
              <CardContent>{CALCULATOR_COMPONENTS[def.slug](prices)}</CardContent>
            </Card>
          </TabsContent>
        ))}
      </Tabs>
      <p className="mx-auto mt-8 max-w-3xl text-center text-sm leading-relaxed text-muted-foreground">
        {t("calc.guide")}
      </p>
    </div>
  );
}

function CalculatorHeader() {
  const { t } = useLanguage();
  return (
    <div className="mb-8 flex items-center gap-3">
      <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
        <Calculator className="size-5 text-[var(--apple-blue)]" />
      </div>
      <div>
        <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">{t("calc.pageTitle")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("calc.pageSubtitle")}
        </p>
      </div>
    </div>
  );
}
