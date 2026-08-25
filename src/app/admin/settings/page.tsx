"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Settings, Loader2, Save, Lock, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAdminSettings } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import toast from "react-hot-toast";

export default function SettingsPage() {
  const { data: settings, isLoading, updateSettings } = useAdminSettings();
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const { t } = useLanguage();

  useEffect(() => {
    if (!settings) return;
    const id = setTimeout(() => setForm(settings), 0);
    return () => clearTimeout(id);
  }, [settings]);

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

      <Card className="border-border/50 bg-card/50 backdrop-blur-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Settings className="size-4 text-[#FBBF24]" />
            {t("admin.settings.siteSettings")}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {Object.entries(form).map(([key, value]) => (
            <div key={key} className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">{key}</label>
              <Input
                value={value}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                className="h-9"
              />
            </div>
          ))}
          {Object.keys(form).length === 0 && (
            <p className="text-sm text-muted-foreground">{t("admin.settings.empty")}</p>
          )}
          <div className="pt-2">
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
        </CardContent>
      </Card>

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
