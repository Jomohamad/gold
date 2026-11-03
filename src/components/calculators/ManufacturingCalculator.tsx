"use client";

import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Input } from "@/components/ui/input";
import { KARATS } from "@/types";
import { useLanguage } from "@/contexts/language-context";

interface ManufacturingCalculatorProps {
  sellPrice: number;
}

export default function ManufacturingCalculator({
  sellPrice,
}: ManufacturingCalculatorProps) {
  const [goldWeight, setGoldWeight] = useState<number>(10);
  const [karatValue, setKaratValue] = useState<string>("21K");
  const [manufacturingCost, setManufacturingCost] = useState<number>(500);
  const [vatPercent, setVatPercent] = useState<number>(14);
  const { lang, t } = useLanguage();
  const locale = lang === "ar" ? "ar-EG" : "en-US";

  const selectedKarat = useMemo(
    () => KARATS.find((k) => k.karat === karatValue) ?? KARATS[2],
    [karatValue]
  );

  const breakdown = useMemo(() => {
    const goldValue = goldWeight * (selectedKarat.purity / 100) * sellPrice;
    const subtotal = goldValue + manufacturingCost;
    const vatAmount = subtotal * (vatPercent / 100);
    const finalPrice = subtotal + vatAmount;
    return { goldValue, subtotal, vatAmount, finalPrice };
  }, [goldWeight, selectedKarat, sellPrice, manufacturingCost, vatPercent]);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">
            {t("mfg.goldWeight")}
          </label>
          <Input
            type="number"
            min="0"
            step="0.1"
            value={goldWeight}
            onChange={(e) => setGoldWeight(Number(e.target.value) || 0)}
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">{t("mfg.karat")}</label>
          <div className="flex gap-2">
            {KARATS.filter((k) =>
              ["24K", "22K", "21K", "18K"].includes(k.karat)
            ).map((k) => (
              <button
                key={k.karat}
                onClick={() => setKaratValue(k.karat)}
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
            {t("mfg.cost")}
          </label>
          <Input
            type="number"
            min="0"
            value={manufacturingCost}
            onChange={(e) =>
              setManufacturingCost(Number(e.target.value) || 0)
            }
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">
            {t("mfg.vat")}
          </label>
          <Input
            type="number"
            min="0"
            max="100"
            value={vatPercent}
            onChange={(e) => setVatPercent(Number(e.target.value) || 0)}
          />
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{t("mfg.goldValue")}</span>
          <span className="text-foreground">
            {breakdown.goldValue.toLocaleString(locale, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}{" "}
            {t("common.currency")}
          </span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{t("mfg.mfgCost")}</span>
          <span className="text-foreground">
            {manufacturingCost.toLocaleString(locale)} {t("common.currency")}
          </span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            {t("mfg.vatLabel")} ({vatPercent}%)
          </span>
          <span className="text-foreground">
            {breakdown.vatAmount.toLocaleString(locale, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}{" "}
            {t("common.currency")}
          </span>
        </div>
        <div className="border-t border-border" />
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-foreground">
            {t("mfg.finalPrice")}
          </span>
          <AnimatePresence mode="wait">
            <motion.span
              key={breakdown.finalPrice.toFixed(2)}
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="font-mono text-[17px] leading-snug font-semibold tracking-[-0.02em] text-[var(--apple-blue)]"
            >
              {breakdown.finalPrice.toLocaleString(locale, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{" "}
              {t("common.currency")}
            </motion.span>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
