import { cookies, headers } from "next/headers";
import type { Language } from "@/types";
import { getSetting } from "@/lib/db";
import { getTranslation } from "@/lib/translations";

/**
 * Resolves the visitor's language on the server.
 *
 * The client keeps the preference in localStorage, but a server component
 * cannot read that, so the language switcher also mirrors it in the `lang`
 * cookie. Priority mirrors the maintenance guard in `proxy.ts`:
 *   1. the `lang` cookie,
 *   2. the browser's `Accept-Language`,
 *   3. the owner-configured `default_language`,
 *   4. Arabic, the site's original language.
 *
 * A database failure falls back to Arabic instead of throwing, so a transient
 * settings outage can never take a page down.
 */
export async function getServerLanguage(): Promise<Language> {
  const cookieStore = await cookies();
  const cookieLanguage = cookieStore.get("lang")?.value;
  if (cookieLanguage === "ar" || cookieLanguage === "en") return cookieLanguage;

  const headerStore = await headers();
  const acceptLanguage = headerStore.get("accept-language") ?? "";
  for (const entry of acceptLanguage.split(",")) {
    const tag = entry.split(";")[0]?.trim().toLowerCase() ?? "";
    if (tag === "ar" || tag.startsWith("ar-")) return "ar";
    if (tag === "en" || tag.startsWith("en-")) return "en";
  }

  try {
    const fallback = await getSetting("default_language");
    if (fallback === "en") return "en";
  } catch (error) {
    console.error("[server-language] failed to read default_language", error);
  }
  return "ar";
}

/** Server-side translator bound to the resolved language. */
export async function getServerTranslator(): Promise<{
  lang: Language;
  t: (key: string) => string;
}> {
  const lang = await getServerLanguage();
  return {
    lang,
    t: (key: string) => getTranslation(key, lang),
  };
}

/** Resolves `dir` for the html element based on the server language. */
export function directionFor(lang: Language): "rtl" | "ltr" {
  return lang === "ar" ? "rtl" : "ltr";
}
