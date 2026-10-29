"use client";

import { useRef, useState } from "react";
import { toPng } from "html-to-image";
import toast from "react-hot-toast";
import { Download, Share2, Copy, Image as ImageIcon, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import { trackEvent } from "@/lib/analytics";

interface SharePriceImageProps {
  prices: Array<{
    karat: string;
    name_ar: string;
    name_en: string;
    buy_price: number;
    sell_price: number;
    updated_at?: string | null;
  }>;
  lastUpdate?: string | null;
  stale?: boolean;
}

/** Arabic-Indic digits for Arabic, Latin digits otherwise. */
function formatNum(value: number, isAr: boolean) {
  try {
    return new Intl.NumberFormat(isAr ? "ar-EG" : "en-US", {
      maximumFractionDigits: 0,
    }).format(Math.round(value));
  } catch {
    return String(Math.round(value));
  }
}

/**
 * Canonical, shareable URL for the current page.
 *
 * Never copies a URL with tracking query parameters or a hash. `NEXT_PUBLIC_SITE_URL`
 * can pin the public domain; otherwise the current origin is used.
 */
function canonicalUrl(): string {
  if (typeof window === "undefined") return "";
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  const origin = configured || window.location.origin;
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  return `${origin}${path === "/" ? "/" : path}`;
}

export function SharePriceImage({ prices, lastUpdate, stale }: SharePriceImageProps) {
  const { lang, t } = useLanguage();
  const cardRef = useRef<HTMLDivElement>(null);
  const [generating, setGenerating] = useState<"download" | "share" | null>(null);
  const [copied, setCopied] = useState(false);

  const isAr = lang === "ar";
  const top = prices.slice(0, 8);

  const generate = async (): Promise<Blob> => {
    if (!cardRef.current) throw new Error("missing card");
    const dataUrl = await toPng(cardRef.current, {
      cacheBust: true,
      pixelRatio: 2,
      backgroundColor: "#0a0a0a",
    });
    const response = await fetch(dataUrl);
    if (!response.ok) throw new Error("could not read generated image");
    return response.blob();
  };

  const saveBlob = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `egoldlive-prices-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const download = async () => {
    if (generating) return;
    setGenerating("download");
    trackEvent({ name: "share_price_image", path: "/", meta: { action: "download" } });
    try {
      const blob = await generate();
      saveBlob(blob);
      toast.success(isAr ? "تم تنزيل الصورة" : "Image downloaded");
    } catch (error) {
      console.error("[share-price] download failed", error);
      toast.error(
        isAr ? "تعذّر إنشاء الصورة. حاول مرة أخرى." : "Could not create the image. Please try again."
      );
    } finally {
      setGenerating(null);
    }
  };

  const copyLink = async () => {
    const url = canonicalUrl();
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
      toast.success(isAr ? "تم نسخ رابط الصفحة" : "Page link copied");
    } catch {
      // Clipboard can be blocked (insecure context or denied permission).
      toast.error(
        isAr ? "تعذّر نسخ الرابط. انسخه من شريط العنوان." : "Could not copy the link. Copy it from the address bar."
      );
    }
  };

  const share = async () => {
    if (generating) return;
    setGenerating("share");
    trackEvent({ name: "share_price_image", path: "/", meta: { action: "share" } });
    try {
      const blob = await generate();
      const file = new File([blob], "egoldlive-gold-prices.png", { type: "image/png" });

      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: isAr ? "أسعار الذهب اليوم | egoldlive.com" : "Gold prices today | egoldlive.com",
          text: isAr
            ? "أسعار الذهب محدثة من egoldlive.com"
            : "Updated gold prices from egoldlive.com",
          files: [file],
        });
        toast.success(isAr ? "تمت المشاركة" : "Shared");
        return;
      }

      // No native file sharing: download the image and tell the visitor what
      // actually happened instead of silently pretending a share succeeded.
      saveBlob(blob);
      toast.success(
        isAr
          ? "المشاركة غير مدعومة هنا — تم تنزيل الصورة لمشاركتها."
          : "Sharing is not supported here — the image was downloaded so you can share it."
      );
    } catch (error) {
      // AbortError means the visitor cancelled the native share sheet; that is
      // not a failure and should not show an error toast.
      if ((error as { name?: string })?.name === "AbortError") return;
      console.error("[share-price] share failed", error);
      toast.error(
        isAr ? "تعذّرت المشاركة. يمكنك تنزيل الصورة بدلًا من ذلك." : "Sharing failed. You can download the image instead."
      );
    } finally {
      setGenerating(null);
    }
  };

  const timestamp = lastUpdate ? new Date(lastUpdate) : null;
  const ts =
    timestamp && !Number.isNaN(timestamp.getTime())
      ? timestamp.toLocaleString(isAr ? "ar-EG" : "en-US")
      : "";

  if (!prices || prices.length === 0) {
    return (
      <Button variant="outline" size="sm" disabled>
        <ImageIcon className="size-4" />
        {t("share.unavailable")}
      </Button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="fixed left-[-9999px] top-[-9999px]" aria-hidden>
        <div
          ref={cardRef}
          dir={isAr ? "rtl" : "ltr"}
          style={{
            width: 720,
            background: "linear-gradient(135deg, #0a0a0a 0%, #111111 60%, #0a0a0a 100%)",
            color: "#fff",
            padding: 32,
            fontFamily:
              "'Segoe UI', Tahoma, 'Noto Naskh Arabic', 'Noto Sans Arabic', Arial, sans-serif",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 44, height: 44, borderRadius: 12, background: "rgba(251,191,36,0.12)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 1v6m0 6v6M4.22 4.22l4.24 4.24m7.08 7.08l4.24 4.24M1 12h6m6 0h6M4.22 19.78l4.24-4.24m7.08-7.08l4.24-4.24"/></svg>
              </div>
              <div>
                <div style={{ fontSize: 20, fontWeight: 800, background: "linear-gradient(90deg, #fbbf24, #f59e0b)", WebkitBackgroundClip: "text", color: "transparent" }}>egoldlive.com</div>
                <div style={{ fontSize: 12, color: "rgba(255,255,255,0.6)" }}>{isAr ? "أسعار الذهب في مصر" : "Gold Prices in Egypt"}</div>
              </div>
            </div>
            <div style={{ textAlign: isAr ? "left" : "right" }}>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>{isAr ? "وقت التحديث" : "Last updated"}</div>
              <div style={{ fontSize: 12 }}>{ts || (isAr ? "غير متاح" : "Unavailable")}</div>
              {stale && <div style={{ fontSize: 11, color: "#f59e0b", marginTop: 4 }}>{isAr ? "قد تكون الأسعار قديمة" : "Prices may be stale"}</div>}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
            {top.map((p) => (
              <div key={p.karat} style={{ border: "1px solid rgba(251,191,36,0.25)", borderRadius: 12, padding: 12, background: "rgba(251,191,36,0.06)" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                  <div style={{ fontWeight: 700 }}>{isAr ? p.name_ar : p.name_en}</div>
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }} dir="ltr">{p.karat}</div>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <div>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>{isAr ? "شراء" : "Buy"}</div>
                    <div style={{ fontWeight: 700 }}>{formatNum(p.buy_price, isAr)} {isAr ? "ج.م" : "EGP"}</div>
                  </div>
                  <div style={{ textAlign: isAr ? "left" : "right" }}>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>{isAr ? "بيع" : "Sell"}</div>
                    <div style={{ fontWeight: 800, color: "#fbbf24" }}>{formatNum(p.sell_price, isAr)} {isAr ? "ج.م" : "EGP"}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 16, display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11, color: "rgba(255,255,255,0.5)" }}>
            <div>{isAr ? "المصدر: سوق الذهب المصري" : "Source: Egyptian Gold Market"}</div>
            <div dir="ltr">egoldlive.com</div>
          </div>
        </div>
      </div>

      <Button variant="outline" size="sm" onClick={() => void share()} disabled={Boolean(generating)}>
        {generating === "share" ? <Loader2 className="size-4 animate-spin" /> : <Share2 className="size-4" />}
        {generating === "share" ? t("share.generating") : t("share.share")}
      </Button>
      <Button variant="outline" size="sm" onClick={() => void download()} disabled={Boolean(generating)}>
        {generating === "download" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
        {generating === "download" ? t("share.generating") : t("share.download")}
      </Button>
      <Button variant="outline" size="sm" onClick={() => void copyLink()} aria-live="polite">
        <Copy className="size-4" />
        {copied ? (isAr ? "تم النسخ" : "Copied") : t("share.copyLink")}
      </Button>
    </div>
  );
}
