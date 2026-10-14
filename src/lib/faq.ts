import { FAQ_CATEGORIES, type FaqCategory, type FaqInput } from "@/lib/db";

export { FAQ_CATEGORIES };
export type { FaqCategory };

/**
 * FAQ management for egoldlive.com.
 *
 * Before this module the public /faq page rendered ten hardcoded strings from
 * `translations.ts` with no way to add, edit, reorder, categorise or disable an
 * entry. The copy is stored in the `faq_items` table and edited from
 * Admin -> FAQ. `DEFAULT_FAQ_SEED` below preserves the ten answers that were
 * already live, so nothing visitors could read disappears, and adds entries for
 * features that really exist on the site.
 *
 * Every answer below describes behaviour that is implemented in this repository.
 * Nothing here promises a policy or a feature that does not exist.
 */

export interface FaqCategoryMeta {
  key: FaqCategory;
  ar: string;
  en: string;
}

export interface FaqAudienceMeta {
  key: "public" | "internal";
  ar: string;
  en: string;
  descriptionAr: string;
  descriptionEn: string;
}

/** Where an entry is allowed to appear. `internal` is never rendered publicly. */
export const FAQ_AUDIENCE_META: readonly FaqAudienceMeta[] = [
  {
    key: "public",
    ar: "عام (يظهر للزوار)",
    en: "Public (visitors see it)",
    descriptionAr: "يظهر في صفحة الأسئلة الشائعة وقسم الأسئلة في الصفحة الرئيسية.",
    descriptionEn: "Shown on the public FAQ page and the homepage FAQ section.",
  },
  {
    key: "internal",
    ar: "داخلي (إدارة فقط)",
    en: "Internal (admin only)",
    descriptionAr: "محفوظ للإدارة ولا يظهر للزوار في أي مكان.",
    descriptionEn: "Stored for the team and never shown to visitors anywhere.",
  },
];

export function faqAudienceLabel(key: string, lang: "ar" | "en"): string {
  const meta = FAQ_AUDIENCE_META.find((a) => a.key === key);
  if (!meta) return lang === "ar" ? "عام" : "Public";
  return lang === "ar" ? meta.ar : meta.en;
}

export const FAQ_CATEGORY_META: readonly FaqCategoryMeta[] = [
  { key: "gold_prices", ar: "أسعار الذهب", en: "Gold prices" },
  { key: "price_updates", ar: "تحديث الأسعار", en: "Price updates" },
  { key: "charts", ar: "الرسوم البيانية", en: "Charts" },
  { key: "calculators", ar: "الحاسبات", en: "Calculators" },
  { key: "currency", ar: "العملات", en: "Currencies" },
  { key: "compare", ar: "المقارنة", en: "Compare" },
  { key: "news", ar: "الأخبار", en: "News" },
  { key: "store", ar: "المتجر", en: "Store" },
  { key: "accounts", ar: "الحسابات", en: "Accounts" },
  { key: "community", ar: "التعليقات والمجتمع", en: "Community" },
  { key: "privacy", ar: "الخصوصية", en: "Privacy" },
  { key: "contact", ar: "التواصل", en: "Contact" },
];

const CATEGORY_LABEL: Record<string, { ar: string; en: string }> = Object.fromEntries(
  FAQ_CATEGORY_META.map((c) => [c.key, { ar: c.ar, en: c.en }])
);

export function faqCategoryLabel(key: string, lang: "ar" | "en"): string {
  const label = CATEGORY_LABEL[key];
  if (label) return lang === "ar" ? label.ar : label.en;
  return lang === "ar" ? "عام" : "General";
}
const q = (
  question_ar: string,
  question_en: string,
  answer_ar: string,
  answer_en: string
): Pick<FaqInput, "question_ar" | "question_en" | "answer_ar" | "answer_en"> => ({
  question_ar,
  question_en,
  answer_ar,
  answer_en,
});

/**
 * Seed content, inserted once into an empty `faq_items` table.
 *
 * Entries 1-10 are the questions and answers the public page showed before this
 * feature existed, kept verbatim. The rest describe features that are present in
 * the codebase today.
 */
export const DEFAULT_FAQ_SEED: FaqInput[] = [
  {
    ...q(
      "ما هي العيارات المختلفة للذهب المتاحة في السوق المصري؟",
      "What are the different gold karats available in the Egyptian market?",
      "العيارات الأكثر شيوعاً في مصر هي عيار 24 (99.9% نقاء)، عيار 22 (91.67% نقاء)، عيار 21 (87.5% نقاء)، وعيار 18 (75% نقاء). عيار 21 هو الأكثر استخداماً في صناعة المجوهرات في مصر.",
      "The most common karats in Egypt are 24K (99.9% purity), 22K (91.67% purity), 21K (87.5% purity), and 18K (75% purity). 21K is the most widely used in jewelry making in Egypt."
    ),
    category: "gold_prices",
    sort_order: 0,
    is_active: 1,
  },
  {
    ...q(
      "كيف يتم تحديد سعر الذهب في مصر؟",
      "How is the gold price determined in Egypt?",
      "يتم تحديد أسعار الذهب في مصر بناءً على السعر العالمي للأونصة الذهبية، مع أخذ عوامل مثل العرض والطلب المحلي، سعر صرف الدولار الأمريكي، وظروف السوق المحلية في الاعتبار.",
      "Gold prices in Egypt are determined based on the global price per troy ounce, taking into account factors such as local supply and demand, US dollar exchange rate, and local market conditions."
    ),
    category: "gold_prices",
    sort_order: 1,
    is_active: 1,
  },
  {
    ...q(
      "ما الفرق بين سعر الشراء وسعر البيع؟",
      "What is the difference between buy and sell price?",
      "سعر الشراء هو السعر الذي تشتري به الذهب من المتجر، بينما سعر البيع هو السعر الذي يمكنك بيع الذهب به. الفرق بينهما يُعرف بـ 'السبريد' وهو هامش ربح المتجر.",
      "The buy price is the price at which you purchase gold from the store, while the sell price is the price at which you can sell gold. The difference is known as the 'spread' which is the store's profit margin."
    ),
    category: "gold_prices",
    sort_order: 2,
    is_active: 1,
  },
  {
    ...q(
      "هل الذهب استثمار جيد في مصر؟",
      "Is gold a good investment in Egypt?",
      "يعتبر الذهب تقليدياً واحداً من أكثر الاستثمارات أماناً في مصر. يُستخدم ك Hedge ضد التضخم وتقلبات العملة. ومع ذلك، يجب دائماً مراعاة الأهداف المالية الشخصية وتقسيم المحفظة الاستثمارية.",
      "Gold is traditionally considered one of the safest investments in Egypt. It is used as a hedge against inflation and currency fluctuations. However, one should always consider personal financial goals and portfolio diversification."
    ),
    category: "gold_prices",
    sort_order: 3,
    is_active: 1,
  },
  {
    ...q(
      "ما هو الجنيه الذهب المصري؟",
      "What is the Egyptian gold pound?",
      "الجنيه الذهب هو عملة ذهبية مصرية تتكون من 8 جرام من الذهب عيار 21. وهو يُعتبر من أكثر الاستثمارات الذهبية شيوعاً في مصر ويُستخدم كوسيلة للادخار والاستثمار.",
      "The gold pound is an Egyptian gold coin consisting of 8 grams of 21K gold. It is considered one of the most popular gold investments in Egypt and is used as a means of savings and investment."
    ),
    category: "gold_prices",
    sort_order: 4,
    is_active: 1,
  },
  {
    ...q(
      "كم مرة يتم تحديث الأسعار على الموقع؟",
      "How often are prices updated on the website?",
      "نقوم بتحديث الأسعار على موقعنا بشكل دوري ومنتظم طوال أيام العمل لضمان حصولكم على أدق وأحدث الأسعار المتاحة في السوق المصري والعالمي.",
      "We update prices on our website periodically and regularly during business hours to ensure you get the most accurate and up-to-date prices available in the Egyptian and global market."
    ),
    category: "price_updates",
    sort_order: 0,
    is_active: 1,
  },
  {
    ...q(
      "كيف أعرف أن السعر المعروض حديث وليس مخزّناً؟",
      "How do I know the displayed price is current and not cached?",
      "يعرض الموقع وقت آخر تحديث للأسعار أعلى الصفحة، ويوجد زر تحديث يدوي في الشريط العلوي. إذا تجاوز عمر البيانات ستين ثانية يظهر تنبيه بأن البيانات قد تكون قديمة، ويُجلب أحدث سعر تلقائياً عند التحديث.",
      "The site shows the last update time above the price list, and there is a manual refresh button in the top bar. If the data is more than sixty seconds old the site warns that it may be stale, and a fresh price is fetched automatically on refresh."
    ),
    category: "price_updates",
    sort_order: 1,
    is_active: 1,
  },
  {
    ...q(
      "ما هي خدمة تنبيهات الأسعار؟",
      "What price alert service is available?",
      "نوفر خدمة تنبيهات ذكية تتيح لك تحديد السعر المستهدف لعيار معين. بمجرد وصول السعر إلى المستوى المحدد، ستصلك تنبيهة فورية لاتخاذ القرار المناسب.",
      "We provide a smart alert service that allows you to set a target price for a specific karat. Once the price reaches the specified level, you will receive an instant alert to take the appropriate action."
    ),
    category: "price_updates",
    sort_order: 2,
    is_active: 1,
  },
  {
    ...q(
      "هل يمكنني متابعة أسعار الذهب بالعملات المختلفة؟",
      "Can I track gold prices in different currencies?",
      "نعم، يوفر موقعنا متابعة الأسعار بعدة عملات بما في ذلك الجنيه المصري، الدولار الأمريكي، الريال السعودي، الدرهم الإماراتي، واليورو. يمكنك التبديل بين العملات بسهولة.",
      "Yes, our website offers price tracking in multiple currencies including the Egyptian Pound, US Dollar, Saudi Riyal, UAE Dirham, and Euro. You can switch between currencies easily."
    ),
    category: "currency",
    sort_order: 0,
    is_active: 1,
  },
  {
    ...q(
      "كيف يتم جلب أسعار الصرف؟",
      "How are exchange rates fetched?",
      "تُجلب أسعار الصرف من مصدر خارجي عند فتح صفحة العملات، وتُخزّن مؤقتاً لمدة قصيرة حتى لا يتم إرسال طلب لكل زائر. إذا تعذر جلب المصدر يُعرض ما هو متاح terakhir مع بيان أن الخدمة غير متاحة مؤقتاً.",
      "Exchange rates are fetched from an external source when the currency page is opened and cached briefly so a request is not made for every visitor. If the source is unavailable the last known values are shown with a notice that the service is temporarily unavailable."
    ),
    category: "currency",
    sort_order: 1,
    is_active: 1,
  },
  {
    ...q(
      "كيف أستخدم الرسوم البيانية؟",
      "How do I use the price charts?",
      "صفحة الرسوم البيانية تعرض تطور سعر الشراء والبيع لكل عيار على فترات زمنية مختلفة. اختر العيار والفترة من القائمة، ويمكنك تصدير البيانات معروضة على الشاشة.",
      "The charts page shows how the buy and sell price of each karat moved over time. Choose the karat and the period from the controls, and you can export the data currently on screen."
    ),
    category: "charts",
    sort_order: 0,
    is_active: 1,
  },
  {
    ...q(
      "هل بيانات الرسوم البيانية تُحفظ لفترة طويلة؟",
      "Is the chart data kept indefinitely?",
      "نعم، يحتفظ الموقع بسجل للأسعار السابقة في قاعدة البيانات ويستخدمه في الرسوم البيانية وسجل الأسعار. السجل ينمو مع الوقت، وقد تبدأ بعض الفترات دون بيانات إذا لم يكن هناك تاريخ مسجل لها.",
      "Yes, the site keeps a history of previous prices in the database and uses it for the charts and the price history page. The history grows over time, and a period may start with no data if nothing was recorded for it."
    ),
    category: "charts",
    sort_order: 1,
    is_active: 1,
  },
  {
    ...q(
      "ما هي الحاسبات المتاحة في الموقع؟",
      "Which calculators are available on the site?",
      "يوجد في صفحة الحاسبات: حاسبة الذهب، حاسبة تحويل الأوزان، حاسبة الاستثمار، حاسبة التصنيع، وحاسبة الذهب المستخدم. يمكن لمدير الموقع تفعيل أو تعطيل أي حاسبة منها، وتعطيلها يخفيها من القائمة.",
      "The calculators page includes the gold calculator, the weight converter, the investment calculator, the manufacturing calculator, and the used-gold calculator. The site owner can enable or disable each one, and a disabled calculator is hidden from the list."
    ),
    category: "calculators",
    sort_order: 0,
    is_active: 1,
  },
  {
    ...q(
      "كيف أحسب وزن الذهب بالجرام؟",
      "How do I calculate gold weight in grams?",
      "يمكنك استخدام حاسبة الذهب على موقعنا لإدخال الوزن بالجرام أو الأونصة أو الكيلوجرام. كما يمكنك تحويل بين الوحدات المختلفة بسهولة. الجرام الواحد يساوي 31.1035 جراماً.",
      "You can use the gold calculator on our website to enter weight in grams, ounces, or kilograms. You can also convert between different units easily. One troy ounce equals 31.1035 grams."
    ),
    category: "calculators",
    sort_order: 1,
    is_active: 1,
  },
  {
    ...q(
      "هل النتائج تقديرية أم نهائية؟",
      "Are the results estimates or final?",
      "كل النتائج تقديرية وتعتمد على السعر المعروض في الموقع في لحظة الحساب. الأسعار في السوق تتغير باستمرار، لذا يجب مراجعة السعر لدى الصائغ أو التاجر قبل أي قرار.",
      "All results are estimates and use the price shown on the site at the moment of the calculation. Market prices change constantly, so check the price with a goldsmith or dealer before making any decision."
    ),
    category: "calculators",
    sort_order: 2,
    is_active: 1,
  },
  {
    ...q(
      "ما الذي تقارنه صفحة المقارنة؟",
      "What does the compare page show?",
      "تعرض صفحة المقارنة أسعار الذهب جنباً إلى جنب مع الفروق السعرية بينها، لمساعدتك على معرفة تحركات كل عيار خلال نفس الفترة.",
      "The compare page shows gold prices side by side with the price differences between them, so you can see how each karat moved over the same period."
    ),
    category: "compare",
    sort_order: 0,
    is_active: 1,
  },
  {
    ...q(
      "ما هي الأخبار المنشورة في الموقع؟",
      "What news is published on the site?",
      "صفحة الأخبار تعرض مقالات عن سوق الذهب، ويقوم فريق الموقع بنشر المقالات. يمكنك تصفح الأخبار من صفحة الأخبار أو من رابط الأخبار في القائمة.",
      "The news page lists articles about the gold market, published by the site team. You can browse them from the news page or from the news link in the menu."
    ),
    category: "news",
    sort_order: 0,
    is_active: 1,
  },
  {
    ...q(
      "هل المتجر يعرض أسعاراً نهائية؟",
      "Does the store show final prices?",
      "يعرض المتجر المنتجات مع سعر الذهب المستخدم في حساب سعر المنتج، مع إمكانية إضافة نسبة على سعر الذهب أو مبلغ ثابت. السعر المعروض تقديري ويتغير بتغير سعر الذهب当日.",
      "The store lists products with the gold karat used to calculate the product price, and can add a percentage on the gold price or a fixed amount. The displayed price is an estimate and changes with the daily gold price."
    ),
    category: "store",
    sort_order: 0,
    is_active: 1,
  },
  {
    ...q(
      "هل أحتاج حساباً لتصفح الموقع؟",
      "Do I need an account to browse the site?",
      "لا، يمكن لأي زائر تصفح الأسعار والرسوم البيانية والحاسبات والعملات والمقارنة والأخبار والمتجر والأسئلة الشائعة دون إنشاء حساب.",
      "No. Anyone can browse prices, charts, calculators, currencies, compare, news, the store and the FAQ without creating an account."
    ),
    category: "accounts",
    sort_order: 0,
    is_active: 1,
  },
  {
    ...q(
      "من يدير لوحة التحكم؟",
      "Who manages the control panel?",
      "لوحة التحكم يحميها حسابان فقط: حساب المالك (owner) وحساب مدير (admin). المالك وحده ينشئ أو يعدّل حساب المدير ويوافق على تغييرات كلمات المرور. المدير لا يستطيع الوصول لإعدادات الأمان أو لإدارة الحسابات.",
      "The control panel is protected by exactly two accounts: the owner (owner) and a manager (admin). Only the owner can create or change the manager account and approve password changes. The manager cannot reach security settings or manage accounts."
    ),
    category: "accounts",
    sort_order: 1,
    is_active: 1,
    audience: "internal",
  },
  {
    ...q(
      "كيف أغيّر كلمة المرور؟",
      "How do I change a password?",
      "لا يتم تغيير كلمة المرور مباشرة. يُرسل طلب بكلمة مرور جديدة، ثم يوافق عليه المالك من صفحة طلبات كلمات المرور قبل أن تسري كلمة المرور الجديدة. جميع الجلسات القائمة للذلك الحساب تُنهى عند التغيير.",
      "A password is never changed directly. A request with the new password is submitted, then the owner approves it from the password requests page before the new password takes effect. All existing sessions for that account are ended on the change."
    ),
    category: "accounts",
    sort_order: 2,
    is_active: 1,
    audience: "internal",
  },
  {
    ...q(
      "ما هي صفحة المجتمع؟",
      "What is the community page?",
      "صفحة المجتمع مكان يشارك فيه الزوار خبراتهم وأسئلتهم حول الذهب. كل مشاركة تمر على مراجعة من المالك قبل النشر، ويمكن لأي زائر الإبلاغ عن مشاركة غير مناسبة.",
      "The community page is where visitors share their experience and questions about gold. Every post is reviewed by the owner before it is published, and any visitor can report an inappropriate post."
    ),
    category: "community",
    sort_order: 0,
    is_active: 1,
  },
  {
    ...q(
      "هل يمكنني إرسال اقتراح أو اقتراح improvement؟",
      "Can I send a suggestion or report a problem?",
      "نعم، صفحة الاقتراحات تستقبل ملاحظاتك واقتراحاتك. تصل كل رسالة إلى المالك للمراجعة، ويمكنه الرد عليها من لوحة التحكم.",
      "Yes, the suggestions page accepts your feedback and ideas. Every message reaches the owner for review and can be answered from the control panel."
    ),
    category: "community",
    sort_order: 1,
    is_active: 1,
  },
  {
    ...q(
      "ما البيانات التي يجمعها الموقع؟",
      "What data does the site collect?",
      "يجمع الموقع إحصائيات استخدام مجهولة الهوية مثل الصفحات التي تمت زيارتها والجهاز ونوع المتصفح ومصدر الزيارة، بدون تسجيل اسم أو بريد أو أي بيانات تعريف شخصية. التفاصيل الكاملة موضحة في سياسة الخصوصية.",
      "The site collects anonymous usage statistics such as the pages visited, device, browser type and traffic source, without recording a name, an email address or any identifying data. The full details are in the privacy policy."
    ),
    category: "privacy",
    sort_order: 0,
    is_active: 1,
  },
  {
    ...q(
      "هل تظهر إعلانات على الموقع؟",
      "Does the site show ads?",
      "نعم، يعرض الموقع إعلانات ممولة من Google AdSense. وقد تستخدم هذه الإعلانات ملفات ارتباط لقياس الأداء والإعلانات، ويمكنك التحكم في ضبطها من إعدادات المتصفح. تفاصيل ملفات الارتباط موضحة في سياسة الخصوصية.",
      "Yes, the site shows ads funded by Google AdSense. These ads may use cookies to measure performance and advertising, and you can control them from your browser settings. The cookie details are set out in the privacy policy."
    ),
    category: "privacy",
    sort_order: 1,
    is_active: 1,
  },
  {
    ...q(
      "كيف أتواصل مع الموقع؟",
      "How do I contact the site?",
      "صفحة تواصل معنا تحتوي على نموذج مراسلة مباشر، إضافة إلى بريد التواصل وحساب إنستجرام. تصل الرسالة مباشرة إلى إدارة الموقع.",
      "The contact page contains a direct message form and the contact email address and Instagram handle. Messages go straight to the site administration."
    ),
    category: "contact",
    sort_order: 0,
    is_active: 1,
  },
];

export default DEFAULT_FAQ_SEED;
