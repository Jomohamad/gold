"use client";

import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { KARATS } from "@/types";

interface GoldCalculatorProps {
  sellPrice: number;
}

export default function GoldCalculator({ sellPrice }: GoldCalculatorProps) {
  const [weight, setWeight] = useState<number>(1);
  const [karatValue, setKaratValue] = useState<string>("21K");

  const selectedKarat = useMemo(
    () => KARATS.find((k) => k.karat === karatValue) ?? KARATS[2],
    [karatValue]
  );

  const total = useMemo(
    () => weight * (selectedKarat.purity / 100) * sellPrice,
    [weight, selectedKarat, sellPrice]
  );

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium text-foreground">
            الوزن (جرام)
          </label>
          <span className="font-mono text-sm text-gold">{weight} جرام</span>
        </div>
        <input
          type="range"
          min="0.1"
          max="500"
          step="0.1"
          value={weight}
          onChange={(e) => setWeight(Number(e.target.value))}
          className="w-full accent-gold"
        />
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>0.1 جرام</span>
          <span>500 جرام</span>
        </div>
      </div>

      <div className="space-y-3">
        <label className="text-sm font-medium text-foreground">العيار</label>
        <div className="grid grid-cols-4 gap-2">
          {KARATS.filter((k) => ["24K", "22K", "21K", "18K"].includes(k.karat)).map(
            (k) => (
              <button
                key={k.karat}
                onClick={() => setKaratValue(k.karat)}
                className={`rounded-lg border px-3 py-2 text-sm font-medium transition-all ${
                  karatValue === k.karat
                    ? "border-gold/60 bg-gold/15 text-gold"
                    : "border-border/50 bg-transparent text-muted-foreground hover:border-border hover:text-foreground"
                }`}
              >
                {k.karat}
              </button>
            )
          )}
        </div>
      </div>

      <div className="rounded-xl border border-border/50 bg-muted/30 p-4">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">النقاء</span>
          <span className="text-sm font-semibold text-foreground">
            {selectedKarat.purity}%
          </span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
          <motion.div
            className="h-full rounded-full bg-gradient-to-r from-gold-dark to-gold"
            initial={{ width: 0 }}
            animate={{ width: `${selectedKarat.purity}%` }}
            transition={{ duration: 0.5, ease: "easeOut" }}
          />
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-border/50 bg-muted/30 p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">سعر الغرام</span>
          <span className="text-foreground">
            {sellPrice.toLocaleString("ar-EG")} ج.م
          </span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">الوزن</span>
          <span className="text-foreground">{weight} جرام</span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">النقاء</span>
          <span className="text-foreground">{selectedKarat.purity}%</span>
        </div>
        <div className="my-2 border-t border-border/50" />
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-foreground">الإجمالي</span>
          <AnimatePresence mode="wait">
            <motion.span
              key={total.toFixed(2)}
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="font-mono text-lg font-bold text-gold"
            >
              {total.toLocaleString("ar-EG", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{" "}
              ج.م
            </motion.span>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
