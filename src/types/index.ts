export type Language = "ar" | "en";

export type Theme = "dark" | "light";

export type BlockMode = "none" | "permanent" | "temporary";

export interface BlockableFields {
  block_mode?: BlockMode;
  block_start?: string | null;
  block_end?: string | null;
}

export interface GoldPrice extends BlockableFields {
  id: number;
  karat: string;
  name_ar: string;
  name_en: string;
  buy_price: number;
  sell_price: number;
  is_active: number;
  sort_order: number;
  unit: string;
  updated_at: string;
  created_at: string;
}

export interface PriceHistory {
  id: number;
  karat: string;
  buy_price: number;
  sell_price: number;
  unit: string;
  recorded_at: string;
}

export interface Announcement extends BlockableFields {
  id: number;
  title_ar: string;
  title_en: string;
  content_ar: string;
  content_en: string;
  image_url?: string | null;
  is_active: number;
  priority: number;
  start_date: string | null;
  end_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface Section extends BlockableFields {
  id: number;
  key: string;
  title_ar: string;
  title_en: string;
  content_ar: string;
  content_en: string;
  sort_order: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface Translation {
  id: number;
  key: string;
  value_ar: string;
  value_en: string;
  created_at: string;
  updated_at: string;
}

export interface HomepageBlock extends BlockableFields {
  id: number;
  key: string;
  type: string;
  title_ar: string;
  title_en: string;
  content_ar: string;
  content_en: string;
  sort_order: number;
  is_active: number;
  config_json: string | null;
  created_at: string;
  updated_at: string;
}

export interface SiteSettings {
  id: number;
  key: string;
  value: string;
  updated_at: string;
}

export interface PricesResponse {
  prices: GoldPrice[];
  settings: Record<string, string>;
  announcements: Announcement[];
  sections: Section[];
  blocks: HomepageBlock[];
  priceHistory: PriceHistory[];
  lastUpdate: string;
}

export interface GoldResponse {
  prices: GoldPrice[];
  lastUpdate: string;
  warning?: string;
  error?: string;
}

export interface GoldNews {
  id: number;
  title_ar: string;
  title_en: string;
  summary_ar: string;
  summary_en: string;
  content_ar: string;
  content_en: string;
  image_url: string | null;
  source_url: string | null;
  is_active: number;
  published_at: string;
  created_at: string;
  updated_at: string;
}

export interface PriceAlert {
  id: number;
  user_id: string;
  karat: string;
  target_price: number;
  direction: "above" | "below";
  is_active: number;
  notified: number;
  created_at: string;
  updated_at: string;
}

export type StoreProductPriceType = "manual" | "gold";

export interface Store {
  id: number;
  name_ar: string;
  name_en: string;
  image_url: string;
  description_ar: string;
  description_en: string;
  is_active: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface StoreProduct {
  id: number;
  store_id: number;
  name_ar: string;
  name_en: string;
  description_ar: string;
  description_en: string;
  image_url: string;
  category_ar: string;
  category_en: string;
  price_type: StoreProductPriceType;
  price: number;
  gold_karat: string;
  gold_amount: number;
  gold_markup_percent: number;
  is_active: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface StoreProductView extends StoreProduct {
  display_price: number | null;
  gold_basis_ar?: string;
  gold_basis_en?: string;
  gold_unit_ar?: string;
  gold_unit_en?: string;
}

export type CommunityPostStatus = "pending" | "approved" | "hidden" | "deleted";

export interface CommunityPost {
  id: number;
  title: string;
  content: string;
  author_name: string;
  status: string;
  report_count: number;
  is_hidden: number;
  created_at: string;
  updated_at: string;
}

export interface CommunityReport {
  id: number;
  post_id: number;
  reason: string;
  author_name: string;
  created_at: string;
}

export type SuggestionStatus = "new" | "reviewing" | "accepted" | "rejected" | "archived";

export interface Suggestion {
  id: number;
  author_name: string;
  content: string;
  status: string;
  admin_note: string;
  created_at: string;
  updated_at: string;
}

export interface StoreView extends Store {
  products: StoreProductView[];
}

export interface CalculatorInput {
  karat: string;
  weight: number;
  unit: "gram" | "ounce" | "kilogram";
  currency: string;
  action: "buy" | "sell";
}

export interface CurrencyRate {
  currency: string;
  rate: number;
}

export const KARATS = [
  { karat: "24K", purity: 99.9, name_ar: "عيار 24", name_en: "24K Gold" },
  { karat: "22K", purity: 91.67, name_ar: "عيار 22", name_en: "22K Gold" },
  { karat: "21K", purity: 87.5, name_ar: "عيار 21", name_en: "21K Gold" },
  { karat: "18K", purity: 75.0, name_ar: "عيار 18", name_en: "18K Gold" },
  { karat: "14K", purity: 58.33, name_ar: "عيار 14", name_en: "14K Gold" },
  { karat: "12K", purity: 50.0, name_ar: "عيار 12", name_en: "12K Gold" },
  { karat: "9K", purity: 37.5, name_ar: "عيار 9", name_en: "9K Gold" },
  { karat: "8K", purity: 33.33, name_ar: "عيار 8", name_en: "8K Gold" },
] as const;

export const COINS = [
  { karat: "pound", name_ar: "جنيه ذهب", name_en: "Gold Pound", weight: 8.0 },
  { karat: "half_pound", name_ar: "نصف جنيه", name_en: "Half Pound", weight: 4.0 },
  { karat: "quarter_pound", name_ar: "ربع جنيه", name_en: "Quarter Pound", weight: 2.0 },
  { karat: "ounce", name_ar: "أونصة", name_en: "Ounce", weight: 31.1035 },
] as const;

export const CURRENCIES = [
  { code: "EGP", name_ar: "جنيه مصري", name_en: "Egyptian Pound", symbol: "ج.م" },
  { code: "USD", name_ar: "دولار أمريكي", name_en: "US Dollar", symbol: "$" },
  { code: "SAR", name_ar: "ريال سعودي", name_en: "Saudi Riyal", symbol: "ر.س" },
  { code: "AED", name_ar: "درهم إماراتي", name_en: "UAE Dirham", symbol: "د.إ" },
  { code: "EUR", name_ar: "يورو", name_en: "Euro", symbol: "€" },
] as const;
