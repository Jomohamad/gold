import { getDb } from "./db";

/**
 * One content-management model for every static website page.
 *
 * Storage reuses the existing bilingual `sections` table instead of adding a
 * new table: each editable field becomes one row whose key is
 * `page-<slug>-<fieldId>`, with `title_ar` / `title_en` holding the text.
 * That keeps the schema unchanged (so nothing has to be migrated on existing
 * Vercel/Turso data) and keeps `ensureSections()`' "seed only when empty"
 * behaviour intact, because page rows are never empty-keyed home sections.
 *
 * The same registry backs:
 *   - the public pages, via `GET /api/page-content/<slug>`
 *   - the editor, via `GET|PUT /api/admin/page-content/<slug>`
 */
export interface PageField {
  /** Stable identifier; part of the storage key. Never reuse a value. */
  id: string;
  /** Grouping used by the editor only. */
  group: string;
  label: { ar: string; en: string };
  /** Shipped default, used until an admin overrides it. */
  ar: string;
  en: string;
  multiline?: boolean;
}

export interface ContentPageDef {
  slug: string;
  href: string;
  labelKey: string;
  fields: PageField[];
}

export const PAGE_KEY_PREFIX = "page-";

export function isPageContentKey(key: string): boolean {
  return key.startsWith(PAGE_KEY_PREFIX);
}

function fieldKey(slug: string, id: string): string {
  return `${PAGE_KEY_PREFIX}${slug}-${id}`;
}

/* ------------------------------------------------------------------ *
 * About
 * ------------------------------------------------------------------ */

const about: ContentPageDef = {
  slug: "about",
  href: "/about",
  labelKey: "nav.about",
  fields: [
    { id: "badge", group: "hero", label: { ar: "الشارة العلوية", en: "Badge" }, ar: "من نحن", en: "About Us" },
    {
      id: "title",
      group: "hero",
      label: { ar: "العنوان", en: "Title" },
      ar: "منصة ذهب",
      en: "Dhahab Platform",
    },
    {
      id: "description",
      group: "hero",
      label: { ar: "الوصف", en: "Description" },
      multiline: true,
      ar: "منصة ذهب موقع لتابع أسعار الذهب في مصر. تُجلب الأسعار من مزوّد بيانات عام وتُسجَّل في الموقع، ونعرضها مع أدوات حساب ومقارنات مبنية على سجل فعلي. موقع تعريفي مستقل، وغير تابع لأي جهة رسمية.",
      en: "Dhahab is an independent informational website for following gold prices in Egypt. Prices are fetched from a public data provider and recorded on this site, then shown alongside calculators and comparisons built from that recorded history. This is an independent project and is not affiliated with, endorsed by, or an official source of any exchange or authority.",
    },
    ...[1, 2, 3, 4, 5, 6].flatMap((n) => {
      const titles: Record<number, [string, string]> = {
        1: ["أسعار لحظية", "Live Prices"],
        2: ["مصادر معلنة", "Transparent Sources"],
        3: ["سجل تاريخي", "Price History"],
        4: ["أدوات حساب", "Calculators"],
        5: ["حاسبة الذهب", "Gold Calculator"],
        6: ["دعم متعدد العملات", "Multi-Currency Support"],
      };
      const descs: Record<number, [string, string]> = {
        1: [
          "أسعار الذهب تُحدَّث تلقائيًا من مصدر بيانات خارجي وتُحفظ في سجل الموقع",
          "Gold prices are refreshed automatically from an external data source and recorded in this site's history",
        ],
        2: [
          "الأسعار تُجلب من مزوّد بيانات عام عبر وسيط في الموقع، ونوثّق المصدر في صفحة الشفافية",
          "Prices come from a public data provider through this site's own server. We are not an official exchange and are not affiliated with one",
        ],
        3: [
          "نحفظ سجل الأسعار الفعلي الذي سُجّل على الموقع فقط دون إنشاء أي بيانات تقديرية",
          "We keep the real price history recorded on this site. We do not generate estimates or filler data",
        ],
        4: [
          "حاسبات للذهب بالجنيه وبالدولار وبعملات أخرى، مع مقارنات مبنية على سجل فعلي",
          "Calculators for gold in EGP and other currencies, with comparisons built on recorded data",
        ],
        5: ["احسب قيمة ذهبك بسهولة بجميع العيارات والعملات", "Calculate your gold value easily in all karats and currencies"],
        6: [
          "أسعار صرف تُجلب من مزوّد بيانات عام وتُحدَّث على الخادم",
          "Exchange rates come from a public data provider and are refreshed on the server",
        ],
      };
      return [
        {
          id: `feature${n}Title`,
          group: `feature${n}`,
          label: { ar: `ميزة ${n} - العنوان`, en: `Feature ${n} title` },
          ar: titles[n][0],
          en: titles[n][1],
        },
        {
          id: `feature${n}Desc`,
          group: `feature${n}`,
          label: { ar: `ميزة ${n} - الوصف`, en: `Feature ${n} description` },
          multiline: true,
          ar: descs[n][0],
          en: descs[n][1],
        },
      ] satisfies PageField[];
    }),
    {
      id: "visionTitle",
      group: "vision",
      label: { ar: "الرؤية - العنوان", en: "Vision title" },
      ar: "هدفنا",
      en: "What We Aim For",
    },
    {
      id: "visionDesc",
      group: "vision",
      label: { ar: "الرؤية - الوصف", en: "Vision description" },
      multiline: true,
      ar: "تقديم أرقام واضحة عن سعر الذهب اعتمادًا على مصادر معلنة وسجل فعلي قابل للتحقق، مع إبقاء كل ما نعرضه على الموقع متسقًا مع قاعدة بياناته.",
      en: "To publish clear, verifiable figures about the price of gold, based on disclosed sources and real recorded data, keeping everything on this site consistent with its own database.",
    },
  ] satisfies PageField[],
};

/* ------------------------------------------------------------------ *
 * Privacy
 * ------------------------------------------------------------------ */

const privacy: ContentPageDef = {
  slug: "privacy",
  href: "/privacy",
  labelKey: "nav.privacy",
  fields: [
    { id: "badge", group: "hero", label: { ar: "الشارة العلوية", en: "Badge" }, ar: "سياسة الخصوصية", en: "Privacy Policy" },
    { id: "title", group: "hero", label: { ar: "العنوان", en: "Title" }, ar: "سياسة الخصوصية", en: "Privacy Policy" },
    {
      id: "lastUpdated",
      group: "hero",
      label: { ar: "آخر تحديث", en: "Last updated" },
      ar: "آخر تحديث: يوليو 2026",
      en: "Last updated: July 2026",
    },
    ...policySections("privacy", [
      ["المعلومات التي نجمعها", "Information We Collect", "نجمع الاسم والرسالة التي تكتبها في نموذج \"اتصل بنا\". كما نجمع معلومات غير شخصية تلقائياً مثل نوع المتصفح ونظام التشغيل وعنوان IP لتحسين تجربتك.", "We collect the name and message you submit through our contact form. We also automatically collect non-personal information such as browser type, operating system, and IP address to improve your experience."],
      ["كيف نستخدم معلوماتك", "How We Use Your Information", "نستخدم معلوماتك للتواصل معك والرد على استفساراتك، وتحسين محتوى الموقع وتجربة المستخدم، وإرسال تحديثات وتنبيهات الأسعار إذا طلبتها، وتحليل استخدام الموقع لتطوير خدماتنا.", "We use your information to communicate with you and respond to your inquiries, improve website content and user experience, send updates and price alerts if requested, and analyze website usage to develop our services."],
      ["ملفات تعريف الارتباط والتتبع", "Cookies and Tracking", "نستخدم ملفات تعريف الارتباط لتحسين تجربتك على الموقع. هذه الملفات تساعدنا في تذكر تفضيلاتك وتحليل حركة المرور على الموقع. يمكنك التحكم في إعدادات ملفات تعريف الارتباط من متصفحك.", "We use cookies to improve your experience on the website. These files help us remember your preferences and analyze website traffic. You can control cookie settings from your browser."],
      ["الإعلانات و Google AdSense", "Advertising and Google AdSense", "يعرض هذا الموقع إعلانات عبر شبكة Google AdSense. وقد تستخدم Google وأقراصها ملفات تعريف ارتباط (Cookies) لعرض إعلانات بناءً على زياراتك السابقة لموقعنا أو لمواقع أخرى. يمكنك إلغاء الاشتراك في الإعلانات المخصصة من إعدادات إعلانات Google، أو تعطيل ملفات AdSense عبر إعدادات ملفات تعريف الارتباط في متصفحك.", "This site displays advertisements through the Google AdSense network. Google and its partners may use cookies to serve ads based on your prior visits to this or other websites. You can opt out of personalized advertising via Google Ads Settings, or disable AdSense cookies through your browser's cookie settings."],
      ["أمان البيانات", "Data Security", "نتخذ تدابير أمنية مناسبة لحماية معلوماتك الشخصية من الوصول غير المصرح به أو الاستخدام أو التغيير أو الإتلاف. ومع ذلك، لا يوجد طريقة نقل عبر الإنترنت آمنة بالكامل.", "We take appropriate security measures to protect your personal information from unauthorized access, use, alteration, or destruction. However, no method of transmission over the Internet is 100% secure."],
      ["خدمات الأطراف الثالثة", "Third-Party Services", "نستخدم خدمات أطراف ثالثة لعرض الإعلانات وتحسين الموقع، منها Google AdSense وCloudflare. هذه الخدمات لها سياسات خصوصية خاصة بها ولا نتحمل مسؤولية ممارساتها.", "We use third-party services to serve advertising and improve the site, including Google AdSense and Cloudflare. These services have their own privacy policies, and we are not responsible for their practices."],
      ["حقوقك", "Your Rights", "لك الحق في الوصول إلى معلوماتك الشخصية وتعديلها أو حذفها. كما يمكنك إلغاء الاشتراك في استلام الاتصالات التسويقية في أي وقت. للتواصل بخصوص حقوقك، يرجى استخدام بيانات الاتصال المتوفرة.", "You have the right to access, modify, or delete your personal information. You can also opt out of receiving marketing communications at any time. To contact us regarding your rights, please use the available contact information."],
      ["التغييرات على هذه السياسة", "Changes to This Policy", "نحتفظ بحق تعديل سياسة الخصوصية هذه في أي وقت. سيتم نشر أي تغييرات على هذه الصفحة. ننصح بمراجعة هذه السياسة بشكل دوري للبقاء على اطلاع.", "We reserve the right to modify this privacy policy at any time. Any changes will be posted on this page. We recommend reviewing this policy periodically to stay informed."],
    ]),
  ],
};

/* ------------------------------------------------------------------ *
 * Terms
 * ------------------------------------------------------------------ */

const terms: ContentPageDef = {
  slug: "terms",
  href: "/terms",
  labelKey: "nav.terms",
  fields: [
    { id: "badge", group: "hero", label: { ar: "الشارة العلوية", en: "Badge" }, ar: "الشروط والأحكام", en: "Terms & Conditions" },
    { id: "title", group: "hero", label: { ar: "العنوان", en: "Title" }, ar: "الشروط والأحكام", en: "Terms & Conditions" },
    {
      id: "lastUpdated",
      group: "hero",
      label: { ar: "آخر تحديث", en: "Last updated" },
      ar: "آخر تحديث: يوليو 2026",
      en: "Last updated: July 2026",
    },
    ...policySections("terms", [
      ["قبول الشروط", "Acceptance of Terms", "باستخدامك لموقع ذهب، فإنك توافق على هذه الشروط والأحكام. إذا كنت لا توافق على أي من هذه الشروط، يرجى عدم استخدام الموقع.", "By using the Dhahab website, you agree to these terms and conditions. If you do not agree to any of these terms, please do not use the website."],
      ["وصف الخدمة", "Service Description", "يوفر موقع ذهب معلومات عن أسعار الذهب في مصر بشكل لحظي وتحليلات وبيانات إحصائية. هذه المعلومات تُقدم لأغراض إعلامية فقط ولا تُعتبر نصيحة مالية أو استثمارية.", "The Dhahab website provides information about gold prices in Egypt in real-time, along with analytics and statistical data. This information is provided for informational purposes only and does not constitute financial or investment advice."],
      ["دقة المعلومات", "Accuracy of Information", "نبذل قصارى جهدنا لضمان دقة المعلومات المقدمة على الموقع، إلا أنه لا ضمان لدقة أو اكتمال هذه المعلومات. الأسعار المعروضة تقريبية وقد تختلف عن الأسعار الفعلية في السوق.", "We make every effort to ensure the accuracy of the information provided on the website, but there is no guarantee of the accuracy or completeness of this information. Prices shown are approximate and may differ from actual market prices."],
      ["مسؤوليات المستخدم", "User Responsibilities", "يتحمل المستخدم المسؤولية الكاملة عن استخدام الموقع والمعلومات المقدمة فيه. يجب على المستخدم التحقق من الأسعار والمعلومات من مصادر موثوقة قبل اتخاذ أي قرارات مالية.", "The user is fully responsible for using the website and the information provided therein. Users should verify prices and information from reliable sources before making any financial decisions."],
      ["الملكية الفكرية", "Intellectual Property", "جميع المحتويات الموجودة على الموقع، بما في ذلك النصوص والصور والشعارات والبرامج، هي ملك لمنصة ذهب ومحمية بقوانين حقوق الملكية الفكرية. يُمنع أي نسخ أو إعادة إنتاج دون إذن مسبق.", "All content on the website, including text, images, logos, and software, is owned by Dhahab platform and protected by intellectual property laws. Any copying or reproduction without prior permission is prohibited."],
      ["تحديد المسؤولية", "Limitation of Liability", "لا تتحمل منصة ذهب أي مسؤولية عن أي أضرار مباشرة أو غير مباشرة قد تنشأ عن استخدام الموقع أو الاعتماد على المعلومات المقدمة فيه.", "Dhahab platform assumes no liability for any direct or indirect damages that may arise from using the website or relying on the information provided therein."],
      ["روابط الأطراف الثالثة", "Third-Party Links", "قد يحتوي الموقع على روابط لمواقع أطراف ثالثة. نحن لسنا مسؤولين عن محتوى أو سياسات خصوصية هذه المواقع.", "The website may contain links to third-party websites. We are not responsible for the content or privacy policies of these websites."],
      ["التعديلات", "Modifications", "نحتفظ بحق تعديل هذه الشروط والأحكام في أي وقت دون إشعار مسبق. يُنصح بمراجعة هذه الصفحة بشكل دوري.", "We reserve the right to modify these terms and conditions at any time without prior notice. It is recommended to review this page periodically."],
      ["القانون الحاكم", "Governing Law", "تخضع هذه الشروط والأحكام لقوانين جمهورية مصر العربية. أي نزاعات تنشأ عن استخدام الموقع تخضع لاختصاص المحاكم المصرية.", "These terms and conditions are governed by the laws of the Arab Republic of Egypt. Any disputes arising from the use of the website are subject to the jurisdiction of Egyptian courts."],
      ["التواصل", "Contact", "لأي استفسارات حول هذه الشروط والأحكام، يرجى التواصل معنا عبر صفحة 'تواصل معنا' أو عبر البريد الإلكتروني eegoldlive@gmail.com.", "For any inquiries about these terms and conditions, please contact us through the 'Contact Us' page or via email at eegoldlive@gmail.com."],
    ]),
  ],
};

/** Turns [titleAr, titleEn, bodyAr, bodyEn] tuples into paired fields. */
function policySections(_page: string, rows: [string, string, string, string][]): PageField[] {
  return rows.flatMap(([titleAr, titleEn, bodyAr, bodyEn], index) => {
    const n = index + 1;
    return [
      {
        id: `s${n}Title`,
        group: `s${n}`,
        label: { ar: `القسم ${n} - العنوان`, en: `Section ${n} title` },
        ar: titleAr,
        en: titleEn,
      },
      {
        id: `s${n}Body`,
        group: `s${n}`,
        label: { ar: `القسم ${n} - النص`, en: `Section ${n} body` },
        multiline: true,
        ar: bodyAr,
        en: bodyEn,
      },
    ];
  });
}

/* ------------------------------------------------------------------ *
 * Contact
 * ------------------------------------------------------------------ */

const contact: ContentPageDef = {
  slug: "contact",
  href: "/contact",
  labelKey: "nav.contact",
  fields: [
    { id: "heroTitle", group: "hero", label: { ar: "العنوان", en: "Hero title" }, ar: "نحن هنا", en: "We are here" },
    { id: "heroHighlight", group: "hero", label: { ar: "الجزء المميز", en: "Hero highlight" }, ar: "لمساعدتك", en: "to help you" },
    {
      id: "heroSubtitle",
      group: "hero",
      label: { ar: "العنوان الفرعي", en: "Hero subtitle" },
      ar: "لا تتردد في التواصل معنا لأي استفسار أو ملاحظة",
      en: "Feel free to contact us for any inquiry or feedback",
    },
    { id: "instagramHandle", group: "instagram", label: { ar: "حساب انستجرام", en: "Instagram handle" }, ar: "im_notxyter", en: "im_notxyter" },
    {
      id: "instagramUrl",
      group: "instagram",
      label: { ar: "رابط انستجرام", en: "Instagram URL" },
      multiline: true,
      ar: "https://www.instagram.com/im_notxyter?igsh=azJmZXN0cnZ1YWdz",
      en: "https://www.instagram.com/im_notxyter?igsh=azJmZXN0cnZ1YWdz",
    },
    { id: "instagramDesc", group: "instagram", label: { ar: "وصف انستجرام", en: "Instagram description" }, ar: "تابعنا على انستجرام", en: "Follow us on Instagram" },
    { id: "email", group: "email", label: { ar: "البريد الإلكتروني", en: "Email address" }, multiline: true, ar: "eegoldlive@gmail.com", en: "eegoldlive@gmail.com" },
    { id: "emailDesc", group: "email", label: { ar: "وصف البريد", en: "Email description" }, ar: "راسلنا في أي وقت", en: "Email us anytime" },
    { id: "addressValue", group: "address", label: { ar: "المدينة", en: "City" }, ar: "كفر الشيخ، مصر", en: "Kafr El Sheikh, Egypt" },
    { id: "addressStreet", group: "address", label: { ar: "الشارع", en: "Street" }, ar: "الحمرا", en: "Al Hamraa" },
    { id: "hoursValue", group: "hours", label: { ar: "ساعات العمل", en: "Working hours" }, ar: "9:00 ص - 9:00 م", en: "9:00 AM - 9:00 PM" },
    { id: "hoursDesc", group: "hours", label: { ar: "وصف ساعات العمل", en: "Working hours note" }, ar: "سبعاً أيام في الأسبوع", en: "Seven days a week" },
    { id: "formTitle", group: "form", label: { ar: "عنوان النموذج", en: "Form heading" }, ar: "أرسل لنا رسالة", en: "Send us a message" },
    { id: "name", group: "form", label: { ar: "حقل الاسم", en: "Name field" }, ar: "الاسم", en: "Name" },
    { id: "namePlaceholder", group: "form", label: { ar: "نصيحة الاسم", en: "Name placeholder" }, ar: "اسمك الكامل", en: "Your full name" },
    { id: "subject", group: "form", label: { ar: "حقل الموضوع", en: "Subject field" }, ar: "الموضوع", en: "Subject" },
    { id: "subjectPlaceholder", group: "form", label: { ar: "نصيحة الموضوع", en: "Subject placeholder" }, ar: "موضوع الرسالة", en: "Message subject" },
    { id: "message", group: "form", label: { ar: "حقل الرسالة", en: "Message field" }, ar: "الرسالة", en: "Message" },
    { id: "messagePlaceholder", group: "form", label: { ar: "نصيحة الرسالة", en: "Message placeholder" }, ar: "اكتب رسالتك هنا...", en: "Write your message here..." },
    { id: "submit", group: "form", label: { ar: "زر الإرسال", en: "Submit button" }, ar: "إرسال الرسالة", en: "Send Message" },
    {
      id: "successTitle",
      group: "success",
      label: { ar: "رسالة النجاح - العنوان", en: "Success title" },
      ar: "تم استلام رسالتك",
      en: "Your message has been received",
    },
    {
      id: "successDesc",
      group: "success",
      label: { ar: "رسالة النجاح - الوصف", en: "Success description" },
      multiline: true,
      ar: "شكراً لك. وصلتك رسالتك إلى فريق الموقع وستُراجَع، ويمكنك أيضاً مراسلتنا مباشرة على بريد التواصل المذكور أعلاه.",
      en: "Thank you. Your message reached the site team and will be reviewed. You can also email us directly at the contact address above.",
    },
  ],
};

/* ------------------------------------------------------------------ *
 * Registry + access
 * ------------------------------------------------------------------ */

export const CONTENT_PAGES: ContentPageDef[] = [about, privacy, terms, contact];

export const ABOUT_PAGE = about;
export const PRIVACY_PAGE = privacy;
export const TERMS_PAGE = terms;
export const CONTACT_PAGE = contact;

export function getContentPage(slug: string): ContentPageDef | undefined {
  return CONTENT_PAGES.find((p) => p.slug === slug);
}

export interface ResolvedField extends PageField {
  /** True when an admin has overridden the shipped default. */
  edited: boolean;
}

/**
 * Merges stored rows over the shipped defaults. A missing row is not an error:
 * it simply means the default text is still in use, so a page keeps working
 * before anything has been saved.
 */
export async function resolvePageContent(slug: string): Promise<ResolvedField[] | null> {
  const page = getContentPage(slug);
  if (!page) return null;

  const db = getDb();
  const result = await db.execute(
    `SELECT key, title_ar, title_en FROM sections WHERE key LIKE ?`,
    [`${PAGE_KEY_PREFIX}${slug}-%`]
  );

  const stored = new Map<string, { ar: string; en: string }>();
  for (const row of result.rows) {
    stored.set(row.key as string, {
      ar: (row.title_ar as string) ?? "",
      en: (row.title_en as string) ?? "",
    });
  }

  return page.fields.map((field) => {
    const saved = stored.get(fieldKey(slug, field.id));
    return {
      ...field,
      ar: saved?.ar || field.ar,
      en: saved?.en || field.en,
      edited: Boolean(saved && (saved.ar || saved.en)),
    };
  });
}

/** Convenience lookup for renderers: `get("s1Body", lang)`. */
export function fieldMap(fields: ResolvedField[]): Record<string, { ar: string; en: string }> {
  return Object.fromEntries(fields.map((f) => [f.id, { ar: f.ar, en: f.en }]));
}

/**
 * Server-side read for the public page components.
 *
 * Returns `null` when the database is unavailable so the caller can still render
 * the page from the shipped defaults instead of failing the request.
 */
export async function resolvePageContentForPage(
  page: ContentPageDef
): Promise<{ id: string; ar: string; en: string }[] | null> {
  try {
    const { ensureInitialized } = await import("./db");
    await ensureInitialized();
    const fields = await resolvePageContent(page.slug);
    if (!fields) return null;
    return fields.map((f) => ({ id: f.id, ar: f.ar, en: f.en }));
  } catch (error) {
    console.error(`page content read failed for ${page.slug}:`, error);
    return null;
  }
}

/**
 * Persists every field for one page. Only rows belonging to this page are
 * touched, so editing About can never alter Privacy/Terms/Contact, and the
 * homepage `home-*` sections are untouched.
 */
export async function savePageContent(
  slug: string,
  values: Record<string, { ar?: string | null; en?: string | null }>
): Promise<void> {
  const page = getContentPage(slug);
  if (!page) throw new Error("unknown page");

  const db = getDb();
  const statements = page.fields.flatMap((field, index) => {
    const incoming = values[field.id];
    if (!incoming) return [];
    const ar = typeof incoming.ar === "string" ? incoming.ar : field.ar;
    const en = typeof incoming.en === "string" ? incoming.en : field.en;
    return [
      {
        sql: `INSERT INTO sections (key, title_ar, title_en, content_ar, content_en, sort_order, is_active)
              VALUES (?, ?, ?, '', '', ?, 1)
              ON CONFLICT(key) DO UPDATE SET
                title_ar = excluded.title_ar,
                title_en = excluded.title_en,
                sort_order = excluded.sort_order,
                is_active = 1,
                updated_at = datetime('now')`,
        args: [fieldKey(slug, field.id), ar, en, index],
      },
    ];
  });

  if (statements.length > 0) await db.batch(statements, "write");
}
