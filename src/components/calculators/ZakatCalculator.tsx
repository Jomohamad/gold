"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Loader2, Plus, Trash2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/language-context";
import { useCurrentUser } from "@/hooks/use-user";
import { usePortfolio } from "@/hooks/use-portfolio";
import type { ZakatBasis, ZakatResult } from "@/lib/zakat";

interface Props {
  prices: Record<string, { buy: number; sell: number }>;
}

interface ItemRow {
  key: string;
  label: string;
  karat: number;
  weight: string;
  personalUse: boolean;
}

const KARATS = [24, 22, 21, 18, 14, 12, 10, 9, 8];

let rowCounter = 0;
function nextKey() {
  rowCounter += 1;
  return `zakat-row-${rowCounter}`;
}

export default function ZakatCalculator({ prices }: Props) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const { data: user } = useCurrentUser();
  const portfolio = usePortfolio(Boolean(user));

  const [items, setItems] = useState<ItemRow[]>([
    { key: nextKey(), label: "", karat: 21, weight: "", personalUse: false },
  ]);
  const [basis, setBasis] = useState<ZakatBasis>("resale");
  const [hawl, setHawl] = useState(false);
  const [includeJewelry, setIncludeJewelry] = useState(true);
  const [result, setResult] = useState<ZakatResult | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const pricesAvailable = useMemo(
    () => Object.values(prices).some((price) => price.buy > 0 || price.sell > 0),
    [prices]
  );

  const updateItem = (key: string, patch: Partial<ItemRow>) => {
    setItems((current) =>
      current.map((item) => (item.key === key ? { ...item, ...patch } : item))
    );
    setResult(null);
  };

  const addItem = () => {
    if (items.length >= 50) return;
    setItems((current) => [
      ...current,
      { key: nextKey(), label: "", karat: 21, weight: "", personalUse: false },
    ]);
    setResult(null);
  };

  const removeItem = (key: string) => {
    setItems((current) => (current.length === 1 ? current : current.filter((item) => item.key !== key)));
    setResult(null);
  };

  const loadPortfolio = () => {
    const holdings = portfolio.data?.holdings ?? [];
    if (holdings.length === 0) return;
    setItems(
      holdings.map((holding) => ({
        key: nextKey(),
        label: holding.name || holding.brand,
        karat: holding.karat,
        weight: String(holding.weight_grams * (holding.quantity || 1)),
        personalUse: false,
      }))
    );
    setResult(null);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setResult(null);

    const payloadItems = items
      .map((item) => ({
        label: item.label.trim(),
        karat: item.karat,
        weight_grams: Number(item.weight),
        personal_use: item.personalUse,
      }))
      .filter((item) => Number.isFinite(item.weight_grams) && item.weight_grams > 0);

    if (payloadItems.length === 0) {
      setError(isAr ? "أدخل وزنًا صحيحًا لمقتنى واحد على الأقل." : "Enter a valid weight for at least one item.");
      return;
    }

    setPending(true);
    try {
      const response = await fetch("/api/zakat/calculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: payloadItems,
          basis,
          hawl_completed: hawl,
          include_personal_jewelry: includeJewelry,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error((data as { error?: string }).error ?? "Request failed");
      }
      setResult(data as ZakatResult);
    } catch (requestError) {
      setError(
        requestError instanceof Error && requestError.message
          ? requestError.message
          : isAr
            ? "تعذّر حساب الزكاة."
            : "Could not calculate Zakat."
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="space-y-5">
      <p className="text-sm leading-relaxed text-muted-foreground">
        {isAr
          ? "أدخل كل ما تملكه من ذهب (سبائك، عملات، مشغولات) بالوزن والعيار. يُحوَّل الوزن إلى ذهب خالص (الوزن × العيار ÷ 24) وتُقارن النتيجة بالنصاب. الحاسبة تقديرية وليست فتوى شخصية."
          : "Enter every gold item you own (bars, coins, jewellery) with its weight and karat. The weight is converted to pure gold (weight × karat ÷ 24) and compared with the nisab. This calculator is an estimate, not a personal fatwa."}
      </p>

      {!pricesAvailable && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-600 dark:text-amber-400">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            {isAr
              ? "أسعار الذهب الحية غير متاحة حاليًا، لذلك لا يمكن حساب القيمة النقدية. أعد المحاولة بعد تحديث الأسعار."
              : "Live gold prices are currently unavailable, so the cash value cannot be computed. Try again after prices refresh."}
          </span>
        </div>
      )}

      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-3">
          {items.map((item, index) => (
            <div
              key={item.key}
              className="grid gap-2 rounded-lg border border-border bg-muted/20 p-3 sm:grid-cols-[1.4fr_0.7fr_1fr_auto]"
            >
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-muted-foreground">
                  {isAr ? `الوصف (${index + 1})` : `Description (${index + 1})`}
                </span>
                <Input
                  value={item.label}
                  onChange={(event) => updateItem(item.key, { label: event.target.value })}
                  placeholder={isAr ? "مثال: سبيكة أو حلي" : "e.g. bar or jewellery"}
                  maxLength={120}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-muted-foreground">{isAr ? "العيار" : "Karat"}</span>
                <select
                  className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                  value={item.karat}
                  onChange={(event) => updateItem(item.key, { karat: Number(event.target.value) })}
                >
                  {KARATS.map((karat) => (
                    <option key={karat} value={karat}>
                      {karat}K
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-muted-foreground">
                  {isAr ? "الوزن (جرام)" : "Weight (g)"}
                </span>
                <Input
                  type="number"
                  min="0"
                  step="0.001"
                  inputMode="decimal"
                  value={item.weight}
                  onChange={(event) => updateItem(item.key, { weight: event.target.value })}
                  placeholder="0.000"
                />
              </label>
              <div className="flex items-end gap-2">
                <label className="flex h-8 items-center gap-1.5 text-[11px] text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={item.personalUse}
                    onChange={(event) =>
                      updateItem(item.key, { personalUse: event.target.checked })
                    }
                  />
                  {isAr ? "للاستخدام الشخصي" : "Personal use"}
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="text-destructive hover:text-destructive"
                  onClick={() => removeItem(item.key)}
                  disabled={items.length === 1}
                  aria-label={isAr ? "حذف السطر" : "Remove row"}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={addItem} disabled={items.length >= 50}>
            <Plus className="size-4" />
            {isAr ? "إضافة مقتنى" : "Add item"}
          </Button>
          {user && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadPortfolio}
              disabled={(portfolio.data?.holdings.length ?? 0) === 0}
              title={
                isAr
                  ? "تعبئة الأسطر من مقتنيات محفظتك"
                  : "Fill the rows from your portfolio holdings"
              }
            >
              <Wallet className="size-4" />
              {isAr ? "استخدم محفظتي" : "Use my portfolio"}
            </Button>
          )}
          {user && (portfolio.data?.holdings.length ?? 0) === 0 && (
            <Link href="/portfolio" className="text-xs text-[var(--apple-blue)] hover:underline">
              {isAr ? "أضف مقتنيات إلى محفظتك أولًا" : "Add holdings to your portfolio first"}
            </Link>
          )}
        </div>

        <div className="grid gap-3 rounded-lg border border-border bg-muted/20 p-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-muted-foreground">
              {isAr ? "أساس التقييم" : "Valuation basis"}
            </span>
            <select
              className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
              value={basis}
              onChange={(event) => {
                setBasis(event.target.value as ZakatBasis);
                setResult(null);
              }}
            >
              <option value="resale">
                {isAr ? "سعر إعادة البيع السوقي (أكثر تحفظًا)" : "Market resale price (more conservative)"}
              </option>
              <option value="retail">
                {isAr ? "سعر البيع للعميل (سعر الاستبدال)" : "Retail price (replacement)"}
              </option>
            </select>
          </label>

          <label className="flex items-center gap-2 pt-5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={includeJewelry}
              onChange={(event) => {
                setIncludeJewelry(event.target.checked);
                setResult(null);
              }}
            />
            {isAr ? "تضمين الحلي للاستخدام الشخصي" : "Include personal-use jewellery"}
          </label>

          <label className="flex items-center gap-2 pt-5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={hawl}
              onChange={(event) => {
                setHawl(event.target.checked);
                setResult(null);
              }}
            />
            {isAr ? "مضى على ملكيته حول قمري كامل" : "Owned for a full lunar year (hawl)"}
          </label>
        </div>

        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {isAr
            ? "الافتراضي: النصاب 85 جرامًا من الذهب الخالص عيار 24، والمعدل 2.5% سنويًا. النصاب والمعدل يحددهما الموقع من لوحة الإدارة. الحلي المستخدمة شخصيًا محل خلاف بين العلماء؛ لا تُستبعد تلقائيًا، بل اختر تضمينها أو استبعادها. استشر عالمًا مؤهلًا لحالتك."
            : "Defaults: nisab is 85 grams of pure 24K gold and the rate is 2.5% per year. Both are set by the site from the admin dashboard. Scholars differ on personal-use jewellery, so it is never excluded automatically — choose to include or exclude it. Consult a qualified scholar for your situation."}
        </p>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <Button type="submit" disabled={pending || !pricesAvailable}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          {isAr ? "احسب الزكاة" : "Calculate Zakat"}
        </Button>
      </form>

      {result && (
        <div className="space-y-4 rounded-lg border border-[var(--apple-blue)]/30 bg-[var(--apple-paper-frost)] p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <ResultCell
              label={isAr ? "الوزن الإجمالي" : "Total weight"}
              value={`${formatNumber(result.totalWeightGrams, lang)} ${isAr ? "جم" : "g"}`}
            />
            <ResultCell
              label={isAr ? "الذهب الخالص" : "Pure gold equivalent"}
              value={`${formatNumber(result.totalPureGrams, lang)} ${isAr ? "جم" : "g"}`}
            />
            <ResultCell
              label={isAr ? "النصاب" : "Nisab"}
              value={`${formatNumber(result.config.nisabGrams, lang)} ${isAr ? "جم خالص" : "g pure"}`}
            />
            <ResultCell
              label={isAr ? "المعدل" : "Rate"}
              value={`${formatNumber(result.config.ratePercent, lang)}%`}
            />
          </div>

          {!result.complete && (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-600 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <span>
                {isAr
                  ? `تعذّر تقييم ${result.missingPrices} مقتنى لعدم توفر سعره؛ لذلك لا تُعرض قيمة نقدية أو زكاة مستحقة.`
                  : `${result.missingPrices} item(s) could not be priced, so no cash value or amount due is shown.`}
              </span>
            </div>
          )}

          {result.excludedPersonalItems > 0 && (
            <p className="text-xs text-muted-foreground">
              {isAr
                ? `تم استبعاد ${result.excludedPersonalItems} مقتنى للاستخدام الشخصي بناءً على اختيارك.`
                : `${result.excludedPersonalItems} personal-use item(s) were excluded based on your choice.`}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <ResultCell
              label={isAr ? "القيمة الزكوية" : "Zakatable value"}
              value={
                result.zakatableValue !== null
                  ? `${formatNumber(result.zakatableValue, lang)} ${isAr ? "ج.م" : "EGP"}`
                  : isAr
                    ? "غير متاح"
                    : "N/A"
              }
            />
            <ResultCell
              label={isAr ? "الزكاة المستحقة" : "Zakat due"}
              value={
                result.dueAmount !== null
                  ? `${formatNumber(result.dueAmount, lang)} ${isAr ? "ج.م" : "EGP"}`
                  : isAr
                    ? "غير متاح"
                    : "N/A"
              }
              strong
            />
          </div>

          {result.complete && !result.eligible && (
            <p className="text-xs text-muted-foreground">
              {isAr
                ? "الذهب الخالص أقل من النصاب، فلا تجب الزكاة في هذه الحالة."
                : "The pure-gold total is below the nisab, so no Zakat is due in this case."}
            </p>
          )}
          {result.complete && result.eligible && !result.hawlCompleted && (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              {isAr
                ? "بلغ مالك النصاب، لكنك لم تؤكد مرور الحول. المبلغ المحسوب بالنسب يظهر أعلاه، ولا يصبح مستحقًا حتى يكتمل الحول."
                : "Your holdings reached the nisab, but you have not confirmed the hawl. The amount at the rate is shown above and becomes due only once the lunar year completes."}
            </p>
          )}
          {result.complete && result.eligible && result.hawlCompleted && (
            <p className="text-xs text-muted-foreground">
              {isAr
                ? "المبلغ أعلاه تقديري بناءً على الأسعار الحية والنصاب المعلن. راجع عالمًا مؤهلًا قبل الإخراج."
                : "The amount above is an estimate based on live prices and the published nisab. Consult a qualified scholar before paying."}
            </p>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-1.5 text-start font-medium">{isAr ? "المقتنى" : "Item"}</th>
                  <th className="py-1.5 text-start font-medium">{isAr ? "الوزن" : "Weight"}</th>
                  <th className="py-1.5 text-start font-medium">{isAr ? "خالص" : "Pure"}</th>
                  <th className="py-1.5 text-start font-medium">{isAr ? "سعر الجرام" : "Price/g"}</th>
                  <th className="py-1.5 text-start font-medium">{isAr ? "القيمة" : "Value"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {result.items.map((item, index) => (
                  <tr key={`${item.label}-${index}`}>
                    <td className="py-1.5">
                      <span className="text-foreground">{item.label || (isAr ? "بدون وصف" : "No description")}</span>
                      <span className="ms-1 text-xs text-muted-foreground">({item.karat}K)</span>
                      {item.priceSource === "derived" && (
                        <span className="ms-1 text-[10px] text-amber-500">
                          {isAr ? "سعر مشتق" : "derived"}
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 text-muted-foreground" dir="ltr">
                      {formatNumber(item.weightGrams, lang)}g
                    </td>
                    <td className="py-1.5 text-muted-foreground" dir="ltr">
                      {formatNumber(item.pureGrams, lang)}g
                    </td>
                    <td className="py-1.5 text-muted-foreground" dir="ltr">
                      {item.pricePerGram !== null ? formatNumber(item.pricePerGram, lang) : "—"}
                    </td>
                    <td className="py-1.5 font-medium text-foreground" dir="ltr">
                      {item.value !== null ? formatNumber(item.value, lang) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function ResultCell({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={strong ? "text-[21px] leading-snug font-semibold tracking-[-0.02em] text-[var(--apple-blue)]" : "font-semibold text-foreground"} dir="ltr">
        {value}
      </p>
    </div>
  );
}

function formatNumber(value: number | null | undefined, lang: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(lang === "ar" ? "ar-EG" : "en-US", {
    maximumFractionDigits: 2,
  }).format(value);
}
