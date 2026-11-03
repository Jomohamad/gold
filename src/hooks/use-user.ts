"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";

export interface AccountUser {
  id: number;
  name: string;
  email: string;
  created_at: string;
  status?: string;
  avatar_url?: string;
}

export interface DashboardArticle {
  id: number;
  title: string;
  status: string;
  created_at: string;
  updated_at: string;
  views: number;
  likes: number;
  comments: number;
  replies: number;
}

export interface DashboardComment {
  id: number;
  post_id: number;
  post_title: string;
  parent_id: number | null;
  content: string;
  created_at: string;
  reply_count: number;
}

export interface DashboardReceivedComment {
  id: number;
  post_id: number;
  post_title: string;
  content: string;
  author_name: string;
  is_reply: boolean;
  created_at: string;
}

export interface DashboardLikedPost {
  id: number;
  title: string;
  created_at: string;
  liked_at: string;
}

export interface DashboardTotals {
  articles: number;
  publishedArticles: number;
  comments: number;
  replies: number;
  views: number;
  likes: number;
  receivedComments: number;
  receivedReplies: number;
}

export interface DashboardData {
  user: AccountUser;
  articles: DashboardArticle[];
  comments: DashboardComment[];
  receivedComments: DashboardReceivedComment[];
  likedPosts: DashboardLikedPost[];
  totals: DashboardTotals;
}

async function jsonOrThrow(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      (data as { error?: string }).error ??
        (response.status === 401 ? "Sign in required" : "Request failed")
    );
  }
  return data;
}

/** The signed-in member, or `null` for an anonymous visitor. */
export function useCurrentUser() {
  return useQuery({
    queryKey: ["user", "me"],
    queryFn: async (): Promise<AccountUser | null> => {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      const data = await response.json().catch(() => ({ user: null }));
      return (data as { user: AccountUser | null }).user ?? null;
    },
    staleTime: 60_000,
    retry: false,
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      name: string;
      email: string;
      password: string;
      turnstileToken?: string;
    }) => {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      return jsonOrThrow(response);
    },
    onSuccess: (data) => {
      // The server already signed the member in, so seed the session cache
      // instead of leaving a stale "signed out" value behind.
      queryClient.setQueryData(["user", "me"], data.user ?? null);
      void queryClient.invalidateQueries({ queryKey: ["user"] });
    },
  });
}

export function useUserLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { email: string; password: string; turnstileToken?: string }) => {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      return jsonOrThrow(response);
    },
    onSuccess: (data) => {
      if (!data?.mfaRequired) {
        queryClient.setQueryData(["user", "me"], data.user ?? null);
        void queryClient.invalidateQueries({ queryKey: ["user"] });
      }
    },
  });
}

/** MFA step of member sign-in. Completes the challenge issued by /api/auth/login. */
export function useUserMfaLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { challengeId: string; code: string }) => {
      const response = await fetch("/api/auth/login/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      return jsonOrThrow(response);
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["user", "me"], data.user ?? null);
      void queryClient.invalidateQueries({ queryKey: ["user"] });
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      return jsonOrThrow(response);
    },
    onSuccess: () => {
      queryClient.setQueryData(["user", "me"], null);
      queryClient.removeQueries({ queryKey: ["account"] });
      void queryClient.invalidateQueries({ queryKey: ["user"] });
      let lang = "ar";
      try {
        lang = localStorage.getItem("lang") === "en" ? "en" : "ar";
      } catch {}
      toast.success(lang === "ar" ? "تم تسجيل الخروج" : "Signed out");
    },
  });
}

export function useAccountDashboard(enabled: boolean) {
  return useQuery({
    queryKey: ["account", "dashboard"],
    queryFn: async (): Promise<DashboardData> => {
      const response = await fetch("/api/account/dashboard", { cache: "no-store" });
      return jsonOrThrow(response) as Promise<DashboardData>;
    },
    enabled,
    retry: false,
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      name?: string;
      email?: string;
      current_password?: string;
      new_password?: string;
      avatar_url?: string;
      successMessage?: string;
    }) => {
      const { successMessage: _successMessage, ...body } = input;
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return jsonOrThrow(response);
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["user"] });
      void queryClient.invalidateQueries({ queryKey: ["account"] });
      toast.success(
        variables.successMessage ??
          (typeof window !== "undefined" && localStorage.getItem("lang") === "en"
            ? "Profile saved"
            : "تم حفظ البيانات")
      );
    },
  });
}

/**
 * Uploads a prepared image blob to the dedicated avatar endpoint. The server
 * validates the real bytes, stores them persistently and returns the updated
 * member, so every `ProfileAvatar` that reads `["user", "me"]` refreshes.
 */
export function useUploadAvatar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { file: Blob; successMessage?: string }) => {
      const form = new FormData();
      form.append("avatar", input.file, "avatar.jpg");
      const response = await fetch("/api/account/avatar", {
        method: "POST",
        body: form,
      });
      return (await jsonOrThrow(response)) as { user: AccountUser };
    },
    onSuccess: (data, variables) => {
      if (data.user) queryClient.setQueryData(["user", "me"], data.user);
      void queryClient.invalidateQueries({ queryKey: ["user"] });
      void queryClient.invalidateQueries({ queryKey: ["account"] });
      toast.success(
        variables.successMessage ??
          (typeof window !== "undefined" && localStorage.getItem("lang") === "en"
            ? "Photo updated"
            : "تم تحديث الصورة")
      );
    },
  });
}

/** Removes the stored avatar and restores the initials fallback. */
export function useRemoveAvatar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (_input: { successMessage?: string } = {}) => {
      const response = await fetch("/api/account/avatar", { method: "DELETE" });
      return (await jsonOrThrow(response)) as { user: AccountUser };
    },
    onSuccess: (data, variables) => {
      if (data.user) queryClient.setQueryData(["user", "me"], data.user);
      void queryClient.invalidateQueries({ queryKey: ["user"] });
      void queryClient.invalidateQueries({ queryKey: ["account"] });
      toast.success(
        variables?.successMessage ??
          (typeof window !== "undefined" && localStorage.getItem("lang") === "en"
            ? "Photo removed"
            : "تمت إزالة الصورة")
      );
    },
  });
}

export function errorMessage(error: unknown, arabic: string): string {
  if (error instanceof Error && error.message) {
    // Server messages are already user-facing English; show them either way
    // rather than hiding the real reason behind a generic failure.
    return error.message;
  }
  return arabic;
}