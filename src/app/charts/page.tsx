"use client";

import { useState, useRef, useCallback } from "react";
import { motion } from "framer-motion";
import {
  Download,
  Maximize2,
  Minimize2,
  TrendingUp,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import PriceChart from "@/components/charts/PriceChart";
import { useGoldPrices } from "@/hooks/use-gold";

const TIME_FILTERS = [
  { label: "24 ساعة", value: "24h", hours: 24 },
  { label: "7 أيام", value: "7d", hours: 168 },
  { label: "30 يوم", value: "30d", hours: 720 },
  { label: "3 أشهر", value: "3m", hours: 2160 },
  { label: "6 أشهر", value: "6m", hours: 4320 },
  { label: "سنة", value: "1y", hours: 8760 },
  { label: "الكل", value: "all", hours: 0 },
] as const;

export default function ChartsPageClient() {
  const { data: pricesData, error, refetch, isFetching } = useGoldPrices();
  const [activeFilter, setActiveFilter] = useState<string>("30d");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [now] = useState(() => Date.now());
  const chartRef = useRef<HTMLDivElement>(null);

  const allHistory = pricesData?.priceHistory ?? [];

  const filteredHistory = allHistory.filter((item) => {
    if (activeFilter === "all") return true;
    const filter = TIME_FILTERS.find((f) => f.value === activeFilter);
    if (!filter) return true;
    const cutoff = now - filter.hours * 3600000;
    return new Date(item.recorded_at).getTime() >= cutoff;
  });

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      chartRef.current?.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  }, []);

  const downloadPNG = useCallback(() => {
    const svg = chartRef.current?.querySelector("svg");
    if (!svg) return;

    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      canvas.width = img.width * 2;
      canvas.height = img.height * 2;
      ctx.scale(2, 2);
      ctx.fillStyle = "#1a1a1a";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);

      const link = document.createElement("a");
      link.download = `gold-prices-${activeFilter}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    };
    img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgData)))}`;
  }, [activeFilter]);

  const downloadCSV = useCallback(() => {
    const headers = ["Date", "Karat", "Buy Price", "Sell Price", "Unit"];
    const rows = filteredHistory.map((item) => [
      item.recorded_at,
      item.karat,
      item.buy_price,
      item.sell_price,
      item.unit,
    ]);

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `gold-prices-${activeFilter}.csv`;
    link.click();
  }, [filteredHistory, activeFilter]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-gold/10">
              <TrendingUp className="size-5 text-gold" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-foreground">رسومات الأسعار</h1>
              <p className="text-sm text-muted-foreground">
                تتبع تطور أسعار الذهب عبر الزمن
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={downloadCSV}>
              <Download className="size-4" />
              CSV
            </Button>
            <Button variant="outline" size="sm" onClick={downloadPNG}>
              <Download className="size-4" />
              PNG
            </Button>
            <Button variant="outline" size="icon-sm" onClick={toggleFullscreen}>
              {isFullscreen ? (
                <Minimize2 className="size-4" />
              ) : (
                <Maximize2 className="size-4" />
              )}
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {TIME_FILTERS.map((filter) => (
            <button
              key={filter.value}
              onClick={() => setActiveFilter(filter.value)}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition-all ${
                activeFilter === filter.value
                  ? "bg-gold text-background shadow-lg shadow-gold/20"
                  : "glass text-muted-foreground hover:text-foreground"
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>

        {error ? (
          <Card className="glass">
            <CardContent className="flex flex-col items-center justify-center py-16">
              <AlertTriangle className="size-12 text-red-400 mb-4" />
              <p className="text-red-400 font-medium mb-2">فشل في تحميل البيانات</p>
              <p className="text-sm text-muted-foreground text-center">
                يرجى المحاولة مرة أخرى
              </p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => refetch()}>
                إعادة المحاولة
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card ref={chartRef} className="glass overflow-hidden">
              <CardContent>
                {filteredHistory.length > 0 ? (
                  <PriceChart data={filteredHistory} karats={["24K", "22K", "21K", "18K"]} />
                ) : (
                  <div className="flex flex-col items-center justify-center py-16">
                    <TrendingUp className="size-12 text-muted-foreground/40 mb-4" />
                    <p className="text-muted-foreground">
                      {isFetching ? "جاري تحميل البيانات..." : "لا توجد بيانات تاريخية متاحة لهذا الفلتر"}
                    </p>
                    <p className="text-xs text-muted-foreground/60 mt-2">
                      البيانات تتراكم تلقائياً مع مرور الوقت
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>

            {pricesData?.prices && pricesData.prices.length > 0 && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {pricesData.prices
                  .filter((p) => ["24K", "22K", "21K", "18K"].includes(p.karat))
                  .map((price, i) => (
                    <motion.div
                      key={price.karat}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.1 }}
                    >
                      <Card className="glass">
                        <CardHeader>
                          <CardTitle className="text-sm text-muted-foreground">
                            {price.name_ar}
                          </CardTitle>
                        </CardHeader>
                        <CardContent>
                          <div className="space-y-1">
                            <div className="flex justify-between text-sm">
                              <span className="text-muted-foreground">شراء</span>
                              <span className="font-mono font-semibold text-foreground">
                                {price.buy_price.toLocaleString("ar-EG")} ج.م
                              </span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-muted-foreground">بيع</span>
                              <span className="font-mono font-semibold text-gold">
                                {price.sell_price.toLocaleString("ar-EG")} ج.م
                              </span>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    </motion.div>
                  ))}
              </div>
            )}
          </>
        )}
      </motion.div>
    </div>
  );
}
