"use client"

import { useState, useEffect } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { RefreshCw } from "lucide-react"
import toast from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import { useRefreshLivePrices } from "@/hooks/use-gold"

export function RefreshButton() {
  const refreshLivePrices = useRefreshLivePrices()
  const { lang, t } = useLanguage()
  const isAr = lang === "ar"
  const [visible, setVisible] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 300)
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  const refreshPrices = async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      const result = await refreshLivePrices()
      if (!result.ok) {
        toast.error(isAr ? "تعذر تحديث الأسعار. حاول مرة أخرى." : "Could not refresh prices. Try again.")
      } else if (result.updated && !result.stale) {
        toast.success(isAr ? "تم تحديث الأسعار" : "Prices updated")
      } else if (result.stale) {
        toast(
          isAr
            ? "لم تتوفر أسعار أحدث الآن. نعرض آخر أسعار محفوظة."
            : "No newer prices are available right now. Showing the last stored prices.",
          { icon: "⏳" }
        )
      } else {
        toast(isAr ? "الأسعار محدثة بالفعل" : "Prices are already up to date", { icon: "✓" })
      }
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, scale: 0.8, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.8, y: 20 }}
          transition={{ duration: 0.2 }}
          className="fixed bottom-24 start-6 z-50"
        >
          <Button
            onClick={refreshPrices}
            disabled={refreshing}
            size="icon"
            aria-label={t("a11y.refreshPrices")}
            aria-busy={refreshing}
            title={t("a11y.refreshPrices")}
            className="rounded-full bg-[var(--apple-pricing-blue)] text-white  hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] "
          >
            <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
