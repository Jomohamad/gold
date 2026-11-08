/**
 * User-facing text for the short `?error=` codes emitted by the Google OAuth
 * routes. Kept framework-free and secret-free so the client can import it.
 */
const MESSAGES: Record<string, { ar: string; en: string }> = {
  google_unconfigured: {
    ar: "تسجيل الدخول عبر Google غير مُفعّل على هذا الموقع.",
    en: "Google sign-in is not enabled on this site.",
  },
  google_misconfigured: {
    ar: "تسجيل الدخول عبر Google معطّل مؤقتًا بسبب إعداد خاطئ في الخادم. جرّب لاحقًا أو استخدم كلمة المرور.",
    en: "Google sign-in is temporarily misconfigured on the server. Try again later or use your password.",
  },
  google_cancelled: {
    ar: "تم إلغاء تسجيل الدخول عبر Google.",
    en: "Google sign-in was cancelled.",
  },
  google_email_exists: {
    ar: "يوجد حساب بهذا البريد بالفعل. سجّل الدخول بكلمة المرور؛ ربط Google غير تلقائي.",
    en: "An account with this email already exists. Sign in with your password; Google linking is not automatic.",
  },
  google_account_blocked: {
    ar: "هذا الحساب غير متاح حاليًا.",
    en: "This account is unavailable.",
  },
  google_email_unverified: {
    ar: "Google لم يتحقق من هذا البريد الإلكتروني.",
    en: "Google has not verified this email address.",
  },
  google_state_mismatch: {
    ar: "انتهت صلاحية جلسة تسجيل الدخول. حاول مرة أخرى.",
    en: "The sign-in session is no longer valid. Try again.",
  },
  google_state_expired: {
    ar: "انتهت صلاحية جلسة تسجيل الدخول. حاول مرة أخرى.",
    en: "The sign-in session expired. Try again.",
  },
  google_rate_limited: {
    ar: "محاولات كثيرة. حاول بعد قليل.",
    en: "Too many attempts. Try again shortly.",
  },
  google_invalid_callback: {
    ar: "استجابة Google غير صالحة. حاول مرة أخرى.",
    en: "The Google response was invalid. Try again.",
  },
  google_invalid_identity: {
    ar: "تعذّر التحقق من هوية Google.",
    en: "Could not verify the Google identity.",
  },
};

export function googleAuthErrorMessage(code: string, lang: "ar" | "en"): string {
  const entry = MESSAGES[code];
  if (entry) return entry[lang];
  return lang === "ar"
    ? "تعذّر تسجيل الدخول عبر Google. حاول مرة أخرى."
    : "Could not sign in with Google. Please try again.";
}
