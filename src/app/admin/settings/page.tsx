"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Loader2,
  Save,
  Lock,
  Eye,
  EyeOff,
  Globe,
  Palette,
  Search,
  Wrench,
  Megaphone,
  TrendingUp,
  Coins,
  Home,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAdminSettings } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import toast from "react-hot-toast";

function Section({
  id,
  icon: Icon,
  label,
  description,
  collapsed,
  onToggle,
  children,
}: {
  id: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  description?: string;
  collapsed: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <Card className="border-border/50 bg-card/50 backdrop-blur-sm">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        aria-controls={`settings-section-${id}`}
        className="flex w-full items-center justify-between gap-3 p-4 text-start sm:p-5"
      >
        <div className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#FBBF24]/10">
            <Icon className="size-4 text-[#FBBF24]" />
          </div>
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-foreground">{label}</h3>
            {description && <p className="text-xs text-muted-foreground">{description}</p>}
          </div>
        </div>
        <ChevronDown
          className={
            "size-4 shrink-0 text-muted-foreground transition-transform duration-200 " +
            (collapsed ? "" : "rotate-180")
          }
        />
      </button>
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            id={`settings-section-${id}`}
            key="content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="flex flex-col gap-4 border-t border-border/50 px-5 pb-5 pt-4">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground/70">{hint}</p>}
    </div>
  );
}

function Select({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <select
      value={value}
      onChange={onChange}
      className="flex h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export default function SettingsPage() {
  const { data: settings, isLoading, updateSettings } = useAdminSettings();
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({
    identity: false,
    appearance: false,
    seo: false,
    maintenance: false,
    announcements: false,
    ticker: false,
    prices: false,
    homepage: false,
  });
  const { t } = useLanguage();

  const toggleSection = (id: string) =>
    setCollapsed((c) => ({ ...c, [id]: !c[id] }));

  const durationUnits = [
    { value: "seconds", label: t("admin.settings.unitSeconds") },
    { value: "minutes", label: t("admin.settings.unitMinutes") },
    { value: "hours", label: t("admin.settings.unitHours") },
    { value: "days", label: t("admin.settings.unitDays") },
  ];

  useEffect(() => {
    if (!settings) return;
    const id = setTimeout(() => setForm(settings), 0);
    return () => clearTimeout(id);
  }, [settings]);

  const setField = (key: string, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateSettings.mutateAsync(form);
      toast.success(t("admin.settings.saved"));
    } catch {
      toast.error(t("admin.settings.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-6 animate-spin text-[#FBBF24]" />
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="flex flex-col gap-6"
    >
      <div>
        <h1 className="text-xl font-bold text-foreground">{t("admin.settings.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("admin.settings.subtitle")}</p>
      </div>

      <div className="flex flex-col gap-4">
          <Section
            id="identity"
            icon={Globe}
            label={t("admin.settings.secIdentity")}
            description={t("admin.settings.descIdentity")}
            collapsed={collapsed.identity}
            onToggle={() => toggleSection("identity")}
          >
            <Field label={t("admin.settings.siteTitle")}>
              <Input
                value={form.site_title ?? ""}
                onChange={(e) => setField("site_title", e.target.value)}
                className="h-9"
              />
            </Field>
            <Field label={t("admin.settings.siteDescription")}>
              <textarea
                value={form.site_description ?? ""}
                onChange={(e) => setField("site_description", e.target.value)}
                rows={3}
                className="flex w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
              />
            </Field>
            <Field label={t("admin.settings.siteKeywords")}>
              <Input
                value={form.site_keywords ?? ""}
                onChange={(e) => setField("site_keywords", e.target.value)}
                className="h-9"
              />
            </Field>
          </Section>

          <Section
            id="appearance"
            icon={Palette}
            label={t("admin.settings.secAppearance")}
            description={t("admin.settings.descAppearance")}
            collapsed={collapsed.appearance}
            onToggle={() => toggleSection("appearance")}
          >
            <Field label={t("admin.settings.defaultLanguage")}>
              <Select
                value={form.default_language ?? "ar"}
                onChange={(e) => setField("default_language", e.target.value)}
                options={[
                  { value: "ar", label: "العربية" },
                  { value: "en", label: "English" },
                ]}
              />
            </Field>
            <Field label={t("admin.settings.defaultTheme")}>
              <Select
                value={form.default_theme ?? "dark"}
                onChange={(e) => setField("default_theme", e.target.value)}
                options={[
                  { value: "dark", label: t("admin.settings.themeDark") },
                  { value: "light", label: t("admin.settings.themeLight") },
                ]}
              />
            </Field>
          </Section>

          <Section
            id="seo"
            icon={Search}
            label={t("admin.settings.secSeo")}
            description={t("admin.settings.descSeo")}
            collapsed={collapsed.seo}
            onToggle={() => toggleSection("seo")}
          >
            <Field
              label={t("admin.settings.robotsNoindex")}
              hint={t("admin.settings.robotsNoindexHint")}
            >
              <Select
                value={form.robots_noindex ?? "0"}
                onChange={(e) => setField("robots_noindex", e.target.value)}
                options={[
                  { value: "0", label: t("admin.settings.optNo") },
                  { value: "1", label: t("admin.settings.optYes") },
                ]}
              />
            </Field>
            <Field label={t("admin.settings.faviconUrl")}>
              <Input
                value={form.favicon_url ?? ""}
                onChange={(e) => setField("favicon_url", e.target.value)}
                className="h-9"
              />
            </Field>
          </Section>

          <Section
            id="maintenance"
            icon={Wrench}
            label={t("admin.settings.secMaintenance")}
            description={t("admin.settings.descMaintenance")}
            collapsed={collapsed.maintenance}
            onToggle={() => toggleSection("maintenance")}
          >
            <Field
              label={t("admin.settings.maintenanceCountdownDirection")}
              hint={t("admin.settings.maintenanceCountdownDirectionHint")}
            >
              <Select
                value={form.maintenance_countdown_direction ?? "down"}
                onChange={(e) => setField("maintenance_countdown_direction", e.target.value)}
                options={[
                  { value: "down", label: t("admin.settings.countdownDown") },
                  { value: "up", label: t("admin.settings.countdownUp") },
                ]}
              />
            </Field>
            <Field label={t("admin.settings.maintenanceMode")}>
              <Select
                value={form.maintenance_mode ?? "0"}
                onChange={(e) => setField("maintenance_mode", e.target.value)}
                options={[
                  { value: "0", label: t("admin.settings.optNo") },
                  { value: "1", label: t("admin.settings.optYes") },
                ]}
              />
            </Field>
            {(form.maintenance_mode ?? "0") === "1" && (
              <>
                <Field label={t("admin.settings.maintenanceMessage")}>
                  <Input
                    value={form.maintenance_message ?? ""}
                    onChange={(e) => setField("maintenance_message", e.target.value)}
                    className="h-9"
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    label={t("admin.settings.maintenanceDuration")}
                    hint={t("admin.settings.maintenanceDurationHint")}
                  >
                    <Input
                      type="number"
                      min={0}
                      value={form.maintenance_duration_value ?? "0"}
                      onChange={(e) => setField("maintenance_duration_value", e.target.value)}
                      className="h-9"
                    />
                  </Field>
                  <Field label={t("admin.announcements.scrollUnit")}>
                    <Select
                      value={form.maintenance_duration_unit ?? "minutes"}
                      onChange={(e) => setField("maintenance_duration_unit", e.target.value)}
                      options={durationUnits}
                    />
                  </Field>
                </div>
              </>
            )}
          </Section>

          <Section
            id="announcements"
            icon={Megaphone}
            label={t("admin.settings.secAnnouncements")}
            description={t("admin.settings.descAnnouncements")}
            collapsed={collapsed.announcements}
            onToggle={() => toggleSection("announcements")}
          >
            <Field label={t("admin.announcements.scrollEnabled")}>
              <Select
                value={form.announcements_scroll_enabled ?? "1"}
                onChange={(e) => setField("announcements_scroll_enabled", e.target.value)}
                options={[
                  { value: "1", label: t("admin.common.enabled") },
                  { value: "0", label: t("admin.common.disabled") },
                ]}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("admin.announcements.scrollInterval")}>
                <Input
                  type="number"
                  min={1}
                  value={form.announcements_scroll_interval_value ?? "5"}
                  onChange={(e) => setField("announcements_scroll_interval_value", e.target.value)}
                  className="h-9"
                />
              </Field>
              <Field label={t("admin.announcements.scrollUnit")}>
                <Select
                  value={form.announcements_scroll_interval_unit ?? "seconds"}
                  onChange={(e) => setField("announcements_scroll_interval_unit", e.target.value)}
                  options={[
                    { value: "seconds", label: t("admin.announcements.scrollUnitSeconds") },
                    { value: "minutes", label: t("admin.announcements.scrollUnitMinutes") },
                  ]}
                />
              </Field>
            </div>
          </Section>

          <Section
            id="ticker"
            icon={TrendingUp}
            label={t("admin.settings.secTicker")}
            description={t("admin.settings.descTicker")}
            collapsed={collapsed.ticker}
            onToggle={() => toggleSection("ticker")}
          >
            <Field label={t("admin.settings.tickerEnabled")}>
              <Select
                value={form.ticker_enabled ?? "1"}
                onChange={(e) => setField("ticker_enabled", e.target.value)}
                options={[
                  { value: "1", label: t("admin.common.enabled") },
                  { value: "0", label: t("admin.common.disabled") },
                ]}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("admin.settings.tickerTempHide")}>
                <Select
                  value={form.ticker_temporarily_hidden ?? "0"}
                  onChange={(e) => setField("ticker_temporarily_hidden", e.target.value)}
                  options={[
                    { value: "0", label: t("admin.settings.optNo") },
                    { value: "1", label: t("admin.settings.optYes") },
                  ]}
                />
              </Field>
              {(form.ticker_temporarily_hidden ?? "0") === "1" && (
                <>
                  <Field label={t("admin.settings.tickerTempValue")}>
                    <Input
                      type="number"
                      min={1}
                      value={form.ticker_temporarily_hidden_value ?? "0"}
                      onChange={(e) => setField("ticker_temporarily_hidden_value", e.target.value)}
                      className="h-9"
                    />
                  </Field>
                  <Field label={t("admin.settings.tickerTempUnit")}>
                    <Select
                      value={form.ticker_temporarily_hidden_unit ?? "minutes"}
                      onChange={(e) => setField("ticker_temporarily_hidden_unit", e.target.value)}
                      options={durationUnits}
                    />
                  </Field>
                </>
              )}
            </div>
            <Field label={t("admin.settings.tickerSpeed")} hint={t("admin.settings.tickerSpeedHint")}>
              <Input
                type="number"
                min={2}
                max={120}
                value={form.ticker_speed_value ?? "30"}
                onChange={(e) => setField("ticker_speed_value", e.target.value)}
                className="h-9"
              />
            </Field>
            <Field label={t("admin.settings.tickerContentMode")}>
              <Select
                value={form.ticker_content_mode ?? "prices"}
                onChange={(e) => setField("ticker_content_mode", e.target.value)}
                options={[
                  { value: "prices", label: t("admin.settings.modePrices") },
                  { value: "custom", label: t("admin.settings.modeCustom") },
                  { value: "both", label: t("admin.settings.modeBoth") },
                ]}
              />
            </Field>
            <Field label={t("admin.settings.customText")} hint={t("admin.settings.customTextHint")}>
              <Input
                value={form.ticker_custom_text ?? ""}
                onChange={(e) => setField("ticker_custom_text", e.target.value)}
                className="h-9"
              />
            </Field>
          </Section>

          <Section
            id="prices"
            icon={Coins}
            label={t("admin.settings.secPrices")}
            description={t("admin.settings.descPrices")}
            collapsed={collapsed.prices}
            onToggle={() => toggleSection("prices")}
          >
            <Field label={t("admin.settings.priceRefresh")} hint={t("admin.settings.priceRefreshHint")}>
              <Input
                type="number"
                min={3}
                max={300}
                value={form.price_refresh_interval_seconds ?? "10"}
                onChange={(e) => setField("price_refresh_interval_seconds", e.target.value)}
                className="h-9"
              />
            </Field>
          </Section>

          <Section
            id="homepage"
            icon={Home}
            label={t("admin.settings.secHomepage")}
            description={t("admin.settings.descHomepage")}
            collapsed={collapsed.homepage}
            onToggle={() => toggleSection("homepage")}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("admin.settings.homeShowAds")}>
                <Select
                  value={form.home_show_ads ?? "1"}
                  onChange={(e) => setField("home_show_ads", e.target.value)}
                  options={[
                    { value: "1", label: t("admin.common.enabled") },
                    { value: "0", label: t("admin.common.disabled") },
                  ]}
                />
              </Field>
              <Field label={t("admin.settings.homeShowPrices")}>
                <Select
                  value={form.home_show_prices ?? "1"}
                  onChange={(e) => setField("home_show_prices", e.target.value)}
                  options={[
                    { value: "1", label: t("admin.common.enabled") },
                    { value: "0", label: t("admin.common.disabled") },
                  ]}
                />
              </Field>
              <Field label={t("admin.settings.homeShowQuickTools")}>
                <Select
                  value={form.home_show_quick_tools ?? "1"}
                  onChange={(e) => setField("home_show_quick_tools", e.target.value)}
                  options={[
                    { value: "1", label: t("admin.common.enabled") },
                    { value: "0", label: t("admin.common.disabled") },
                  ]}
                />
              </Field>
              <Field label={t("admin.settings.homeShowInfoSections")}>
                <Select
                  value={form.home_show_info_sections ?? "1"}
                  onChange={(e) => setField("home_show_info_sections", e.target.value)}
                  options={[
                    { value: "1", label: t("admin.common.enabled") },
                    { value: "0", label: t("admin.common.disabled") },
                  ]}
                />
              </Field>
            </div>
          </Section>

          {Object.keys(form).length === 0 && (
            <p className="text-sm text-muted-foreground">{t("admin.settings.empty")}</p>
          )}
          <div className="flex flex-col items-start gap-2">
            <Button
              onClick={handleSave}
              disabled={saving || updateSettings.isPending}
              className="gap-1.5 bg-[#FBBF24] text-black hover:bg-[#F59E0B] font-semibold"
            >
              {saving || updateSettings.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Save className="size-4" />
              )}
              {t("admin.settings.save")}
            </Button>
          </div>
        </div>

      <ChangePassword />
    </motion.div>
  );
}

function ChangePassword() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [loading, setLoading] = useState(false);
  const { t } = useLanguage();

  const handleChangePassword = async () => {
    if (newPassword !== confirmPassword) {
      toast.error(t("admin.settings.mismatch"));
      return;
    }
    if (newPassword.length < 6) {
      toast.error(t("admin.settings.tooShort"));
      return;
    }

    setLoading(true);
    try {
      const { data } = await api.post("/admin/change-password", {
        currentPassword,
        newPassword,
      });
      toast.success(data.message || t("admin.settings.changeRequested"));
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (error: unknown) {
      const msg =
        (error as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        t("admin.settings.changeFailed");
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="border-border/50 bg-card/50 backdrop-blur-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <Lock className="size-4 text-[#FBBF24]" />
          {t("admin.settings.changePassword")}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted-foreground">{t("admin.settings.currentPassword")}</label>
          <div className="relative">
            <Input
              type={showCurrent ? "text" : "password"}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="h-9 pe-9"
              placeholder={t("admin.settings.currentPlaceholder")}
            />
            <button
              type="button"
              onClick={() => setShowCurrent(!showCurrent)}
              className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              {showCurrent ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted-foreground">{t("admin.settings.newPassword")}</label>
          <div className="relative">
            <Input
              type={showNew ? "text" : "password"}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="h-9 pe-9"
              placeholder={t("admin.settings.newPlaceholder")}
            />
            <button
              type="button"
              onClick={() => setShowNew(!showNew)}
              className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              {showNew ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-muted-foreground">{t("admin.settings.confirmPassword")}</label>
          <Input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="h-9"
            placeholder={t("admin.settings.confirmPlaceholder")}
          />
        </div>
        <div className="pt-2">
          <Button
            onClick={handleChangePassword}
            disabled={loading || !currentPassword || !newPassword || !confirmPassword}
            variant="outline"
            className="gap-1.5"
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}
            {t("admin.settings.changePassword")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
