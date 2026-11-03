"use client";

import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/language-context";

export default function InvestmentCalculator() {
  const [monthlyInvestment, setMonthlyInvestment] = useState<number>(1000);
  const [growthRate, setGrowthRate] = useState<number>(12);
  const [duration, setDuration] = useState<number>(5);
  const { lang, t } = useLanguage();
  const locale = lang === "ar" ? "ar-EG" : "en-US";

  const breakdown = useMemo(() => {
    const rows: {
      year: number;
      compoundTotal: number;
      simpleTotal: number;
      compoundProfit: number;
      simpleProfit: number;
    }[] = [];

    const annualRate = growthRate / 100;
    const monthlyRate = annualRate / 12;

    let compoundBalance = 0;
    let simpleBalance = 0;

    for (let year = 1; year <= duration; year++) {
      for (let month = 0; month < 12; month++) {
        compoundBalance =
          compoundBalance * (1 + monthlyRate) + monthlyInvestment;
        simpleBalance += monthlyInvestment + monthlyInvestment * annualRate * (1 / 12);
      }

      const totalInvested = monthlyInvestment * 12 * year;
      rows.push({
        year,
        compoundTotal: Math.round(compoundBalance),
        simpleTotal: Math.round(simpleBalance),
        compoundProfit: Math.round(compoundBalance - totalInvested),
        simpleProfit: Math.round(simpleBalance - totalInvested),
      });
    }

    return rows;
  }, [monthlyInvestment, growthRate, duration]);

  const finalRow = breakdown[breakdown.length - 1];
  const totalInvested = monthlyInvestment * 12 * duration;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">
            {t("invest.monthly")}
          </label>
          <Input
            type="number"
            min="1"
            value={monthlyInvestment}
            onChange={(e) =>
              setMonthlyInvestment(Number(e.target.value) || 1)
            }
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">
            {t("invest.growth")}
          </label>
          <Input
            type="number"
            min="0"
            max="100"
            step="0.5"
            value={growthRate}
            onChange={(e) => setGrowthRate(Number(e.target.value) || 0)}
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">
            {t("invest.duration")}
          </label>
          <Input
            type="number"
            min="1"
            max="50"
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value) || 1)}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-muted/30 p-4 text-center">
          <p className="text-xs text-muted-foreground">{t("invest.totalInvested")}</p>
          <p className="mt-1 font-mono text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
            {totalInvested.toLocaleString(locale)} {t("common.currency")}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--apple-blue)]/20 bg-[var(--apple-paper-frost)] p-4 text-center">
          <p className="text-xs text-muted-foreground">{t("invest.compound")}</p>
          <p className="mt-1 font-mono text-[17px] leading-snug font-semibold tracking-[-0.02em] text-[var(--apple-blue)]">
            {finalRow?.compoundTotal.toLocaleString(locale)} {t("common.currency")}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-muted/30 p-4 text-center">
          <p className="text-xs text-muted-foreground">{t("invest.simple")}</p>
          <p className="mt-1 font-mono text-[17px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
            {finalRow?.simpleTotal.toLocaleString(locale)} {t("common.currency")}
          </p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th className="px-4 py-3 text-start font-medium text-muted-foreground">
                {t("invest.tableYear")}
              </th>
              <th className="px-4 py-3 text-start font-medium text-muted-foreground">
                {t("invest.tableCompoundTotal")}
              </th>
              <th className="px-4 py-3 text-start font-medium text-muted-foreground">
                {t("invest.tableCompoundProfit")}
              </th>
              <th className="px-4 py-3 text-start font-medium text-muted-foreground">
                {t("invest.tableSimpleTotal")}
              </th>
              <th className="px-4 py-3 text-start font-medium text-muted-foreground">
                {t("invest.tableSimpleProfit")}
              </th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence>
              {breakdown.map((row, i) => (
                <motion.tr
                  key={row.year}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="border-b border-border last:border-b-0 hover:bg-muted/20"
                >
                  <td className="px-4 py-3 font-medium text-foreground">
                    {row.year}
                  </td>
                  <td className="px-4 py-3 font-mono text-[var(--apple-blue)]">
                    {row.compoundTotal.toLocaleString(locale)} {t("common.currency")}
                  </td>
                  <td className="px-4 py-3 font-mono text-emerald-400">
                    +{row.compoundProfit.toLocaleString(locale)} {t("common.currency")}
                  </td>
                  <td className="px-4 py-3 font-mono text-foreground">
                    {row.simpleTotal.toLocaleString(locale)} {t("common.currency")}
                  </td>
                  <td className="px-4 py-3 font-mono text-emerald-400">
                    +{row.simpleProfit.toLocaleString(locale)} {t("common.currency")}
                  </td>
                </motion.tr>
              ))}
            </AnimatePresence>
          </tbody>
        </table>
      </div>

      {finalRow && (
        <div className="rounded-xl border border-[var(--apple-blue)]/20 bg-[var(--apple-paper-frost)] p-4 text-center">
          <p className="text-xs text-muted-foreground">
            {t("invest.diffTitle")} {duration} {t("invest.years")}
          </p>
          <p className="mt-1 font-mono text-[17px] leading-snug font-semibold tracking-[-0.02em] text-[var(--apple-blue)]">
            +{(finalRow.compoundTotal - finalRow.simpleTotal).toLocaleString(locale)}{" "}
            {t("common.currency")}
          </p>
        </div>
      )}
    </div>
  );
}
