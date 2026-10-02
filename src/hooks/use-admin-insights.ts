"use client";

import { useQuery } from "@tanstack/react-query";
import api from "@/lib/api";

export interface AnalyticsOverviewResponse {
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
  created_at: string;
}

export function useAdminAnalyticsOverview() {
  return useQuery({
    queryKey: ["admin", "analytics", "overview"],
    queryFn: async () => {
      const { data } = await api.get<AnalyticsOverviewResponse>("/admin/analytics/overview");
      return data;
    },
    refetchInterval: 60_000,
  });
}

export function useAdminSecurityLog(limit = 100, event?: string) {
  return useQuery({
    queryKey: ["admin", "security-log", limit, event ?? "all"],
    queryFn: async () => {
      const { data } = await api.get<{ entries: SecurityLogEntry[]; count: number }>(
        "/admin/security-log",
        { params: { limit, ...(event ? { event } : {}) } }
      );
      return data;
    },
    refetchInterval: 30_000,
  });
}