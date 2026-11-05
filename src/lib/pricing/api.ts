import type {
  AssetQuote,
  Confidence,
  Freshness,
  MarketSnapshot,
  SideQuote,
  SourceReference,
} from "./types";
import { PRICING_SCHEMA_VERSION } from "./read";

export const PRICING_DISCLAIMER =
  "Indicative dealer quotes aggregated from published provider data. Not financial advice and not a guaranteed executable shop transaction price; confirm with the seller before acting.";

export interface ApiSide {
  direction: "dealer_buy" | "dealer_sell";
  price: number;
  currency: string;
  unit: string;
  status: string;
  methodology: string;
  observedAt: string | null;
  lastSuccessfulAt: string | null;
  freshness: Freshness;
  confidence: Confidence;
}

export interface ApiSource {
  provider: string;
  seller: string;
  direction: "dealer_buy" | "dealer_sell";
  price: number;
  currency: string;
  unit: string;
  observedAt: string | null;
  receivedAt: string;
  sourceUrl: string;
  accepted: boolean;
}

export interface ApiQuote {
  asset: string;
  label: { en: string; ar: string };
  kind: string;
  karat: string | null;
  unit: string;
  status: string;
  methodology: string;
  directQuote: boolean;
  derivedFrom: string | null;
  invertedSpread: boolean;
  buy: ApiSide | null;
  sell: ApiSide | null;
  observedAt: string | null;
  lastSuccessfulAt: string | null;
  freshness: Freshness;
  confidence: Confidence;
  sources: ApiSource[];
  rejectionCount: number;
  reference: AssetQuote["reference"];
}

function sideToApi(side: SideQuote | null): ApiSide | null {
  if (!side) return null;
  return {
    direction: side.direction,
    price: side.price,
    currency: side.currency,
    unit: side.unit,
    status: side.status,
    methodology: side.methodology,
    observedAt: side.observedAt,
    lastSuccessfulAt: side.lastSuccessfulAt,
    freshness: side.freshness,
    confidence: side.confidence,
  };
}

function sourceToApi(source: SourceReference): ApiSource {
  return {
    provider: source.providerId,
    seller: source.sellerName,
    direction: source.direction,
    price: source.price,
    currency: source.currency,
    unit: source.unit,
    observedAt: source.observedAt,
    receivedAt: source.receivedAt,
    sourceUrl: source.sourceUrl,
    accepted: source.accepted,
  };
}

export function quoteToApi(quote: AssetQuote): ApiQuote {
  return {
    asset: quote.assetKey,
    label: { en: quote.labelEn, ar: quote.labelAr },
    kind: quote.kind,
    karat: quote.karat,
    unit: quote.unit,
    status: quote.status,
    methodology: quote.methodology,
    directQuote: quote.directQuote,
    derivedFrom: quote.derivedFrom,
    invertedSpread: quote.invertedSpread,
    buy: sideToApi(quote.buy),
    sell: sideToApi(quote.sell),
    observedAt: quote.observedAt,
    lastSuccessfulAt: quote.lastSuccessfulAt,
    freshness: quote.freshness,
    confidence: quote.confidence,
    sources: quote.sources.map(sourceToApi),
    rejectionCount: quote.rejectionCount,
    reference: quote.reference ?? null,
  };
}

export interface MarketApiResponse {
  schemaVersion: string;
  generatedAt: string;
  lastSuccessfulCollectionAt: string | null;
  currency: string;
  disclaimer: string;
  freshness: { fresh: number; stale: number; unavailable: number };
  data: ApiQuote[];
}

export function marketToApi(
  snapshot: MarketSnapshot,
  quotes: AssetQuote[] = snapshot.quotes
): MarketApiResponse {
  return {
    schemaVersion: snapshot.schemaVersion || PRICING_SCHEMA_VERSION,
    generatedAt: snapshot.generatedAt,
    lastSuccessfulCollectionAt: snapshot.lastSuccessfulCollectionAt,
    currency: "EGP",
    disclaimer: PRICING_DISCLAIMER,
    freshness: {
      fresh: quotes.filter((quote) => quote.freshness.state === "fresh").length,
      stale: quotes.filter((quote) => quote.freshness.state === "stale").length,
      unavailable: quotes.filter((quote) => quote.freshness.state === "unavailable").length,
    },
    data: quotes.map(quoteToApi),
  };
}

export function filterQuotes(
  quotes: readonly AssetQuote[],
  options: { kind?: "gold" | "silver" | null; assetKey?: string | null }
): AssetQuote[] {
  return quotes.filter((quote) => {
    if (options.assetKey && quote.assetKey !== options.assetKey) return false;
    if (options.kind && quote.kind !== options.kind) return false;
    return true;
  });
}
