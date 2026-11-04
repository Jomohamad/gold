/**
 * Footer management — shared, dependency-free definitions.
 *
 * The three footer sections are fixed (the public layout has exactly three
 * columns), but every link inside them and every section title/visibility flag
 * is stored in the database and managed from Admin -> Footer.
 *
 * This module is imported by the server (db.ts, API routes), the admin UI and
 * the public footer, so it must stay free of React and database imports.
 */

export const FOOTER_SECTION_KEYS = ["quick_links", "legal", "connect"] as const;
export type FooterSectionKey = (typeof FOOTER_SECTION_KEYS)[number];

export interface FooterSection {
  id: number;
  key: FooterSectionKey;
  title_ar: string;
  title_en: string;
  sort_order: number;
  is_active: number;
  created_at?: string;
  updated_at?: string;
}

export interface FooterLink {
  id: number;
  section_key: FooterSectionKey;
  label_ar: string;
  label_en: string;
  url: string;
  icon: string;
  sort_order: number;
  is_active: number;
  created_at?: string;
  updated_at?: string;
}

export interface FooterLinkInput {
  section_key: FooterSectionKey;
  label_ar: string;
  label_en: string;
  url: string;
  icon: string;
  is_active: number;
}

export interface FooterSectionInput {
  title_ar: string;
  title_en: string;
  is_active: number;
}

export interface FooterSectionMeta {
  key: FooterSectionKey;
  defaultTitleAr: string;
  defaultTitleEn: string;
  descriptionAr: string;
  descriptionEn: string;
}

export const FOOTER_SECTION_META: readonly FooterSectionMeta[] = Object.freeze([
  {
    key: "quick_links",
    defaultTitleAr: "روابط سريعة",
    defaultTitleEn: "Quick Links",
    descriptionAr: "روابط الصفحات الرئيسية والأدوات.",
    descriptionEn: "Links to the main pages and tools.",
  },
  {
    key: "legal",
    defaultTitleAr: "قانوني",
    defaultTitleEn: "Legal",
    descriptionAr: "السياسات والشروط ومعلومات التواصل.",
    descriptionEn: "Policies, terms and contact information.",
  },
  {
    key: "connect",
    defaultTitleAr: "تابعنا",
    defaultTitleEn: "Follow Us",
    descriptionAr: "حسابات التواصل الاجتماعي وقنوات الاتصال.",
    descriptionEn: "Social accounts and contact channels.",
  },
]);

/** Icons available to Connect Us (and any other) links. */
export const FOOTER_ICON_KEYS = [
  "globe",
  "x",
  "at-sign",
  "mail",
  "phone",
  "send",
  "message-circle",
  "message-square",
  "camera",
  "play",
  "music",
  "map-pin",
  "link",
  "rss",
  "share",
  "external-link",
  "users",
  "contact",
  "building",
  "shopping-bag",
] as const;

export type FooterIconKey = (typeof FOOTER_ICON_KEYS)[number];

export interface FooterIconOption {
  key: FooterIconKey;
  labelAr: string;
  labelEn: string;
}

export const FOOTER_ICON_OPTIONS: readonly FooterIconOption[] = Object.freeze([
  { key: "globe", labelAr: "كرة أرضية", labelEn: "Globe" },
  { key: "x", labelAr: "إكس", labelEn: "X" },
  { key: "at-sign", labelAr: "علامة @", labelEn: "At sign" },
  { key: "mail", labelAr: "بريد إلكتروني", labelEn: "Email" },
  { key: "phone", labelAr: "هاتف", labelEn: "Phone" },
  { key: "send", labelAr: "إرسال / تيليجرام", labelEn: "Send / Telegram" },
  { key: "message-circle", labelAr: "محادثة / واتساب", labelEn: "Chat / WhatsApp" },
  { key: "message-square", labelAr: "رسالة", labelEn: "Message" },
  { key: "camera", labelAr: "كاميرا / انستغرام", labelEn: "Camera / Instagram" },
  { key: "play", labelAr: "فيديو / يوتيوب", labelEn: "Video / YouTube" },
  { key: "music", labelAr: "موسيقى / تيك توك", labelEn: "Music / TikTok" },
  { key: "map-pin", labelAr: "موقع جغرافي", labelEn: "Location" },
  { key: "link", labelAr: "رابط", labelEn: "Link" },
  { key: "rss", labelAr: "تغذية RSS", labelEn: "RSS" },
  { key: "share", labelAr: "مشاركة", labelEn: "Share" },
  { key: "external-link", labelAr: "رابط خارجي", labelEn: "External link" },
  { key: "users", labelAr: "مجتمع / فيسبوك", labelEn: "Community / Facebook" },
  { key: "contact", labelAr: "جهة اتصال", labelEn: "Contact" },
  { key: "building", labelAr: "شركة", labelEn: "Company" },
  { key: "shopping-bag", labelAr: "متجر", labelEn: "Store" },
]);

/** One-click starting points for the platforms named in the requirements. */
export interface FooterPlatformPreset {
  key: string;
  labelAr: string;
  labelEn: string;
  icon: FooterIconKey;
  placeholder: string;
}

export const FOOTER_PLATFORM_PRESETS: readonly FooterPlatformPreset[] = Object.freeze([
  { key: "facebook", labelAr: "فيسبوك", labelEn: "Facebook", icon: "users", placeholder: "https://facebook.com/..." },
  { key: "instagram", labelAr: "انستغرام", labelEn: "Instagram", icon: "globe", placeholder: "https://instagram.com/..." },
  { key: "x", labelAr: "إكس", labelEn: "X", icon: "x", placeholder: "https://x.com/..." },
  { key: "youtube", labelAr: "يوتيوب", labelEn: "YouTube", icon: "play", placeholder: "https://youtube.com/@..." },
  { key: "telegram", labelAr: "تيليجرام", labelEn: "Telegram", icon: "send", placeholder: "https://t.me/..." },
  { key: "whatsapp", labelAr: "واتساب", labelEn: "WhatsApp", icon: "message-circle", placeholder: "https://wa.me/..." },
  { key: "email", labelAr: "البريد الإلكتروني", labelEn: "Email", icon: "mail", placeholder: "mailto:name@example.com" },
]);

const MAX_LABEL_LENGTH = 120;
const MAX_URL_LENGTH = 2048;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function normalizeFooterSectionKey(value: unknown): FooterSectionKey | null {
  return typeof value === "string" && (FOOTER_SECTION_KEYS as readonly string[]).includes(value)
    ? (value as FooterSectionKey)
    : null;
}

export function normalizeFooterIcon(value: unknown): FooterIconKey {
  return typeof value === "string" && (FOOTER_ICON_KEYS as readonly string[]).includes(value)
    ? (value as FooterIconKey)
    : "link";
}

/** Trims, collapses whitespace, strips control characters and caps length. */
export function normalizeFooterText(value: unknown, maxLength = MAX_LABEL_LENGTH): string {
  if (typeof value !== "string") return "";
  return value
    .replace(CONTROL_CHARS, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/**
 * Accepts only safe destination types:
 *   - site-relative paths ("/privacy", "/news/1")
 *   - absolute http(s) URLs
 *   - mailto: and tel:
 *
 * Everything else (javascript:, data:, vbscript:, protocol-relative "//host",
 * raw control characters, embedded whitespace) is rejected so a crafted admin
 * request cannot store a script URL that later renders as a link.
 */
export function normalizeFooterUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (CONTROL_CHARS.test(value)) return null;
  const raw = value.trim();
  if (!raw || raw.length > MAX_URL_LENGTH) return null;
  if (/\s/.test(raw)) return null;
  if (raw.startsWith("//")) return null;
  if (raw.includes("\\")) return null;

  if (raw.startsWith("/")) return raw;

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }

  const protocol = parsed.protocol.toLowerCase();
  if (protocol === "http:" || protocol === "https:") {
    return parsed.hostname ? raw : null;
  }
  if (protocol === "mailto:" || protocol === "tel:") {
    return parsed.pathname ? raw : null;
  }
  return null;
}

/** True for links that should open in a new tab with noopener/noreferrer. */
export function isExternalFooterUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

/** Existing pages keep honouring their per-page visibility switch. */
export const DEFAULT_FOOTER_LINKS: readonly FooterLinkInput[] = Object.freeze([
  { section_key: "quick_links", label_ar: "الرئيسية", label_en: "Home", url: "/", icon: "link", is_active: 1 },
  { section_key: "quick_links", label_ar: "المخططات", label_en: "Charts", url: "/charts", icon: "link", is_active: 1 },
  { section_key: "quick_links", label_ar: "الحاسبات", label_en: "Calculators", url: "/calculators", icon: "link", is_active: 1 },
  { section_key: "quick_links", label_ar: "المصنعين", label_en: "Manufacturers", url: "/manufacturers", icon: "link", is_active: 1 },
  { section_key: "quick_links", label_ar: "محفظتي", label_en: "My Portfolio", url: "/portfolio", icon: "link", is_active: 1 },
  { section_key: "quick_links", label_ar: "الأخبار", label_en: "News", url: "/news", icon: "link", is_active: 1 },
  { section_key: "quick_links", label_ar: "المقارنة", label_en: "Compare", url: "/compare", icon: "link", is_active: 1 },
  { section_key: "quick_links", label_ar: "العملات", label_en: "Currency", url: "/currency", icon: "link", is_active: 1 },
  { section_key: "quick_links", label_ar: "المتجر", label_en: "Store", url: "/store", icon: "link", is_active: 1 },
  { section_key: "quick_links", label_ar: "المنتدى", label_en: "Community", url: "/community", icon: "link", is_active: 1 },
  { section_key: "quick_links", label_ar: "اقتراحات وملاحظات", label_en: "Suggestions", url: "/suggestions", icon: "link", is_active: 1 },
  { section_key: "legal", label_ar: "من نحن", label_en: "About", url: "/about", icon: "link", is_active: 1 },
  { section_key: "legal", label_ar: "تواصل معنا", label_en: "Contact", url: "/contact", icon: "link", is_active: 1 },
  { section_key: "legal", label_ar: "سياسة الخصوصية", label_en: "Privacy Policy", url: "/privacy", icon: "link", is_active: 1 },
  { section_key: "legal", label_ar: "الشروط والأحكام", label_en: "Terms & Conditions", url: "/terms", icon: "link", is_active: 1 },
  { section_key: "legal", label_ar: "الأسئلة الشائعة", label_en: "FAQ", url: "/faq", icon: "link", is_active: 1 },
  {
    section_key: "connect",
    label_ar: "Instagram",
    label_en: "Instagram",
    url: "https://www.instagram.com/im_notxyter?igsh=azJmZXN0cnZ1YWdz",
    icon: "globe",
    is_active: 1,
  },
  {
    section_key: "connect",
    label_ar: "X",
    label_en: "X",
    url: "https://x.com/abdalrahmanelge",
    icon: "x",
    is_active: 1,
  },
]);
