"use client";

import { useMemo } from "react";
import type { ContentPageDef } from "@/lib/page-content";
import type { Language } from "@/types";

/** Serializable field value passed from the server component to the page. */
export interface PageFieldValue {
  id: string;
  ar: string;
  en: string;
}

export interface PageContentApi {
  /** `get("s1Body")` reads the active language. */
  get: (id: string, lang: Language) => string;
  /** True when an admin has saved text for this field. */
  editedCount: number;
}

/**
 * Resolves page text for rendering.
 *
 * The text is read on the server (so the legal copy is present in the rendered
 * HTML for crawlers) and passed in as `values`. Anything the registry declares
 * but the server could not supply falls back to the shipped default, so a
 * database problem degrades to the default page rather than an empty one.
 */
export function usePageContent(
  page: ContentPageDef,
  values: PageFieldValue[] | null | undefined
): PageContentApi {
  return useMemo(() => {
    const stored = new Map((values ?? []).map((v) => [v.id, v]));

    return {
      get: (id: string, lang: Language) => {
        const saved = stored.get(id)?.[lang];
        if (saved && saved.trim().length > 0) return saved;
        const fallback = page.fields.find((f) => f.id === id);
        return fallback ? fallback[lang] : "";
      },
      editedCount: (values ?? []).filter((v) => v.ar.trim() || v.en.trim()).length,
    };
  }, [page, values]);
}