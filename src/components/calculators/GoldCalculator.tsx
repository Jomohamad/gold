"use client";

import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { KARATS } from "@/types";
import { useLanguage } from "@/contexts/language-context";

interface GoldCalculatorProps {
  sellPrice: number;
}

export default function GoldCalculator({ sellPrice }: GoldCalculatorProps) {
  const [weight, setWeight] = useState<number>(1);
  const [karatValue, setKaratValue] = useState<string>("21K");
  const { lang, t } = useLanguage();
  const locale = lang === "ar" ? "ar-EG" : "en-US";

  const selectedKarat = useMemo(
    () => KARATS.find((k) => k.karat === karatValue) ?? KARATS[2],
    [karatValue]
  );

  const total = useMemo(
    () => weight * (selectedKarat.purity / 100) * sellPrice,
    [weight, selectedKarat, sellPrice]
  );

  function handleSliderChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = parseFloat(e.target.value);
    if (!isNaN(val)) setWeight(Math.min(1000, Math.max(0.1, val)));
  }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = parseFloat(e.target.value);
    if (!isNaN(val)) setWeight(Math.min(1000, Math.max(0.1, val)));
  }

  function handleInputBlur() {
    if (weight < 0.1) setWeight(0.1);
    if (weight > 1000) setWeight(1000);
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium text-foreground">
            {t("goldCalc.weight")}
          </label>
          <span className="font-mono text-sm text-[var(--apple-blue)]">{weight} {t("common.gram")}</span>
        </div>
        <div className="flex items-center gap-3">
          <input
            type="range"
            min="0.1"
            max="1000"
            step="0.1"
            value={weight}
            onChange={handleSliderChange}
            className="flex-1 accent-[var(--apple-pricing-blue)]"
          />
          <input
            type="number"
            min="0.1"
            max="1000"
            step="0.1"
            value={weight}
            onChange={handleInputChange}
            onBlur={handleInputBlur}
            className="w-24 rounded-lg border border-input bg-background px-2 py-1.5 text-center text-sm font-mono text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          />
        </div>
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>0.1 {t("common.gram")}</span>
          <span>1000 {t("common.gram")}</span>
        </div>
      </div>

      <div className="space-y-3">
        <label className="text-sm font-medium text-foreground">{t("goldCalc.karat")}</label>
        <div className="grid grid-cols-4 gap-2">
          {KARATS.filter((k) => ["24K", "22K", "21K", "18K"].includes(k.karat)).map(
            (k) => (
              <button
                key={k.karat}
                onClick={() => setKaratValue(k.karat)}
                className={`rounded-lg border px-3 py-2 text-sm font-medium transition-all ${
                  karatValue === k.karat
                    ? "border-[var(--apple-blue)]/60 bg-secondary text-[var(--apple-blue)]"
                    : "border-border bg-transparent text-muted-foreground hover:border-border hover:text-foreground"
                }`}
              >
                {k.karat}
              </button>
            )
          )}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-muted/30 p-4">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">{t("common.purity")}</span>
          <span className="text-sm font-semibold text-foreground">
            {selectedKarat.purity}%
          </span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
          <motion.div
            className="h-full rounded-full bg-[var(--apple-pricing-blue)]"
            initial={{ width: 0 }}
            animate={{ width: `${selectedKarat.purity}%` }}
            transition={{ duration: 0.5, ease: "easeOut" }}
          />
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{t("goldCalc.pricePerGram")}</span>
          <span className="text-foreground">
            {sellPrice.toLocaleString(locale)} {t("common.currency")}
          </span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{t("goldCalc.weight")}</span>
          <span className="text-foreground">{weight} {t("common.gram")}</span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{t("common.purity")}</span>
          <span className="text-foreground">{selectedKarat.purity}%</span>
        </div>
        <div className="my-2 border-t border-border" />
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-foreground">{t("goldCalc.total")}</span>
          <AnimatePresence mode="wait">
            <motion.span
              key={total.toFixed(2)}
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="font-mono text-[17px] leading-snug font-semibold tracking-[-0.02em] text-[var(--apple-blue)]"
            >
              {total.toLocaleString(locale, {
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
