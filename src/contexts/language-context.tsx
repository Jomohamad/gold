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

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>("ar")

  useEffect(() => {
    const id = setTimeout(() => {
      const saved = localStorage.getItem("lang") as Language | null
      if (saved && (saved === "ar" || saved === "en")) {
        setLangState(saved)
        document.documentElement.lang = saved
        document.documentElement.dir = saved === "ar" ? "rtl" : "ltr"
      }
    }, 0)
    return () => clearTimeout(id)
  }, [])

  const setLang = useCallback((newLang: Language) => {
    setLangState(newLang)
    localStorage.setItem("lang", newLang)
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
