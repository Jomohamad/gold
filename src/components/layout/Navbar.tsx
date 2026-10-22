"use client"

import { useState, useEffect, useRef, useMemo } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { motion } from "framer-motion"
import {
  Coins,
  Home,
  BarChart3,
  Calculator,
  Newspaper,
  GitCompareArrows,
  Search,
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
import { useLanguage } from "@/contexts/language-context"
import { useGoldPrices } from "@/hooks/use-gold"
import { useCurrentUser, useLogout } from "@/hooks/use-user"

const THEME_KEY = "theme"

const navLinks = [
  { href: "/", key: "nav.home", icon: Home, slug: "home" },
  { href: "/charts", key: "nav.charts", icon: BarChart3, slug: "charts" },
  { href: "/calculators", key: "nav.calculators", icon: Calculator, slug: "calculators" },
  { href: "/manufacturers", key: "nav.manufacturers", icon: Factory, slug: "manufacturers" },
  { href: "/news", key: "nav.news", icon: Newspaper, slug: "news" },
  { href: "/compare", key: "nav.compare", icon: GitCompareArrows, slug: "compare" },
  { href: "/currency", key: "nav.currency", icon: Globe, slug: "currency" },
  { href: "/store", key: "nav.store", icon: Store, slug: "store" },
  { href: "/search", key: "nav.search", icon: Search, slug: "search" },
]

export function Navbar() {
  const pathname = usePathname()
  const [scrolled, setScrolled] = useState(false)
  const [dark, setDark] = useState(true)
  const { lang, setLang, t } = useLanguage()
  const { data } = useGoldPrices()
  const { data: accountUser } = useCurrentUser()
  const logout = useLogout()
  const visibleNavLinks = navLinks.filter((link) => pageEnabled(data?.settings, link.slug))
  const defaultTheme = useMemo(
    () => data?.settings?.default_theme ?? "dark",
    [data?.settings?.default_theme]
  )
  const storedThemeRef = useRef<string | null>(null)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10)
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  useEffect(() => {
    try {
      storedThemeRef.current = localStorage.getItem(THEME_KEY)
    } catch {
      storedThemeRef.current = null
    }
    if (storedThemeRef.current === "light") {
      setDark(false)
      document.documentElement.classList.remove("dark")
    }
  }, [])

  useEffect(() => {
    if (storedThemeRef.current) return
    const isDark = defaultTheme !== "light"
    setDark(isDark)
    document.documentElement.classList.toggle("dark", isDark)
  }, [defaultTheme])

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
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.5, ease: "easeOut" }}
      className={cn(
        "sticky top-0 z-50 w-full transition-all duration-300",
        scrolled
          ? "glass shadow-lg shadow-black/5 dark:shadow-black/20"
          : "bg-background/80 backdrop-blur-sm"
      )}
    >
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="group flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-gold/10 text-gold transition-all duration-300 group-hover:bg-gold/20 group-hover:shadow-[0_0_20px_-4px_var(--color-gold)]">
            <Coins className="size-5" />
          </div>
          <span className="text-gradient-gold text-lg font-extrabold tracking-tight">
            {t("nav.brand")}
          </span>
        </Link>

        <div className="hidden items-center gap-1 md:flex">
          {visibleNavLinks.map((link) => {
            const Icon = link.icon
            const isActive = pathname === link.href
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "relative flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "text-gold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="size-4" />
                {t(link.key)}
                {isActive && (
                  <motion.div
                    layoutId="nav-indicator"
                    className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-gold"
                    transition={{ type: "spring", stiffness: 350, damping: 30 }}
                  />
                )}
              </Link>
            )
          })}
        </div>

        <div className="flex items-center gap-2">
          {/* Accounts are optional: the button is only a shortcut to the member
              area and never gates the public pages. */}
          {accountUser ? (
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                className="hidden text-muted-foreground hover:text-gold md:inline-flex"
                aria-label={lang === "ar" ? "محفظتي" : "My portfolio"}
                title={lang === "ar" ? "محفظتي" : "My portfolio"}
                render={
                  <Link href="/portfolio">
                    <Wallet className="size-4" />
                  </Link>
                }
              />
              <Button
                variant="ghost"
                size="sm"
                className="hidden gap-1.5 text-muted-foreground hover:text-gold md:inline-flex"
                render={
                  <Link href="/account">
                    <User className="size-4" />
                    {accountUser.name}
                  </Link>
                }
              />
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => logout.mutate()}
                aria-label={lang === "ar" ? "تسجيل الخروج" : "Sign out"}
                title={lang === "ar" ? "تسجيل الخروج" : "Sign out"}
                className="text-muted-foreground hover:text-gold"
              >
                <LogOut className="size-4" />
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={lang === "ar" ? "تسجيل الدخول" : "Sign in"}
              title={lang === "ar" ? "تسجيل الدخول" : "Sign in"}
              className="text-muted-foreground hover:text-gold"
              render={<Link href="/login" />}
            >
              <User className="size-4" />
            </Button>
          )}

          <NotificationBell />

          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggleLang}
            aria-label={t("a11y.toggleLanguage")}
            className="text-muted-foreground hover:text-gold"
          >
            <Globe className="size-4" />
          </Button>

          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggleTheme}
            aria-label={t("a11y.toggleTheme")}
            className="text-muted-foreground hover:text-gold"
          >
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>

          <div className="md:hidden">
            <Sheet>
              <SheetTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground"
                  />
                }
              >
                <Menu className="size-5" />
              </SheetTrigger>
              <SheetContent side="right" className="w-72 glass">
                <SheetHeader>
                  <SheetTitle className="flex items-center gap-2 text-gold">
                    <Coins className="size-5" />
                    {t("nav.brand")}
                  </SheetTitle>
                </SheetHeader>
                <div className="flex flex-col gap-1 px-4">
                  {visibleNavLinks.map((link) => {
                    const Icon = link.icon
                    const isActive = pathname === link.href
                    return (
                      <SheetClose
                        key={link.href}
                        render={
                          <Link
                            href={link.href}
                            className={cn(
                              "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                              isActive
                                ? "bg-gold/10 text-gold"
                                : "text-muted-foreground hover:bg-muted hover:text-foreground"
                            )}
                          />
                        }
                      >
                        <Icon className="size-4" />
                        {t(link.key)}
                      </SheetClose>
                    )
                  })}

                  <div className="mt-3 border-t border-border/40 pt-3">
                    {accountUser ? (
                      <>
                        <SheetClose
                          render={
                            <Link
                              href="/account"
                              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                            />
                          }
                        >
                          <User className="size-4 text-gold" />
                          {accountUser.name}
                        </SheetClose>
                        <SheetClose
                          render={
                            <Link
                              href="/portfolio"
                              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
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
                              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            />
                          }
                        >
                          <Settings2 className="size-4" />
                          {lang === "ar" ? "تعديل البيانات" : "Edit profile"}
                        </SheetClose>
                        <button
                          type="button"
                          onClick={() => logout.mutate()}
                          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                          <LogOut className="size-4" />
                          {lang === "ar" ? "تسجيل الخروج" : "Sign out"}
                        </button>
                      </>
                    ) : (
                      <>
                        <SheetClose
                          render={
                            <Link
                              href="/login"
                              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                            />
                          }
                        >
                          <User className="size-4 text-gold" />
                          {lang === "ar" ? "تسجيل الدخول" : "Sign in"}
                        </SheetClose>
                        <SheetClose
                          render={
                            <Link
                              href="/register"
                              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            />
                          }
                        >
                          <Settings2 className="size-4" />
                          {lang === "ar" ? "إنشاء حساب" : "Create account"}
                        </SheetClose>
                      </>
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
