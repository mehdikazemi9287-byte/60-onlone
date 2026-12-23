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
  { code: "management", tab: "مدیریت", title: "پیشخوان مدیریت", desc: "نمای کل کسب‌وکار؛ کارهای هر تیم را از دکمه‌های بالا ببینید.",
    tiles: [
      t("orders_today", "سفارش شخصی امروز", "/admin/orders", "ثبت‌شده در امروز، بدون لغوشده‌ها"),
      t("org_orders_new", "سفارش سازمانی تازه", "/admin/org-orders", "منتظر تأیید شما", "honey"),
      t("personal_today", "استعلام شخصی امروز", "/admin/inquiries", "در روزِ منطقهٔ زمانی انتخاب‌شده"),
      t("org_waiting", "درخواست سازمانی منتظر بررسی", "/admin/cases", "ارسال‌شده یا در حال بررسی"),
      t("publish_ready", "کالای آمادهٔ انتشار", "/admin/catalog-review", "کامل است و فقط تأیید می‌خواهد", "mint"),
      t("tickets_waiting", "تیکت منتظر پاسخ", "/admin/support", "تیکت‌های باز مشتریان", "honey"),
      t("settlements_pending", "تسویهٔ منتظر پرداخت", "/admin/settlements", "صورت‌تسویهٔ تأمین‌کنندگان", "mint"),
      t("refunds_pending", "بازپرداخت منتظر مالی", "/admin/refunds", "سفارش‌های لغوشدهٔ پرداخت‌شده", "danger"),
      t("ship_unassigned", "سفارش بدون تأمین‌کننده", "/admin/logistics", "هنوز به کسی سپرده نشده", "danger"),
    ],
    queue: ["org_order", "customer_request", "ticket", "refund", "settlement", "shipment", "publish", "supplier", "catalog_image"],
    actions: [["/admin/users", "کاربران و نقش‌ها"], ["/admin/org-pricing", "قیمت پلکانی"], ["/admin/reports", "گزارش‌ها"], ["/admin/catalog/new", "کالای جدید"]],
    orders: true, org: true, sepidar: true },
  { code: "finance", tab: "مالی", title: "پیشخوان مالی", desc: "پولی که باید پرداخت یا ثبت شود.",
    tiles: [
      t("settlements_pending", "تسویهٔ تأمین‌کنندگان", "/admin/settlements", "منتظر ثبت پرداخت", "honey"),
      t("refunds_pending", "بازپرداخت به مشتری", "/admin/refunds", "سفارش‌های لغوشدهٔ پرداخت‌شده", "danger"),
      t("payouts_pending", "پورسانت همکاران فروش", "/admin/affiliates", "منتظر واریز", "honey"),
      t("moadian_open", "صورتحساب مودیان باز", "/admin/moadian", "ساخته‌شده و ارسال‌نشده، یا ردشده"),
      t("orders_today", "سفارش امروز", "/admin/orders", "بدون لغوشده‌ها", "mint"),
    ],
    queue: ["refund", "settlement"],
    actions: [["/admin/settlements", "تسویه‌ها"], ["/admin/refunds", "بازپرداخت‌ها"], ["/admin/reports", "گزارش‌ها"]], orders: true, sepidar: true },
  { code: "uploader", tab: "بارگذار", title: "پیشخوان بارگذار کالا", desc: "کالا و عکس را آماده کنید؛ انتشار با تأییدکننده است.",
    tiles: [
      t("my_products_waiting", "کالاهای من، منتظر انتشار", "/admin/catalog-review", "ثبت کرده‌اید و هنوز روی سایت نیست", "honey"),
      t("my_products_live", "کالاهای من، روی سایت", "/admin/catalog-review", "تأیید و منتشر شده", "mint"),
      t("my_media_waiting", "عکس‌های من، منتظر تأیید", "/admin/media", "تا تأیید نشود به کالا وصل نمی‌شود", "honey"),
      t("missing_images", "کالای بدون عکس", "/admin/media/review", "عکس لازم دارد", "danger"),
      t("publish_blocked", "کالای نیازمند اصلاح", "/admin/catalog-review", "برند، دسته یا عکس کم دارد", "danger"),
    ],
    queue: ["catalog_image"],
    actions: [["/admin/catalog/new", "کالای جدید"], ["/admin/media", "بارگذاری عکس"]] },
  { code: "approver", tab: "تأییدکننده", title: "پیشخوان تأییدکننده", desc: "کالا و عکسِ آماده را ببینید و منتشر کنید.",
    tiles: [
      t("publish_ready", "آمادهٔ انتشار", "/admin/catalog-review", "کامل است و فقط تأیید می‌خواهد", "mint"),
      t("media_waiting", "عکس منتظر تأیید", "/admin/media", "بارگذاری شده و هنوز خصوصی است", "honey"),
      t("publish_blocked", "نیازمند اصلاح", "/admin/catalog-review", "باید به بارگذار برگردد", "danger"),
      t("products_live", "روی سایت", "/admin/catalog-review", "کالاهای در حال نمایش"),
    ],
    queue: ["publish", "catalog_image"],
    actions: [["/admin/catalog-review", "بازبینی و انتشار"], ["/admin/media", "تأیید عکس‌ها"]] },
  { code: "catalog", tab: "کاتالوگ", title: "پیشخوان کاتالوگ و تأمین", desc: "کالا، دسته، تأمین‌کننده و قیمت.",
    tiles: [
      t("publish_ready", "آمادهٔ انتشار", "/admin/catalog-review", "کامل است و فقط تأیید می‌خواهد", "mint"),
      t("publish_blocked", "نیازمند اصلاح", "/admin/catalog-review", "برند، دسته یا عکس کم دارد", "danger"),
      t("products_live", "روی سایت", "/admin/catalog-review", "کالاهای در حال نمایش"),
      t("missing_images", "کالای بدون عکس", "/admin/media/review", "کالای فعال، بدون تصویر", "danger"),
      t("media_waiting", "عکس منتظر تأیید", "/admin/media", "هنوز خصوصی است", "honey"),
      t("suppliers_inactive", "تأمین‌کنندهٔ غیرفعال", "/admin/suppliers", "منتظر فعال شدن یا متوقف", "honey"),
    ],
    queue: ["publish", "catalog_image", "supplier"],
    actions: [["/admin/catalog/new", "کالای جدید"], ["/admin/catalog#catalog-import", "ورود گروهی CSV"], ["/admin/offers", "قیمت و موجودی"], ["/admin/taxonomy", "دسته‌بندی‌ها"]] },
  { code: "support", tab: "پشتیبانی", title: "پیشخوان پشتیبانی", desc: "مشتریانی که منتظر جواب شما هستند.",
    tiles: [
      t("tickets_waiting", "تیکت منتظر پاسخ", "/admin/support", "تیکت‌های باز", "honey"),
      t("personal_today", "استعلام امروز", "/admin/inquiries", "درخواست‌های شخصی امروز"),
      t("returns_open", "مرجوعی باز", "/admin/returns", "جدید، تأییدشده یا دریافت‌شده", "danger"),
      t("org_waiting", "درخواست سازمانی", "/admin/cases", "منتظر بررسی"),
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
  { code: "content", tab: "محتوا", title: "پیشخوان محتوا و سئو", desc: "صفحه‌ها و عکس‌های سایت.",
    tiles: [
      t("pages_draft", "صفحهٔ دارای پیش‌نویس", "/admin/content", "تغییر منتشرنشده دارد", "honey"),
      t("pages_live", "صفحهٔ منتشرشده", "/admin/content", "روی سایت", "mint"),
      t("media_waiting", "عکس منتظر تأیید", "/admin/media", "هنوز خصوصی است", "honey"),
      t("missing_images", "کالای بدون عکس", "/admin/media/review", "عکس لازم دارد", "danger"),
    ],
    queue: ["catalog_image"], actions: [["/admin/content", "محتوای سایت"], ["/admin/media", "کتابخانهٔ عکس"]] },
  { code: "marketing", tab: "بازاریابی", title: "پیشخوان بازاریابی", desc: "پک‌ها، اعلان‌ها و گزارش فروش.",
    tiles: [
      t("packs_live", "پک منتشرشده", "/admin/packs", "روی سایت", "mint"),
      t("packs_draft", "پک پیش‌نویس", "/admin/packs", "منتظر تکمیل و انتشار", "honey"),
    ],
    queue: [], actions: [["/admin/packs", "پک‌های آماده"], ["/admin/notifications", "اعلان‌ها"], ["/admin/reports", "گزارش‌ها"]] },
];

/** A super-admin may open every team's view; staff only their own roles. */
export function viewsFor(access: { super_admin: boolean; staff_roles: string[] } | null): View[] {
  if (!access) return [];
  return access.super_admin ? VIEWS : VIEWS.filter((v) => access.staff_roles.includes(v.code));
}
