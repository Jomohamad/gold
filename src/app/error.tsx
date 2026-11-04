"use client"

import { useEffect } from "react"
import { AlertTriangle, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const { t } = useLanguage()
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <div className="mb-6 flex size-20 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertTriangle className="size-10" />
      </div>

      <h2 className="mb-2 text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
        {t("errorPage.title")}
      </h2>

      <p className="mb-8 max-w-md text-muted-foreground">
        {t("errorPage.description")}
      </p>

      <Button onClick={reset} className="gap-2 bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)]">
        <RefreshCw className="size-4" />
        {t("errorPage.retry")}
      </Button>
    </div>
  )
}
