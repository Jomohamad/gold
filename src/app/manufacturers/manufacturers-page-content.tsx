"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpDown,
  ExternalLink,
  Factory,
  Loader2,
  Search,
  ShieldCheck,
  ShieldQuestion,
  Clock,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SaveItemButton } from "@/components/account/SaveItemButton";
import { useLanguage } from "@/contexts/language-context";
import { useManufacturers, type ManufacturerWithProducts } from "@/hooks/use-manufacturers";
import type {
  GoldManufacturerProduct,
  ProductMetrics,
  VerificationStatus,
} from "@/lib/manufacturers";
import { cn } from "@/lib/utils";

type SortKey = "weight" | "making" | "premium" | "spread" | "cashback" | "name";

interface Row {
  manufacturer: ManufacturerWithProducts;
  product: GoldManufacturerProduct & { metrics: ProductMetrics };
}

const SORTS: Array<{ value: SortKey; ar: string; en: string }> = [
  { value: "making", ar: "المصنعية (الأقل أولًا)", en: "Making charge (low first)" },
  { value: "premium", ar: "الزيادة على سعر الذهب (الأقل أولًا)", en: "Premium over melt (low first)" },
  { value: "spread", ar: "الفرق بين البيع والشراء (الأقل أولًا)", en: "Spread (low first)" },
  { value: "cashback", ar: "الاسترداد النقدي (الأعلى أولًا)", en: "Cashback (high first)" },
  { value: "weight", ar: "الوزن (الأصغر أولًا)", en: "Weight (small first)" },
  { value: "name", ar: "اسم المصنّع", en: "Manufacturer name" },
];

const VERIFICATION: Record<
  VerificationStatus,
  { ar: string; en: string; className: string; icon: typeof ShieldCheck }
> = {
  verified: {
    ar: "موثّق",
    en: "Verified",
    className: "border-emerald-500/30 text-emerald-500",
    icon: ShieldCheck,
  },
  outdated: {
    ar: "قديم",
    en: "Outdated",
    className: "border-amber-500/30 text-amber-500",
    icon: Clock,
  },
  unverified: {
    ar: "غير موثّق",
    en: "Unverified",
    className: "border-border text-muted-foreground",
    icon: ShieldQuestion,
  },
};

function sortValue(row: Row, key: SortKey): number | null {
  switch (key) {
    case "making":
      return row.product.metrics.makingChargePerGram;
    case "premium":
      return row.product.metrics.premiumOverMeltPercent;
    case "spread":
      return row.product.metrics.spreadPerGram;
    case "cashback":
      return row.product.cashback_percent;
    case "weight":
      return row.product.weight_grams;
    default:
      return null;
  }
}

export default function ManufacturersPageContent() {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const { data, isLoading, isError, refetch, isFetching } = useManufacturers();

  const [query, setQuery] = useState("");
  const [productType, setProductType] = useState<"all" | "bar" | "coin">("all");
  const [karat, setKarat] = useState<"all" | number>("all");
  const [manufacturerId, setManufacturerId] = useState<"all" | number>("all");
  const [sort, setSort] = useState<SortKey>("making");

  const manufacturers = useMemo(() => data?.manufacturers ?? [], [data]);
  const price = data?.price;

  const rows = useMemo<Row[]>(() => {
    const all: Row[] = [];
    for (const manufacturer of manufacturers) {
      for (const product of manufacturer.products) all.push({ manufacturer, product });
    }
    const q = query.trim().toLowerCase();
    const filtered = all.filter((row) => {
      if (productType !== "all" && row.product.product_type !== productType) return false;
      if (karat !== "all" && row.product.karat !== karat) return false;
      if (manufacturerId !== "all" && row.manufacturer.id !== manufacturerId) return false;
      if (!q) return true;
      return (
        row.manufacturer.name_ar.toLowerCase().includes(q) ||
        row.manufacturer.name_en.toLowerCase().includes(q) ||
        row.product.name_ar.toLowerCase().includes(q) ||
        row.product.name_en.toLowerCase().includes(q)
      );
    });

    return filtered.sort((a, b) => {
      if (sort === "name") {
        const nameA = (isAr ? a.manufacturer.name_ar : a.manufacturer.name_en) || a.manufacturer.slug;
        const nameB = (isAr ? b.manufacturer.name_ar : b.manufacturer.name_en) || b.manufacturer.slug;
        return nameA.localeCompare(nameB, isAr ? "ar" : "en");
      }
      const valueA = sortValue(a, sort);
      const valueB = sortValue(b, sort);
      if (valueA === null && valueB === null) return 0;
      if (valueA === null) return 1;
      if (valueB === null) return -1;
      return sort === "cashback" ? valueB - valueA : valueA - valueB;
    });
  }, [manufacturers, query, productType, karat, manufacturerId, sort, isAr]);

  const karats = useMemo(() => {
    const set = new Set<number>();
    for (const manufacturer of manufacturers) {
      for (const product of manufacturer.products) set.add(product.karat);
    }
    return [...set].sort((a, b) => b - a);
  }, [manufacturers]);

  const productCount = useMemo(
    () => manufacturers.reduce((sum, manufacturer) => sum + manufacturer.products.length, 0),
    [manufacturers]
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
            <Factory className="size-5 text-[var(--apple-blue)]" />
          </div>
          <div>
            <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
              {isAr ? "مقارنة مصنّعي الذهب" : "Gold manufacturer comparison"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isAr
                ? "رسوم المصنعية والاسترداد وإعادة البيع كما نشرها كل مصنّع، مع مصدر وتاريخ تحقق."
                : "Making charges, cashback and buyback as published by each manufacturer, with source and verification date."}
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? <Loader2 className="size-4 animate-spin" /> : <ArrowUpDown className="size-4" />}
          {isAr ? "تحديث البيانات" : "Refresh data"}
        </Button>
      </div>

      <div className="mt-4 rounded-lg border border-border bg-muted/20 p-3 text-xs leading-relaxed text-muted-foreground">
        {isAr
          ? "كل رقم معروض هو ما صرّح به المصنّع أو ما وثّقه فريق الموقع من مصدره، ولا نجمع المصنعية مع الاسترداد في رقم واحد لأن لكل منها معنًى مختلفًا. «—» تعني أن المصنّع لم ينشر هذا الرقم. القيم المسبوقة بـ«≈» تقديرية (سعر بيع محسوب من سعر الذهب + المصنعية) وليست سعرًا منشورًا."
          : "Every figure is either stated by the manufacturer or recorded by the site team from its source. We never combine making charges and cashback into one number because they mean different things. “—” means the manufacturer did not publish that figure. Values marked “≈” are estimates (retail built from gold value + making charge), not published prices."}
      </div>

      {price?.stale && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-600 dark:text-amber-400">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            {isAr
              ? "أسعار الذهب المستخدمة في حساب القيم قد تكون قديمة؛ راجع وقت آخر تحديث أدناه."
              : "The gold prices used for the derived values may be stale; check the last update time below."}
          </span>
        </div>
      )}

      {manufacturers.length > 0 && (
        <section className="mt-6" aria-labelledby="manufacturer-directory">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="manufacturer-directory" className="text-sm font-semibold text-foreground">
              {isAr ? "دليل المصنّعين" : "Manufacturer directory"}
            </h2>
            <span className="text-xs text-muted-foreground">
              {isAr
                ? `${manufacturers.length} مصنّعًا · ${productCount} منتجًا منشورًا`
                : `${manufacturers.length} manufacturers · ${productCount} published products`}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {manufacturers.map((manufacturer) => {
              const name = isAr
                ? manufacturer.name_ar || manufacturer.name_en
                : manufacturer.name_en || manufacturer.name_ar;
              const description = isAr
                ? manufacturer.description_ar || manufacturer.description_en
                : manufacturer.description_en || manufacturer.description_ar;
              return (
                <Card key={manufacturer.id} className="border-border bg-card">
                  <CardContent className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-foreground">{name}</p>
                      <Badge variant="outline" className="shrink-0 text-[10px]" dir="ltr">
                        {manufacturer.country}
                      </Badge>
                    </div>
                    {description && (
                      <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                      <span className="text-muted-foreground">
                        {isAr
                          ? `${manufacturer.products.length} منتجًا موثّقًا`
                          : `${manufacturer.products.length} verified products`}
                      </span>
                      {manufacturer.website_url && (
                        <a
                          href={manufacturer.website_url}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="inline-flex items-center gap-1 text-[var(--apple-blue)] hover:underline"
                          dir="ltr"
                        >
                          <ExternalLink className="size-3" />
                          {isAr ? "الموقع الرسمي" : "Official site"}
                        </a>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {productCount > 0 && (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{isAr ? "بحث" : "Search"}</span>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 start-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={isAr ? "اسم المصنّع أو المنتج" : "Manufacturer or product"}
              className="ps-8"
            />
          </div>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{isAr ? "النوع" : "Type"}</span>
          <select
            className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
            value={productType}
            onChange={(event) => setProductType(event.target.value as typeof productType)}
          >
            <option value="all">{isAr ? "الكل" : "All"}</option>
            <option value="bar">{isAr ? "سبائك" : "Bars"}</option>
            <option value="coin">{isAr ? "عملات/جنيهات" : "Coins"}</option>
          </select>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{isAr ? "العيار" : "Karat"}</span>
          <select
            className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
            value={karat}
            onChange={(event) =>
              setKarat(event.target.value === "all" ? "all" : Number(event.target.value))
            }
          >
            <option value="all">{isAr ? "الكل" : "All"}</option>
            {karats.map((value) => (
              <option key={value} value={value}>
                {value}K
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{isAr ? "المصنّع" : "Manufacturer"}</span>
          <select
            className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
            value={manufacturerId}
            onChange={(event) =>
              setManufacturerId(event.target.value === "all" ? "all" : Number(event.target.value))
            }
          >
            <option value="all">{isAr ? "الكل" : "All"}</option>
            {manufacturers.map((manufacturer) => (
              <option key={manufacturer.id} value={manufacturer.id}>
                {isAr ? manufacturer.name_ar || manufacturer.name_en : manufacturer.name_en || manufacturer.name_ar}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-xs font-medium text-muted-foreground">{isAr ? "الترتيب" : "Sort by"}</span>
          <select
            className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
            value={sort}
            onChange={(event) => setSort(event.target.value as SortKey)}
          >
            {SORTS.map((option) => (
              <option key={option.value} value={option.value}>
                {isAr ? option.ar : option.en}
              </option>
            ))}
          </select>
        </label>
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
        </div>
      ) : isError ? (
        <Card className="mt-6 border-destructive/30">
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center text-sm text-muted-foreground">
            <AlertTriangle className="size-8 text-destructive/70" />
            <p>{isAr ? "تعذّر تحميل بيانات المصنّعين." : "Could not load manufacturer data."}</p>
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              {isAr ? "إعادة المحاولة" : "Try again"}
            </Button>
          </CardContent>
        </Card>
      ) : manufacturers.length === 0 ? (
        <Card className="mt-6">
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <Factory className="size-8 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">
              {isAr
                ? "لم تُنشر بيانات مصنّعين بعد. تُضاف الرسوم من لوحة الإدارة فقط بعد التحقق من مصدرها."
                : "No manufacturer data has been published yet. Fees are added from the admin dashboard only after their source is verified."}
            </p>
          </CardContent>
        </Card>
      ) : productCount === 0 ? (
        <Card className="mt-6">
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <Factory className="size-8 text-muted-foreground/40" />
            <p className="max-w-xl text-sm text-muted-foreground">
              {isAr
                ? "المصنّعون موثّقون في الدليل أعلاه، لكن لم تُنشر أي رسوم مصنعية أو أسعار إعادة بيع بعد. لا نعرض أرقامًا غير منشورة؛ تُضاف من لوحة الإدارة بعد التحقق من المصدر."
                : "The manufacturers are verified in the directory above, but no making charges or buyback prices have been published yet. We do not display unpublished figures; they are added from the admin dashboard after source verification."}
            </p>
          </CardContent>
        </Card>
      ) : rows.length === 0 ? (
        <Card className="mt-6">
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <Search className="size-8 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">
              {isAr ? "لا توجد نتائج مطابقة للفلاتر." : "No products match these filters."}
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setQuery("");
                setProductType("all");
                setKarat("all");
                setManufacturerId("all");
              }}
            >
              {isAr ? "مسح الفلاتر" : "Clear filters"}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="mt-6 hidden overflow-x-auto rounded-xl border border-border md:block">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">{isAr ? "المنتج" : "Product"}</th>
                  <th className="px-3 py-2 text-start font-medium">{isAr ? "الوزن/العيار" : "Weight / karat"}</th>
                  <th className="px-3 py-2 text-start font-medium">{isAr ? "المصنعية" : "Making charge"}</th>
                  <th className="px-3 py-2 text-start font-medium">{isAr ? "الزيادة على سعر الذهب" : "Premium over melt"}</th>
                  <th className="px-3 py-2 text-start font-medium">{isAr ? "إعادة البيع" : "Buyback"}</th>
                  <th className="px-3 py-2 text-start font-medium">{isAr ? "فرق البيع/الشراء" : "Spread"}</th>
                  <th className="px-3 py-2 text-start font-medium">{isAr ? "استرداد نقدي" : "Cashback"}</th>
                  <th className="px-3 py-2 text-start font-medium">{isAr ? "المصدر" : "Source"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {rows.map((row) => (
                  <tr key={row.product.id} id={`product-${row.product.id}`} className="scroll-mt-24 align-top">
                    <td className="px-3 py-3">
                      <ProductName row={row} isAr={isAr} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-muted-foreground" dir="ltr">
                      {formatNumber(row.product.weight_grams, lang)}g · {row.product.karat}K
                      <span className="mt-0.5 block text-[10px] text-muted-foreground/80">
                        {formatNumber(row.product.metrics.pureGrams, lang)}g {isAr ? "ذهب خالص" : "fine gold"}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <MetricText
                        value={
                          row.product.making_charge_egp_per_gram !== null
                            ? `${formatNumber(row.product.making_charge_egp_per_gram, lang)} ${isAr ? "ج.م/جم" : "EGP/g"}`
                            : row.product.making_charge_percent !== null
                              ? `${formatNumber(row.product.making_charge_percent, lang)}%`
                              : null
                        }
                        extra={
                          row.product.making_charge_percent !== null &&
                          row.product.making_charge_egp_per_gram !== null
                            ? `${formatNumber(row.product.making_charge_percent, lang)}%`
                            : row.product.metrics.makingChargeDerived
                              ? isAr
                                ? "≈ من النسبة"
                                : "≈ from %"
                              : undefined
                        }
                      />
                    </td>
                    <td className="px-3 py-3">
                      <MetricText
                        value={
                          row.product.metrics.premiumOverMeltPercent !== null
                            ? `${row.product.metrics.retailEstimated ? "≈ " : ""}${formatNumber(row.product.metrics.premiumOverMeltPercent, lang)}%`
                            : null
                        }
                        extra={
                          row.product.metrics.retailPerGram !== null
                            ? `${row.product.metrics.retailEstimated ? "≈ " : ""}${formatNumber(row.product.metrics.retailPerGram, lang)} ${isAr ? "ج.م/جم" : "EGP/g"}`
                            : undefined
                        }
                      />
                    </td>
                    <td className="px-3 py-3">
                      <MetricText
                        value={
                          row.product.metrics.buybackPerGram !== null
                            ? `${formatNumber(row.product.metrics.buybackPerGram, lang)} ${isAr ? "ج.م/جم" : "EGP/g"}`
                            : null
                        }
                        extra={
                          row.product.metrics.buybackDifferencePerGram !== null
                            ? `${row.product.metrics.buybackDifferencePerGram > 0 ? "+" : ""}${formatNumber(row.product.metrics.buybackDifferencePerGram, lang)} ${isAr ? "مقابل سعر الذهب" : "vs melt"}`
                            : undefined
                        }
                      />
                    </td>
                    <td className="px-3 py-3">
                      <MetricText
                        value={
                          row.product.metrics.spreadPerGram !== null
                            ? `${formatNumber(row.product.metrics.spreadPerGram, lang)} ${isAr ? "ج.م/جم" : "EGP/g"}`
                            : null
                        }
                        note={
                          row.product.metrics.spreadPerGram === null
                            ? isAr
                              ? "يتطلب سعري البيع وإعادة البيع"
                              : "Needs both retail & buyback"
                            : undefined
                        }
                      />
                    </td>
                    <td className="px-3 py-3">
                      <MetricText
                        value={
                          row.product.cashback_percent !== null
                            ? `${formatNumber(row.product.cashback_percent, lang)}%`
                            : null
                        }
                      />
                    </td>
                    <td className="px-3 py-3">
                      <SourceCell row={row} isAr={isAr} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 grid gap-3 md:hidden">
            {rows.map((row) => (
              <Card key={row.product.id} id={`product-${row.product.id}`} className="scroll-mt-24 border-border">
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <ProductName row={row} isAr={isAr} />
                    <span className="shrink-0 text-xs text-muted-foreground" dir="ltr">
                      {formatNumber(row.product.weight_grams, lang)}g · {row.product.karat}K
                      <span className="mt-0.5 block text-end text-[10px] text-muted-foreground/80">
                        {formatNumber(row.product.metrics.pureGrams, lang)}g {isAr ? "ذهب خالص" : "fine gold"}
                      </span>
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <MobileMetric
                      label={isAr ? "المصنعية" : "Making charge"}
                      value={
                        row.product.making_charge_egp_per_gram !== null
                          ? `${formatNumber(row.product.making_charge_egp_per_gram, lang)} ${isAr ? "ج.م/جم" : "EGP/g"}`
                          : row.product.making_charge_percent !== null
                            ? `${formatNumber(row.product.making_charge_percent, lang)}%`
                            : null
                      }
                    />
                    <MobileMetric
                      label={isAr ? "الزيادة على سعر الذهب" : "Premium over melt"}
                      value={
                        row.product.metrics.premiumOverMeltPercent !== null
                          ? `${row.product.metrics.retailEstimated ? "≈ " : ""}${formatNumber(row.product.metrics.premiumOverMeltPercent, lang)}%`
                          : null
                      }
                    />
                    <MobileMetric
                      label={isAr ? "إعادة البيع" : "Buyback"}
                      value={
                        row.product.metrics.buybackPerGram !== null
                          ? `${formatNumber(row.product.metrics.buybackPerGram, lang)} ${isAr ? "ج.م/جم" : "EGP/g"}`
                          : null
                      }
                    />
                    <MobileMetric
                      label={isAr ? "فرق البيع/الشراء" : "Spread"}
                      value={
                        row.product.metrics.spreadPerGram !== null
                          ? `${formatNumber(row.product.metrics.spreadPerGram, lang)} ${isAr ? "ج.م/جم" : "EGP/g"}`
                          : null
                      }
                    />
                    <MobileMetric
                      label={isAr ? "استرداد نقدي" : "Cashback"}
                      value={
                        row.product.cashback_percent !== null
                          ? `${formatNumber(row.product.cashback_percent, lang)}%`
                          : null
                      }
                    />
                  </div>
                  <SourceCell row={row} isAr={isAr} />
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {isAr ? "عدد النتائج: " : "Results: "}
          {rows.length}
        </span>
        {price?.lastUpdate && (
          <span dir="ltr">
            {isAr ? "أسعار الذهب آخر تحديث: " : "Gold prices last updated: "}
            {new Date(price.lastUpdate).toLocaleString(isAr ? "ar-EG" : "en-US")}
          </span>
        )}
      </div>

      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        {isAr
          ? "هذه الصفحة للمقارنة المعلوماتية فقط ولا تمثل توصية أو ضمانًا لأي مصنّع. راجع شروط المصنّع ومصدره قبل الشراء أو إعادة البيع. الأسعار والرسوم قابلة للتغيير."
          : "This page is informational only and is not an endorsement or guarantee of any manufacturer. Check the manufacturer’s own terms and source before buying or reselling. Prices and fees can change."}
      </p>
      <p className="mt-2 text-xs text-muted-foreground">
        {isAr ? "هل لديك بيانات موثّقة لمصنّع؟ " : "Have verified manufacturer data? "}
        <Link href="/contact" className="text-[var(--apple-blue)] hover:underline">
          {isAr ? "راسلنا مع المصدر" : "Send us the source"}
        </Link>
      </p>
    </div>
  );
}

function ProductName({ row, isAr }: { row: Row; isAr: boolean }) {
  const status = VERIFICATION[row.product.verification_status];
  const Icon = status.icon;
  return (
    <div className="min-w-0">
      <p className="font-semibold text-foreground">
        {isAr
          ? row.product.name_ar || row.product.name_en
          : row.product.name_en || row.product.name_ar}
      </p>
      <p className="text-xs text-muted-foreground">
        {isAr
          ? row.manufacturer.name_ar || row.manufacturer.name_en
          : row.manufacturer.name_en || row.manufacturer.name_ar}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        <Badge variant="outline" className={cn("text-[10px]", status.className)}>
          <Icon className="size-3" />
          {isAr ? status.ar : status.en}
        </Badge>
        {row.product.verified_at && (
          <span className="text-[10px] text-muted-foreground" dir="ltr">
            {new Date(row.product.verified_at).toLocaleDateString(isAr ? "ar-EG" : "en-US")}
          </span>
        )}
      </div>
      {(row.product.conditions_ar || row.product.conditions_en) && (
        <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">
          {isAr ? row.product.conditions_ar : row.product.conditions_en}
        </p>
      )}
      <div className="mt-2">
        <SaveItemButton
          item={{
            item_type: "product",
            item_key: `${row.manufacturer.slug}:${row.product.id}`,
            label_ar: `${row.product.name_ar || row.product.name_en} — ${
              row.manufacturer.name_ar || row.manufacturer.name_en
            }`,
            label_en: `${row.product.name_en || row.product.name_ar} — ${
              row.manufacturer.name_en || row.manufacturer.name_ar
            }`,
            href: `/manufacturers#product-${row.product.id}`,
          }}
        />
      </div>
    </div>
  );
}

function MetricText({
  value,
  extra,
  note,
}: {
  value: string | null;
  extra?: string;
  note?: string;
}) {
  if (value === null) {
    return (
      <div>
        <span className="text-muted-foreground">—</span>
        {note && <p className="text-[10px] text-muted-foreground/80">{note}</p>}
      </div>
    );
  }
  return (
    <div>
      <p className="font-medium text-foreground" dir="ltr">
        {value}
      </p>
      {extra && (
        <p className="text-[10px] text-muted-foreground" dir="ltr">
          {extra}
        </p>
      )}
      {!extra && note && <p className="text-[10px] text-muted-foreground">{note}</p>}
    </div>
  );
}

function MobileMetric({
  label,
  value,
}: {
  label: string;
  value: string | null;
}) {
  return (
    <div>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="font-medium text-foreground" dir="ltr">
        {value ?? "—"}
      </p>
    </div>
  );
}

function SourceCell({ row, isAr }: { row: Row; isAr: boolean }) {
  return (
    <div className="max-w-[180px]">
      {row.product.source_url ? (
        <a
          href={row.product.source_url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="inline-flex items-center gap-1 text-xs text-[var(--apple-blue)] hover:underline"
        >
          <ExternalLink className="size-3" />
          {isAr ? "المصدر" : "Source"}
        </a>
      ) : (
        <span className="text-xs text-muted-foreground">{isAr ? "لا يوجد رابط" : "No link"}</span>
      )}
      {row.product.verified_at && (
        <p className="mt-0.5 text-[10px] text-muted-foreground" dir="ltr">
          {new Date(row.product.verified_at).toLocaleDateString(isAr ? "ar-EG" : "en-US")}
        </p>
      )}
      {row.manufacturer.website_url && (
        <a
          href={row.manufacturer.website_url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="mt-0.5 block truncate text-[10px] text-muted-foreground hover:text-[var(--apple-blue)]"
          dir="ltr"
        >
          {row.manufacturer.website_url.replace(/^https?:\/\//, "")}
        </a>
      )}
    </div>
  );
}

function formatNumber(value: number | null | undefined, lang: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(lang === "ar" ? "ar-EG" : "en-US", {
    maximumFractionDigits: 2,
  }).format(value);
}
