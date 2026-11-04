"use client"

import { useMemo, type ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Toaster } from "react-hot-toast"
import { LanguageProvider } from "@/contexts/language-context"
import { ConsentProvider } from "@/components/consent/consent-provider"
import { ConsentScripts } from "@/components/consent/consent-scripts"
import { UrlObfuscationProvider } from "@/components/url-obfuscation-provider"

export function Providers({
  children,
  initialTokens,
}: {
  children: ReactNode
  initialTokens?: Record<string, string>
}) {
  const queryClient = useMemo(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
            refetchOnWindowFocus: false,
          },
        },
      }),
    []
  )

  return (
    <QueryClientProvider client={queryClient}>
      <UrlObfuscationProvider initialTokens={initialTokens ?? {}}>
        <ConsentProvider>
          <ConsentScripts />
          <LanguageProvider>
            <TooltipProvider delay={200}>
              {children}
              <Toaster
                position="top-center"
                toastOptions={{
                  duration: 3000,
                  style: {
                    direction: "rtl",
                    background: "var(--card)",
                    color: "var(--card-foreground)",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius)",
                  },
                  success: {
                    iconTheme: {
                      primary: "var(--apple-pricing-blue)",
                      secondary: "#ffffff",
                    },
                  },
                }}
              />
            </TooltipProvider>
          </LanguageProvider>
        </ConsentProvider>
      </UrlObfuscationProvider>
    </QueryClientProvider>
  )
}
