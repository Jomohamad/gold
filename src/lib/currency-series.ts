import type { ComparePoint } from "@/lib/compare";

/**
 * Currency snapshots from the site's own `/api/currency` proxy.
 *
 * The provider gives daily USD-based snapshots. EGP per unit of another
 * currency is `egp / rate`, so a series is only built when both numbers are
 * present and positive. No missing day is filled in.
 */
export interface CurrencyHistoryPoint {
  date: string;
  rates: Record<string, number>;
}

export interface CurrencyBundle {
  rates: Record<string, number>;
  points: CurrencyHistoryPoint[];
  fetchedAt: string | null;
}

interface CurrencyApiResponse {
  rates?: Record<string, number>;
  points?: CurrencyHistoryPoint[];
  fetchedAt?: string;
  error?: string;
}

export async function fetchCurrencyBundle(): Promise<CurrencyBundle> {
  const [currentRes, historyRes] = await Promise.allSettled([
    fetch("/api/currency", { cache: "no-store" }),
    fetch("/api/currency?history=30", { cache: "no-store" }),
  ]);

  let rates: Record<string, number> = {};
  let fetchedAt: string | null = null;
  if (currentRes.status === "fulfilled" && currentRes.value.ok) {
    const body = (await currentRes.value.json().catch(() => ({}))) as CurrencyApiResponse;
    if (body.rates && typeof body.rates === "object") rates = body.rates;
    if (typeof body.fetchedAt === "string") fetchedAt = body.fetchedAt;
  }

  let points: CurrencyHistoryPoint[] = [];
  if (historyRes.status === "fulfilled" && historyRes.value.ok) {
    const body = (await historyRes.value.json().catch(() => ({}))) as CurrencyApiResponse;
    if (Array.isArray(body.points)) {
      points = body.points.filter(
        (point): point is CurrencyHistoryPoint =>
          Boolean(
            point &&
              typeof point.date === "string" &&
              point.rates &&
              typeof point.rates === "object"
          )
      );
    }
  }

  if (Object.keys(rates).length === 0 && points.length === 0) {
    throw new Error("Currency rates are unavailable");
  }

  return { rates, points, fetchedAt };
}

/** EGP per one unit of `code`, from a daily snapshot. */
export function currencyPoint(
  point: CurrencyHistoryPoint,
  code: string
): { t: number; v: number } | null {
  const rate = point.rates[code.toLowerCase()];
  const egp = point.rates.egp;
  if (!(rate > 0) || !(egp > 0)) return null;
  const t = Date.parse(`${point.date}T12:00:00.000Z`);
  if (!Number.isFinite(t)) return null;
  return { t, v: egp / rate };
}

export function currencySeries(bundle: CurrencyBundle, code: string): ComparePoint[] {
  return bundle.points
    .map((point) => currencyPoint(point, code))
    .filter(
      (point): point is ComparePoint =>
        point !== null && Number.isFinite(point.t) && Number.isFinite(point.v) && point.v > 0
    );
}

export function currencyCurrent(
  bundle: CurrencyBundle,
  code: string,
  now: number
): ComparePoint | null {
  const rate = bundle.rates[code.toLowerCase()];
  const egp = bundle.rates.egp;
  if (!(rate > 0) || !(egp > 0)) return null;
  return { t: now, v: egp / rate };
}
