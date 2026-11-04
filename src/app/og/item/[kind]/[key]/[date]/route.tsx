import { ImageResponse } from "next/og";
import { parseTimestamp } from "@/lib/daily-report-core";
import { findItemMeta, loadItemReport } from "@/lib/item-reports";
import { priceDirection, signedNumber } from "@/lib/price-direction";

/**
 * Featured image for one item's daily report.
 *
 * The image is drawn from the same stored payload as the page, so it can never
 * show a price the report does not contain. Text is Latin-only because the
 * image renderer does not shape Arabic reliably; the Arabic title/alt text lives
 * in the page metadata instead.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WIDTH = 1200;
const HEIGHT = 630;

type Props = { params: Promise<{ kind: string; key: string; date: string }> };

function num(value: number | null | undefined, digits: number): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}

function dateLabel(dateKey: string): string {
  const time = parseTimestamp(dateKey);
  if (time === null) return dateKey;
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Cairo",
      dateStyle: "full",
    }).format(new Date(time));
  } catch {
    return dateKey;
  }
}

export async function GET(_request: Request, { params }: Props) {
  const { kind, key, date } = await params;
  if (kind !== "gold" && kind !== "currency") {
    return new Response("Not found", { status: 404 });
  }

  const meta = findItemMeta(kind, key);
  const report = await loadItemReport(kind, key, date);
  if (!meta || !report) {
    return new Response("Not found", { status: 404 });
  }

  const isGold = kind === "gold";
  const label = dateLabel(date);
  const metric = report.metric;
  const currency = report.currency;

  let value = "No reading";
  let unit = "";
  let changeLine = "No stored value for this item on this day";
  let changeColor = "rgba(255,255,255,0.55)";
  let detailLine = "Missing values are never replaced with estimates";

  if (isGold && metric) {
    value = num(metric.last, 2);
    unit = "EGP";
    const direction = priceDirection(metric.change);
    changeLine = `${signedNumber(metric.change)}${num(metric.change, 2)} EGP (${signedNumber(
      metric.change_pct
    )}${num(metric.change_pct, 2)}%) vs first reading`;
    changeColor =
      direction === "up" ? "#34d399" : direction === "down" ? "#f87171" : "rgba(255,255,255,0.55)";
    detailLine = `${num(metric.samples, 0)} recorded readings · High ${num(
      metric.high,
      2
    )} · Low ${num(metric.low, 2)} EGP`;
  } else if (isGold) {
    changeColor = "#0071e3";
    unit = "";
    changeLine = "No reading recorded for this day";
    detailLine = "The page shows the gap instead of yesterday's price";
  } else if (currency && currency.rate !== null) {
    value = num(currency.rate, 4);
    unit = "EGP / unit";
    if (currency.change !== null) {
      const direction = priceDirection(currency.change);
      changeLine = `${signedNumber(currency.change)}${num(currency.change, 4)} EGP (${signedNumber(
        currency.change_pct
      )}${num(currency.change_pct, 2)}%) vs previous snapshot`;
      changeColor =
        direction === "up" ? "#34d399" : direction === "down" ? "#f87171" : "rgba(255,255,255,0.55)";
    } else {
      changeLine = "No previous snapshot to compare";
    }
    detailLine = `Latest stored daily snapshot${currency.observed_on ? ` · ${currency.observed_on}` : ""}`;
  } else {
    changeColor = "#0071e3";
    changeLine = "No stored snapshot for this currency";
    detailLine = "No substitute rate is estimated";
  }

  const accent = isGold ? "#0071e3" : "#60A5FA";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "linear-gradient(135deg, #060606 0%, #101010 55%, #060606 100%)",
          padding: 56,
          color: "#ffffff",
          fontFamily: "'Segoe UI', Arial, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div
              style={{
                width: 54,
                height: 54,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 16,
                background: "rgba(251,191,36,0.14)",
                color: "#0071e3",
                fontSize: 28,
                fontWeight: 800,
              }}
            >
              Au
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontSize: 24, fontWeight: 800, color: "#0071e3" }}>egoldlive.com</div>
              <div style={{ fontSize: 15, color: "rgba(255,255,255,0.55)" }}>
                Daily market report
              </div>
            </div>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "8px 16px",
              borderRadius: 999,
              border: "1px solid rgba(255,255,255,0.16)",
              fontSize: 15,
              color: "rgba(255,255,255,0.72)",
            }}
          >
            {date}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ fontSize: 46, fontWeight: 800, letterSpacing: -0.5 }}>
              {meta.name_en}
            </div>
            <div
              style={{
                display: "flex",
                padding: "6px 14px",
                borderRadius: 999,
                background: "rgba(251,191,36,0.14)",
                color: "#0071e3",
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              {meta.key}
            </div>
          </div>
          <div style={{ fontSize: 18, color: "rgba(255,255,255,0.55)" }}>{label}</div>

          <div style={{ display: "flex", alignItems: "flex-end", gap: 14, marginTop: 16 }}>
            <div style={{ fontSize: 82, fontWeight: 800, color: accent, lineHeight: 1 }}>{value}</div>
            {unit ? (
              <div style={{ fontSize: 26, color: "rgba(255,255,255,0.7)", paddingBottom: 8 }}>
                {unit}
              </div>
            ) : null}
          </div>

          <div style={{ display: "flex", fontSize: 24, fontWeight: 700, color: changeColor }}>
            {changeLine}
          </div>
          <div style={{ display: "flex", fontSize: 17, color: "rgba(255,255,255,0.55)" }}>
            {detailLine}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255,255,255,0.12)",
            paddingTop: 18,
            fontSize: 15,
            color: "rgba(255,255,255,0.45)",
          }}
        >
          <div style={{ display: "flex" }}>Source: stored internal price history · Africa/Cairo</div>
          <div style={{ display: "flex" }}>Informational only — not investment advice</div>
        </div>
      </div>
    ),
    {
      width: WIDTH,
      height: HEIGHT,
      headers: {
        "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      },
    }
  );
}
