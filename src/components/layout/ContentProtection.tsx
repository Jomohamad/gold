"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/contexts/language-context";

const NON_CONTENT_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [contenteditable=""], [data-copyable], password';

function isContentTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return !target.closest(NON_CONTENT_SELECTOR);
}

export function ContentProtection({
  copyProtection,
  screenshotDeterrence,
}: {
  copyProtection: boolean;
  screenshotDeterrence: boolean;
}) {
  const { lang } = useLanguage();
  const [overlay, setOverlay] = useState(false);

  useEffect(() => {
    if (!copyProtection) return;

    const preventCopy = (e: ClipboardEvent) => {
      if (!isContentTarget(e.target)) return;
      e.preventDefault();
    };

    document.addEventListener("copy", preventCopy, true);
    document.addEventListener("cut", preventCopy, true);
    return () => {
      document.removeEventListener("copy", preventCopy, true);
      document.removeEventListener("cut", preventCopy, true);
    };
  }, [copyProtection]);

  useEffect(() => {
    if (!screenshotDeterrence) return;

    const showOverlay = () => setOverlay(true);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "PrintScreen") {
        showOverlay();
      }
      if (e.ctrlKey && e.shiftKey && (e.key === "S" || e.key === "s" || e.key === "P" || e.key === "p")) {
        showOverlay();
      }
    };
    const onBlur = () => {
      if (document.visibilityState === "visible") showOverlay();
    };

    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onBlur);
    };
  }, [screenshotDeterrence]);

  useEffect(() => {
    if (!overlay) return;
    const id = setTimeout(() => setOverlay(false), 2000);
    return () => clearTimeout(id);
  }, [overlay]);

  if (!overlay) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-[95] flex items-center justify-center bg-background/85 p-6 backdrop-blur-sm"
    >
      <div className="bg-card rounded-2xl border border-destructive/30 px-8 py-6 text-center">
        <p className="text-[17px] leading-snug font-semibold tracking-[-0.02em] text-destructive">
          {lang === "ar" ? "لا يُسمح بالتقاط لقطات الشاشة" : "Screenshot capture is not allowed"}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {lang === "ar"
            ? "هذا المحتوى محمي. يُرجى عدم مشاركة لقطات الشاشة."
            : "This content is protected. Please do not share screenshots."}
        </p>
      </div>
    </div>
  );
}