"use client"

import { motion } from "framer-motion"
import { TrendingUp, TrendingDown, Coins, RefreshCw, AlertTriangle } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useGoldPrices } from "@/hooks/use-gold"
import { KARATS } from "@/types"

export default function Home() {
  const { data, isLoading, error, refetch, isFetching } = useGoldPrices()
  const prices = data?.prices ?? []

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-8"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-gold/10">
              <Coins className="size-5 text-gold" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-foreground">أسعار الذهب في مصر</h1>
              <p className="text-sm text-muted-foreground">
                أسعار الذهب الحية لجميع العيارات
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} />
            تحديث
          </Button>
        </div>

        {error ? (
          <Card className="glass">
            <CardContent className="flex flex-col items-center justify-center py-16">
              <AlertTriangle className="size-12 text-red-400 mb-4" />
              <p className="text-red-400 font-medium mb-2">فشل في تحميل الأسعار</p>
              <p className="text-sm text-muted-foreground text-center max-w-md">
                حدث خطأ أثناء الاتصال بالخادم. يرجى المحاولة مرة أخرى.
              </p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => refetch()}>
                <RefreshCw className="size-4" />
                إعادة المحاولة
              </Button>
            </CardContent>
          </Card>
        ) : isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Card key={i} className="glass">
                <CardContent className="p-6">
                  <div className="space-y-3 animate-pulse">
                    <div className="h-4 w-24 rounded bg-muted" />
                    <div className="h-8 w-32 rounded bg-muted" />
                    <div className="flex gap-4">
                      <div className="h-4 w-20 rounded bg-muted" />
                      <div className="h-4 w-20 rounded bg-muted" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : prices.length === 0 ? (
          <Card className="glass">
            <CardContent className="flex flex-col items-center justify-center py-16">
              <Coins className="size-12 text-muted-foreground/40 mb-4" />
              <p className="text-muted-foreground">لا توجد أسعار متاحة حالياً</p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => refetch()}>
                <RefreshCw className="size-4" />
                تحديث
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {prices.map((price, i) => {
                const karatInfo = KARATS.find((k) => k.karat === price.karat)
                const change = price.sell_price - price.buy_price
                const changePercent = price.buy_price > 0 ? ((change / price.buy_price) * 100) : 0
                return (
                  <motion.div
                    key={price.karat}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.05 }}
                  >
                    <Card className="glass hover:border-gold/30 transition-colors">
                      <CardContent className="p-5">
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <div className="flex size-8 items-center justify-center rounded-lg bg-gold/10">
                              <Coins className="size-4 text-gold" />
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-foreground">
                                {karatInfo?.name_ar ?? price.name_ar}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {price.karat} • {karatInfo?.purity ?? "?"}% نقاء
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-muted-foreground">سعر الشراء</span>
                            <span className="font-mono text-lg font-bold text-foreground">
                              {price.buy_price.toLocaleString("ar-EG")}
                              <span className="text-xs font-normal text-muted-foreground mr-1">ج.م</span>
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-muted-foreground">سعر البيع</span>
                            <span className="font-mono text-lg font-bold text-gold">
                              {price.sell_price.toLocaleString("ar-EG")}
                              <span className="text-xs font-normal text-muted-foreground mr-1">ج.م</span>
                            </span>
                          </div>
                        </div>

                        <div className="mt-3 border-t border-border/50 pt-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-muted-foreground">الفرق</span>
                            <div className="flex items-center gap-1">
                              {change >= 0 ? (
                                <TrendingUp className="size-3 text-emerald-500" />
                              ) : (
                                <TrendingDown className="size-3 text-red-500" />
                              )}
                              <span
                                className={`font-mono text-xs font-semibold ${
                                  change >= 0 ? "text-emerald-500" : "text-red-500"
                                }`}
                              >
                                {change >= 0 ? "+" : ""}
                                {changePercent.toFixed(2)}%
                              </span>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </motion.div>
                )
              })}
            </div>

            <Card className="glass overflow-hidden">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border/50 bg-muted/30">
                        <th className="px-4 py-3 text-start font-medium text-muted-foreground">العيار</th>
                        <th className="px-4 py-3 text-start font-medium text-muted-foreground">النقاء</th>
                        <th className="px-4 py-3 text-start font-medium text-muted-foreground">سعر الشراء (ج.م)</th>
                        <th className="px-4 py-3 text-start font-medium text-muted-foreground">سعر البيع (ج.م)</th>
                        <th className="px-4 py-3 text-start font-medium text-muted-foreground">الفرق</th>
                      </tr>
                    </thead>
                    <tbody>
                      {prices.map((price) => {
                        const karatInfo = KARATS.find((k) => k.karat === price.karat)
                        const spread = price.sell_price - price.buy_price
                        return (
                          <tr
                            key={price.karat}
                            className="border-b border-border/30 last:border-b-0 hover:bg-muted/20 transition-colors"
                          >
                            <td className="px-4 py-3 font-medium text-foreground">
                              {price.name_ar}
                              <span className="text-xs text-muted-foreground mr-2">({price.karat})</span>
                            </td>
                            <td className="px-4 py-3 text-muted-foreground">
                              {karatInfo?.purity ?? "?"}%
                            </td>
                            <td className="px-4 py-3 font-mono font-semibold text-foreground">
                              {price.buy_price.toLocaleString("ar-EG")}
                            </td>
                            <td className="px-4 py-3 font-mono font-semibold text-gold">
                              {price.sell_price.toLocaleString("ar-EG")}
                            </td>
                            <td className="px-4 py-3 font-mono text-muted-foreground">
                              {spread.toLocaleString("ar-EG")}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </>
        )}

        {data?.lastUpdate && (
          <p className="text-center text-xs text-muted-foreground/60">
            آخر تحديث: {new Date(data.lastUpdate).toLocaleString("ar-EG")}
          </p>
        )}
      </motion.div>
    </div>
  )
}
