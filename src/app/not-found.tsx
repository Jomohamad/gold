import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { BrandLogo } from "@/components/layout/BrandLogo"

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <BrandLogo className="mb-6 h-16 p-2" priority />

      <h1 className="mb-2 text-6xl font-bold text-gold">404</h1>

      <h2 className="mb-4 text-xl font-semibold text-foreground">
        الصفحة غير موجودة
      </h2>

      <p className="mb-8 max-w-md text-muted-foreground">
        يبدو أن الصفحة التي تبحث عنها غير موجودة أو تم نقلها. لا تقلق، يمكنك
        العودة إلى الصفحة الرئيسية.
      </p>

      <Button
        render={<Link href="/" />}
        className="gap-2 bg-gold text-background hover:bg-gold-dark"
      >
        العودة للرئيسية
        <ArrowLeft className="size-4" />
      </Button>
    </div>
  )
}
