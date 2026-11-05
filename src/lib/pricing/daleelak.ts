import {
  DALEELAK_FEED_URL,
  parseDaleelakFeed,
  type ParsedProviderFeed,
} from "./daleelak-parse";
import { providerContactHeader } from "./config";

export type ProviderFetchKind = "data" | "not_modified" | "failed";

export interface ProviderFetchOutcome {
  kind: ProviderFetchKind;
  httpStatus: number | null;
  etag: string | null;
  lastModified: string | null;
  retryAfterSeconds: number | null;
  feed: ParsedProviderFeed | null;
  error: string | null;
  durationMs: number;
}

export interface ConditionalValidators {
  etag: string | null;
  lastModified: string | null;
}

function parseRetryAfter(value: string | null, nowMs = Date.now()): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const dateMs = Date.parse(value);
  if (!Number.isFinite(dateMs)) return null;
  return Math.max(0, Math.ceil((dateMs - nowMs) / 1000));
}

/**
 * Fetches the Daleelak feed with conditional requests and explicit 429
 * handling. This function performs exactly one upstream request; cadence,
 * leases and persistence belong to the collector.
 */
export async function fetchDaleelakFeed(
  validators: ConditionalValidators,
  options: { timeoutMs?: number; conditional?: boolean; sourceUrl?: string } = {}
): Promise<ProviderFetchOutcome> {
  const startedAt = Date.now();
  const sourceUrl = options.sourceUrl ?? DALEELAK_FEED_URL;
  const timeoutMs = options.timeoutMs ?? 12_000;
  const conditional = options.conditional !== false;

  const headers: Record<string, string> = {
    accept: "application/json",
    "x-contact": providerContactHeader(),
    "user-agent": "egoldlive-pricing/1.0 (+https://egoldlive.com)",
  };
  if (conditional && validators.etag) headers["if-none-match"] = validators.etag;
  if (conditional && validators.lastModified) headers["if-modified-since"] = validators.lastModified;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(sourceUrl, {
      headers,
      cache: "no-store",
      signal: controller.signal,
    });
    const durationMs = Date.now() - startedAt;
    const etag = response.headers.get("etag");
    const lastModified = response.headers.get("last-modified");

    if (response.status === 304) {
      return {
        kind: "not_modified",
        httpStatus: 304,
        etag,
        lastModified,
        retryAfterSeconds: null,
        feed: null,
        error: null,
        durationMs,
      };
    }

    if (response.status === 429) {
      return {
        kind: "failed",
        httpStatus: 429,
        etag,
        lastModified,
        retryAfterSeconds: parseRetryAfter(response.headers.get("retry-after")),
        feed: null,
        error: "provider_rate_limited",
        durationMs,
      };
    }

    if (!response.ok) {
      return {
        kind: "failed",
        httpStatus: response.status,
        etag,
        lastModified,
        retryAfterSeconds: parseRetryAfter(response.headers.get("retry-after")),
        feed: null,
        error: `http_${response.status}`,
        durationMs,
      };
    }

    const payload = await response.json().catch(() => null);
    if (payload === null) {
      return {
        kind: "failed",
        httpStatus: response.status,
        etag,
        lastModified,
        retryAfterSeconds: null,
        feed: null,
        error: "invalid_json",
        durationMs,
      };
    }

    const feed = parseDaleelakFeed(payload, {
      receivedAt: new Date().toISOString(),
      sourceUrl,
    });

    return {
      kind: "data",
      httpStatus: response.status,
      etag,
      lastModified,
      retryAfterSeconds: null,
      feed,
      error: null,
      durationMs,
    };
  } catch (error) {
    return {
      kind: "failed",
      httpStatus: null,
      etag: null,
      lastModified: null,
      retryAfterSeconds: null,
      feed: null,
      error: (error as Error).name === "AbortError" ? "timeout" : (error as Error).message,
      durationMs: Date.now() - startedAt,
    };
  } finally {
    clearTimeout(timeout);
  }
}
