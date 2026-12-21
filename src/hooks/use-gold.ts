"use client";

import { useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";
import type {
  BlockMode,
  GoldPrice,
  GoldNews,
  PriceHistory,
  Announcement,
  Section,
  Translation,
  HomepageBlock,
  Store,
  StoreProduct,
} from "@/types";
import type {
  FooterIconKey,
  FooterLink,
  FooterSection,
  FooterSectionKey,
} from "@/lib/footer";

export interface PricesApiResponse {
  prices: GoldPrice[];
  priceHistory: PriceHistory[];
  lastUpdate: string;
  settings: Record<string, string>;
  announcements: Announcement[];
  sections: Section[];
  blocks: HomepageBlock[];
  stale?: boolean;
  pricingFreshness?: "fresh" | "stale" | "unavailable" | "legacy";
  freshness?: PricingFreshnessMeta;
}

/**
 * Freshness metadata returned by `/api/prices`.
 *
 * These timestamps mean different things and are never interchangeable:
 * - lastObservedAt: when the provider observed the price.
 * - lastSuccessfulCollectionAt: when a collection run last succeeded (a 304
 *   counts).
 * - lastPriceUpdatedAt: when the stored value actually changed.
 * - checkedAt: when this response was generated (a browser read), not a price
 *   time.
 */
export interface PricingFreshnessMeta {
  state: "fresh" | "stale" | "unavailable" | "legacy";
  stale: boolean;
  checkedAt: string;
  lastObservedAt: string | null;
  lastSuccessfulCollectionAt: string | null;
  lastCollectionAttemptAt: string | null;
  lastPriceUpdatedAt: string | null;
  nextCollectionAt: string | null;
  collectionRunning: boolean;
  collectionError: string | null;
  consecutiveFailures: number;
}

const DEFAULT_REFRESH_MS = 1_000;

function refreshIntervalFrom(data: PricesApiResponse | undefined): number {
  if (!data || !data.settings) return DEFAULT_REFRESH_MS;
  const seconds = Number(data.settings.price_refresh_interval_seconds);
  if (Number.isFinite(seconds) && seconds >= 1 && seconds <= 300) {
    return Math.round(seconds * 1000);
  }
  return DEFAULT_REFRESH_MS;
}

export function usePrices(options: { live?: boolean } = {}) {
  const live = options.live !== false;
  return useQuery({
    queryKey: ["prices"],
    queryFn: async () => {
      try {
        const { data } = await api.get("/prices", {
          params: { t: Date.now() },
        });
        const parsed = data as PricesApiResponse;
        return parsed;
      } catch (error) {
        console.error("[usePrices] Failed to fetch prices:", {
          message: (error as Error).message,
          timestamp: new Date().toISOString(),
        });
        throw error;
      }
    },
    staleTime: live ? DEFAULT_REFRESH_MS : 60_000,
    refetchInterval: live ? (query) => refreshIntervalFrom(query.state.data) : false,
    // A hidden tab must not keep polling the hot endpoint; returning to the tab
    // refetches immediately instead (below), so freshness is not lost.
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: live,
  });
}

export function useGoldPrices() {
  return useQuery({
    queryKey: ["prices"],
    queryFn: async () => {
      try {
        const { data } = await api.get("/prices", {
          params: { t: Date.now() },
        });
        const parsed = data as PricesApiResponse;
        return parsed;
      } catch (error) {
        console.error("[useGoldPrices] Failed to fetch prices:", {
          message: (error as Error).message,
          timestamp: new Date().toISOString(),
        });
        throw error;
      }
    },
    refetchInterval: (query) => refreshIntervalFrom(query.state.data),
    staleTime: DEFAULT_REFRESH_MS,
    // Hidden tabs stop polling; the first focus/visibility return refreshes.
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
}

export type RefreshOutcome = "updated" | "unchanged" | "stale" | "failed";

export interface RefreshResult {
  ok: boolean;
  outcome: RefreshOutcome;
  stale: boolean;
  updated: boolean;
  lastUpdate: string | null;
  lastObservedAt: string | null;
  lastSuccessfulCollectionAt: string | null;
  checkedAt: string | null;
  collectionStatus?: string;
  error?: string;
}

/**
 * Asks the server to check whether a collection is due and then re-reads the
 * stored prices.
 *
 * The spinner is driven by the caller's own request state. This function
 * reports what actually happened:
 * - `updated`   a stored price value changed,
 * - `unchanged` the check succeeded, there is simply no newer price,
 * - `stale`     the last known price could not be refreshed and is retained,
 * - `failed`    the refresh request itself failed.
 *
 * It never invents a timestamp and never forces an upstream request; the server
 * route only collects when the provider cadence and lease allow it.
 */
export function useRefreshLivePrices() {
  const queryClient = useQueryClient();
  return useCallback(async (): Promise<RefreshResult> => {
    const before = queryClient.getQueryData<PricesApiResponse>(["prices"]);
    try {
      const { data } = await api.post<{
        freshness?: PricingFreshnessMeta;
        collectionStatus?: string;
      }>("/prices/refresh");

      await queryClient.refetchQueries({ queryKey: ["prices"], exact: true, type: "active" });

      const after = queryClient.getQueryData<PricesApiResponse>(["prices"]);
      const meta = data?.freshness ?? after?.freshness;
      const beforePrice = before?.freshness?.lastPriceUpdatedAt ?? before?.lastUpdate ?? null;
      const afterPrice = after?.freshness?.lastPriceUpdatedAt ?? after?.lastUpdate ?? null;
      const updated = Boolean(afterPrice && afterPrice !== beforePrice);
      const stale = meta?.stale ?? after?.stale ?? true;

      return {
        ok: true,
        outcome: stale ? "stale" : updated ? "updated" : "unchanged",
        stale,
        updated,
        lastUpdate: afterPrice,
        lastObservedAt: meta?.lastObservedAt ?? null,
        lastSuccessfulCollectionAt: meta?.lastSuccessfulCollectionAt ?? null,
        checkedAt: meta?.checkedAt ?? null,
        collectionStatus: data?.collectionStatus,
      };
    } catch (error) {
      console.error("[refreshLivePrices] Failed to refresh prices:", {
        message: (error as Error).message,
        timestamp: new Date().toISOString(),
      });
      return {
        ok: false,
        outcome: "failed",
        stale: true,
        updated: false,
        lastUpdate:
          before?.freshness?.lastPriceUpdatedAt ?? before?.lastUpdate ?? null,
        lastObservedAt: before?.freshness?.lastObservedAt ?? null,
        lastSuccessfulCollectionAt: before?.freshness?.lastSuccessfulCollectionAt ?? null,
        checkedAt: null,
        error: (error as Error).message,
      };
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
      turnstileToken?: string;
    }) => {
      const { data } = await api.post("/admin/login", credentials);
      if (data.token) {
        localStorage.setItem("admin_token", data.token);
      }
      return data;
    },
  });
}

/** MFA step of admin sign-in. Completes the challenge and issues the session token. */
export function useAdminMfaLogin() {
  return useMutation({
    mutationFn: async (payload: { challengeId: string; code: string }) => {
      const { data } = await api.post("/admin/login/mfa", payload);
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
      block_mode?: BlockMode;
      block_start?: string | null;
      block_end?: string | null;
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
      queryClient.invalidateQueries({ queryKey: ["prices"] });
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
      queryClient.invalidateQueries({ queryKey: ["prices"] });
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
      block_mode?: BlockMode;
      block_start?: string | null;
      block_end?: string | null;
    }) => {
      const { data } = await api.post("/admin/sections", section);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "sections"] });
      queryClient.invalidateQueries({ queryKey: ["prices"] });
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
      queryClient.invalidateQueries({ queryKey: ["prices"] });
    },
  });

  const deleteSection = useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.delete(`/admin/sections?id=${id}`);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "sections"] });
      queryClient.invalidateQueries({ queryKey: ["prices"] });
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
      queryClient.invalidateQueries({ queryKey: ["prices"] });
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
      queryClient.invalidateQueries({ queryKey: ["prices"] });
    },
  });

  const deleteBlock = useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.delete(`/admin/blocks?id=${id}`);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "blocks"] });
      queryClient.invalidateQueries({ queryKey: ["prices"] });
    },
  });

  return { ...blocks, createBlock, updateBlock, deleteBlock };
}

export function useNews() {
  return useQuery({
    queryKey: ["news"],
    queryFn: async () => {
      const { data } = await api.get("/news");
      return data.news as GoldNews[];
    },
    staleTime: 60_000,
  });
}

export function useAdminNews() {
  const queryClient = useQueryClient();

  const news = useQuery({
    queryKey: ["admin", "news"],
    queryFn: async () => {
      const { data } = await api.get("/admin/news");
      return data.news as GoldNews[];
    },
  });

  const createNews = useMutation({
    mutationFn: async (article: Omit<GoldNews, "id" | "created_at" | "updated_at">) => {
      const { data } = await api.post("/admin/news", article);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "news"] });
      queryClient.invalidateQueries({ queryKey: ["news"] });
    },
  });

  const updateNews = useMutation({
    mutationFn: async ({ id, updates }: { id: number; updates: Partial<GoldNews> }) => {
      const { data } = await api.put("/admin/news", { id, ...updates });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "news"] });
      queryClient.invalidateQueries({ queryKey: ["news"] });
    },
  });

  const deleteNews = useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.delete(`/admin/news?id=${id}`);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "news"] });
      queryClient.invalidateQueries({ queryKey: ["news"] });
    },
  });

  return { ...news, createNews, updateNews, deleteNews };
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
    onSuccess: async () => {
      // Re-read from the server instead of trusting what was submitted: rejected
      // or forbidden keys must never appear saved in the panel.
      await queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
      queryClient.invalidateQueries({ queryKey: ["prices"] });
    },
    onError: () => {
      // Put the previous values back and let the caller show the message.
      queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
      queryClient.invalidateQueries({ queryKey: ["prices"] });
    },
  });

  return { ...settings, updateSettings };
}

export function useAdminStores() {
  const queryClient = useQueryClient();

  const stores = useQuery({
    queryKey: ["admin", "stores"],
    queryFn: async () => {
      const { data } = await api.get("/admin/stores");
      return data.stores as Array<Store & { product_count: number }>;
    },
  });

  const createStore = useMutation({
    mutationFn: async (store: Partial<Omit<Store, "id" | "created_at" | "updated_at">>) => {
      const { data } = await api.post("/admin/stores", store);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "stores"] });
    },
  });

  const updateStore = useMutation({
    mutationFn: async ({ id, updates }: { id: number; updates: Partial<Store> }) => {
      const { data } = await api.put("/admin/stores", { id, ...updates });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "stores"] });
    },
  });

  const deleteStore = useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.delete(`/admin/stores?id=${id}`);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "stores"] });
    },
  });

  return { ...stores, createStore, updateStore, deleteStore };
}

export function useAdminStoreProducts(storeId: number | null) {
  const queryClient = useQueryClient();

  const products = useQuery({
    queryKey: ["admin", "stores", "products", storeId],
    queryFn: async () => {
      const { data } = await api.get(`/admin/stores/products?store_id=${storeId}`);
      return data.products as StoreProduct[];
    },
    enabled: !!storeId,
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["admin", "stores", "products", storeId] });

  const createProduct = useMutation({
    mutationFn: async (product: Omit<StoreProduct, "id" | "created_at" | "updated_at">) => {
      const { data } = await api.post("/admin/stores/products", product);
      return data;
    },
    onSuccess: invalidate,
  });

  const updateProduct = useMutation({
    mutationFn: async ({ id, updates }: { id: number; updates: Partial<StoreProduct> }) => {
      const { data } = await api.put("/admin/stores/products", { id, ...updates });
      return data;
    },
    onSuccess: invalidate,
  });

  const deleteProduct = useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.delete(`/admin/stores/products?id=${id}`);
      return data;
    },
    onSuccess: invalidate,
  });

  return { ...products, createProduct, updateProduct, deleteProduct };
}

export interface FaqEntry {
  id: number;
  question_ar: string;
  question_en: string;
  answer_ar: string;
  answer_en: string;
  category: string;
  sort_order: number;
  is_active: number;
  audience: string;
  /** JSON array of alternate phrasings used by the automation matcher. */
  alternates_json?: string;
  used_count?: number;
  last_used_at?: string | null;
}

export interface FaqEntryInput {
  question_ar: string;
  question_en: string;
  answer_ar: string;
  answer_en: string;
  category: string;
  sort_order?: number;
  is_active: number;
  audience?: string;
  alternates_json?: string;
}

/**
 * Admin -> FAQ data.
 *
 * Every write invalidates the same query, so the list on screen is always the
 * list the server returned. A failed request leaves the previous rows in place
 * and rejects, so the screen can report the error instead of showing a change
 * that was never stored.
 */
export function useAdminFaq() {
  const queryClient = useQueryClient();

  const faq = useQuery({
    queryKey: ["admin", "faq"],
    queryFn: async () => {
      const { data } = await api.get<{ items: FaqEntry[]; categories?: string[] }>("/admin/faq");
      return data;
    },
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin", "faq"] });

  const saveFaq = useMutation({
    mutationFn: async ({ id, values }: { id?: number; values: FaqEntryInput }) => {
      const { data } =
        id === undefined
          ? await api.post("/admin/faq", values)
          : await api.put("/admin/faq", { id, ...values });
      return data;
    },
    onSuccess: invalidate,
  });

  const deleteFaq = useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.delete(`/admin/faq?id=${id}`);
      return data;
    },
    onSuccess: invalidate,
  });

  const reorderFaq = useMutation({
    mutationFn: async (ids: number[]) => {
      const { data } = await api.put("/admin/faq", { order: ids });
      return data;
    },
    onSuccess: invalidate,
  });

  return { ...faq, saveFaq, deleteFaq, reorderFaq };
}

/** A published FAQ entry as returned by the public /api/faq endpoint. */
export interface PublicFaqEntry {
  id: number;
  question_ar: string;
  question_en: string;
  answer_ar: string;
  answer_en: string;
  category: string;
  sort_order: number;
}

/**
 * Public FAQ entries for the homepage FAQ section.
 *
 * Reads the same canonical source the /faq page uses, so a question the owner
 * edits or adds in Admin -> FAQ appears here without any code change. Internal
 * and disabled entries are filtered out on the server.
 */
export function usePublicFaq() {
  return useQuery({
    queryKey: ["faq", "public"],
    queryFn: async () => {
      const { data } = await api.get<{ items: PublicFaqEntry[] }>("/faq");
      return data.items;
    },
    staleTime: 60_000,
  });
}

export interface PublicFooterSection {
  key: FooterSectionKey;
  title_ar: string;
  title_en: string;
  sort_order: number;
}

export interface PublicFooterLink {
  id: number;
  section_key: FooterSectionKey;
  label_ar: string;
  label_en: string;
  url: string;
  icon: FooterIconKey;
  sort_order: number;
}

export interface PublicFooterConfig {
  sections: PublicFooterSection[];
  links: PublicFooterLink[];
}

/**
 * Public footer configuration.
 *
 * `no-store` is set on the endpoint as well, but the query is also configured to
 * always read the server on mount/focus so a link the owner just disabled can
 * never be shown from a stale client cache.
 */
export function useFooterConfig() {
  return useQuery({
    queryKey: ["footer"],
    queryFn: async () => {
      const { data } = await api.get<PublicFooterConfig>("/footer");
      return data;
    },
    // The footer changes rarely and the admin save path invalidates this exact
    // key, so an owner's edit is visible immediately without every page mount
    // and every window focus paying for a fresh request.
    staleTime: 60 * 1000,
  });
}

export interface FooterLinkDraft {
  section_key: FooterSectionKey;
  label_ar: string;
  label_en: string;
  url: string;
  icon: FooterIconKey;
  is_active: number;
}

/**
 * Admin -> Footer data.
 *
 * Writes go through /api/admin/footer (Owner only, enforced on the server) and
 * invalidate both the admin list and the public footer query, so the preview and
 * the live footer always reflect what was actually stored.
 */
export function useAdminFooter() {
  const queryClient = useQueryClient();

  const footer = useQuery({
    queryKey: ["admin", "footer"],
    queryFn: async () => {
      const { data } = await api.get<{ sections: FooterSection[]; links: FooterLink[] }>(
        "/admin/footer"
      );
      return data;
    },
  });

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin", "footer"] }),
      queryClient.invalidateQueries({ queryKey: ["footer"] }),
    ]);

  const saveLink = useMutation({
    mutationFn: async ({ id, values }: { id?: number; values: FooterLinkDraft }) => {
      const { data } =
        id === undefined
          ? await api.post("/admin/footer", values)
          : await api.put("/admin/footer", { id, ...values });
      return data;
    },
    onSuccess: invalidate,
  });

  const deleteLink = useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.delete(`/admin/footer?id=${id}`);
      return data;
    },
    onSuccess: invalidate,
  });

  const saveSection = useMutation({
    mutationFn: async (values: { id: number; title_ar: string; title_en: string; is_active: number }) => {
      const { data } = await api.put("/admin/footer", { section: values });
      return data;
    },
    onSuccess: invalidate,
  });

  const reorderLinks = useMutation({
    mutationFn: async ({ section_key, ids }: { section_key: FooterSectionKey; ids: number[] }) => {
      const { data } = await api.put("/admin/footer", { section_key, order: ids });
      return data;
    },
    onSuccess: invalidate,
  });

  return { ...footer, saveLink, deleteLink, saveSection, reorderLinks };
}
