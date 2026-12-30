/** One shell per team: its own name, colour and short menu. The server decides access (core/staff_access.py); this is only the shell. */
import type { LucideIcon } from "lucide-react";
import { BarChart3, Bell, Boxes, Building2, ClipboardList, FileText, Handshake, History, Image, LayoutDashboard, LifeBuoy, MessageSquareText, Package, Plug, Plus, Receipt, ShieldCheck, Store, TicketPercent, Truck, Undo2, Users, Wallet } from "lucide-react";
export type DeskItem = { label: string; href: string; icon: LucideIcon };
export type Desk = { code: string; title: string; short: string; accent: string; items: DeskItem[] };
const home: DeskItem = { label: "پیشخوان من", href: "/admin", icon: LayoutDashboard };
const i = (label: string, href: string, icon: LucideIcon): DeskItem => ({ label, href, icon });

export const DESKS: Desk[] = [
  { code: "finance", title: "میز مدیر مالی", short: "مدیر مالی", accent: "#0B6B4F", items: [home, i("تسویهٔ تأمین‌کنندگان", "/admin/settlements", Wallet), i("بازپرداخت و برداشت", "/admin/refunds", Undo2),
    i("پورسانت همکاران فروش", "/admin/affiliates", Handshake), i("صورتحساب مودیان", "/admin/moadian", Receipt), i("گزارش و دفتر کل", "/admin/reports", BarChart3), i("سفارش‌ها", "/admin/orders", Package)] },
  { code: "accountant", title: "میز حسابدار", short: "حسابدار", accent: "#2C6E63", items: [home, i("ساخت دستهٔ تسویه", "/admin/settlements", Wallet), i("بازپرداخت‌های باز", "/admin/refunds", Undo2),
    i("پورسانت‌ها", "/admin/affiliates", Handshake), i("دفتر کل", "/admin/reports", BarChart3), i("سفارش‌ها", "/admin/orders", Package)] },
  { code: "tax", title: "میز مالیات", short: "مالیات", accent: "#5B4B8A", items: [home, i("صورتحساب مودیان", "/admin/moadian", Receipt), i("دفتر کل", "/admin/reports", BarChart3), i("سفارش‌ها", "/admin/orders", Package)] },
  { code: "sales", title: "میز فروش سازمانی", short: "فروش سازمانی", accent: "#8A4B0F", items: [home, i("سفارش‌های سازمانی", "/admin/org-orders", Package), i("استعلام عمده", "/admin/bulk", ClipboardList),
    i("مراسم و رویداد", "/admin/leads", ClipboardList), i("حساب‌های سازمانی", "/admin/b2b", Building2), i("پرونده‌های خرید", "/admin/cases", FileText), i("استعلام مشتریان", "/admin/inquiries", Users)] },
  { code: "support", title: "میز پشتیبانی", short: "پشتیبانی", accent: "#1F5FA8", items: [home, i("تیکت‌ها", "/admin/support", LifeBuoy), i("استعلام مشتریان", "/admin/inquiries", ClipboardList),
    i("مرجوعی‌ها", "/admin/returns", Undo2), i("مشتریان", "/admin/customers", Users), i("نظر مشتریان", "/admin/reviews", MessageSquareText), i("سفارش‌ها", "/admin/orders", Package), i("همکاری و استخدام", "/admin/careers", Handshake), i("فرصت‌های نمایندگی", "/admin/agency", Handshake)] },
  { code: "logistics", title: "میز ارسال", short: "ارسال", accent: "#0F6674", items: [home, i("ارسال و پیگیری", "/admin/logistics", Truck), i("ناوگان و رانندگان", "/admin/logistics/fleet", Truck), i("سفارش‌ها", "/admin/orders", Package)] },
  { code: "catalog", title: "میز کاتالوگ و تأمین", short: "کاتالوگ", accent: "#004E72", items: [home, i("کالاها", "/admin/catalog", Package), i("بازبینی و انتشار", "/admin/catalog-review", ShieldCheck),
    i("کالای فروشگاه‌ها", "/admin/seller-products", Store), i("درخواست غرفه", "/admin/shops", Store), i("دسته‌بندی‌ها", "/admin/taxonomy", Boxes), i("عکس‌ها", "/admin/media", Image), i("لوگوی برندها", "/admin/brand-logos", Image),
    i("تأمین‌کنندگان", "/admin/suppliers", Truck), i("قیمت و موجودی", "/admin/offers", Receipt), i("پک‌ها", "/admin/packs", Boxes)] },
  { code: "uploader", title: "میز بارگذار کالا", short: "بارگذار", accent: "#B4481A", items: [home, i("کالای جدید", "/admin/catalog/new", Plus), i("کارهای من", "/admin/my-work", ClipboardList), i("عکس‌ها", "/admin/media", Image)] },
  { code: "approver", title: "میز تأییدکننده", short: "تأییدکننده", accent: "#2F6B2F", items: [home, i("کالاهای منتظر تأیید", "/admin/catalog-review", ShieldCheck), i("کالای فروشگاه‌ها", "/admin/seller-products", Store), i("عکس‌های منتظر تأیید", "/admin/media", Image)] },
  { code: "designer", title: "میز پوسته و ظاهر", short: "پوسته", accent: "#8B2F6B", items: [home, i("صفحهٔ اصلی و بنرها", "/admin/content", FileText), i("عکس‌ها", "/admin/media", Image), i("لوگوی برندها", "/admin/brand-logos", Image)] },
  { code: "content", title: "میز محتوا و سئو", short: "محتوا", accent: "#6A3FA0", items: [home, i("صفحه‌ها و مقاله‌ها", "/admin/content", FileText), i("بنر و کمپین", "/admin/campaigns", TicketPercent), i("عکس‌ها", "/admin/media", Image), i("نظر مشتریان", "/admin/reviews", MessageSquareText)] },
  { code: "marketing", title: "میز بازاریابی", short: "بازاریابی", accent: "#A8323E", items: [home, i("بنر و کمپین", "/admin/campaigns", TicketPercent), i("پک‌ها", "/admin/packs", Boxes), i("کد تخفیف", "/admin/discount-codes", TicketPercent), i("جایزه‌های باشگاه", "/admin/club", TicketPercent), i("اعلان‌ها", "/admin/notifications", Bell), i("گزارش فروش", "/admin/reports", BarChart3)] },
  { code: "technical", title: "میز فنی", short: "فنی", accent: "#3D4A57", items: [home, i("اتصال‌ها و خطاها", "/admin/technical", Plug), i("تاریخچهٔ تغییرات", "/admin/audit", History)] },
];
/** Super-admin and observer: the whole business, in groups (AdminShell adminNavGroups). */
export const MANAGEMENT: Desk = { code: "management", title: "مدیریت کسب‌وکار", short: "مدیریت", accent: "#0A2735", items: [] };

export function desksFor(access: { super_admin: boolean; staff_roles: string[] } | null): Desk[] {
  if (!access) return [];
  if (access.super_admin || access.staff_roles.includes("observer")) return [MANAGEMENT, ...DESKS];
  return DESKS.filter((d) => access.staff_roles.includes(d.code));
}
