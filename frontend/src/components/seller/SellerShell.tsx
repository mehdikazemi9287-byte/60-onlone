"use client";
// The shop owner's own shell (Stitch 71/72): one menu for everything a seller does, separate from the public shop and the staff panel.
import Link from "next/link";
import NextImage from "next/image";
import { usePathname } from "next/navigation";
import { ClipboardList, FileSpreadsheet, LayoutDashboard, LogOut, Package, Plus, Store, Tag, Truck } from "lucide-react";
import { useAuth } from "@/lib/auth-context";

const NAV = [["/supplier", "پیشخوان", LayoutDashboard], ["/supplier/products/new", "کالای جدید", Plus], ["/supplier/products", "کالاهای فرستاده‌شده", Package], ["/supplier/offers", "قیمت و موجودی", Tag],
  ["/supplier/shipments", "ارسال سفارش‌ها", Truck], ["/supplier/rfqs", "استعلام‌ها", ClipboardList], ["/supplier/catalog", "بارگذاری با اکسل", FileSpreadsheet], ["/supplier/shop", "غرفه و تسویه", Store]] as const;

export function SellerShell({ children }: { children: React.ReactNode }) {
  const path = usePathname(), { user, logout } = useAuth();
  if (/\/(driver-slip|exit-permit)$/.test(path)) return <>{children}</>; // print sheets
  const on = [...NAV].map(([h]) => h).filter((h) => path === h || (h !== "/supplier" && path.startsWith(h + "/"))).sort((a, b) => b.length - a.length)[0];
  return <div dir="rtl" className="min-h-screen bg-[#F7F7F5] lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
    <aside className="border-t-4 border-honey bg-white lg:sticky lg:top-0 lg:h-screen lg:border-l lg:border-l-line print:hidden">
      <div className="flex items-center justify-between gap-3 p-4"><Link href="/supplier" className="flex items-center gap-3"><NextImage src="/brand/60online-mark.png" width={40} height={38} alt="" unoptimized /><span><b className="block text-sm text-neutral-900">پنل فروشنده</b><small className="text-neutral-500">شصت‌آنلاین</small></span></Link>
        {user && <button type="button" onClick={logout} className="flex min-h-11 items-center gap-1 text-xs text-neutral-600 lg:hidden"><LogOut size={16} aria-hidden="true" />خروج</button>}</div>
      <nav aria-label="منوی فروشنده" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col">{NAV.map(([href, label, Icon]) => <Link key={href} href={href} aria-current={on === href ? "page" : undefined}
        className={`flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-bold ${on === href ? "bg-mm-navy text-white" : "text-neutral-700 hover:bg-neutral-50"}`}><Icon size={18} aria-hidden="true" />{label}</Link>)}</nav>
      <div className="hidden px-4 pt-3 text-xs lg:block">{user && <p className="mb-2 text-neutral-500">{user.full_name}</p>}<Link href="/" className="block py-2 font-bold text-mm-navy">دیدن فروشگاه</Link>{user && <button type="button" onClick={logout} className="py-2 text-neutral-600">خروج</button>}</div>
    </aside>
    <div className="min-w-0 p-3 md:p-6">{children}</div>
  </div>;
}
