"use client";

import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Input } from "@/components/ui/input";

export default function InvestmentCalculator() {
  const [monthlyInvestment, setMonthlyInvestment] = useState<number>(1000);
  const [growthRate, setGrowthRate] = useState<number>(12);
  const [duration, setDuration] = useState<number>(5);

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
            الاستثمار الشهري (ج.م)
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
            معدل النمو السنوي (%)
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
            المدة (سنوات)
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
        <div className="rounded-xl border border-border/50 bg-muted/30 p-4 text-center">
          <p className="text-xs text-muted-foreground">إجمالي الاستثمار</p>
          <p className="mt-1 font-mono text-lg font-bold text-foreground">
            {totalInvested.toLocaleString("ar-EG")} ج.م
          </p>
        </div>
        <div className="rounded-xl border border-gold/20 bg-gold/5 p-4 text-center">
          <p className="text-xs text-muted-foreground">المجمع (المرابحة)</p>
          <p className="mt-1 font-mono text-lg font-bold text-gold">
            {finalRow?.compoundTotal.toLocaleString("ar-EG")} ج.م
          </p>
        </div>
        <div className="rounded-xl border border-border/50 bg-muted/30 p-4 text-center">
          <p className="text-xs text-muted-foreground">البسيط</p>
          <p className="mt-1 font-mono text-lg font-bold text-foreground">
            {finalRow?.simpleTotal.toLocaleString("ar-EG")} ج.م
          </p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border/50">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border/50 bg-muted/30">
              <th className="px-4 py-3 text-start font-medium text-muted-foreground">
                السنة
              </th>
              <th className="px-4 py-3 text-start font-medium text-muted-foreground">
                المجمع - الإجمالي
              </th>
              <th className="px-4 py-3 text-start font-medium text-muted-foreground">
                المجمع - الربح
              </th>
              <th className="px-4 py-3 text-start font-medium text-muted-foreground">
                البسيط - الإجمالي
              </th>
              <th className="px-4 py-3 text-start font-medium text-muted-foreground">
                البسيط - الربح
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
                  className="border-b border-border/30 last:border-b-0 hover:bg-muted/20"
                >
                  <td className="px-4 py-3 font-medium text-foreground">
                    {row.year}
                  </td>
                  <td className="px-4 py-3 font-mono text-gold">
                    {row.compoundTotal.toLocaleString("ar-EG")} ج.م
                  </td>
                  <td className="px-4 py-3 font-mono text-emerald-400">
                    +{row.compoundProfit.toLocaleString("ar-EG")} ج.م
                  </td>
                  <td className="px-4 py-3 font-mono text-foreground">
                    {row.simpleTotal.toLocaleString("ar-EG")} ج.م
                  </td>
                  <td className="px-4 py-3 font-mono text-emerald-400">
                    +{row.simpleProfit.toLocaleString("ar-EG")} ج.م
                  </td>
                </motion.tr>
              ))}
            </AnimatePresence>
          </tbody>
        </table>
      </div>

      {finalRow && (
        <div className="rounded-xl border border-gold/20 bg-gold/5 p-4 text-center">
          <p className="text-xs text-muted-foreground">
            الفرق بين المجمع والبسيط بعد {duration} سنوات
          </p>
          <p className="mt-1 font-mono text-lg font-bold text-gold">
            +{(finalRow.compoundTotal - finalRow.simpleTotal).toLocaleString("ar-EG")}{" "}
            ج.م
          </p>
        </div>
      )}
    </div>
  );
}
