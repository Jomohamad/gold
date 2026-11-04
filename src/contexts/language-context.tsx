"use client"

import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from "react"
import type { Language } from "@/types"
import { getTranslation } from "@/lib/translations"

interface LanguageContextValue {
  lang: Language
  setLang: (lang: Language) => void
  t: (key: string) => string
}

const LanguageContext = createContext<LanguageContextValue | null>(null)

const LANG_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

function isLanguage(value: string | null): value is Language {
  return value === "ar" || value === "en"
}

/**
 * The language is stored in localStorage for the client UI and mirrored in a
 * cookie so the server can resolve it before sending a response. Server-rendered
 * pages (including the maintenance page, which never hydrates) cannot read
 * localStorage, so without the cookie an English visitor would receive Arabic.
 */
function writeLangCookie(lang: Language) {
  document.cookie = `lang=${lang}; path=/; max-age=${LANG_COOKIE_MAX_AGE}; SameSite=Lax`
}

function readLangCookie(): Language | null {
  const match = document.cookie.match(/(?:^|;\s*)lang=(ar|en)(?:;|$)/)
  return match ? (match[1] as Language) : null
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>("ar")

  useEffect(() => {
    const id = setTimeout(() => {
      const saved = localStorage.getItem("lang")
      const initial = isLanguage(saved) ? saved : readLangCookie()
      if (initial) {
        setLangState(initial)
        document.documentElement.lang = initial
        document.documentElement.dir = initial === "ar" ? "rtl" : "ltr"
        // Backfill the cookie for visitors whose preference predates it.
        if (!isLanguage(saved)) writeLangCookie(initial)
      }
    }, 0)
    return () => clearTimeout(id)
  }, [])

  const setLang = useCallback((newLang: Language) => {
    setLangState(newLang)
    localStorage.setItem("lang", newLang)
    writeLangCookie(newLang)
    document.documentElement.lang = newLang
    document.documentElement.dir = newLang === "ar" ? "rtl" : "ltr"
  }, [])

  const t = useCallback(
    (key: string) => getTranslation(key, lang),
    [lang]
  )

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useLanguage() {
  const ctx = useContext(LanguageContext)
  if (!ctx) {
    return {
      lang: "ar" as Language,
      setLang: () => {},
      t: (key: string) => getTranslation(key, "ar"),
    }
  }
  return ctx
}
