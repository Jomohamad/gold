"use client";

import { useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";
import type {
  GoldPrice,
  PriceHistory,
  Announcement,
  Section,
  Translation,
  HomepageBlock,
} from "@/types";

interface PricesApiResponse {
  prices: GoldPrice[];
  priceHistory: PriceHistory[];
  lastUpdate: string;
}

export function usePrices() {
  return useQuery({
    queryKey: ["prices"],
    queryFn: async () => {
      try {
        console.log("[Gold Refresh] Request started", new Date().toISOString());
        const { data } = await api.get("/prices", {
          params: { t: Date.now() },
        });
        console.log("[Gold Refresh] Response received", new Date().toISOString());
        const parsed = data as PricesApiResponse;
        console.log(
          "[Gold Debug] Frontend received price",
          new Date().toISOString(),
          "21Ksell:",
          parsed?.prices?.find((p) => p.karat === "21K")?.sell_price,
          "serverLastUpdate:",
          parsed?.lastUpdate
        );
        console.log(
          "[Gold Refresh] Price data received",
          new Date().toISOString(),
          "items:",
          parsed?.prices?.length ?? 0,
          "serverLastUpdate:",
          parsed?.lastUpdate
        );
        return parsed;
      } catch (error) {
        console.error("[usePrices] Failed to fetch prices:", {
          message: (error as Error).message,
          timestamp: new Date().toISOString(),
        });
        throw error;
      }
    },
    staleTime: 10_000,
    refetchInterval: 10_000,
  });
}

export function useGoldPrices() {
  return useQuery({
    queryKey: ["prices"],
    queryFn: async () => {
      try {
        console.log("[Gold Refresh] Request started", new Date().toISOString());
        const { data } = await api.get("/prices", {
          params: { t: Date.now() },
        });
        console.log("[Gold Refresh] Response received", new Date().toISOString());
        const parsed = data as PricesApiResponse;
        console.log(
          "[Gold Debug] Frontend received price",
          new Date().toISOString(),
          "21Ksell:",
          parsed?.prices?.find((p) => p.karat === "21K")?.sell_price,
          "serverLastUpdate:",
          parsed?.lastUpdate
        );
        console.log(
          "[Gold Refresh] Price data received",
          new Date().toISOString(),
          "items:",
          parsed?.prices?.length ?? 0,
          "serverLastUpdate:",
          parsed?.lastUpdate
        );
        return parsed;
      } catch (error) {
        console.error("[useGoldPrices] Failed to fetch prices:", {
          message: (error as Error).message,
          timestamp: new Date().toISOString(),
        });
        throw error;
      }
    },
    refetchInterval: 10_000,
    staleTime: 10_000,
  });
}

export function useRefreshLivePrices() {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    try {
      await queryClient.refetchQueries({ queryKey: ["prices"], exact: true });
    } catch (error) {
      console.error("[refreshLivePrices] Failed to refresh prices:", {
        message: (error as Error).message,
        timestamp: new Date().toISOString(),
      });
    }
  }, [queryClient]);
}

export function useRefreshPrices() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await api.get("/fetch-prices");
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["prices"] });
    },
  });
}

export function useAdminLogin() {
  return useMutation({
    mutationFn: async (credentials: {
      email: string;
      password: string;
    }) => {
      const { data } = await api.post("/admin/login", credentials);
      if (data.token) {
        localStorage.setItem("admin_token", data.token);
      }
      return data;
    },
  });
}

export function useAdminPrices() {
  const queryClient = useQueryClient();

  const prices = useQuery({
    queryKey: ["admin", "prices"],
    queryFn: async () => {
      const { data } = await api.get("/admin/prices");
      return data.prices as GoldPrice[];
    },
  });

  const createPrice = useMutation({
    mutationFn: async (price: {
      karat: string;
      name_ar: string;
      name_en: string;
      buy_price?: number;
      sell_price?: number;
      is_active?: number;
      sort_order?: number;
    }) => {
      const { data } = await api.post("/admin/prices", price);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "prices"] });
      queryClient.invalidateQueries({ queryKey: ["prices"] });
    },
  });

  const updatePrice = useMutation({
    mutationFn: async ({
      id,
      updates,
    }: {
      id: number;
      updates: Partial<GoldPrice>;
    }) => {
      const { data } = await api.put("/admin/prices", { id, ...updates });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "prices"] });
      queryClient.invalidateQueries({ queryKey: ["prices"] });
    },
  });

  const deletePrice = useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.delete(`/admin/prices?id=${id}`);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "prices"] });
      queryClient.invalidateQueries({ queryKey: ["prices"] });
    },
  });

  return { ...prices, createPrice, updatePrice, deletePrice };
}

export function useAdminAnnouncements() {
  const queryClient = useQueryClient();

  const announcements = useQuery({
    queryKey: ["admin", "announcements"],
    queryFn: async () => {
      const { data } = await api.get("/admin/announcements");
      return data.announcements as Announcement[];
    },
  });

  const createAnnouncement = useMutation({
    mutationFn: async (announcement: Omit<Announcement, "id" | "created_at" | "updated_at">) => {
      const { data } = await api.post("/admin/announcements", announcement);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "announcements"] });
    },
  });

  const updateAnnouncement = useMutation({
    mutationFn: async ({
      id,
      updates,
    }: {
      id: number;
      updates: Partial<Announcement>;
    }) => {
      const { data } = await api.put("/admin/announcements", { id, ...updates });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "announcements"] });
    },
  });

  const deleteAnnouncement = useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.delete(`/admin/announcements?id=${id}`);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "announcements"] });
    },
  });

  return {
    ...announcements,
    createAnnouncement,
    updateAnnouncement,
    deleteAnnouncement,
  };
}

export function useAdminSections() {
  const queryClient = useQueryClient();

  const sections = useQuery({
    queryKey: ["admin", "sections"],
    queryFn: async () => {
      const { data } = await api.get("/admin/sections");
      return data.sections as Section[];
    },
  });

  const createSection = useMutation({
    mutationFn: async (section: {
      key: string;
      title_ar: string;
      title_en: string;
      content_ar?: string;
      content_en?: string;
      is_active?: number;
      sort_order?: number;
    }) => {
      const { data } = await api.post("/admin/sections", section);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "sections"] });
    },
  });

  const updateSection = useMutation({
    mutationFn: async ({
      id,
      updates,
    }: {
      id: number;
      updates: Partial<Section>;
    }) => {
      const { data } = await api.put("/admin/sections", { id, ...updates });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "sections"] });
    },
  });

  const deleteSection = useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.delete(`/admin/sections?id=${id}`);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "sections"] });
    },
  });

  return { ...sections, createSection, updateSection, deleteSection };
}

export function useAdminTranslations() {
  const queryClient = useQueryClient();

  const translations = useQuery({
    queryKey: ["admin", "translations"],
    queryFn: async () => {
      const { data } = await api.get("/admin/translations");
      return data.translations as Translation[];
    },
  });

  const upsertTranslation = useMutation({
    mutationFn: async (translation: {
      key: string;
      value_ar: string;
      value_en: string;
    }) => {
      const { data } = await api.post("/admin/translations", translation);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "translations"] });
    },
  });

  const deleteTranslation = useMutation({
    mutationFn: async (key: string) => {
      const { data } = await api.delete(`/admin/translations?key=${encodeURIComponent(key)}`);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "translations"] });
    },
  });

  return { ...translations, upsertTranslation, deleteTranslation };
}

export function useAdminBlocks() {
  const queryClient = useQueryClient();

  const blocks = useQuery({
    queryKey: ["admin", "blocks"],
    queryFn: async () => {
      const { data } = await api.get("/admin/blocks");
      return data.blocks as HomepageBlock[];
    },
  });

  const createBlock = useMutation({
    mutationFn: async (block: Omit<HomepageBlock, "id" | "created_at" | "updated_at">) => {
      const { data } = await api.post("/admin/blocks", block);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "blocks"] });
    },
  });

  const updateBlock = useMutation({
    mutationFn: async ({
      id,
      updates,
    }: {
      id: number;
      updates: Partial<HomepageBlock>;
    }) => {
      const { data } = await api.put("/admin/blocks", { id, ...updates });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "blocks"] });
    },
  });

  const deleteBlock = useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.delete(`/admin/blocks?id=${id}`);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "blocks"] });
    },
  });

  return { ...blocks, createBlock, updateBlock, deleteBlock };
}

export function useAdminSettings() {
  const queryClient = useQueryClient();

  const settings = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: async () => {
      const { data } = await api.get("/admin/settings");
      return data as Record<string, string>;
    },
  });

  const updateSettings = useMutation({
    mutationFn: async (settingsObj: Record<string, string>) => {
      const { data } = await api.post("/admin/settings", { settings: settingsObj });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
    },
  });

  return { ...settings, updateSettings };
}
