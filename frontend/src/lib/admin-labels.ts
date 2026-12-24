// One Persian vocabulary for the admin panel, so raw backend codes never reach the screen.
import { formatPrice } from "./utils";
import { formatJalaliDateTime } from "./procurement/jalali";

const STATUS: Record<string, string> = {
  active: "فعال", inactive: "غیرفعال", draft: "پیش‌نویس", pending: "در انتظار بررسی", approved: "تأییدشده", rejected: "ردشده", suspended: "تعلیق‌شده", merged: "ادغام‌شده", archived: "بایگانی",
  paid: "پرداخت‌شده", pending_payment: "در انتظار پرداخت", fulfilling: "در حال آماده‌سازی", shipped: "ارسال‌شده", delivered: "تحویل‌شده", cancelled: "لغوشده", refunded: "بازپرداخت‌شده", expired: "منقضی", failed: "ناموفق",
  new: "جدید", contact: "در تماس", quoted: "پیش‌فاکتور شد", closed: "بسته", open: "باز", submitted: "ثبت‌شده", completed: "انجام‌شده", under_review: "در حال بررسی",
};
const PROVENANCE: Record<string, string> = { real: "واقعی", demo: "نمایشی", test: "آزمایشی" };
const SUPPLIER_TYPE: Record<string, string> = { producer: "تولیدکننده", distributor: "توزیع‌کننده", wholesaler: "عمده‌فروش", retailer: "خرده‌فروش", local_shop: "فروشگاه محلی" };
const ENTITY: Record<string, string> = { master_product: "کالا", product: "کالا", media: "عکس", user: "حساب کاربری", page: "صفحهٔ سایت", order: "سفارش", payment_intent: "پرداخت", loyalty_ledger_entries: "امتیاز باشگاه",
  organization: "سازمان", category: "دسته", supplier: "تأمین‌کننده", membership: "عضویت سازمان", offer: "پیشنهاد فروش" };
const SOURCE: Record<string, string> = { system: "سیستم", media: "کتابخانهٔ عکس", content: "محتوای سایت" };
const ACTION: Record<string, string> = {
  uploaded: "بارگذاری عکس", published: "عمومی کردن", attached_to_product: "اتصال عکس به کالا", archived: "بایگانی", restored: "بازگردانی", created: "ایجاد", updated: "ویرایش",
  "catalog.master_created": "ایجاد کالا", "catalog.content_updated": "ویرایش مشخصات کالا", "catalog.management_updated": "ویرایش کد و منبع کالا", "catalog.identity_updated": "ویرایش نام، برند یا دسته", "taxonomy.updated": "ویرایش دسته‌بندی",
  "user.logged_in": "ورود به حساب", "user.login_failed": "ورود ناموفق", "user.login_locked": "قفل شدن ورود", "user.login_unlocked": "باز شدن قفل ورود", "user.registered": "ثبت‌نام", "user.role_changed": "تغییر نقش", "user.staff_roles_changed": "تغییر دسترسی همکار", "user.phone_verified": "تأیید موبایل",
  "admin.mfa_verified": "تأیید کد دومرحله‌ای", "admin.mfa_failed": "کد دومرحله‌ای نادرست", "admin.mfa_enrolled": "فعال شدن ورود دومرحله‌ای", "admin.mfa_enroll_started": "شروع فعال‌سازی ورود دومرحله‌ای",
  "order.placed": "ثبت سفارش", "order.cancelled_by_customer": "لغو سفارش توسط مشتری", "order_refund.paid": "بازپرداخت سفارش", "order_refund.paid_to_wallet": "بازپرداخت به کیف پول",
  "payment.intent_created": "شروع پرداخت", "payment.redirected": "انتقال به درگاه", "payment.failed": "پرداخت ناموفق", "loyalty.earn": "افزایش امتیاز", "loyalty.redeem": "مصرف امتیاز", "loyalty.expire": "انقضای امتیاز", "loyalty.adjustment": "اصلاح امتیاز",
  "organization.created": "ایجاد سازمان", "organization.updated": "ویرایش سازمان", "membership.added": "افزودن عضو سازمان", "membership.updated": "ویرایش عضو سازمان", "notification.created": "ثبت اعلان", "settlement.batch_created": "ایجاد دستهٔ تسویه", "settlement.batch_completed": "تکمیل تسویه",
};
const pick = (map: Record<string, string>) => (code: unknown) => (code == null || code === "" ? "—" : map[String(code)] ?? String(code));

export const statusFa = pick(STATUS), provenanceFa = pick(PROVENANCE), supplierTypeFa = pick(SUPPLIER_TYPE), entityFa = pick(ENTITY), sourceFa = pick(SOURCE), actionFa = pick(ACTION);
export const adminNumber = (v: number) => new Intl.NumberFormat("fa-IR").format(v);
export const adminDate = (v: unknown) => (typeof v === "string" && v ? formatJalaliDateTime(/^\d{4}-\d{2}-\d{2} \d/.test(v) ? v.replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? "" : "Z") : v) : "—");
/** Stored Rial amounts → Toman. Another currency keeps its code, because the unit then matters. */
export const adminMoney = (v: unknown, currency: unknown = "IRR") => {
  const amount = Number(v);
  if (v == null || v === "" || !Number.isFinite(amount)) return "ثبت نشده";
  return currency === "IRR" ? formatPrice(amount) : `${formatPrice(amount, String(currency))} ${currency}`;
};
