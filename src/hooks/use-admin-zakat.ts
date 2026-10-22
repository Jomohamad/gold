"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";

export interface ZakatHistoryRow {
  id: number;
  nisab_grams: number;
  rate_percent: number;
  changed_by: string;
  note: string;
  created_at: string;
}

export interface AdminZakatConfig {
  nisabGrams: number;
  ratePercent: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

interface ZakatResponse {
  config: AdminZakatConfig;
  defaults: { nisab_grams: number; rate_percent: number };
  history: ZakatHistoryRow[];
}

export function useAdminZakat() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["admin", "zakat"],
    queryFn: async () => {
      const { data } = await api.get("/admin/zakat");
      return data as ZakatResponse;
    },
  });

  const save = useMutation({
    mutationFn: async (payload: { nisab_grams: number; rate_percent: number; note: string }) => {
      const { data } = await api.put("/admin/zakat", payload);
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "zakat"] });
    },
  });

  return { query, save };
}
