"use client";

import { useMemo, useRef, useState } from "react";
import { toPng } from "html-to-image";
import toast from "react-hot-toast";
import {
  Copy,
  Download,
  Image as ImageIcon,
  Loader2,
  Share2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/language-context";
import { useHydrated } from "@/hooks/use-hydration";
import { trackEvent } from "@/lib/analytics";
import { getPublicShareUrl } from "@/lib/url-obfuscation-client";
import { parseTimestamp } from "@/lib/daily-report-core";
import { buildShareText } from "@/lib/share-text";
import { priceDirection, signedNumber } from "@/lib/price-direction";
import { cn } from "@/lib/utils";

interface PriceRow {
  karat: string;
  name_ar: string;
  name_en: string;
  buy_price: number;
  sell_price: number;
  unit?: string;
  updated_at?: string | null;
}

interface HistoryRow {
  karat: string;
  sell_price: number | string;
  recorded_at: string;
}

export interface SharePoint {
  t: number;
  v: number;
}

/**
 * One selectable thing a visitor can share: the homepage overview, a karat or
 * coin, a currency, a product, or the page currently open. `series` must contain
 * only actually recorded observations; an empty series means no chart is drawn.
 */
export interface ShareTarget {
  id: string;
  kind: "overview" | "karat" | "coin" | "currency" | "product" | "page" | "report";
  label_ar: string;
  label_en: string;
  href: string;
  prices?: PriceRow[];
  value?: {
    buy?: number;
    sell?: number;
    unit_ar: string;
    unit_en: string;
    /** Currency suffix drawn after the number, e.g. EGP or USD. */
    suffix_ar?: string;
    suffix_en?: string;
    updatedAt?: string | null;
    stale?: boolean;
  };
  series?: SharePoint[];
  note_ar?: string;
  note_en?: string;
}

interface SharePriceImageProps {
  prices: PriceRow[];
  lastUpdate?: string | null;
  stale?: boolean;
  history?: HistoryRow[];
  /** Preselected context, e.g. the karat or currency currently being viewed. */
  current?: ShareTarget;
  /**
   * Homepage-only extras. The homepage does not render exchange rates, but the
   * full-site share overview still offers them so a visitor can share any
   * supported currency from the same dialog.
   */
  currencyTargets?: ShareTarget[];
  /** Controlled dialog state, for a three-dot menu / report share action. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Hide the standalone trigger when another control opens the dialog. */
  hideTrigger?: boolean;
}

/** Arabic-Indic digits for Arabic, Latin digits otherwise. */
function formatNum(value: number, isAr: boolean, digits = 0) {
  try {
    return new Intl.NumberFormat(isAr ? "ar-EG" : "en-US", {
      maximumFractionDigits: digits,
    }).format(value);
  } catch {
    return String(value);
  }
}

/**
 * Canonical, shareable URL for any path on this site.
 *
 * Never copies a URL with tracking query parameters or a hash. `NEXT_PUBLIC_SITE_URL`
 * can pin the public domain; otherwise the current origin is used.
 */
async function canonicalUrl(href: string): Promise<string> {
  if (typeof window === "undefined") return "";
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  const origin = configured || window.location.origin;
  const clean = href.split(/[?#]/)[0] || "/";
  // Copy the opaque address, never the readable one, so a shared link does not
  // reveal the internal path.
  return getPublicShareUrl(clean, origin);
}

/**
 * Decode a `data:` URL into a Blob without going through `fetch`.
 *
 * `fetch(dataUrl)` is rejected by the site's CSP because `data:` is not part of
 * `connect-src`, which used to make both download and native sharing fail.
 */
function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(",");
  if (comma === -1) throw new Error("invalid generated image");
  const header = dataUrl.slice(0, comma);
  const payload = dataUrl.slice(comma + 1);
  const mime = /data:([^;]+)/.exec(header)?.[1] ?? "image/png";
  const binary = header.includes(";base64") ? atob(payload) : decodeURIComponent(payload);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mime });
}

function buildSeries(history: HistoryRow[] | undefined, karat: string): SharePoint[] {
  if (!history) return [];
  return history
    .filter((row) => row.karat === karat)
    .map((row) => ({ t: parseTimestamp(row.recorded_at) ?? NaN, v: Number(row.sell_price) }))
    .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.v) && point.v > 0)
    .sort((a, b) => a.t - b.t);
}

function SeriesChart({
  series,
  isAr,
  locale,
}: {
  series: SharePoint[];
  isAr: boolean;
  locale: string;
}) {
  const points = series.filter(
    (point) => Number.isFinite(point.t) && Number.isFinite(point.v)
  );
  if (points.length < 2) return null;

  const width = 640;
  const height = 170;
  const padX = 8;
  const padY = 16;
  const values = points.map((point) => point.v);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.max(Math.abs(max), 1) * 0.01;
  const stepX = (width - padX * 2) / (points.length - 1);
  const xOf = (index: number) => padX + index * stepX;
  const yOf = (value: number) =>
    height - padY - ((value - min) / span) * (height - padY * 2);

  const line = points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${xOf(index).toFixed(1)} ${yOf(point.v).toFixed(1)}`)
    .join(" ");
  const area = `${line} L ${xOf(points.length - 1).toFixed(1)} ${height - padY} L ${padX} ${
    height - padY
  } Z`;

  const first = points[0];
  const last = points[points.length - 1];
  const change = last.v - first.v;
  const changePct = first.v > 0 ? (change / first.v) * 100 : null;
  const changeDirection = priceDirection(change);
  const changeColor =
    changeDirection === "up"
      ? "#34d399"
      : changeDirection === "down"
        ? "#f87171"
        : "rgba(255,255,255,0.7)";
  const dateOf = (t: number) =>
    new Date(t).toLocaleDateString(locale, { month: "short", day: "numeric" });

  return (
    <div style={{ marginTop: 14 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 11,
          color: "rgba(255,255,255,0.55)",
          marginBottom: 4,
        }}
      >
        <span>{dateOf(first.t)}</span>
        <span style={{ color: changeColor, fontWeight: 600 }} dir="ltr">
          {signedNumber(change)}
          {formatNum(change, false, 2)}
          {changePct !== null ? ` (${signedNumber(changePct)}${formatNum(changePct, false, 2)}%)` : ""}
        </span>
        <span>{dateOf(last.t)}</span>
      </div>
      <svg width="100%" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={isAr ? "سجل السعر" : "Price history"}>
        <defs>
          <linearGradient id="shareSeriesFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0071e3" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#0071e3" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#shareSeriesFill)" />
        <path d={line} fill="none" stroke="#0071e3" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <div
        dir="ltr"
        style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "rgba(255,255,255,0.45)" }}
      >
        <span>{formatNum(min, false, 2)}</span>
        <span>{formatNum(max, false, 2)}</span>
      </div>
    </div>
  );
}

export function SharePriceImage({
  prices,
  lastUpdate,
  stale,
  history,
  current,
  currencyTargets,
  open,
  onOpenChange,
  hideTrigger,
}: SharePriceImageProps) {
  const { lang, t } = useLanguage();
  const isAr = lang === "ar";
  const locale = isAr ? "ar-EG" : "en-US";
  const cardRef = useRef<HTMLDivElement>(null);
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = open !== undefined;
  const dialogOpen = isControlled ? open : internalOpen;
  const setDialogOpen = (next: boolean) => {
    if (!isControlled) setInternalOpen(next);
    onOpenChange?.(next);
  };
  const [selectedId, setSelectedId] = useState(current?.id ?? "overview");
  const [generating, setGenerating] = useState<"download" | "share" | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [linkPreview, setLinkPreview] = useState("");
  // The capture surface shows the live "last update" timestamp, which can be
  // newer on the client than in the server HTML. Rendering it only after mount
  // keeps hydration deterministic without hiding any data from the actual image.
  const mounted = useHydrated();

  const targets = useMemo<ShareTarget[]>(() => {
    // A detail page (karat, coin, currency, report, product or generic page)
    // passes `current`. In that context the share dialog must expose only that
    // item: sharing must never fall back to the homepage overview or to
    // unrelated karats/currencies. The homepage deliberately omits `current`
    // and keeps the full overview plus every supported item.
    if (current) return [current];

    const list: ShareTarget[] = [];
    if (prices.length > 0) {
      list.push({
        id: "overview",
        kind: "overview",
        label_ar: "الرئيسية — نظرة عامة على الأسعار",
        label_en: "Homepage — price overview",
        href: "/",
        prices,
      });

      for (const price of prices) {
        const href = `/item/${price.karat}`;
        const isCoin = price.unit === "coin";
        list.push({
          id: `price-${price.karat}`,
          kind: isCoin ? "coin" : "karat",
          label_ar: price.name_ar,
          label_en: price.name_en,
          href,
          value: {
            buy: price.buy_price,
            sell: price.sell_price,
            unit_ar: isCoin ? "للقطعة" : "للجرام",
            unit_en: isCoin ? "per coin" : "per gram",
            updatedAt: price.updated_at ?? lastUpdate ?? null,
            stale,
          },
          series: buildSeries(history, price.karat),
        });
      }
    }

    if (currencyTargets?.length) {
      list.push(...currencyTargets);
    }

    return list;
  }, [prices, history, current, lastUpdate, stale, currencyTargets]);

  const selected = targets.find((target) => target.id === selectedId) ?? targets[0];

  const openDialog = () => {
    setSelectedId(current?.id ?? targets[0]?.id ?? "overview");
    setCopied(false);
    setCopyFailed(false);
    setDialogOpen(true);
  };

  const generate = async (): Promise<Blob> => {
    if (!cardRef.current) throw new Error("missing share card");
    const dataUrl = await toPng(cardRef.current, {
      cacheBust: true,
      pixelRatio: 2,
      backgroundColor: "#0a0a0a",
    });
    // Decode the data URL in place. Fetching it would be blocked by the site's
    // CSP (data: is not in connect-src) and would fail wherever the browser is
    // offline, so the generated bytes are converted directly instead.
    return dataUrlToBlob(dataUrl);
  };

  const fileName = (target: ShareTarget) =>
    `egoldlive-${target.kind}-${target.id.replace(/[^a-z0-9-]/gi, "-")}-${new Date()
      .toISOString()
      .slice(0, 10)}.png`;

  const saveBlob = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const download = async () => {
    if (generating || !selected) return;
    setGenerating("download");
    trackEvent({ name: "share_price_image", path: selected.href, meta: { action: "download", target: selected.kind } });
    try {
      const blob = await generate();
      saveBlob(blob, fileName(selected));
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

  const copyText = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback for insecure contexts or denied clipboard permission.
      try {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand("copy");
        textarea.remove();
        return ok;
      } catch {
        return false;
      }
    }
  };

  /** Share text contains only the selected target's real stored values. */
  const shareTextFor = (target: ShareTarget): string =>
    buildShareText({ target, isAr, locale, lastUpdate });

  const copyLink = async () => {
    if (!selected) return;
    const url = await canonicalUrl(selected.href);
    if (!url) return;
    setLinkPreview(url);
    setCopyFailed(false);
    if (await copyText(url)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
      toast.success(isAr ? "تم نسخ الرابط" : "Link copied");
    } else {
      setCopyFailed(true);
      toast.error(
        isAr
          ? "تعذّر نسخ الرابط تلقائياً. يمكنك نسخه من الحقل الظاهر."
          : "Could not copy automatically. Copy it from the field shown."
      );
    }
  };

  const share = async () => {
    if (generating || !selected) return;
    setGenerating("share");
    trackEvent({ name: "share_price_image", path: selected.href, meta: { action: "share", target: selected.kind } });
    try {
      const url = await canonicalUrl(selected.href);
      const title = `${isAr ? selected.label_ar : selected.label_en} | egoldlive.com`;
      const text = shareTextFor(selected);

      const blob = await generate();
      const file = new File([blob], fileName(selected), { type: "image/png" });

      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title, text, url, files: [file] });
        toast.success(isAr ? "تمت المشاركة" : "Shared");
        return;
      }

      if (navigator.share) {
        await navigator.share({ title, text, url });
        toast.success(isAr ? "تمت المشاركة" : "Shared");
        return;
      }

      // No native sharing: copy the real text plus canonical link. Only if the
      // clipboard is unavailable do we fall back to downloading the image.
      if (url && (await copyText(`${text}\n${url}`))) {
        toast.success(
          isAr
            ? "المشاركة غير مدعومة هنا — تم نسخ النص والرابط."
            : "Sharing is not supported here — the text and link were copied."
        );
        return;
      }

      saveBlob(blob, fileName(selected));
      toast.success(
        isAr
          ? "المشاركة غير مدعومة هنا — تم تنزيل الصورة لمشاركتها."
          : "Sharing is not supported here — the image was downloaded so you can share it."
      );
    } catch (error) {
      // AbortError means the visitor cancelled the native share sheet. That is
      // neither success nor failure, so no toast is shown.
      if ((error as { name?: string })?.name === "AbortError") return;
      console.error("[share-price] share failed", error);
      toast.error(
        isAr ? "تعذّرت المشاركة. يمكنك تنزيل الصورة بدلًا من ذلك." : "Sharing failed. You can download the image instead."
      );
    } finally {
      setGenerating(null);
    }
  };

  if (targets.length === 0) {
    if (hideTrigger) return null;
    return (
      <Button variant="outline" size="sm" disabled>
        <ImageIcon className="size-4" />
        {t("share.unavailable")}
      </Button>
    );
  }

  const timestampValue = selected?.value?.updatedAt ?? lastUpdate ?? null;
  const timestamp = timestampValue ? new Date(timestampValue) : null;
  const ts =
    timestamp && !Number.isNaN(timestamp.getTime())
      ? timestamp.toLocaleString(locale)
      : "";

  const targetNote = selected
    ? isAr
      ? selected.note_ar
      : selected.note_en
    : undefined;

  return (
    <>
      {!hideTrigger && (
        <Button variant="outline" size="sm" onClick={openDialog}>
          <Share2 className="size-4" />
          {t("share.share")}
        </Button>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{isAr ? "مشاركة أو تنزيل" : "Share or download"}</DialogTitle>
            <DialogDescription>
              {isAr
                ? "اختر ما تريد مشاركته أولاً. الصورة تُنشأ من البيانات الفعلية المعروضة."
                : "Choose what to share first. The image is generated from the actual data shown."}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[45vh] space-y-1.5 overflow-y-auto pe-1" role="radiogroup" aria-label={isAr ? "اختيار المحتوى" : "Choose content"}>
            {targets.map((target) => {
              const active = selected?.id === target.id;
              return (
                <button
                  key={target.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setSelectedId(target.id);
                    setCopied(false);
                    setCopyFailed(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    active
                      ? "border-[var(--apple-blue)]/50 bg-secondary text-foreground"
                      : "border-border text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">
                      {isAr ? target.label_ar : target.label_en}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {target.kind === "overview"
                        ? isAr
                          ? "صفحة الأسعار"
                          : "Price overview"
                        : target.kind === "karat" || target.kind === "coin"
                          ? isAr
                            ? "سعر وسجل"
                            : "Price and history"
                          : target.kind === "currency"
                            ? isAr
                              ? "سعر الصرف"
                              : "Exchange rate"
                            : target.kind === "report"
                              ? isAr
                                ? "تقرير محفوظ"
                                : "Stored report"
                              : isAr
                                ? "هذه الصفحة"
                                : "Current page"}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded-full border",
                      active ? "border-[var(--apple-blue)] bg-[var(--apple-blue)]" : "border-border"
                    )}
                    aria-hidden
                  >
                    {active && <span className="size-1.5 rounded-full bg-background" />}
                  </span>
                </button>
              );
            })}
          </div>

          {copyFailed && selected && (
            <Input
              readOnly
              value={linkPreview}
              onFocus={(event) => event.currentTarget.select()}
              aria-label={isAr ? "رابط الصفحة" : "Page link"}
              dir="ltr"
            />
          )}

          <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
            <Button variant="outline" size="sm" onClick={() => void copyLink()} aria-live="polite">
              <Copy className="size-4" />
              {copied ? (isAr ? "تم النسخ" : "Copied") : t("share.copyLink")}
            </Button>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="outline" size="sm" onClick={() => void download()} disabled={Boolean(generating)}>
                {generating === "download" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Download className="size-4" />
                )}
                {generating === "download" ? t("share.generating") : t("share.download")}
              </Button>
              <Button size="sm" onClick={() => void share()} disabled={Boolean(generating)}>
                {generating === "share" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Share2 className="size-4" />
                )}
                {generating === "share" ? t("share.generating") : t("share.share")}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Hidden capture surface. It only ever renders real values from `selected`. */}
      <div className="pointer-events-none fixed left-[-9999px] top-[-9999px]" aria-hidden>
        {mounted && selected && (
          <div
            ref={cardRef}
            dir={isAr ? "rtl" : "ltr"}
            style={{
              width: 720,
              background: "#0a0a0a",
              color: "#fff",
              padding: 32,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 20,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: "rgba(0,113,227,0.14)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#0071e3"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="3" />
                    <path d="M12 1v6m0 6v6M4.22 4.22l4.24 4.24m7.08 7.08l4.24 4.24M1 12h6m6 0h6M4.22 19.78l4.24-4.24m7.08-7.08l4.24-4.24" />
                  </svg>
                </div>
                <div>
                  <div
                    style={{
                      fontSize: 20,
                      fontWeight: 600,
                      color: "#2997ff",
                    }}
                  >
                    egoldlive.com
                  </div>
                  <div style={{ fontSize: 12, color: "rgba(255,255,255,0.6)" }}>
                    {isAr ? "أسعار الذهب في مصر" : "Gold Prices in Egypt"}
                  </div>
                </div>
              </div>
              <div style={{ textAlign: isAr ? "left" : "right", maxWidth: 260 }}>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>
                  {isAr ? "وقت التحديث" : "Last updated"}
                </div>
                <div style={{ fontSize: 12 }}>{ts || (isAr ? "غير متاح" : "Unavailable")}</div>
                {stale && (
                  <div style={{ fontSize: 11, color: "#ff9f0a", marginTop: 4 }}>
                    {isAr ? "قد تكون الأسعار قديمة" : "Prices may be stale"}
                  </div>
                )}
              </div>
            </div>

            {selected.kind === "overview" && selected.prices ? (
              <>
                <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 10 }}>
                  {isAr ? selected.label_ar : selected.label_en}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
                  {selected.prices.map((price) => (
                    <div
                      key={price.karat}
                      style={{
                        border: "1px solid rgba(0,113,227,0.28)",
                        borderRadius: 12,
                        padding: 12,
                        background: "rgba(0,113,227,0.08)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          marginBottom: 8,
                        }}
                      >
                        <div style={{ fontWeight: 600 }}>{isAr ? price.name_ar : price.name_en}</div>
                        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }} dir="ltr">
                          {price.karat}
                        </div>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <div>
                          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>
                            {isAr ? "شراء" : "Buy"}
                          </div>
                          <div style={{ fontWeight: 600 }}>
                            {formatNum(price.buy_price, isAr)} {isAr ? "ج.م" : "EGP"}
                          </div>
                        </div>
                        <div style={{ textAlign: isAr ? "left" : "right" }}>
                          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>
                            {isAr ? "بيع" : "Sell"}
                          </div>
                          <div style={{ fontWeight: 600, color: "#0071e3" }}>
                            {formatNum(price.sell_price, isAr)} {isAr ? "ج.م" : "EGP"}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 22, fontWeight: 600, marginBottom: 2 }}>
                  {isAr ? selected.label_ar : selected.label_en}
                </div>
                <div style={{ fontSize: 12, color: "rgba(255,255,255,0.55)", marginBottom: 12 }}>
                  {selected.kind === "currency"
                    ? isAr
                      ? "سعر الصرف"
                      : "Exchange rate"
                    : selected.value
                      ? isAr
                        ? selected.value.unit_ar
                        : selected.value.unit_en
                      : ""}
                </div>

                {selected.value && (
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    {selected.value.sell !== undefined && (
                      <div
                        style={{
                          border: "1px solid rgba(0,113,227,0.32)",
                          borderRadius: 12,
                          padding: "12px 16px",
                          background: "rgba(0,113,227,0.1)",
                        }}
                      >
                        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>
                          {selected.kind === "currency"
                            ? isAr
                              ? "السعر"
                              : "Rate"
                            : selected.kind === "report"
                              ? isAr
                                ? "القيمة الحالية"
                                : "Current value"
                              : isAr
                                ? "سعر البيع"
                                : "Sell price"}
                        </div>
                        <div style={{ fontSize: 28, fontWeight: 600, color: "#0071e3" }}>
                          {formatNum(selected.value.sell, isAr, 2)}{" "}
                          <span style={{ fontSize: 13, fontWeight: 500 }}>
                            {isAr
                              ? selected.value.suffix_ar ?? "ج.م"
                              : selected.value.suffix_en ?? "EGP"}
                          </span>
                        </div>
                      </div>
                    )}
                    {selected.value.buy !== undefined && selected.kind !== "currency" && selected.kind !== "report" && (
                      <div
                        style={{
                          border: "1px solid rgba(255,255,255,0.12)",
                          borderRadius: 12,
                          padding: "12px 16px",
                        }}
                      >
                        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>
                          {isAr ? "سعر الشراء" : "Buy price"}
                        </div>
                        <div style={{ fontSize: 22, fontWeight: 600 }}>
                          {formatNum(selected.value.buy, isAr, 2)}{" "}
                          <span style={{ fontSize: 13, fontWeight: 500 }}>
                            {isAr
                              ? selected.value.suffix_ar ?? "ج.م"
                              : selected.value.suffix_en ?? "EGP"}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {selected.series && selected.series.length >= 2 ? (
                  <SeriesChart series={selected.series} isAr={isAr} locale={locale} />
                ) : (
                  <div style={{ marginTop: 14, fontSize: 11, color: "rgba(255,255,255,0.5)" }}>
                    {isAr
                      ? "لا يتوفر سجل كافٍ لرسم مخطط لهذا العنصر."
                      : "Not enough recorded history to draw a chart for this item."}
                  </div>
                )}

                {targetNote && (
                  <div style={{ marginTop: 10, fontSize: 11, color: "rgba(255,255,255,0.55)" }}>
                    {targetNote}
                  </div>
                )}
              </>
            )}

            <div
              style={{
                marginTop: 16,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: 11,
                color: "rgba(255,255,255,0.5)",
              }}
            >
              <div>{isAr ? "المصدر: egoldlive.com" : "Source: egoldlive.com"}</div>
              <div dir="ltr">egoldlive.com</div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
