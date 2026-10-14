"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { useLanguage } from "@/contexts/language-context";

export interface PasswordRequestRow {
  id: number;
  admin_email: string;
  target_type: "legacy_admin" | "moderator";
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
  created_at: string;
  expires_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
}

/** Owner-only: list pending (and optionally historical) password requests. */
export function useAdminPasswordRequests(includeHistory = false) {
  return useQuery({
    queryKey: ["admin", "password-requests", includeHistory],
    queryFn: async () => {
      const { data } = await api.get<{ requests: PasswordRequestRow[]; count: number }>(
        "/admin/password-requests",
        { params: includeHistory ? { all: "1" } : {} }
      );
      return data;
    },
    // Only refetch on demand: this list changes only when an admin acts.
    staleTime: 15_000,
  });
}

export function useReviewPasswordRequest() {
  const queryClient = useQueryClient();
  const { lang } = useLanguage();

  return useMutation({
    mutationFn: async ({ id, action }: { id: number; action: "APPROVE" | "REJECT" }) => {
      const { data } = await api.post<{ request: PasswordRequestRow }>(
        "/admin/password-requests",
        { id, action }
      );
      return data;
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "password-requests"] });
      toast.success(
        variables.action === "APPROVE"
          ? lang === "ar"
            ? "تم اعتماد الطلب وتطبيق كلمة المرور"
            : "Request approved and the new password is now active"
          : lang === "ar"
            ? "تم رفض الطلب"
            : "Request rejected"
      );
    },
    onError: (error: unknown) => {
      const msg =
        (error as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        (lang === "ar" ? "فشل تنفيذ الطلب" : "Request failed");
      toast.error(msg);
    },
  });
}