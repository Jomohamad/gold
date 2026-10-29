"use client";

import { useRef, useState } from "react";
import { Loader2, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProfileAvatar } from "@/components/account/ProfileAvatar";
import { useLanguage } from "@/contexts/language-context";
import { useUpdateProfile } from "@/hooks/use-user";

const MAX_DIMENSION = 320;
const JPEG_QUALITY = 0.82;
/** Keep in sync with the server-side limit in /api/account/profile. */
const MAX_DATA_URL_LENGTH = 300_000;

/**
 * Resizes an image in the browser before upload.
 *
 * The server only accepts a small PNG/JPEG/WebP data URL, so sending the raw
 * camera image would fail. Drawing it onto a canvas also strips EXIF metadata
 * (including GPS location) before it ever leaves the device.
 */
async function resizeImage(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    throw new Error("unsupported");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.drawImage(bitmap, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    if (dataUrl.length > MAX_DATA_URL_LENGTH) throw new Error("too-large");
    return dataUrl;
  } finally {
    bitmap.close();
  }
}

export function AvatarUploader({ name, src }: { name: string; src?: string | null }) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const inputRef = useRef<HTMLInputElement>(null);
  const updateProfile = useUpdateProfile();
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<string | null>(null);

  const current = preview ?? src ?? "";

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    try {
      const dataUrl = await resizeImage(file);
      setPreview(dataUrl);
      updateProfile.mutate(
        {
          avatar_url: dataUrl,
          successMessage: isAr ? "تم تحديث الصورة" : "Photo updated",
        },
        {
          onError: (err) => {
            setPreview(null);
            setError(err instanceof Error ? err.message : isAr ? "تعذّر رفع الصورة" : "Could not upload the photo");
          },
        }
      );
    } catch (err) {
      const message =
        err instanceof Error && err.message === "unsupported"
          ? isAr
            ? "اختر صورة PNG أو JPEG أو WebP."
            : "Choose a PNG, JPEG or WebP image."
          : isAr
            ? "الصورة كبيرة جدًا. اختر صورة أصغر."
            : "The image is too large. Choose a smaller one.";
      setError(message);
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = () => {
    setError("");
    setPreview("");
    updateProfile.mutate(
      {
        avatar_url: "",
        successMessage: isAr ? "تمت إزالة الصورة" : "Photo removed",
      },
      {
        onError: (err) => {
          setPreview(null);
          setError(err instanceof Error ? err.message : isAr ? "تعذّرت إزالة الصورة" : "Could not remove the photo");
        },
      }
    );
  };

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <ProfileAvatar name={name} src={current} className="size-16 text-xl" />
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={updateProfile.isPending}
            onClick={() => inputRef.current?.click()}
          >
            {updateProfile.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Upload className="size-4" />
            )}
            {isAr ? "رفع صورة" : "Upload photo"}
          </Button>
          {current && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5 text-muted-foreground"
              disabled={updateProfile.isPending}
              onClick={remove}
            >
              <Trash2 className="size-4" />
              {isAr ? "إزالة" : "Remove"}
            </Button>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">
          {isAr
            ? "PNG أو JPEG أو WebP. تُصغَّر الصورة على جهازك وتُزال بيانات الموقع قبل الرفع."
            : "PNG, JPEG or WebP. The image is resized on your device and location metadata is stripped before upload."}
        </p>
        {error && (
          <p role="alert" className="text-xs text-red-400">
            {error}
          </p>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(event) => void onFile(event.target.files?.[0])}
      />
    </div>
  );
}
