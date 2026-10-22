"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import type {
  HoldingInput,
  HoldingValuation,
  PortfolioHolding,
  PortfolioSummary,
} from "@/lib/portfolio";

export interface PortfolioResponse {
  holdings: PortfolioHolding[];
  valuations: HoldingValuation[];
  summary: PortfolioSummary;
  price: { lastUpdate: string | null; stale: boolean };
}

async function jsonOrThrow(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((data as { error?: string }).error ?? "Request failed");
  }
  return data;
}

export function usePortfolio(enabled: boolean) {
  return useQuery({
    queryKey: ["portfolio"],
    queryFn: async (): Promise<PortfolioResponse> => {
      const response = await fetch("/api/portfolio", { cache: "no-store" });
      return (await jsonOrThrow(response)) as PortfolioResponse;
    },
    enabled,
    retry: false,
  });
}

export function useCreateHolding() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: HoldingInput) => {
      const response = await fetch("/api/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      return jsonOrThrow(response);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["portfolio"] });
      toast.success("Holding added");
    },
  });
}

export function useUpdateHolding() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: number; input: HoldingInput }) => {
      const response = await fetch(`/api/portfolio/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      return jsonOrThrow(response);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["portfolio"] });
      toast.success("Holding updated");
    },
  });
}

export function useDeleteHolding() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const response = await fetch(`/api/portfolio/${id}`, { method: "DELETE" });
      return jsonOrThrow(response);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["portfolio"] });
      toast.success("Holding removed");
    },
  });
}
