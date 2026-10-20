"use client";

import { useRef, useState } from "react";
import { toPng } from "html-to-image";
import { Download, Share2, Copy, Image as ImageIcon } from "lucide-react";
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

function formatNum(n: number) {
  try {
    return new Intl.NumberFormat("en-US").format(Math.round(n));
  } catch {
    return String(Math.round(n));
  }
}

export function SharePriceImage({ prices, lastUpdate, stale }: SharePriceImageProps) {
  const { lang, t } = useLanguage();
  const cardRef = useRef<HTMLDivElement>(null);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  const isAr = lang === "ar";
  const top = prices.slice(0, 8);

  const generate = async (): Promise<Blob | null> => {
    if (!cardRef.current) return null;
    try {
      const dataUrl = await toPng(cardRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: "#0a0a0a",
      });
      const res = await fetch(dataUrl);
      return await res.blob();
    } catch (e) {
      console.error("[share-price] generate failed", e);
      return null;
    }
  };

  const download = async () => {
    setGenerating(true);
    trackEvent({ name: "share_price_image", path: "/", meta: { action: "download" } });
    try {
      const blob = await generate();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `egoldlive-prices-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setGenerating(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const share = async () => {
    setGenerating(true);
    trackEvent({ name: "share_price_image", path: "/", meta: { action: "share" } });
    try {
      const blob = await generate();
      if (!blob) {
        copyLink();
        return;
      }
      const file = new File([blob], "egoldlive-gold-prices.png", { type: "image/png" });
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: isAr ? "أسعار الذهب اليوم | egoldlive.com" : "Gold prices today | egoldlive.com",
          text: isAr ? "أسعار الذهب محدثة من egoldlive.com" : "Updated gold prices from egoldlive.com",
          files: [file],
        });
        return;
      }
      // fallback download
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `egoldlive-prices-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      copyLink();
    } finally {
      setGenerating(false);
    }
  };

  const ts = lastUpdate ? new Date(lastUpdate).toLocaleString(isAr ? "ar-EG" : "en-US") : new Date().toLocaleString(isAr ? "ar-EG" : "en-US");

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
          style={{ width: 720, background: "linear-gradient(135deg, #0a0a0a 0%, #111111 60%, #0a0a0a 100%)", color: "#fff", padding: 32, fontFamily: "system-ui, -apple-system, Segoe UI, Arial" }}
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
              <div style={{ fontSize: 12 }}>{ts}</div>
              {stale && <div style={{ fontSize: 11, color: "#f59e0b", marginTop: 4 }}>{isAr ? "قد تكون الأسعار قديمة" : "Prices may be stale"}</div>}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
            {top.map((p) => (
              <div key={p.karat} style={{ border: "1px solid rgba(251,191,36,0.25)", borderRadius: 12, padding: 12, background: "rgba(251,191,36,0.06)" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                  <div style={{ fontWeight: 700 }}>{isAr ? p.name_ar : p.name_en}</div>
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>{p.karat}</div>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <div>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>{isAr ? "شراء" : "Buy"}</div>
                    <div style={{ fontWeight: 700 }}>{formatNum(p.buy_price)} EGP</div>
                  </div>
                  <div style={{ textAlign: isAr ? "left" : "right" }}>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>{isAr ? "بيع" : "Sell"}</div>
                    <div style={{ fontWeight: 800, color: "#fbbf24" }}>{formatNum(p.sell_price)} EGP</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 16, display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11, color: "rgba(255,255,255,0.5)" }}>
            <div>{isAr ? "المصدر: سوق الذهب المصري" : "Source: Egyptian Gold Market"}</div>
            <div>egoldlive.com</div>
          </div>
        </div>
      </div>
      <Button variant="outline" size="sm" onClick={share} disabled={generating}>
        <Share2 className="size-4" />
        {generating ? t("share.generating") : t("share.share")}
      </Button>
      <Button variant="outline" size="sm" onClick={download} disabled={generating}>
        <Download className="size-4" />
        {t("share.download")}
      </Button>
      <Button variant="outline" size="sm" onClick={copyLink}>
        <Copy className="size-4" />
        {copied ? (isAr ? "تم النسخ" : "Copied") : t("share.copyLink")}
      </Button>
    </div>
  );
}
