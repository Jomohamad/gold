"use client";

import { useState, useMemo, useCallback } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";

const UNITS = [
  { key: "gram", grams: 1 },
  { key: "troyOunce", grams: 31.1034768 },
  { key: "tola", grams: 11.6638038 },
] as const;

type UnitKey = (typeof UNITS)[number]["key"];

function formatResult(value: number, locale: string): string {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  let max = 8;
  if (abs >= 10000) max = 2;
  else if (abs >= 1000) max = 3;
  else if (abs >= 100) max = 4;
  else if (abs >= 10) max = 6;
  const rounded = parseFloat(value.toFixed(max));
  return rounded.toLocaleString(locale, { maximumFractionDigits: max });
}

export default function GoldWeightConverter() {
  const { lang, t } = useLanguage();
  const locale = lang === "ar" ? "ar-EG" : "en-US";

  const [amount, setAmount] = useState<string>("1");
  const [fromUnit, setFromUnit] = useState<UnitKey>("gram");
  const [toUnit, setToUnit] = useState<UnitKey>("troyOunce");

  const from = UNITS.find((u) => u.key === fromUnit)!;
  const to = UNITS.find((u) => u.key === toUnit)!;

  const numeric = useMemo(() => {
    const trimmed = amount.trim();
    if (trimmed === "") return null;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return NaN;
    return parsed;
  }, [amount]);

  const result = useMemo(() => {
    if (numeric === null) return null;
    if (Number.isNaN(numeric)) return NaN;
    return (numeric * from.grams) / to.grams;
  }, [numeric, from, to]);

  const swap = useCallback(() => {
    setFromUnit(toUnit);
    setToUnit(fromUnit);
  }, [fromUnit, toUnit]);

  const unitLabel = (key: UnitKey) => t(`weightUnit.${key}`);

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <label className="text-sm font-medium text-foreground">{t("calc.weightAmount")}</label>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="w-full rounded-lg border border-input bg-background px-3 py-2.5 font-mono text-base text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">{t("calc.weightFrom")}</label>
          <div className="grid grid-cols-3 gap-2">
            {UNITS.map((u) => (
              <button
                key={u.key}
                type="button"
                onClick={() => setFromUnit(u.key)}
                className={`rounded-lg border px-2 py-2 text-center text-xs font-medium transition-all sm:text-sm ${
                  fromUnit === u.key
                    ? "border-[var(--apple-blue)]/60 bg-secondary text-[var(--apple-blue)]"
                    : "border-border bg-transparent text-muted-foreground hover:border-border hover:text-foreground"
                }`}
              >
                {unitLabel(u.key)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={swap}
            aria-label={t("calc.weightSwap")}
            className="shrink-0"
          >
            <ArrowLeftRight className="size-4" />
          </Button>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">{t("calc.weightTo")}</label>
          <div className="grid grid-cols-3 gap-2">
            {UNITS.map((u) => (
              <button
                key={u.key}
                type="button"
                onClick={() => setToUnit(u.key)}
                className={`rounded-lg border px-2 py-2 text-center text-xs font-medium transition-all sm:text-sm ${
                  toUnit === u.key
                    ? "border-[var(--apple-blue)]/60 bg-secondary text-[var(--apple-blue)]"
                    : "border-border bg-transparent text-muted-foreground hover:border-border hover:text-foreground"
                }`}
              >
                {unitLabel(u.key)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-[var(--apple-blue)]/20 bg-[var(--apple-paper-frost)] p-4 text-center">
        <p className="text-sm text-muted-foreground">{t("calc.weightResult")}</p>
        <AnimatePresence mode="wait">
          <motion.p
            key={result === null || Number.isNaN(result) ? "empty" : result.toFixed(8)}
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="font-mono text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[var(--apple-blue)]"
          >
            {Number.isNaN(result)
              ? t("calc.weightInvalid")
              : result !== null
                ? `${formatResult(result, locale)} ${unitLabel(toUnit)}`
                : "\u00A0"}
          </motion.p>
        </AnimatePresence>
      </div>
    </div>
  );
}
