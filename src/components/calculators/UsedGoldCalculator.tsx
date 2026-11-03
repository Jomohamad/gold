"use client";

import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { TrendingUp, TrendingDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { KARATS } from "@/types";
import { useLanguage } from "@/contexts/language-context";

interface UsedGoldCalculatorProps {
  prices: { buy: number; sell: number };
}

export default function UsedGoldCalculator({
  prices,
}: UsedGoldCalculatorProps) {
  const [weight, setWeight] = useState<number>(1);
  const [karatValue, setKaratValue] = useState<string>("21K");
  const [buyPrice, setBuyPrice] = useState<number>(prices.buy);
  const [sellPrice, setSellPrice] = useState<number>(prices.sell);
  const { lang, t } = useLanguage();
  const locale = lang === "ar" ? "ar-EG" : "en-US";

  const selectedKarat = useMemo(
    () => KARATS.find((k) => k.karat === karatValue) ?? KARATS[2],
    [karatValue]
  );

  const result = useMemo(() => {
    const purity = selectedKarat.purity / 100;
    const totalBuy = weight * purity * buyPrice;
    const totalSell = weight * purity * sellPrice;
    const profit = totalSell - totalBuy;
    const profitPercent = totalBuy > 0 ? (profit / totalBuy) * 100 : 0;
    return { totalBuy, totalSell, profit, profitPercent };
  }, [weight, selectedKarat, buyPrice, sellPrice]);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">
            {t("used.weight")}
          </label>
          <Input
            type="number"
            min="0"
            step="0.1"
            value={weight}
            onChange={(e) => setWeight(Number(e.target.value) || 0)}
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">{t("used.karat")}</label>
          <div className="flex gap-2">
            {KARATS.filter((k) =>
              ["24K", "22K", "21K", "18K"].includes(k.karat)
            ).map((k) => (
              <button
                key={k.karat}
                onClick={() => {
                  setKaratValue(k.karat);
                  const p = KARATS.find((x) => x.karat === k.karat);
                  if (p) {
                    const ratio = p.purity / 87.5;
                    setBuyPrice(Math.round(prices.buy * ratio));
                    setSellPrice(Math.round(prices.sell * ratio));
                  }
                }}
                className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-all ${
                  karatValue === k.karat
                    ? "border-[var(--apple-blue)]/60 bg-secondary text-[var(--apple-blue)]"
                    : "border-border bg-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {k.karat}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">
            {t("used.buyPriceGram")}
          </label>
          <Input
            type="number"
            min="0"
            value={buyPrice}
            onChange={(e) => setBuyPrice(Number(e.target.value) || 0)}
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">
            {t("used.sellPriceGram")}
          </label>
          <Input
            type="number"
            min="0"
            value={sellPrice}
            onChange={(e) => setSellPrice(Number(e.target.value) || 0)}
          />
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{t("used.totalBuy")}</span>
          <span className="text-foreground">
            {result.totalBuy.toLocaleString(locale, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}{" "}
            {t("common.currency")}
          </span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{t("used.totalSell")}</span>
          <span className="text-foreground">
            {result.totalSell.toLocaleString(locale, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}{" "}
            {t("common.currency")}
          </span>
        </div>
        <div className="border-t border-border" />
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-foreground">
            {t("used.profitLoss")}
          </span>
          <div className="flex items-center gap-2">
            <AnimatePresence mode="wait">
              <motion.span
                key={result.profit.toFixed(2)}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                className={`flex items-center gap-1 font-mono text-[17px] leading-snug font-semibold tracking-[-0.02em] ${
                  result.profit >= 0 ? "text-emerald-400" : "text-red-400"
                }`}
              >
                {result.profit >= 0 ? (
                  <TrendingUp className="size-4" />
                ) : (
                  <TrendingDown className="size-4" />
                )}
                {result.profit >= 0 ? "+" : ""}
                {result.profit.toLocaleString(locale, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{" "}
                {t("common.currency")}
              </motion.span>
            </AnimatePresence>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                result.profitPercent >= 0
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "bg-red-500/15 text-red-400"
              }`}
            >
              {result.profitPercent >= 0 ? "+" : ""}
              {result.profitPercent.toFixed(2)}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
