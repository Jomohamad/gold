"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import {
  DollarSign,
  Megaphone,
  LayoutGrid,
  Plus,
  RefreshCw,
  TrendingUp,
  Activity,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { usePrices, useRefreshPrices, useAdminAnnouncements, useAdminSections } from "@/hooks/use-gold";
import { useRouter } from "next/navigation";

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.06 } },
};

const item = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0 },
};

export default function AdminDashboard() {
  const router = useRouter();
  const { data: pricesData } = usePrices();
  const { data: announcements } = useAdminAnnouncements();
  const { data: sections } = useAdminSections();
  const refreshPrices = useRefreshPrices();

  const totalPrices = pricesData?.prices?.length ?? 0;
  const totalAnnouncements = Array.isArray(announcements) ? announcements.length : 0;
  const totalSections = Array.isArray(sections) ? sections.length : 0;

  const stats = [
    {
      label: "Total Prices",
      value: totalPrices,
      icon: DollarSign,
      color: "text-[#FBBF24]",
      bg: "bg-[#FBBF24]/10",
    },
    {
      label: "Announcements",
      value: totalAnnouncements,
      icon: Megaphone,
      color: "text-blue-400",
      bg: "bg-blue-400/10",
    },
    {
      label: "Sections",
      value: totalSections,
      icon: LayoutGrid,
      color: "text-emerald-400",
      bg: "bg-emerald-400/10",
    },
  ];

  return (
    <motion.div variants={container} initial="hidden" animate="show" className="flex flex-col gap-6">
      <motion.div variants={item}>
        <h1 className="text-xl font-bold text-foreground">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Manage your gold website content</p>
      </motion.div>

      <motion.div variants={item} className="grid gap-4 sm:grid-cols-3">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.label} className="border-border/50 bg-card/50 backdrop-blur-sm">
              <CardContent className="flex items-center gap-4">
                <div className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${stat.bg}`}>
                  <Icon className={`size-5 ${stat.color}`} />
                </div>
                <div>
                  <p className="text-2xl font-bold text-foreground">{stat.value}</p>
                  <p className="text-xs text-muted-foreground">{stat.label}</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </motion.div>

      <motion.div variants={item}>
        <Card className="border-border/50 bg-card/50 backdrop-blur-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Activity className="size-4 text-[#FBBF24]" />
              Quick Actions
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push("/admin/prices")}
              className="gap-1.5 border-[#FBBF24]/20 text-[#FBBF24] hover:bg-[#FBBF24]/10"
            >
              <Plus className="size-3.5" />
              Add Price
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={refreshPrices.isPending}
              onClick={() => refreshPrices.mutate()}
              className="gap-1.5"
            >
              <RefreshCw className={`size-3.5 ${refreshPrices.isPending ? "animate-spin" : ""}`} />
              Refresh Prices
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push("/admin/announcements")}
              className="gap-1.5"
            >
              <Plus className="size-3.5" />
              Add Announcement
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push("/admin/sections")}
              className="gap-1.5"
            >
              <Plus className="size-3.5" />
              Add Section
            </Button>
          </CardContent>
        </Card>
      </motion.div>

      {pricesData?.prices && pricesData.prices.length > 0 && (
        <motion.div variants={item}>
          <Card className="border-border/50 bg-card/50 backdrop-blur-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <TrendingUp className="size-4 text-[#FBBF24]" />
                Latest Prices
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {pricesData.prices.slice(0, 6).map((price) => (
                  <div
                    key={price.id}
                    className="flex items-center justify-between rounded-lg border border-border/50 bg-muted/30 px-3 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-medium text-foreground">{price.name_en}</p>
                      <p className="text-xs text-muted-foreground">{price.karat}</p>
                    </div>
                    <div className="text-left">
                      <p className="text-sm font-semibold text-[#FBBF24]">{price.buy_price.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground">EGP</p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}
    </motion.div>
  );
}
