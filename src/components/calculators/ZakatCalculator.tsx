"use client";

import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";

interface Props {
  prices: Record<string, { buy: number; sell: number }>;
}

export default function ZakatCalculator({ prices }: Props) {
  const { lang, t } = useLanguage();
  const isAr = lang === "ar";
  const [weight24, setWeight24] = useState<string>("0");
  const [weight21, setWeight21] = useState<string>("0");
  const [weight18, setWeight18] = useState<string>("0");
  const [nisabGram24, setNisabGram24] = useState<string>("85");
  const [includeJewelry, setIncludeJewelry] = useState<boolean>(true);

  const nisabValue = useMemo(() => {
    const n = parseFloat(nisabGram24) || 0;
    const p = prices["24K"]?.sell || 0;
    return n * p;
  }, [nisabGram24, prices]);

  const totalEligible = useMemo(() => {
    const w24 = parseFloat(weight24) || 0;
    const w21 = parseFloat(weight21) || 0;
    const w18 = parseFloat(weight18) || 0;
    const p24 = prices["24K"]?.sell || 0;
    const p21 = prices["21K"]?.sell || 0;
    const p18 = prices["18K"]?.sell || 0;
    let sum = w24 * p24 + w21 * p21 + w18 * p18;
    if (!includeJewelry) sum = w24 * p24; // conservative
    return sum;
  }, [weight24, weight21, weight18, prices, includeJewelry]);

  const zakatDue = useMemo(() => {
    if (totalEligible < nisabValue) return 0;
    return totalEligible * 0.025;
  }, [totalEligible, nisabValue]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("calc.zakatTitle")}</CardTitle>
        <p className="text-sm text-muted-foreground">{isAr ? "يتم احتساب الزكاة على الأصل النقدي للذهب إن تجاوز النصاب. هذا تقدير أولي فقط." : "This is a preliminary estimate. Rulings may vary; consult a qualified scholar."}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <label className="text-sm font-medium">24K {isAr ? "(جرام)" : "(g)"}</label>
            <Input value={weight24} onChange={(e) => setWeight24(e.target.value)} placeholder="0" />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">21K {isAr ? "(جرام)" : "(g)"}</label>
            <Input value={weight21} onChange={(e) => setWeight21(e.target.value)} placeholder="0" />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">18K {isAr ? "(جرام)" : "(g)"}</label>
            <Input value={weight18} onChange={(e) => setWeight18(e.target.value)} placeholder="0" />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-sm font-medium">{isAr ? "نصاب الزكاة (جرام ذهب عيار 24)" : "Nisab (24K gold g)"}</label>
            <Input value={nisabGram24} onChange={(e) => setNisabGram24(e.target.value)} />
            <p className="text-xs text-muted-foreground">{isAr ? "قيمة النصاب" : "Nisab value"}: {Math.round(nisabValue).toLocaleString("en-US")} EGP</p>
          </div>
          <div className="flex items-center gap-2 pt-6">
            <input id="j" type="checkbox" checked={includeJewelry} onChange={(e) => setIncludeJewelry(e.target.checked)} />
            <label htmlFor="j" className="text-sm">{isAr ? "تضمين الحلي حسب التقييم" : "Include jewelry (approximate)"}</label>
          </div>
        </div>
        <div className="rounded-lg border border-border p-3">
          <p className="text-sm text-muted-foreground">{isAr ? "إجمالي الأصول المؤهلة" : "Eligible assets"}</p>
          <p className="text-2xl font-bold">{Math.round(totalEligible).toLocaleString("en-US")} EGP</p>
          <p className="mt-2 text-sm text-muted-foreground">{isAr ? "الزكاة المستحقة (2.5%)" : "Zakat due (2.5%)"}</p>
          <p className="text-2xl font-bold text-gold">{Math.round(zakatDue).toLocaleString("en-US")} EGP</p>
          <p className="mt-2 text-xs text-muted-foreground">{isAr ? "هذا تقدير أولي فقط، ولا يُعد فتوى دينية شخصية." : "Preliminary estimate only. Not a personal religious ruling."}</p>
        </div>
      </CardContent>
    </Card>
  );
}
