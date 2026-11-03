"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Save, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProfileAvatar } from "@/components/account/ProfileAvatar";
import { useLanguage } from "@/contexts/language-context";
import {
  useRemoveAvatar,
  useUploadAvatar,
  errorMessage,
} from "@/hooks/use-user";
import { AVATAR_MAX_BYTES } from "@/lib/avatar-image";

const MAX_DIMENSION = 320;
const JPEG_QUALITY = 0.82;
/** Refuse absurd files before decoding them on the device. */
const MAX_INPUT_BYTES = 10 * 1024 * 1024;

/**
 * Resizes an image in the browser to a small JPEG blob.
 *
 * The server validates and stores the actual bytes; this step keeps uploads
 * small and strips EXIF metadata (including GPS location) before they leave the
 * device. The 2 MB cap mirrors the server rule as an early check only.
 */
async function resizeImage(file: File): Promise<Blob> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    throw new Error("unsupported");
  }
  if (file.size > MAX_INPUT_BYTES) throw new Error("too-large");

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

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("canvas"))),
        "image/jpeg",
        JPEG_QUALITY
      );
    });
    if (blob.size > AVATAR_MAX_BYTES) throw new Error("too-large");
    return blob;
  } finally {
    bitmap.close();
  }
}

type PendingAvatar = { blob: Blob; url: string };

export function AvatarUploader({ name, src }: { name: string; src?: string | null }) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const uploadAvatar = useUploadAvatar();
  const removeAvatar = useRemoveAvatar();
  const [error, setError] = useState("");
  const [pending, setPending] = useState<PendingAvatar | null>(null);

  const busy = uploadAvatar.isPending || removeAvatar.isPending;
  const current = pending?.url ?? src ?? "";
  const hasStoredAvatar = Boolean(src);

  const clearPending = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPending(null);
  };

  // Object URLs are only alive while they are displayed.
  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    []
  );

  const setPendingBlob = (blob: Blob) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const url = URL.createObjectURL(blob);
    previewUrlRef.current = url;
    setPending({ blob, url });
  };

  const resetInput = () => {
    if (inputRef.current) inputRef.current.value = "";
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    try {
      setPendingBlob(await resizeImage(file));
    } catch (err) {
      const message =
        err instanceof Error && err.message === "unsupported"
          ? isAr
            ? "اختر صورة PNG أو JPEG أو WebP."
            : "Choose a PNG, JPEG or WebP image."
          : isAr
            ? "تعذّر قراءة الصورة. اختر صورة أصغر."
            : "Could not read that image. Choose a smaller one.";
      setError(message);
    } finally {
      resetInput();
    }
  };

  const save = () => {
    if (!pending) return;
    setError("");
    uploadAvatar.mutate(
      {
        file: pending.blob,
        successMessage: isAr ? "تم تحديث الصورة" : "Photo updated",
      },
      {
        onSuccess: () => clearPending(),
        onError: (err) => {
          setError(
            errorMessage(err, isAr ? "تعذّر رفع الصورة" : "Could not upload the photo")
          );
        },
      }
    );
  };

  const cancel = () => {
    clearPending();
    setError("");
  };

  const remove = () => {
    setError("");
    removeAvatar.mutate(
      { successMessage: isAr ? "تمت إزالة الصورة" : "Photo removed" },
      {
        onError: (err) => {
          setError(
            errorMessage(err, isAr ? "تعذّرت إزالة الصورة" : "Could not remove the photo")
          );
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
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {busy && !pending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Upload className="size-4" />
            )}
            {hasStoredAvatar || pending
              ? isAr
                ? "تغيير الصورة"
                : "Change photo"
              : isAr
                ? "رفع صورة"
                : "Upload photo"}
          </Button>

          {pending && (
            <>
              <Button
                type="button"
                size="sm"
                className="gap-1.5"
                disabled={busy}
                onClick={save}
              >
                {uploadAvatar.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Save className="size-4" />
                )}
                {isAr ? "حفظ" : "Save"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5 text-muted-foreground"
                disabled={busy}
                onClick={cancel}
              >
                <X className="size-4" />
                {isAr ? "إلغاء" : "Cancel"}
              </Button>
            </>
          )}

          {!pending && hasStoredAvatar && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5 text-muted-foreground"
              disabled={busy}
              onClick={remove}
            >
              {removeAvatar.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Trash2 className="size-4" />
              )}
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
