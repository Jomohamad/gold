"use client"

import { useState, useEffect } from "react"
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
  Menu,
  Globe,
  Sun,
  Moon,
} from "lucide-react"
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

const navLinks = [
  { href: "/", labelAr: "الرئيسية", labelEn: "Home", icon: Home },
  { href: "/charts", labelAr: "الرسوم البيانية", labelEn: "Charts", icon: BarChart3 },
  { href: "/calculators", labelAr: "الحاسبات", labelEn: "Calculators", icon: Calculator },
  { href: "/news", labelAr: "الأخبار", labelEn: "News", icon: Newspaper },
  { href: "/compare", labelAr: "المقارنة", labelEn: "Compare", icon: GitCompareArrows },
  { href: "/search", labelAr: "البحث", labelEn: "Search", icon: Search },
]

export function Navbar() {
  const pathname = usePathname()
  const [scrolled, setScrolled] = useState(false)
  const [dark, setDark] = useState(true)
  const [lang, setLang] = useState<"ar" | "en">("ar")

  useEffect(() => {
    const saved = localStorage.getItem("lang") as "ar" | "en" | null
    if (saved) {
      document.documentElement.lang = saved
      document.documentElement.dir = saved === "ar" ? "rtl" : "ltr"
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydration from localStorage
      setLang(saved)
    }
  }, [])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10)
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  const toggleTheme = () => {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle("dark", next)
  }

  const toggleLang = () => {
    const next = lang === "ar" ? "en" : "ar"
    setLang(next)
    localStorage.setItem("lang", next)
    document.documentElement.lang = next
    document.documentElement.dir = next === "ar" ? "rtl" : "ltr"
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
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-gold/10 text-gold transition-colors hover:bg-gold/20">
            <Coins className="size-5" />
          </div>
          <span className="text-lg font-bold tracking-tight text-foreground">
            ذهب
          </span>
        </Link>

        <div className="hidden items-center gap-1 md:flex">
          {navLinks.map((link) => {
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
                {lang === "ar" ? link.labelAr : link.labelEn}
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
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggleLang}
            className="text-muted-foreground hover:text-gold"
          >
            <Globe className="size-4" />
          </Button>

          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggleTheme}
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
              <SheetContent side="right" className="w-72">
                <SheetHeader>
                  <SheetTitle className="flex items-center gap-2 text-gold">
                    <Coins className="size-5" />
                    ذهب
                  </SheetTitle>
                </SheetHeader>
                <div className="flex flex-col gap-1 px-4">
                  {navLinks.map((link) => {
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
                        {lang === "ar" ? link.labelAr : link.labelEn}
                      </SheetClose>
                    )
                  })}
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </nav>
    </motion.header>
  )
}
