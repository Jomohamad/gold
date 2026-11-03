"use client";

import { useState, useMemo } from "react";
import { motion } from "framer-motion";
import {
  History,
  Search,
  Download,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/language-context";
import { usePrices } from "@/hooks/use-gold";

type SortField = "recorded_at" | "karat" | "buy_price" | "sell_price";
type SortDir = "asc" | "desc";

const PAGE_OPTIONS = [10, 25, 50];

export default function HistoryContent() {
  const { lang, t } = useLanguage();
  const locale = lang === "ar" ? "ar-EG" : "en-US";

  // Real recorded history from the `price_history` table, served by /api/prices.
  // This page previously called generateMockHistory(), which fabricated 61 days
  // of prices (Math.sin + Math.random) that were never recorded.
  const { data: pricesData, isLoading } = usePrices();
  const allHistory = useMemo(() => pricesData?.priceHistory ?? [], [pricesData]);

  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<SortField>("recorded_at");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [page, setPage] = useState(0);
  const [perPage, setPerPage] = useState(10);

  const filtered = useMemo(() => {
    let data = [...allHistory];
    if (search.trim()) {
      const q = search.toLowerCase();
      data = data.filter(
        (item) =>
          item.karat.toLowerCase().includes(q) ||
          item.recorded_at.includes(q) ||
          item.buy_price.toString().includes(q) ||
          item.sell_price.toString().includes(q)
      );
    }
    data.sort((a, b) => {
      let aVal: string | number;
      let bVal: string | number;
      if (sortField === "recorded_at") {
        aVal = new Date(a.recorded_at).getTime();
        bVal = new Date(b.recorded_at).getTime();
      } else if (sortField === "karat") {
        aVal = a.karat;
        bVal = b.karat;
      } else {
        aVal = a[sortField];
        bVal = b[sortField];
      }
      if (typeof aVal === "string" && typeof bVal === "string") {
        return sortDir === "asc" ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }
      return sortDir === "asc" ? (aVal as number) - (bVal as number) : (bVal as number) - (aVal as number);
    });
    return data;
  }, [allHistory, search, sortField, sortDir]);

  const totalPages = Math.ceil(filtered.length / perPage);
  const paged = filtered.slice(page * perPage, (page + 1) * perPage);

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("desc");
    }
    setPage(0);
  }

  function exportCSV() {
    const headers = [t("history.colDate"), t("history.colKarat"), t("history.colBuy"), t("history.colSell"), "Unit"];
    const rows = filtered.map((item) => [
      new Date(item.recorded_at).toLocaleDateString(locale),
      item.karat,
      item.buy_price,
      item.sell_price,
      item.unit,
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `gold-history-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
  }

  function SortIcon({ field }: { field: SortField }) {
    if (sortField !== field) return null;
    return sortDir === "asc" ? (
      <ChevronUp className="size-3" />
    ) : (
      <ChevronDown className="size-3" />
    );
  }

  const columns: { key: SortField; label: string }[] = [
    { key: "recorded_at", label: t("history.colDate") },
    { key: "karat", label: t("history.colKarat") },
    { key: "buy_price", label: t("history.colBuy") },
    { key: "sell_price", label: t("history.colSell") },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
              <History className="size-5 text-[var(--apple-blue)]" />
            </div>
            <div>
              <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">{t("history.title")}</h1>
              <p className="text-sm text-muted-foreground">
                {t("history.subtitle")}
              </p>
            </div>
          </div>

          <Button variant="outline" size="sm" onClick={exportCSV} className="gap-2">
            <Download className="size-4" />
            {t("history.exportCsv")}
          </Button>
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={t("history.searchPlaceholder")}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              className="ps-9 pe-3"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">{t("history.display")}</span>
            {PAGE_OPTIONS.map((opt) => (
              <button
                key={opt}
                onClick={() => {
                  setPerPage(opt);
                  setPage(0);
                }}
                className={`rounded-lg px-3 py-1 text-xs font-medium transition-all ${
                  perPage === opt
                    ? "bg-[var(--apple-pricing-blue)] text-white"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        <Card className="bg-card overflow-hidden border-border">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      onClick={() => toggleSort(col.key)}
                      className="cursor-pointer select-none px-4 py-3 text-start text-xs font-medium text-muted-foreground transition-colors hover:text-[var(--apple-blue)]"
                    >
                      <div className="flex items-center gap-1">
                        {col.label}
                        <SortIcon field={col.key} />
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {paged.map((item, i) => (
                  <motion.tr
                    key={item.id + "-" + i}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: i * 0.02 }}
                    className="border-b border-border transition-colors hover:bg-[var(--apple-paper-frost)]"
                  >
                    <td className="px-4 py-3 text-foreground">
                      {new Date(item.recorded_at).toLocaleDateString(locale, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--apple-blue)]">{item.karat}</td>
                    <td className="font-mono px-4 py-3 text-foreground">
                      {item.buy_price.toLocaleString(locale)}
                    </td>
                    <td className="font-mono px-4 py-3 font-semibold text-[var(--apple-blue)]">
                      {item.sell_price.toLocaleString(locale)}
                    </td>
                  </motion.tr>
                ))}
                {paged.length === 0 && (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-12 text-center text-muted-foreground"
                    >
                      {isLoading
                        ? t("common.loading")
                        : search.trim()
                          ? t("history.noResults")
                          : lang === "ar"
                            ? "لا توجد سجلات أسعار تاريخية محفوظة بعد. سيتم تسجيل الأسعار هنا عند تغيّرها."
                            : "No recorded price history yet. Prices are recorded here as they change."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-border px-4 py-3">
            <p className="text-xs text-muted-foreground">
              {t("history.showing")} {page * perPage + 1}-
              {Math.min((page + 1) * perPage, filtered.length)} {t("history.of")}{" "}
              {filtered.length} {t("history.results")}
            </p>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setPage(0)}
                disabled={page === 0}
              >
                <ChevronsRight className="size-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
              >
                <ChevronRight className="size-4" />
              </Button>
              <span className="px-3 text-sm font-medium text-foreground">
                {page + 1} / {totalPages || 1}
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                disabled={page >= totalPages - 1}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setPage(totalPages - 1)}
                disabled={page >= totalPages - 1}
              >
                <ChevronsLeft className="size-4" />
              </Button>
            </div>
          </div>
        </Card>
      </motion.div>
    </div>
  );
}
