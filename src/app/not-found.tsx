"use client"

import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { BrandLogo } from "@/components/layout/BrandLogo"
import { useLanguage } from "@/contexts/language-context"

export default function NotFound() {
  const { t } = useLanguage()

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <BrandLogo className="mb-6 h-16 p-2" priority />

      <h1 className="mb-2 text-6xl font-semibold text-[var(--apple-blue)]">404</h1>

      <h2 className="mb-4 text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
        {t("notFound.title")}
      </h2>

      <p className="mb-8 max-w-md text-muted-foreground">
        {t("notFound.description")}
      </p>

      <Button
        render={<Link href="/" />}
        className="gap-2 bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)]"
      >
        {t("notFound.backHome")}
        <ArrowLeft className="size-4" />
      </Button>
    </div>
  )
}
