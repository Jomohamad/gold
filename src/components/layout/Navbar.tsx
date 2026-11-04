"use client"

import { useState, useEffect, useRef, useMemo } from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import {
  Home,
  BarChart3,
  Calculator,
  Newspaper,
  GitCompareArrows,
  Store,
  Menu,
  Globe,
  Sun,
  Moon,
  User,
  LogOut,
  Settings2,
  Wallet,
  Factory,
} from "lucide-react"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { AccountMenu } from "@/components/layout/account-menu"
import { BrandLogo } from "@/components/layout/BrandLogo"
import { SiteSearch } from "@/components/search/site-search"
import { pageEnabled } from "@/lib/pages"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SheetClose,
} from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import { THEME_EVENT, THEME_KEY, type ThemeName } from "@/lib/theme"
import { useLanguage } from "@/contexts/language-context"
import { useGoldPrices } from "@/hooks/use-gold"
import { useCurrentUser, useLogout } from "@/hooks/use-user"
import { useInternalPathname } from "@/components/url-obfuscation-provider"

const navLinks = [
  { href: "/", key: "nav.home", icon: Home, slug: "home" },
  { href: "/charts", key: "nav.charts", icon: BarChart3, slug: "charts" },
  { href: "/calculators", key: "nav.calculators", icon: Calculator, slug: "calculators" },
  { href: "/manufacturers", key: "nav.manufacturers", icon: Factory, slug: "manufacturers" },
  { href: "/news", key: "nav.news", icon: Newspaper, slug: "news" },
  { href: "/compare", key: "nav.compare", icon: GitCompareArrows, slug: "compare" },
  { href: "/currency", key: "nav.currency", icon: Globe, slug: "currency" },
  { href: "/store", key: "nav.store", icon: Store, slug: "store" },
]

/**
 * Global store navigation, modelled on the reference: a quiet 56px white bar,
 * compact 12px labels, no boxes and a hairline edge that appears on scroll.
 */
export function Navbar() {
  const pathname = useInternalPathname()
  const [scrolled, setScrolled] = useState(false)
  const [dark, setDark] = useState(false)
  const { lang, setLang, t } = useLanguage()
  const { data } = useGoldPrices()
  const { data: accountUser } = useCurrentUser()
  const logout = useLogout()
  const visibleNavLinks = navLinks.filter((link) => pageEnabled(data?.settings, link.slug))
  // The reference theme is light. Dark remains an explicit visitor choice and
  // an admin-configurable default, but light is the fallback for new visitors.
  const defaultTheme = useMemo(
    () => data?.settings?.default_theme ?? "light",
    [data?.settings?.default_theme]
  )
  const storedThemeRef = useRef<string | null>(null)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  useEffect(() => {
    try {
      storedThemeRef.current = localStorage.getItem(THEME_KEY)
    } catch {
      storedThemeRef.current = null
    }
    if (storedThemeRef.current === "dark") {
      setDark(true)
      document.documentElement.classList.add("dark")
    } else if (storedThemeRef.current === "light") {
      setDark(false)
      document.documentElement.classList.remove("dark")
    }
  }, [])

  useEffect(() => {
    if (storedThemeRef.current) return
    const isDark = defaultTheme === "dark"
    setDark(isDark)
    document.documentElement.classList.toggle("dark", isDark)
  }, [defaultTheme])

  useEffect(() => {
    const onThemeChange = (event: Event) => {
      const theme = (event as CustomEvent<ThemeName>).detail
      if (theme !== "light" && theme !== "dark") return
      storedThemeRef.current = theme
      setDark(theme === "dark")
    }
    window.addEventListener(THEME_EVENT, onThemeChange)
    return () => window.removeEventListener(THEME_EVENT, onThemeChange)
  }, [])

  const toggleTheme = () => {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle("dark", next)
    try {
      storedThemeRef.current = next ? "dark" : "light"
      localStorage.setItem(THEME_KEY, storedThemeRef.current)
    } catch {}
  }

  const toggleLang = () => {
    setLang(lang === "ar" ? "en" : "ar")
  }

  return (
    <motion.header
      initial={{ y: -12, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      className={cn(
        "sticky top-0 z-50 w-full border-b transition-colors duration-300",
        scrolled
          ? "border-border bg-background/80 backdrop-blur-xl backdrop-saturate-150"
          : "border-transparent bg-background"
      )}
    >
      <nav className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="group flex shrink-0 items-center gap-2.5" aria-label={t("nav.brand")}>
          <BrandLogo
            className="h-8 p-0.5 sm:h-9"
            imageClassName="transition-transform duration-300 group-hover:scale-[1.03]"
            priority
          />
          <span className="hidden text-[15px] font-semibold tracking-[-0.02em] text-foreground sm:inline">
            {t("nav.brand")}
          </span>
        </Link>

        <div className="hidden items-center gap-0.5 lg:flex">
          {visibleNavLinks.map((link) => {
            const isActive = pathname === link.href
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative rounded-[10px] px-2.5 py-2 text-[12px] font-medium tracking-[-0.01em] transition-colors",
                  isActive
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {t(link.key)}
                {isActive && (
                  <motion.span
                    layoutId="nav-indicator"
                    className="absolute inset-x-2.5 -bottom-[9px] h-[2px] rounded-full bg-[var(--apple-blue)]"
                    transition={{ type: "spring", stiffness: 350, damping: 30 }}
                  />
                )}
              </Link>
            )
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <SiteSearch />

          {/* Accounts are optional: the control is only a shortcut to the member
              area and never gates the public pages. */}
          <AccountMenu user={accountUser ?? null} />

          <NotificationBell />

          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggleLang}
            aria-label={t("a11y.toggleLanguage")}
            className="text-muted-foreground"
          >
            <Globe className="size-4" />
          </Button>

          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggleTheme}
            aria-label={t("a11y.toggleTheme")}
            className="text-muted-foreground"
          >
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>

          <div className="lg:hidden">
            <Sheet>
              <SheetTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("a11y.openMenu")}
                    className="text-muted-foreground"
                  />
                }
              >
                <Menu className="size-5" />
              </SheetTrigger>
              <SheetContent side="right" className="w-72 bg-popover">
                <SheetHeader>
                  <SheetTitle className="flex items-center gap-2 text-foreground">
                    <BrandLogo className="h-8 p-0.5" alt="" />
                    {t("nav.brand")}
                  </SheetTitle>
                </SheetHeader>
                <div className="flex flex-col gap-1 px-4 pb-6">
                  {visibleNavLinks.map((link) => {
                    const Icon = link.icon
                    const isActive = pathname === link.href
                    return (
                      <SheetClose
                        key={link.href}
                        render={
                          <Link
                            href={link.href}
                            aria-current={isActive ? "page" : undefined}
                            className={cn(
                              "flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[14px] font-medium transition-colors",
                              isActive
                                ? "bg-secondary text-foreground"
                                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                            )}
                          />
                        }
                      >
                        <Icon className="size-4" />
                        {t(link.key)}
                      </SheetClose>
                    )
                  })}

                  <div className="mt-3 border-t border-border pt-3">
                    {accountUser ? (
                      <>
                        <SheetClose
                          render={
                            <Link
                              href="/account"
                              className="flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[14px] font-medium text-foreground transition-colors hover:bg-secondary"
                            />
                          }
                        >
                          <User className="size-4" />
                          {accountUser.name}
                        </SheetClose>
                        <SheetClose
                          render={
                            <Link
                              href="/portfolio"
                              className="flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[14px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                            />
                          }
                        >
                          <Wallet className="size-4" />
                          {lang === "ar" ? "محفظتي" : "My portfolio"}
                        </SheetClose>
                        <SheetClose
                          render={
                            <Link
                              href="/account/profile"
                              className="flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[14px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                            />
                          }
                        >
                          <Settings2 className="size-4" />
                          {lang === "ar" ? "تعديل البيانات" : "Edit profile"}
                        </SheetClose>
                        <button
                          type="button"
                          onClick={() => logout.mutate()}
                          className="flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-[14px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                        >
                          <LogOut className="size-4" />
                          {lang === "ar" ? "تسجيل الخروج" : "Sign out"}
                        </button>
                      </>
                    ) : (
                      <SheetClose
                        render={
                          <Link
                            href="/register"
                            className="flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[14px] font-medium text-foreground transition-colors hover:bg-secondary"
                          />
                        }
                      >
                        <User className="size-4" />
                        {lang === "ar" ? "إنشاء حساب" : "Create account"}
                      </SheetClose>
                    )}
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </nav>
    </motion.header>
  )
}
