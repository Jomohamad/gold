"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/api";

export interface AdminManufacturerRow {
  id: number;
  slug: string;
  name_ar: string;
  name_en: string;
  logo_url: string;
  country: string;
  website_url: string;
  description_ar: string;
  description_en: string;
  is_active: number;
  sort_order: number;
  product_count: number;
}

export interface AdminProductRow {
  id: number;
  manufacturer_id: number;
  name_ar: string;
  name_en: string;
  product_type: "bar" | "coin";
  weight_grams: number;
  karat: number;
  making_charge_egp_per_gram: number | null;
  making_charge_percent: number | null;
  cashback_percent: number | null;
  retail_price_egp_per_gram: number | null;
  buyback_price_egp_per_gram: number | null;
  conditions_ar: string;
  conditions_en: string;
  notes_ar: string;
  notes_en: string;
  source_url: string;
  verification_status: "verified" | "unverified" | "outdated";
  verified_at: string | null;
  is_public: number;
  sort_order: number;
}

export function useAdminManufacturers() {
  const queryClient = useQueryClient();

  const manufacturers = useQuery({
    queryKey: ["admin", "manufacturers"],
    queryFn: async () => {
      const { data } = await api.get("/admin/manufacturers");
      return data.manufacturers as AdminManufacturerRow[];
    },
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "manufacturers"] });
    void queryClient.invalidateQueries({ queryKey: ["manufacturers"] });
  };

  const createManufacturer = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const { data } = await api.post("/admin/manufacturers", payload);
      return data;
    },
    onSuccess: invalidate,
  });

  const updateManufacturer = useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: Record<string, unknown> }) => {
      const { data } = await api.put(`/admin/manufacturers/${id}`, payload);
      return data;
    },
    onSuccess: invalidate,
  });

  const deleteManufacturer = useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.delete(`/admin/manufacturers/${id}`);
      return data;
    },
    onSuccess: invalidate,
  });

  return { manufacturers, createManufacturer, updateManufacturer, deleteManufacturer, invalidate };
}

export function useAdminManufacturerProducts(manufacturerId: number | null) {
  const queryClient = useQueryClient();

  const products = useQuery({
    queryKey: ["admin", "manufacturer-products", manufacturerId],
    queryFn: async () => {
      const { data } = await api.get("/admin/manufacturers/products", {
        params: { manufacturer_id: manufacturerId },
      });
      return data.products as AdminProductRow[];
    },
    enabled: Boolean(manufacturerId),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: ["admin", "manufacturer-products", manufacturerId],
    });
    void queryClient.invalidateQueries({ queryKey: ["manufacturers"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "manufacturers"] });
  };

  const createProduct = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const { data } = await api.post("/admin/manufacturers/products", payload);
      return data;
    },
    onSuccess: invalidate,
  });

  const updateProduct = useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: Record<string, unknown> }) => {
      const { data } = await api.put("/admin/manufacturers/products", { id, ...payload });
      return data;
    },
    onSuccess: invalidate,
  });

  const deleteProduct = useMutation({
    mutationFn: async (id: number) => {
      const { data } = await api.delete("/admin/manufacturers/products", { params: { id } });
      return data;
    },
    onSuccess: invalidate,
  });

  return { products, createProduct, updateProduct, deleteProduct };
}
