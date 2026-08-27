"use client"

import { useState, useEffect } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import { useRefreshLivePrices } from "@/hooks/use-gold"

export function RefreshButton() {
  const refreshLivePrices = useRefreshLivePrices()
  const { t } = useLanguage()
  const [visible, setVisible] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 300)
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  const refreshPrices = async () => {
    setRefreshing(true)
    try {
      await refreshLivePrices()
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
          className="fixed bottom-24 left-6 z-50"
        >
          <Button
            onClick={refreshPrices}
            size="icon"
            aria-label={t("a11y.refreshPrices")}
            className="rounded-full bg-gold text-background shadow-lg shadow-gold/20 hover:bg-gold-dark hover:shadow-gold/30"
          >
            <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
          </Button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}