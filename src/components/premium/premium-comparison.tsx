"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";

const TROY_OZ_GRAMS = 31.1034768;

interface Props {
  prices: Record<string, { buy: number; sell: number }>;
}

interface MetalsData {
  goldPerOzUsd?: number;
  usdEgp?: number;
  updated_at?: string;
  source?: string;
  [key: string]: unknown;
}

export default function PremiumComparison({ prices }: Props) {
  const { lang, t } = useLanguage();
  const isAr = lang === "ar";

  const { data } = useQuery<{ metals: MetalsData; localUpdated?: string }>({
    queryKey: ["international-metals"],
    queryFn: async () => {
      const res = await api.get("/market/international");
      return res.data;
    },
    refetchInterval: 120000,
  });

  const calc = useMemo(() => {
    const m = data?.metals;
    if (!m) return null;
    const goldPerOzUsd = Number(m.goldPerOzUsd || 0);
    const usdEgp = Number(m.usdEgp || 0);
    if (goldPerOzUsd <= 0 || usdEgp <= 0) return null;
    const intlPerGramUsd = goldPerOzUsd / TROY_OZ_GRAMS;
    const intlPerGramEgpPure = intlPerGramUsd * usdEgp;
    const local24Sell = prices["24K"]?.sell || 0;
    const localSellComparable = local24Sell; // 24K pure
    const premiumEgp = localSellComparable - intlPerGramEgpPure;
    const premiumPct = intlPerGramEgpPure > 0 ? (premiumEgp / intlPerGramEgpPure) * 100 : 0;
    return {
      intlPerGramEgpPure,
      local24Sell,
      premiumEgp,
      premiumPct,
      goldPerOzUsd,
      usdEgp,
      updatedAt: m.updated_at,
      source: m.source,
    };
  }, [data, prices]);

  const chartData = useMemo(() => {
    if (!calc) return [];
    return [
      { name: isAr ? "دولي مكافئ" : "Intl. equiv.", value: Math.round(calc.intlPerGramEgpPure) },
      { name: isAr ? "محلي 24ق" : "Local 24K", value: Math.round(calc.local24Sell) },
    ];
  }, [calc, isAr]);

  if (!calc) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("calc.premiumTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{isAr ? "بيانات دولية غير متاحة حالياً" : "International data unavailable at this time"}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("calc.premiumTitle")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("calc.premiumSubtitle")}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-border p-3">
            <p className="text-xs text-muted-foreground">{isAr ? "سعر أونصة XAU بالدولار" : "Gold/oz (USD)"}</p>
            <p className="text-[17px] leading-snug font-semibold tracking-[-0.02em]">{calc.goldPerOzUsd.toFixed(2)}</p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <p className="text-xs text-muted-foreground">USD/EGP</p>
            <p className="text-[17px] leading-snug font-semibold tracking-[-0.02em]">{calc.usdEgp.toFixed(4)}</p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <p className="text-xs text-muted-foreground">{t("calc.premiumInternat")}</p>
            <p className="text-[17px] leading-snug font-semibold tracking-[-0.02em]">{Math.round(calc.intlPerGramEgpPure)} EGP/g</p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <p className="text-xs text-muted-foreground">{isAr ? "سوق مصري 24 قيراط" : "Egypt local 24K"}</p>
            <p className="text-[17px] leading-snug font-semibold tracking-[-0.02em] text-[var(--apple-blue)]">{Math.round(calc.local24Sell)} EGP/g</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-[var(--apple-blue)]/40 bg-[var(--apple-paper-frost)] p-3">
            <p className="text-xs text-muted-foreground">{isAr ? "العلاوة (ج.م)" : "Premium (EGP/g)"}</p>
            <p className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-[var(--apple-blue)]">{Math.round(calc.premiumEgp)} EGP</p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <p className="text-xs text-muted-foreground">{isAr ? "نسبة العلاوة %" : "Premium %"}</p>
            <p className="text-[21px] leading-snug font-semibold tracking-[-0.02em]">{calc.premiumPct.toFixed(2)}%</p>
          </div>
        </div>
        <div className="h-48 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <XAxis dataKey="name" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="value" fill="#0071e3" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-muted-foreground">{t("calc.premiumDisclaimer")}</p>
        <p className="text-xs text-muted-foreground">
          {isAr ? "المصدر" : "Source"}: {calc.source || "fawazahmed0/currency-api"} · {isAr ? "آخر تحديث" : "Updated"}: {calc.updatedAt ? new Date(calc.updatedAt).toLocaleString(isAr ? "ar-EG" : "en-US") : "-"}
        </p>
      </CardContent>
    </Card>
  );
}
