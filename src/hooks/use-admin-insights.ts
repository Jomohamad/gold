"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";

export interface AnalyticsRange {
  /** Resolved UTC bounds exactly as the API applied them. */
  from: string;
  to: string;
  /** Hourly buckets for windows ≤ 48h, daily otherwise. */
  bucket: "hour" | "day";
}

export interface AnalyticsSeriesPoint {
  /** Bucket start: `YYYY-MM-DD HH:00:00` (hour) or `YYYY-MM-DD` (day), UTC. */
  t: string;
  events: number;
  pageViews: number;
  sessions: number;
  visitors: number;
}

/** What the caller asked for; `custom` additionally sends from/to (YYYY-MM-DD). */
export interface AnalyticsRangeInput {
  range: "today" | "24h" | "7d" | "30d" | "custom";
  from?: string;
  to?: string;
}

export interface AnalyticsOverviewResponse {
  range: AnalyticsRange;
  series: AnalyticsSeriesPoint[];
  totals: { events: number; pageViews: number; sessions: number; visitors: number };
  overviewByPeriod: Record<
    string,
    { events: number; sessions: number; visitors: number; pageViews: number }
  >;
  topPaths: { path: string; c: number }[];
  topTools: { g: string; c: number }[];
  /** Calculators and charts, keyed by the value the UI sent as `tool`. */
  toolUsage: { g: string; c: number }[];
  topSearches: { g: string; c: number }[];
  topArticles: { g: string; c: number }[];
  topSources: { g: string; c: number }[];
  devices: { g: string; c: number }[];
  browsers: { g: string; c: number }[];
  os: { g: string; c: number }[];
  activeNow: number;
  /** Sessions seen in the last 30 minutes (wider than `activeNow`). */
  activeSessions: number;
  activeVisitors: number;
  searches: { total: number; withoutResults: number };
  /** False when the analytics tables hold no events yet (empty state). */
  hasData: boolean;
}

export interface SecurityLogEntry {
  id: number;
  event_type: string;
  actor: string;
  target: string;
  role: string;
  ip_address: string;
  device: string;
  browser: string;
  os: string;
  user_agent: string;
  success: number;
  reason: string;
  /** Random first-party device id, when the event carried one. */
  device_id: string | null;
  /** True when this browser had never signed in to this account before. */
  new_device: boolean | null;
  created_at: string;
}

export interface SecurityLogFilters {
  /** The two sign-in tabs plus the complete log. */
  tab?: "success" | "failed" | "all";
  /** Free-text match on actor, target or IP. */
  q?: string;
  /** Inclusive UTC bounds, `YYYY-MM-DD HH:MM:SS` (converted from local dates). */
  from?: string;
  to?: string;
  role?: string;
  page?: number;
  limit?: number;
}

export interface SecurityLogResponse {
  entries: SecurityLogEntry[];
  /** Total for the active tab (drives pagination). */
  total: number;
  /** admin_login successes matching the shared filters (not the tab). */
  successCount: number;
  /** admin_login failures matching the shared filters (not the tab). */
  failedCount: number;
  /** Every event matching the shared filters, ignoring the tab. */
  allCount: number;
  page: number;
  limit: number;
}

export function useAdminAnalyticsOverview(
  enabled = true,
  selected: AnalyticsRangeInput = { range: "7d" }
) {
  const params = {
    range: selected.range,
    ...(selected.range === "custom" && selected.from ? { from: selected.from } : {}),
    ...(selected.range === "custom" && selected.to ? { to: selected.to } : {}),
  };
  return useQuery({
    queryKey: ["admin", "analytics", "overview", params],
    queryFn: async () => {
      const { data } = await api.get<AnalyticsOverviewResponse>(
        "/admin/analytics/overview",
        { params }
      );
      return data;
    },
    refetchInterval: 60_000,
    // Callers without the analytics permission keep the hook mounted (React
    // Query requires stable hook order) but never fire the request.
    enabled,
    // Switching ranges keeps the previous figures on screen instead of
    // flashing a spinner for a cached query.
    placeholderData: keepPreviousData,
  });
}

/** Sidebar badge counts. Only sections the admin may read are present. */
export type AdminBadges = Partial<{
  accessLog: number;
  community: number;
  suggestions: number;
  contact: number;
}>;

/**
 * Polls the sidebar notification counts. Read-only: fetching never marks
 * anything reviewed — the access-log cursor only advances through
 * `markBadgesReviewed`.
 */
export function useAdminBadges() {
  return useQuery({
    queryKey: ["admin", "badges"],
    queryFn: async () => {
      const { data } = await api.get<AdminBadges>("/admin/badges");
      return data;
    },
    refetchInterval: 60_000,
  });
}

/**
 * Marks one badge scope as reviewed for the signed-in admin (explicit user
 * action only) and updates the cached counts in place.
 */
export function useMarkBadgesReviewed() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (scope: string) => {
      await api.post("/admin/badges", { scope });
    },
    onSuccess: (_data, scope) => {
      if (scope === "accessLog") {
        queryClient.setQueryData<AdminBadges>(["admin", "badges"], (prev) => ({
          ...(prev ?? {}),
          accessLog: 0,
        }));
      }
    },
  });
}

export function useAdminSecurityLog(filters: SecurityLogFilters = {}) {
  const params = {
    tab: filters.tab ?? "all",
    ...(filters.q ? { q: filters.q } : {}),
    ...(filters.from ? { from: filters.from } : {}),
    ...(filters.to ? { to: filters.to } : {}),
    ...(filters.role ? { role: filters.role } : {}),
    page: filters.page ?? 1,
    limit: filters.limit ?? 50,
  };
  return useQuery({
    queryKey: ["admin", "security-log", params],
    queryFn: async () => {
      const { data } = await api.get<SecurityLogResponse>(
        "/admin/security-log",
        { params }
      );
      return data;
    },
    refetchInterval: 30_000,
  });
}