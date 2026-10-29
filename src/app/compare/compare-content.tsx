"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import {
  AlertTriangle,
  GitCompareArrows,
  Info,
  Loader2,
  Plus,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useGoldPrices } from "@/hooks/use-gold";
import {
  useManufacturers,
  type ManufacturerWithProducts,
} from "@/hooks/use-manufacturers";
import { useLanguage } from "@/contexts/language-context";
import { CURRENCIES, type GoldPrice, type PriceHistory } from "@/types";
import {
  buildCompareChart,
  buildCompareRow,
  compareItemId,
  COMPARE_PERIODS,
  periodByKey,
  type CompareItem,
  type CompareItemOption,
  type CompareMode,
  type CompareRow,
} from "@/lib/compare";
import { parseTimestamp } from "@/lib/daily-report-core";
import { cn } from "@/lib/utils";

interface CurrencyHistoryPoint {
  date: string;
  rates: Record<string, number>;
}

interface CurrencyBundle {
  rates: Record<string, number>;
  points: CurrencyHistoryPoint[];
  fetchedAt: string | null;
}

interface CurrencyApiResponse {
  rates?: Record<string, number>;
  points?: CurrencyHistoryPoint[];
  fetchedAt?: string;
  error?: string;
}

const COLORS = ["#FBBF24", "#3B82F6", "#10B981", "#F97316", "#A855F7", "#EF4444"];
const MAX_ITEMS = 6;
const DEFAULT_ITEMS = [compareItemId("gold", "21K"), compareItemId("gold", "24K")];

const PERIOD_KEYS: Record<string, string> = {
  "24h": "compare.period24h",
  "7d": "compare.period7d",
  "30d": "compare.period30d",
  "90d": "compare.period90d",
  "1y": "compare.period1y",
};

const MODES: Array<{ value: CompareMode; key: string }> = [
  { value: "absolute", key: "compare.modeAbsolute" },
  { value: "percent", key: "compare.modePercent" },
  { value: "indexed", key: "compare.modeIndexed" },
];

async function fetchCurrencyBundle(): Promise<CurrencyBundle> {
  const [currentRes, historyRes] = await Promise.allSettled([
    fetch("/api/currency", { cache: "no-store" }),
    fetch("/api/currency?history=30", { cache: "no-store" }),
  ]);

  let rates: Record<string, number> = {};
  let fetchedAt: string | null = null;
  if (currentRes.status === "fulfilled" && currentRes.value.ok) {
    const body = (await currentRes.value.json().catch(() => ({}))) as CurrencyApiResponse;
    if (body.rates && typeof body.rates === "object") rates = body.rates;
    if (typeof body.fetchedAt === "string") fetchedAt = body.fetchedAt;
  }

  let points: CurrencyHistoryPoint[] = [];
  if (historyRes.status === "fulfilled" && historyRes.value.ok) {
    const body = (await historyRes.value.json().catch(() => ({}))) as CurrencyApiResponse;
    if (Array.isArray(body.points)) {
      points = body.points.filter(
        (point): point is CurrencyHistoryPoint =>
          Boolean(
            point &&
              typeof point.date === "string" &&
              point.rates &&
              typeof point.rates === "object"
          )
      );
    }
  }

  if (Object.keys(rates).length === 0 && points.length === 0) {
    throw new Error("Currency rates are unavailable");
  }

  return { rates, points, fetchedAt };
}

function formatNumber(value: number | null, locale: string, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return value.toLocaleString(locale, {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  });
}

function formatSigned(value: number | null, locale: string, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value > 0 ? "+" : ""}${formatNumber(value, locale, digits)}`;
}

function CompareTooltip({
  active,
  payload,
  label,
  rows,
  mode,
  locale,
  lang,
}: {
  active?: boolean;
  payload?: Array<{ dataKey?: string | number; value?: number | null; color?: string }>;
  label?: number;
  rows: CompareRow[];
  mode: CompareMode;
  locale: string;
  lang: "ar" | "en";
}) {
  if (!active || !payload?.length || label === undefined) return null;
  const heading = new Date(label).toLocaleString(locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="glass max-w-xs rounded-xl border border-border/50 px-4 py-3 shadow-2xl">
      <p className="mb-2 text-xs text-muted-foreground">{heading}</p>
      <div className="space-y-1.5">
        {payload.map((entry) => {
          const row = rows.find((candidate) => candidate.item.id === entry.dataKey);
          if (!row) return null;
          const value = entry.value ?? null;
          const rendered =
            mode === "percent"
              ? value === null
                ? "—"
                : `${formatSigned(value, locale, 2)}%`
              : formatNumber(value, locale, mode === "indexed" ? 1 : 2);
          return (
            <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: entry.color ?? COLORS[0] }}
                />
                <span className="text-xs text-foreground/80">
                  {lang === "ar" ? row.item.label_ar : row.item.label_en}
                </span>
              </div>
              <span className="font-mono text-xs font-semibold text-gold">{rendered}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function CompareContent() {
  const { data: pricesData, error: pricesError, isLoading: pricesLoading } = useGoldPrices();
  const {
    data: manufacturersData,
    error: manufacturersError,
    isLoading: manufacturersLoading,
  } = useManufacturers();
  const {
    data: currencyData,
    error: currencyError,
    isLoading: currencyLoading,
  } = useQuery({
    queryKey: ["compare-currency"],
    queryFn: fetchCurrencyBundle,
    staleTime: 30 * 60 * 1000,
    retry: false,
  });

  const { lang, t } = useLanguage();
  const locale = lang === "ar" ? "ar-EG" : "en-US";

  const prices = useMemo(() => pricesData?.prices ?? [], [pricesData]);
  const history = useMemo<PriceHistory[]>(
    () => pricesData?.priceHistory ?? [],
    [pricesData?.priceHistory]
  );
  const manufacturers = useMemo(
    () => manufacturersData?.manufacturers ?? [],
    [manufacturersData]
  );

  const [periodKey, setPeriodKey] = useState("30d");
  const [mode, setMode] = useState<CompareMode>("percent");
  const [selected, setSelected] = useState<string[]>(DEFAULT_ITEMS);
  const [pending, setPending] = useState("");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(interval);
  }, []);

  const period = useMemo(() => periodByKey(periodKey), [periodKey]);

  const options = useMemo<CompareItemOption[]>(() => {
    const gold: CompareItemOption[] = prices.map((price) => ({
      value: compareItemId("gold", price.karat),
      kind: "gold",
      ref: price.karat,
      label_ar: price.name_ar || t(`karat.${price.karat}`),
      label_en: price.name_en || t(`karat.${price.karat}`),
      unit_ar: price.unit === "coin" ? "للقطعة" : "للجرام",
      unit_en: price.unit === "coin" ? "per coin" : "per gram",
      group_ar: t("compare.groupGold"),
      group_en: t("compare.groupGold"),
    }));

    const currencies: CompareItemOption[] = CURRENCIES.filter(
      (currency) => currency.code !== "EGP"
    ).map((currency) => ({
      value: compareItemId("currency", currency.code),
      kind: "currency",
      ref: currency.code,
      label_ar: `${currency.name_ar} (${currency.code})`,
      label_en: `${currency.name_en} (${currency.code})`,
      unit_ar: `لكل 1 ${currency.code}`,
      unit_en: `per 1 ${currency.code}`,
      group_ar: t("compare.groupCurrency"),
      group_en: t("compare.groupCurrency"),
    }));

    const products: CompareItemOption[] = manufacturers.flatMap((manufacturer) =>
      manufacturer.products
        .filter((product) => product.metrics.retailPerGram !== null || product.metrics.meltPerGram !== null)
        .map((product) => ({
          value: compareItemId("product", product.id),
          kind: "product" as const,
          ref: String(product.id),
          label_ar: `${manufacturer.name_ar || manufacturer.name_en} — ${
            product.name_ar || product.name_en
          }`,
          label_en: `${manufacturer.name_en || manufacturer.name_ar} — ${
            product.name_en || product.name_ar
          }`,
          unit_ar: "ج.م / جرام مكافئ",
          unit_en: "EGP / equivalent gram",
          group_ar: t("compare.groupProduct"),
          group_en: t("compare.groupProduct"),
        }))
    );

    return [...gold, ...currencies, ...products];
  }, [prices, manufacturers, t]);

  const optionMap = useMemo(() => {
    const map = new Map<string, CompareItemOption>();
    for (const option of options) map.set(option.value, option);
    return map;
  }, [options]);

  const productsById = useMemo(() => {
    const map = new Map<
      number,
      { manufacturer: ManufacturerWithProducts; product: ManufacturerWithProducts["products"][number] }
    >();
    for (const manufacturer of manufacturers) {
      for (const product of manufacturer.products) map.set(product.id, { manufacturer, product });
    }
    return map;
  }, [manufacturers]);

  const items = useMemo<CompareItem[]>(() => {
    const built: CompareItem[] = [];
    for (const id of selected) {
      const option = optionMap.get(id);
      if (!option) continue;

      if (option.kind === "gold") {
        const row = prices.find((price: GoldPrice) => price.karat === option.ref);
        const points = history
          .filter((record) => record.karat === option.ref)
          .map((record) => ({
            t: parseTimestamp(record.recorded_at),
            v: Number(record.sell_price),
          }))
          .filter(
            (point): point is { t: number; v: number } =>
              point.t !== null && Number.isFinite(point.t) && point.v > 0
          );
        if (!row && points.length === 0) continue;
        built.push({
          id,
          kind: "gold",
          ref: option.ref,
          label_ar: option.label_ar,
          label_en: option.label_en,
          unit_ar: option.unit_ar,
          unit_en: option.unit_en,
          points,
          current: row ? { t: now, v: Number(row.sell_price) } : null,
        });
        continue;
      }

      if (option.kind === "currency") {
        if (!currencyData) continue;
        const code = option.ref.toLowerCase();
        const currentRate = currencyData.rates[code];
        const egp = currencyData.rates.egp;
        const points = currencyData.points
          .map((point) => {
            const rate = point.rates[code];
            const pointEgp = point.rates.egp;
            if (!(rate > 0) || !(pointEgp > 0)) return null;
            return {
              t: Date.parse(`${point.date}T12:00:00.000Z`),
              v: pointEgp / rate,
            };
          })
          .filter(
            (point): point is { t: number; v: number } =>
              point !== null && Number.isFinite(point.t) && point.v > 0
          );
        const current =
          currentRate > 0 && egp > 0 ? { t: now, v: egp / currentRate } : null;
        if (!current && points.length === 0) continue;
        built.push({
          id,
          kind: "currency",
          ref: option.ref,
          label_ar: option.label_ar,
          label_en: option.label_en,
          unit_ar: option.unit_ar,
          unit_en: option.unit_en,
          points,
          current,
          note_ar: "سعر الصرف من مزوّد الأسعار المعتمد؛ السجل المتاح يغطي آخر 30 يوماً.",
          note_en: "Exchange rate from the site's provider; available history covers the last 30 days.",
        });
        continue;
      }

      const found = productsById.get(Number(option.ref));
      if (!found) continue;
      const { product } = found;
      const karatKey = `${product.karat}K`;
      let exact = history.filter((record) => record.karat === karatKey);
      let derivedFrom24 = false;
      if (exact.length === 0) {
        const pure = history.filter((record) => record.karat === "24K");
        exact = pure.map((record) => ({
          ...record,
          buy_price: (Number(record.buy_price) * product.karat) / 24,
        }));
        derivedFrom24 = true;
      }

      const makingCharge = product.metrics.makingChargePerGram;
      const retail = product.metrics.retailPerGram;
      const melt = product.metrics.meltPerGram;
      const ratio = retail !== null && melt !== null && melt > 0 ? retail / melt : null;

      const points = exact
        .map((record) => {
          const buy = Number(record.buy_price);
          if (!Number.isFinite(buy) || buy <= 0) return null;
          const value =
            makingCharge !== null ? buy + makingCharge : ratio !== null ? buy * ratio : buy;
          return { t: parseTimestamp(record.recorded_at), v: value };
        })
        .filter(
          (point): point is { t: number; v: number } =>
            point !== null && point.t !== null && Number.isFinite(point.t) && point.v > 0
        );

      const currentValue = retail ?? melt;
      const current = currentValue !== null ? { t: now, v: currentValue } : null;
      if (!current && points.length === 0) continue;

      built.push({
        id,
        kind: "product",
        ref: option.ref,
        label_ar: option.label_ar,
        label_en: option.label_en,
        unit_ar: option.unit_ar,
        unit_en: option.unit_en,
        points,
        current,
        estimate: true,
        note_ar: `${product.weight_grams} جم، عيار ${product.karat}K. القيمة التاريخية تقديرية: تُحسب من سعر الذهب المسجل مع المصنعية المنشورة حالياً${
          derivedFrom24 ? " (مشتقة من عيار 24)" : ""
        }.`,
        note_en: `${product.weight_grams}g, ${product.karat}K. Historical value is an estimate: recorded gold price plus the currently published making charge${
          derivedFrom24 ? " (derived from 24K)" : ""
        }.`,
      });
    }
    return built;
  }, [selected, optionMap, prices, history, currencyData, productsById, now]);

  const rows = useMemo(
    () => items.map((item) => buildCompareRow(item, period, now)),
    [items, period, now]
  );

  const chartData = useMemo(
    () =>
      buildCompareChart(rows, period, now, mode).map((point) => ({
        t: point.t,
        ...point.values,
      })),
    [rows, period, now, mode]
  );

  const mixedUnits = useMemo(
    () => new Set(items.map((item) => item.unit_en)).size > 1,
    [items]
  );

  const groupedOptions = useMemo(() => {
    return {
      gold: options.filter((option) => option.kind === "gold"),
      currency: options.filter((option) => option.kind === "currency"),
      product: options.filter((option) => option.kind === "product"),
    };
  }, [options]);

  const loading = pricesLoading || manufacturersLoading || currencyLoading;

  function addItem() {
    if (!pending) return;
    if (selected.includes(pending)) {
      toast.error(t("compare.duplicate"));
      return;
    }
    if (selected.length >= MAX_ITEMS) {
      toast.error(t("compare.maxItems"));
      return;
    }
    setSelected((previous) => [...previous, pending]);
    setPending("");
  }

  function removeItem(id: string) {
    setSelected((previous) => previous.filter((value) => value !== id));
  }

  const chartFormatter = (value: number) => {
    if (mode === "percent") return `${value > 0 ? "+" : ""}${formatNumber(value, locale, 1)}%`;
    if (mode === "indexed") return formatNumber(value, locale, 0);
    return formatNumber(value, locale, 0);
  };

  const tickFormatter = (value: number) => {
    const date = new Date(value);
    if (period.key === "24h") {
      return date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
    }
    return date.toLocaleDateString(locale, { month: "short", day: "numeric" });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-6"
      >
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-gold/10">
            <GitCompareArrows className="size-5 text-gold" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">{t("compare.title")}</h1>
            <p className="text-sm text-muted-foreground">{t("compare.subtitle")}</p>
          </div>
        </div>

        <Card className="glass border-border/50">
          <CardContent className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[180px_1fr_1fr]">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="compare-period">
                  {t("compare.period")}
                </label>
                <Select value={periodKey} onValueChange={(value) => value && setPeriodKey(value)}>
                  <SelectTrigger id="compare-period" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COMPARE_PERIODS.map((item) => (
                      <SelectItem key={item.key} value={item.key}>
                        {t(PERIOD_KEYS[item.key])}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">{t("compare.mode")}</span>
                <div
                  role="group"
                  aria-label={t("compare.mode")}
                  className="flex h-8 items-center rounded-lg border border-input bg-transparent p-0.5"
                >
                  {MODES.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setMode(item.value)}
                      aria-pressed={mode === item.value}
                      className={cn(
                        "h-full flex-1 rounded-md px-2 text-xs font-medium transition-colors",
                        mode === item.value
                          ? "bg-gold text-black shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {t(item.key)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="compare-add">
                  {t("compare.addItem")}
                </label>
                <div className="flex gap-2">
                  <Select value={pending} onValueChange={(value) => setPending(value ?? "")}>
                    <SelectTrigger id="compare-add" className="w-full min-w-0">
                      <SelectValue placeholder={t("compare.addItem")} />
                    </SelectTrigger>
                    <SelectContent className="max-w-[min(92vw,420px)]">
                      {groupedOptions.gold.length > 0 && (
                        <SelectGroup>
                          <SelectLabel>{t("compare.groupGold")}</SelectLabel>
                          {groupedOptions.gold.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {lang === "ar" ? option.label_ar : option.label_en}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      )}
                      {groupedOptions.currency.length > 0 && (
                        <SelectGroup>
                          <SelectLabel>{t("compare.groupCurrency")}</SelectLabel>
                          {groupedOptions.currency.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {lang === "ar" ? option.label_ar : option.label_en}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      )}
                      {groupedOptions.product.length > 0 && (
                        <SelectGroup>
                          <SelectLabel>{t("compare.groupProduct")}</SelectLabel>
                          {groupedOptions.product.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {lang === "ar" ? option.label_ar : option.label_en}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      )}
                    </SelectContent>
                  </Select>
                  <Button type="button" onClick={addItem} disabled={!pending} className="shrink-0">
                    <Plus className="size-4" />
                    {t("compare.add")}
                  </Button>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">{t("compare.items")}</p>
              {items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border/60 px-4 py-5 text-center">
                  <p className="text-sm font-medium text-foreground">{t("compare.empty")}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{t("compare.emptyDesc")}</p>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {items.map((item, index) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-2 rounded-full border border-border/60 bg-background/40 py-1 pl-3 pr-1.5 text-sm"
                    >
                      <span
                        className="size-2.5 rounded-full"
                        style={{ backgroundColor: COLORS[index % COLORS.length] }}
                      />
                      <span className="max-w-[16rem] truncate">
                        {lang === "ar" ? item.label_ar : item.label_en}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {lang === "ar" ? item.unit_ar : item.unit_en}
                      </span>
                      {item.estimate && (
                        <Badge variant="outline" className="border-amber-500/30 text-[10px] text-amber-500">
                          {t("compare.estimated")}
                        </Badge>
                      )}
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        aria-label={`${t("compare.remove")}: ${
                          lang === "ar" ? item.label_ar : item.label_en
                        }`}
                        className="flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {currencyError && (
              <p className="flex items-start gap-2 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-amber-600 dark:text-amber-400">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                {t("compare.currencyUnavailable")}
              </p>
            )}
            {mixedUnits && mode === "absolute" && (
              <p className="flex items-start gap-2 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-amber-600 dark:text-amber-400">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                {t("compare.mixedUnits")}
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="glass border-border/50">
          <CardContent>
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-foreground">{t("compare.chart")}</h2>
              {loading && <Loader2 className="size-4 animate-spin text-gold" />}
            </div>

            {(pricesError || manufacturersError) && !pricesLoading ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <p className="font-medium text-red-400">{t("charts.loadError")}</p>
                <p className="mt-2 text-sm text-muted-foreground">{t("charts.loadErrorDesc")}</p>
              </div>
            ) : rows.length === 0 || chartData.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <GitCompareArrows className="mb-2 size-8 text-muted-foreground/50" />
                <p className="text-sm text-muted-foreground">{t("compare.empty")}</p>
              </div>
            ) : (
              <div className="h-[380px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.3} />
                    <XAxis
                      dataKey="t"
                      type="number"
                      domain={["dataMin", "dataMax"]}
                      tickFormatter={tickFormatter}
                      tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      tickFormatter={chartFormatter}
                      tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={64}
                    />
                    <Tooltip
                      content={
                        <CompareTooltip rows={rows} mode={mode} locale={locale} lang={lang} />
                      }
                    />
                    <Legend
                      formatter={(value: string) => {
                        const row = rows.find((candidate) => candidate.item.id === value);
                        return row
                          ? lang === "ar"
                            ? row.item.label_ar
                            : row.item.label_en
                          : value;
                      }}
                      wrapperStyle={{ fontSize: 12 }}
                    />
                    {rows.map((row, index) => (
                      <Line
                        key={row.item.id}
                        type="monotone"
                        dataKey={row.item.id}
                        name={row.item.id}
                        stroke={COLORS[index % COLORS.length]}
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 4 }}
                        connectNulls={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="glass border-border/50">
          <CardContent>
            <h2 className="mb-4 text-sm font-semibold text-foreground">{t("compare.table")}</h2>
            {rows.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">{t("compare.noData")}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border/60 text-xs text-muted-foreground">
                      <th className="px-2 py-2 text-start font-medium">{t("compare.item")}</th>
                      <th className="px-2 py-2 text-start font-medium">{t("compare.unit")}</th>
                      <th className="px-2 py-2 text-end font-medium">{t("compare.start")}</th>
                      <th className="px-2 py-2 text-end font-medium">{t("compare.latest")}</th>
                      <th className="px-2 py-2 text-end font-medium">{t("compare.change")}</th>
                      <th className="px-2 py-2 text-end font-medium">{t("compare.changePct")}</th>
                      <th className="px-2 py-2 text-end font-medium">{t("compare.low")}</th>
                      <th className="px-2 py-2 text-end font-medium">{t("compare.high")}</th>
                      <th className="px-2 py-2 text-end font-medium">{t("compare.samples")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, index) => {
                      const positive = (row.changePct ?? 0) >= 0;
                      const noData = row.start === null || row.end === null;
                      return (
                        <tr key={row.item.id} className="border-b border-border/40 last:border-0">
                          <td className="px-2 py-3">
                            <div className="flex items-center gap-2">
                              <span
                                className="size-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: COLORS[index % COLORS.length] }}
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-medium text-foreground">
                                    {lang === "ar" ? row.item.label_ar : row.item.label_en}
                                  </span>
                                  {row.item.estimate && (
                                    <Badge
                                      variant="outline"
                                      className="border-amber-500/30 text-[10px] text-amber-500"
                                    >
                                      {t("compare.estimated")}
                                    </Badge>
                                  )}
                                </div>
                                {row.item.note_ar && (
                                  <p className="mt-1 max-w-md text-[11px] leading-relaxed text-muted-foreground">
                                    {lang === "ar" ? row.item.note_ar : row.item.note_en}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-2 py-3 text-xs text-muted-foreground">
                            {lang === "ar" ? row.item.unit_ar : row.item.unit_en}
                          </td>
                          <td className="px-2 py-3 text-end font-mono">
                            {formatNumber(row.start?.v ?? null, locale)}
                          </td>
                          <td className="px-2 py-3 text-end font-mono font-semibold text-foreground">
                            {formatNumber(row.end?.v ?? null, locale)}
                          </td>
                          <td
                            className={cn(
                              "px-2 py-3 text-end font-mono",
                              noData
                                ? "text-muted-foreground"
                                : positive
                                  ? "text-emerald-500"
                                  : "text-red-500"
                            )}
                          >
                            {formatSigned(row.change, locale)}
                          </td>
                          <td
                            className={cn(
                              "px-2 py-3 text-end font-mono",
                              noData
                                ? "text-muted-foreground"
                                : positive
                                  ? "text-emerald-500"
                                  : "text-red-500"
                            )}
                          >
                            <span className="inline-flex items-center gap-1">
                              {!noData &&
                                (positive ? (
                                  <TrendingUp className="size-3.5" />
                                ) : (
                                  <TrendingDown className="size-3.5" />
                                ))}
                              {row.changePct === null
                                ? "—"
                                : `${formatSigned(row.changePct, locale, 2)}%`}
                            </span>
                          </td>
                          <td className="px-2 py-3 text-end font-mono text-muted-foreground">
                            {formatNumber(row.low, locale)}
                          </td>
                          <td className="px-2 py-3 text-end font-mono text-muted-foreground">
                            {formatNumber(row.high, locale)}
                          </td>
                          <td className="px-2 py-3 text-end font-mono text-muted-foreground">
                            {row.samples}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {rows.some((row) => row.baselinePartial) && (
              <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
                <Info className="mt-0.5 size-3.5 shrink-0" />
                {t("compare.partialBaseline")}
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="glass border-border/50">
          <CardContent className="space-y-3">
            <h2 className="text-sm font-semibold text-foreground">{t("compare.assumptions")}</h2>
            <ul className="space-y-2 text-xs leading-relaxed text-muted-foreground">
              {[
                "compare.assumption1",
                "compare.assumption2",
                "compare.assumption3",
                "compare.assumption4",
              ].map((key) => (
                <li key={key} className="flex gap-2">
                  <span className="mt-1.5 size-1 shrink-0 rounded-full bg-gold" />
                  <span>{t(key)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <p className="mx-auto max-w-3xl text-center text-sm leading-relaxed text-muted-foreground">
          {t("compare.guide")}
        </p>
      </motion.div>
    </div>
  );
}
