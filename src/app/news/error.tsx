"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";

/**
 * Route-level boundary for /news.
 *
 * The news list is client-rendered, so a thrown render error used to replace
 * the whole route with the generic global boundary. Keeping a dedicated one
 * here gives the reader the actual state of the page and a retry that re-runs
 * the failed segment without a full reload.
 */
export default function NewsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";

  useEffect(() => {
    console.error("[news] route error", error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center px-4 py-16 text-center">
      <div className="mb-6 flex size-20 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertTriangle className="size-10" />
      </div>

      <h1 className="mb-2 text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
        {isAr ? "تعذّر تحميل صفحة الأخبار" : "The news page could not load"}
      </h1>
      <p className="mb-8 max-w-md text-sm leading-relaxed text-muted-foreground">
        {isAr
          ? "حدث خطأ أثناء عرض الأخبار. لم نفقد أي بيانات محفوظة — أعد المحاولة أو تابع من الصفحة الرئيسية."
          : "Something went wrong while rendering the news. No saved data was lost — retry, or continue from the homepage."}
      </p>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button onClick={reset} className="gap-2">
          <RefreshCw className="size-4" />
          {isAr ? "إعادة المحاولة" : "Try again"}
        </Button>
        <Link href="/" className={buttonVariants({ variant: "outline", className: "gap-2" })}>
          <Home className="size-4" />
          {isAr ? "الصفحة الرئيسية" : "Homepage"}
        </Link>
      </div>
    </div>
  );
}
