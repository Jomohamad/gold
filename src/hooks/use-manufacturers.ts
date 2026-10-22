"use client";

import { useQuery } from "@tanstack/react-query";
import type {
  GoldManufacturer,
  GoldManufacturerProduct,
  ProductMetrics,
} from "@/lib/manufacturers";

export type ManufacturerWithProducts = GoldManufacturer & {
  products: Array<GoldManufacturerProduct & { metrics: ProductMetrics }>;
};

interface ManufacturersResponse {
  manufacturers: ManufacturerWithProducts[];
  price: { lastUpdate: string | null; stale: boolean };
}

export function useManufacturers() {
  return useQuery({
    queryKey: ["manufacturers"],
    queryFn: async (): Promise<ManufacturersResponse> => {
      const response = await fetch("/api/manufacturers", { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error((data as { error?: string }).error ?? "Failed to load manufacturers");
      }
      return data as ManufacturersResponse;
    },
    staleTime: 60_000,
    retry: false,
  });
}
