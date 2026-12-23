/** One dashboard per team. The server already limits the figures to the caller's roles; this file only decides what is shown first. */
import type { AttentionKind } from "./dashboard-state";
export type Tone = "navy" | "honey" | "mint" | "danger";
export type Tile = { key: string; label: string; href: string; note: string; tone: Tone };
export type View = {
  code: string; tab: string; title: string; desc: string; tiles: Tile[];
  queue: AttentionKind[]; actions: [href: string, label: string][]; orders?: boolean; org?: boolean; sepidar?: boolean;
};
const t = (key: string, label: string, href: string, note: string, tone: Tone = "navy"): Tile => ({ key, label, href, note, tone });

export const VIEWS: View[] = [
  { code: "management", tab: "مدیریت", title: "پیشخوان مدیریت", desc: "نمای کل کسب‌وکار؛ میز هر تیم را از بالای منو ببینید.",
    tiles: [
      t("orders_today", "سفارش شخصی امروز", "/admin/orders", "ثبت‌شده در امروز، بدون لغوشده‌ها"),
      t("org_orders_new", "سفارش سازمانی تازه", "/admin/org-orders", "منتظر تأیید شما", "honey"),
      t("shops_new", "درخواست غرفه", "/admin/shops", "فروشگاه تازه، منتظر تأیید", "honey"),
      t("seller_products_new", "کالای تازهٔ فروشگاه‌ها", "/admin/seller-products", "منتظر بررسی", "honey"),
      t("personal_today", "استعلام شخصی امروز", "/admin/inquiries", "در روزِ منطقهٔ زمانی انتخاب‌شده"),
      t("org_waiting", "درخواست سازمانی منتظر بررسی", "/admin/cases", "ارسال‌شده یا در حال بررسی"),
      t("publish_ready", "کالای آمادهٔ انتشار", "/admin/catalog-review", "کامل است و فقط تأیید می‌خواهد", "mint"),
      t("tickets_waiting", "تیکت منتظر پاسخ", "/admin/support", "تیکت‌های باز مشتریان", "honey"),
      t("settlements_pending", "تسویهٔ منتظر پرداخت", "/admin/settlements", "صورت‌تسویهٔ تأمین‌کنندگان", "mint"),
      t("refunds_pending", "بازپرداخت منتظر مالی", "/admin/refunds", "سفارش‌های لغوشدهٔ پرداخت‌شده", "danger"),
      t("ship_unassigned", "سفارش بدون تأمین‌کننده", "/admin/logistics", "هنوز به کسی سپرده نشده", "danger"),
    ],
    queue: ["org_order", "shop", "seller_product", "customer_request", "bulk_order", "ticket", "refund", "withdrawal", "settlement", "shipment", "publish", "supplier", "catalog_image", "exception"],
    actions: [["/admin/users", "کاربران و نقش‌ها"], ["/admin/org-pricing", "قیمت پلکانی"], ["/admin/reports", "گزارش‌ها"], ["/admin/catalog/new", "کالای جدید"]],
    orders: true, org: true, sepidar: true },
  { code: "finance", tab: "مدیر مالی", title: "پیشخوان مدیر مالی", desc: "پولی که باید پرداخت یا ثبت شود.",
    tiles: [
      t("settlements_pending", "تسویهٔ تأمین‌کنندگان", "/admin/settlements", "منتظر ثبت پرداخت", "honey"),
      t("refunds_pending", "بازپرداخت به مشتری", "/admin/refunds", "سفارش‌های لغوشدهٔ پرداخت‌شده", "danger"),
      t("withdrawals_pending", "برداشت از کیف پول", "/admin/refunds", "درخواست واریز مشتری", "danger"),
      t("payouts_pending", "پورسانت همکاران فروش", "/admin/affiliates", "منتظر واریز", "honey"),
      t("moadian_open", "صورتحساب مودیان باز", "/admin/moadian", "ساخته‌شده و ارسال‌نشده، یا ردشده"),
      t("orders_today", "سفارش امروز", "/admin/orders", "بدون لغوشده‌ها", "mint"),
    ],
    queue: ["refund", "withdrawal", "settlement"],
    actions: [["/admin/settlements", "تسویه‌ها"], ["/admin/refunds", "بازپرداخت‌ها"], ["/admin/reports", "گزارش‌ها"]], orders: true, sepidar: true },
  { code: "accountant", tab: "حسابدار", title: "پیشخوان حسابدار", desc: "پرداخت‌ها را آماده کنید؛ ثبت نهایی با مدیر مالی است.",
    tiles: [
      t("settlements_pending", "دستهٔ تسویهٔ باز", "/admin/settlements", "منتظر ثبت پرداخت مدیر مالی", "honey"),
      t("refunds_pending", "بازپرداخت باز", "/admin/refunds", "سفارش‌های لغوشدهٔ پرداخت‌شده", "danger"),
      t("withdrawals_pending", "برداشت کیف پول", "/admin/refunds", "درخواست واریز مشتری", "honey"),
      t("payouts_pending", "پورسانت باز", "/admin/affiliates", "همکاران فروش"),
      t("orders_today", "سفارش امروز", "/admin/orders", "بدون لغوشده‌ها", "mint"),
    ],
    queue: ["settlement", "refund", "withdrawal"], actions: [["/admin/settlements", "ساخت دستهٔ تسویه"], ["/admin/reports", "دفتر کل و گزارش"]], orders: true, sepidar: true },
  { code: "tax", tab: "مالیات", title: "پیشخوان مالیات", desc: "صورتحساب‌های مودیان و دفتر کل.",
    tiles: [
      t("moadian_open", "صورتحساب باز", "/admin/moadian", "ساخته‌شده و ارسال‌نشده، یا ردشده", "honey"),
      t("moadian_rejected", "ردشده در مودیان", "/admin/moadian", "باید اصلاح شود", "danger"),
      t("orders_today", "سفارش امروز", "/admin/orders", "بدون لغوشده‌ها", "mint"),
    ],
    queue: [], actions: [["/admin/moadian", "صورتحساب مودیان"], ["/admin/reports", "دفتر کل و گزارش"]], orders: true },
  { code: "sales", tab: "فروش سازمانی", title: "پیشخوان فروش سازمانی و عمده", desc: "سفارش و استعلام سازمان‌ها، فروشگاه‌ها و مراسم.",
    tiles: [
      t("org_orders_new", "سفارش سازمانی تازه", "/admin/org-orders", "منتظر تأیید", "honey"),
      t("bulk_new", "استعلام عمده", "/admin/bulk", "جدید یا در حال بررسی", "danger"),
      t("leads_new", "درخواست مراسم", "/admin/leads", "تماس گرفته نشده", "honey"),
      t("b2b_new", "درخواست حساب سازمانی", "/admin/b2b", "منتظر بررسی"),
      t("org_waiting", "پروندهٔ خرید سازمانی", "/admin/cases", "ارسال‌شده یا در حال بررسی"),
      t("personal_today", "استعلام امروز", "/admin/inquiries", "درخواست‌های شخصی امروز", "mint"),
    ],
    queue: ["org_order", "bulk_order", "customer_request"], actions: [["/admin/org-orders", "سفارش‌ها"], ["/admin/bulk", "صف عمده"]] },
  { code: "uploader", tab: "بارگذار", title: "پیشخوان بارگذار کالا", desc: "کالا و عکس را آماده کنید؛ انتشار با تأییدکننده است.",
    tiles: [
      t("my_products_returned", "برگشتی برای اصلاح", "/admin/my-work", "تأییدکننده دلیلش را نوشته است", "danger"),
      t("my_products_waiting", "کالاهای من، منتظر انتشار", "/admin/my-work", "ثبت کرده‌اید و هنوز روی سایت نیست", "honey"),
      t("my_products_live", "کالاهای من، روی سایت", "/admin/my-work", "تأیید و منتشر شده", "mint"),
      t("my_media_waiting", "عکس‌های من، منتظر تأیید", "/admin/media", "تا تأیید نشود به کالا وصل نمی‌شود", "honey"),
      t("missing_images", "کالای بدون عکس", "/admin/media/review", "عکس لازم دارد", "danger"),
      t("publish_blocked", "کالای نیازمند اصلاح", "/admin/catalog-review", "برند، دسته یا عکس کم دارد", "danger"),
    ],
    queue: ["catalog_image"],
    actions: [["/admin/catalog/new", "کالای جدید"], ["/admin/media", "بارگذاری عکس"]] },
  { code: "approver", tab: "تأییدکننده", title: "پیشخوان تأییدکننده", desc: "کالا و عکسِ آماده را ببینید و منتشر کنید.",
    tiles: [
      t("publish_ready", "آمادهٔ انتشار", "/admin/catalog-review", "کامل است و فقط تأیید می‌خواهد", "mint"),
      t("seller_products_new", "کالای تازهٔ فروشگاه‌ها", "/admin/seller-products", "فروشگاه فرستاده و منتظر شماست", "honey"),
      t("media_waiting", "عکس منتظر تأیید", "/admin/media", "بارگذاری شده و هنوز خصوصی است", "honey"),
      t("publish_blocked", "نیازمند اصلاح", "/admin/catalog-review", "باید به بارگذار برگردد", "danger"),
      t("products_live", "روی سایت", "/admin/catalog-review", "کالاهای در حال نمایش"),
    ],
    queue: ["seller_product", "publish", "catalog_image"],
    actions: [["/admin/catalog-review", "بازبینی و انتشار"], ["/admin/media", "تأیید عکس‌ها"]] },
  { code: "catalog", tab: "کاتالوگ", title: "پیشخوان کاتالوگ و تأمین", desc: "کالا، دسته، تأمین‌کننده و قیمت.",
    tiles: [
      t("publish_ready", "آمادهٔ انتشار", "/admin/catalog-review", "کامل است و فقط تأیید می‌خواهد", "mint"),
      t("publish_blocked", "نیازمند اصلاح", "/admin/catalog-review", "برند، دسته یا عکس کم دارد", "danger"),
      t("products_live", "روی سایت", "/admin/catalog-review", "کالاهای در حال نمایش"),
      t("missing_images", "کالای بدون عکس", "/admin/media/review", "کالای فعال، بدون تصویر", "danger"),
      t("media_waiting", "عکس منتظر تأیید", "/admin/media", "هنوز خصوصی است", "honey"),
      t("seller_products_new", "کالای تازهٔ فروشگاه‌ها", "/admin/seller-products", "منتظر بررسی", "honey"),
      t("shops_new", "درخواست غرفه", "/admin/shops", "فروشگاه تازه، منتظر تأیید", "danger"),
      t("suppliers_inactive", "تأمین‌کنندهٔ غیرفعال", "/admin/suppliers", "منتظر فعال شدن یا متوقف", "honey"),
    ],
    queue: ["shop", "seller_product", "publish", "catalog_image", "supplier"],
    actions: [["/admin/catalog/new", "کالای جدید"], ["/admin/catalog#catalog-import", "ورود گروهی CSV"], ["/admin/offers", "قیمت و موجودی"], ["/admin/taxonomy", "دسته‌بندی‌ها"]] },
  { code: "support", tab: "پشتیبانی", title: "پیشخوان پشتیبانی", desc: "مشتریانی که منتظر جواب شما هستند.",
    tiles: [
      t("tickets_waiting", "تیکت منتظر پاسخ", "/admin/support", "تیکت‌های باز", "honey"),
      t("personal_today", "استعلام امروز", "/admin/inquiries", "درخواست‌های شخصی امروز"),
      t("returns_open", "مرجوعی باز", "/admin/returns", "جدید، تأییدشده یا دریافت‌شده", "danger"),
      t("org_waiting", "درخواست سازمانی", "/admin/cases", "منتظر بررسی"),
      t("reviews_pending", "نظر منتظر تأیید", "/admin/reviews", "نظر مشتری دربارهٔ کالا", "honey"),
      t("careers_new", "درخواست همکاری تازه", "/admin/careers", "استخدام و همکاری", "mint"),
      t("orders_today", "سفارش امروز", "/admin/orders", "بدون لغوشده‌ها"),
    ],
    queue: ["ticket", "customer_request"],
    actions: [["/admin/support", "تیکت‌ها"], ["/admin/customers", "مشتریان"]], orders: true },
  { code: "logistics", tab: "ارسال", title: "پیشخوان ارسال", desc: "سفارش‌هایی که باید راه بیفتند.",
    tiles: [
      t("ship_unassigned", "بدون تأمین‌کننده", "/admin/logistics", "باید به تأمین‌کننده سپرده شود", "danger"),
      t("ship_preparing", "در حال آماده‌سازی", "/admin/logistics", "نزد تأمین‌کننده", "honey"),
      t("ship_moving", "در راه", "/admin/logistics", "ارسال‌شده و تحویل‌نشده"),
      t("ship_failed", "ردشده یا ناموفق", "/admin/logistics", "نیازمند رسیدگی", "danger"),
      t("orders_today", "سفارش امروز", "/admin/orders", "بدون لغوشده‌ها", "mint"),
    ],
    queue: ["shipment"], actions: [["/admin/logistics", "ارسال و لجستیک"], ["/admin/orders", "سفارش‌ها"]], orders: true },
  { code: "designer", tab: "پوسته", title: "پیشخوان پوسته و ظاهر", desc: "بنر، صفحهٔ اصلی و لوگوها را آماده کنید؛ انتشار با مسئول محتواست.",
    tiles: [
      t("pages_draft", "صفحهٔ دارای پیش‌نویس", "/admin/content", "تغییر منتشرنشده دارد", "honey"),
      t("pages_live", "صفحهٔ منتشرشده", "/admin/content", "روی سایت", "mint"),
      t("my_media_waiting", "عکس‌های من، منتظر تأیید", "/admin/media", "هنوز خصوصی است", "honey"),
      t("missing_images", "کالای بدون عکس", "/admin/media/review", "عکس لازم دارد", "danger"),
    ],
    queue: [], actions: [["/admin/content", "صفحهٔ اصلی و بنرها"], ["/admin/brand-logos", "لوگوی برندها"], ["/", "دیدن سایت"]] },
  { code: "technical", tab: "فنی", title: "پیشخوان فنی", desc: "اتصال‌ها، همگام‌سازی و خطاها.",
    tiles: [
      t("exceptions_open", "خطای باز", "/admin/technical", "نیازمند رسیدگی", "danger"),
      t("connectors_error", "اتصال خراب", "/admin/technical", "وضعیت خطا", "danger"),
      t("sync_failed", "همگام‌سازی ناموفق", "/admin/technical", "در ۷ روز گذشته", "honey"),
      t("imports_failed", "ورود فایل ناموفق", "/admin/technical", "فایل‌های ردشده", "honey"),
    ],
    queue: ["exception"], actions: [["/admin/technical", "اتصال‌ها و خطاها"], ["/admin/audit", "تاریخچهٔ تغییرات"]] },
  { code: "content", tab: "محتوا", title: "پیشخوان محتوا و سئو", desc: "صفحه‌ها و عکس‌های سایت.",
    tiles: [
      t("pages_draft", "صفحهٔ دارای پیش‌نویس", "/admin/content", "تغییر منتشرنشده دارد", "honey"),
      t("pages_live", "صفحهٔ منتشرشده", "/admin/content", "روی سایت", "mint"),
      t("reviews_pending", "نظر منتظر تأیید", "/admin/reviews", "نظر مشتری دربارهٔ کالا", "honey"),
      t("media_waiting", "عکس منتظر تأیید", "/admin/media", "هنوز خصوصی است", "honey"),
      t("missing_images", "کالای بدون عکس", "/admin/media/review", "عکس لازم دارد", "danger"),
    ],
    queue: ["catalog_image"], actions: [["/admin/content", "محتوای سایت"], ["/admin/media", "کتابخانهٔ عکس"]] },
  { code: "marketing", tab: "بازاریابی", title: "پیشخوان بازاریابی", desc: "پک‌ها، اعلان‌ها و گزارش فروش.",
    tiles: [
      t("packs_live", "پک منتشرشده", "/admin/packs", "روی سایت", "mint"),
      t("packs_draft", "پک پیش‌نویس", "/admin/packs", "منتظر تکمیل و انتشار", "honey"),
    ],
    queue: [], actions: [["/admin/packs", "پک‌های آماده"], ["/admin/discount-codes", "کد تخفیف"], ["/admin/notifications", "اعلان‌ها"], ["/admin/reports", "گزارش‌ها"]] },
];

/** A super-admin may open every team's view; staff only their own roles. */
export function viewsFor(access: { super_admin: boolean; staff_roles: string[] } | null): View[] {
  if (!access) return [];
  if (access.staff_roles.includes("observer")) return VIEWS;
  return access.super_admin ? VIEWS : VIEWS.filter((v) => access.staff_roles.includes(v.code));
}
