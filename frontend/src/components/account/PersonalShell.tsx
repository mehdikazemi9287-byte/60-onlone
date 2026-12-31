"use client";
// Personal account frame — Stitch 2026-12-07 harmonized account screens (170/171, 174/175, 176/177, 184–189):
// warm cream canvas, a sidebar card with the signed-in user, 60Club points and the account menu; on mobile the
// same card collapses to a compact row plus a horizontally scrolling menu.
// Data shown here is real only: user name/email from the session, 60Club balance from GET /me/loyalty,
// unread count from GET /me/notifications, panel links from GET /me/contexts. Nothing is invented; when a
// request fails the item is simply not shown. The shell renders no <h1>: every account page owns its single H1.
import Link from "next/link";
import { useEffect, useState, Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Bell, Building2, FileText, Gift, Headset, Heart, LayoutDashboard, LogOut, MailOpen, MapPin, Package, Repeat, Settings2, Star, Store, Users, type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useAccountContexts } from "@/lib/account-contexts";
import { apiRequest } from "@/lib/api";
import { cn, toPersianNum } from "@/lib/utils";

type NavItem = { href: string; label: string; icon: LucideIcon; match?: string[]; badge?: "unread" };
const NAV: NavItem[] = [
  { href: "/account", label: "پیشخوان حساب", icon: LayoutDashboard },
  { href: "/orders", label: "سفارش‌های من", icon: Package, match: ["/orders"] },
  { href: "/me/addresses", label: "نشانی‌ها و کیف پول", icon: MapPin },
  { href: "/wishlist", label: "علاقه‌مندی‌ها", icon: Heart },
  { href: "/notifications", label: "پیام‌ها و اطلاع‌رسانی‌ها", icon: Bell, badge: "unread" },
  { href: "/support", label: "پشتیبانی و تیکت‌ها", icon: Headset, match: ["/support"] },
  { href: "/60club", label: "باشگاه ۶۰کلاب و جوایز", icon: Star, match: ["/60club", "/60coin"] },
  { href: "/requests", label: "درخواست‌های خرید", icon: MailOpen, match: ["/requests"] },
  { href: "/me/proformas", label: "پیش‌فاکتورها", icon: FileText, match: ["/me/proformas"] },
  { href: "/me/recurring", label: "خرید دوره‌ای", icon: Repeat },
  { href: "/account/invitations", label: "دعوت‌نامه‌ها", icon: Users },
];

// The query carries the chosen product and quantity through login (window.location still holds the previous page here).
function GuestLogin({ path }: { path: string }) {
  const query = useSearchParams().toString();
  return <Link href={"/login?next=" + encodeURIComponent(path + (query ? "?" + query : ""))} className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-cta px-6 text-sm font-bold text-white hover:bg-cta-hover">ورود / ثبت‌نام</Link>;
}

export default function PersonalShell({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  return <Body key={token ?? "guest"}>{children}</Body>;
}

function isActive(path: string, it: NavItem) {
  if (path === it.href) return true;
  return (it.match ?? []).some((m) => path === m || path.startsWith(m + "/"));
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "؟";
  return parts.length === 1 ? parts[0].slice(0, 1) : parts[0].slice(0, 1) + "‌" + parts[parts.length - 1].slice(0, 1);
}

function Body({ children }: { children: React.ReactNode }) {
  const { user, token, loading, logout } = useAuth();
  const access = useAccountContexts();
  const path = usePathname();
  const router = useRouter();
  const [coins, setCoins] = useState<number | null>(null);
  const [tier, setTier] = useState<string | null>(null);
  const [unread, setUnread] = useState<number | null>(null);

  useEffect(() => {
    if (!token) return;
    apiRequest<{ balance_coins: number; tier: { name_fa: string } | null }>("/me/loyalty", { token })
      .then((r) => { setCoins(r.balance_coins); setTier(r.tier?.name_fa ?? null); }).catch(() => {});
    apiRequest<{ unread: number }>("/me/notifications", { token }).then((r) => setUnread(r.unread)).catch(() => {});
  }, [token]);

  // Mobile: bring the active item of the horizontally scrolling menu into view (no vertical page jump).
  useEffect(() => {
    if (typeof window === "undefined" || window.innerWidth >= 1024) return;
    const nav = document.querySelector<HTMLElement>("[data-acct-nav]");
    const el = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && el && window.scrollY < 200) el.scrollIntoView({ block: "nearest", inline: "center" });
  }, [path, user]);

  if (loading) return <p role="status" className="container-page py-10 text-center text-sm text-mm-muted">در حال بررسی حساب…</p>;
  // /60club and /60coin have their own public guest landing (Stitch 95/96); every other personal page needs a session.
  if (!user && (path === "/60club" || path === "/60coin")) return <>{children}</>;
  if (!user) {
    return (
      <main className="bg-warm-cream" dir="rtl">
        <div className="container-page flex min-h-[50vh] items-center justify-center py-12">
          <div className="w-full max-w-md rounded-2xl border border-warm-beige bg-white p-8 text-center">
            <h1 className="text-xl font-black text-ink">حساب کاربری</h1>
            <p className="mt-2 text-sm leading-7 text-mm-muted">برای دیدن سفارش‌ها، نشانی‌ها و پیام‌های خود وارد حساب شوید.</p>
            <Suspense fallback={null}><GuestLogin path={path} /></Suspense>
          </div>
        </div>
      </main>
    );
  }

  const panels = access.data;
  const panelLinks: { href: string; label: string; icon: LucideIcon }[] = [];
  if (panels) {
    if (panels.shopping_modes.org.allowed) panelLinks.push({ href: "/business/orders", label: "سفارش‌های عمدهٔ من", icon: Building2 });
    if (panels.org_panels.length > 0) panelLinks.push({ href: "/org", label: "پنل سازمانی", icon: Building2 });
    if (panels.staff.length > 0) panelLinks.push({ href: "/benefits", label: "مزایای پرسنل", icon: Gift });
    if (panels.ops) panelLinks.push({ href: "/operations", label: "عملیات داخلی", icon: Settings2 });
    if (panels.admin) panelLinks.push({ href: "/admin", label: "مدیریت فروشگاه", icon: Settings2 });
  }
  if (user.role === "supplier") panelLinks.push({ href: "/supplier", label: "پنل تأمین‌کننده", icon: Store });

  const signOut = () => { logout(); router.push("/"); };

  return (
    <div className="bg-warm-cream" dir="rtl">
      <div className="container-page grid gap-4 py-4 md:py-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start lg:gap-6">
        <aside aria-label="منوی حساب کاربری" className="min-w-0 lg:sticky lg:top-4">
          <div className="rounded-2xl border border-warm-beige bg-white p-3 shadow-[0_1px_8px_rgba(10,39,53,0.04)] lg:p-4">
            <div className="flex items-center gap-3 lg:flex-col lg:items-stretch lg:gap-0">
              <div className="flex min-w-0 flex-1 items-center gap-3 lg:border-b lg:border-warm-beige lg:pb-4">
                <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-petrol text-sm font-black text-white lg:h-12 lg:w-12">{initials(user.full_name || "")}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-black text-ink">{user.full_name || "کاربر ۶۰آنلاین"}</span>
                  {(user.phone || user.email) && <span dir="ltr" className="block truncate text-right text-[11px] text-mm-muted">{user.phone ? toPersianNum(user.phone) : user.email}</span>}
                </span>
              </div>
              {coins != null && (
                <Link href="/60club" className="flex shrink-0 items-center gap-2 rounded-xl border border-sun/70 bg-sun-soft px-3 py-2 lg:mt-4 lg:justify-between">
                  <span className="hidden text-xs font-bold text-mm-muted sm:inline">امتیاز ۶۰کلاب{tier ? ` · ${tier}` : ""}</span>
                  <span className="flex items-center gap-1 text-sm font-black tabular-nums text-ink"><Star className="h-4 w-4 text-cta" aria-hidden />{toPersianNum(coins.toLocaleString("en-US"))}</span>
                </Link>
              )}
            </div>

            <nav data-acct-nav aria-label="بخش‌های حساب" className="-mx-3 mt-3 overflow-x-auto px-3 lg:mx-0 lg:mt-3 lg:overflow-visible lg:px-0">
              <ul className="flex gap-2 lg:flex-col lg:gap-0.5">
                {NAV.map((it) => {
                  const active = isActive(path, it);
                  const Icon = it.icon;
                  return (
                    <li key={it.href} className="shrink-0">
                      <Link href={it.href} aria-current={active ? "page" : undefined}
                        className={cn("flex min-h-10 items-center gap-2 whitespace-nowrap rounded-xl border px-3 text-[13px] font-bold transition-colors lg:border-0",
                          active ? "border-cta/30 bg-warm-peach text-cta" : "border-warm-beige bg-white text-ink-soft hover:bg-warm-cream hover:text-ink")}>
                        <Icon className="h-4 w-4 shrink-0" aria-hidden />
                        <span>{it.label}</span>
                        {it.badge === "unread" && unread != null && unread > 0 && (
                          <span className="ms-auto rounded-full bg-cta px-1.5 text-[10px] font-black leading-5 text-white">{toPersianNum(unread)} جدید</span>
                        )}
                      </Link>
                    </li>
                  );
                })}
                <li className="shrink-0">
                  <button type="button" onClick={signOut} className="flex min-h-10 w-full items-center gap-2 whitespace-nowrap rounded-xl border border-warm-beige bg-white px-3 text-[13px] font-bold text-danger-600 hover:bg-warm-rose lg:mt-1 lg:border-0">
                    <LogOut className="h-4 w-4" aria-hidden />خروج از حساب کاربری
                  </button>
                </li>
              </ul>
            </nav>

            {access.error ? (
              <p role="alert" className="mt-3 rounded-xl bg-warm-rose px-3 py-2 text-xs text-danger-700">دریافت دسترسی سایر پنل‌ها ناموفق بود. <button type="button" className="font-bold underline" onClick={access.retry}>تلاش مجدد</button></p>
            ) : panelLinks.length > 0 && (
              <nav aria-label="تغییر پنل" className="mt-3 border-t border-warm-beige pt-3">
                <p className="mb-1.5 hidden px-3 text-[11px] font-bold text-mm-muted lg:block">پنل‌های دیگر شما</p>
                <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-0.5">
                  {panelLinks.map((l) => (
                    <li key={l.href}>
                      <Link href={l.href} className="flex min-h-9 items-center gap-2 rounded-xl bg-warm-sand px-3 text-xs font-bold text-petrol hover:bg-warm-beige lg:bg-transparent">
                        <l.icon className="h-4 w-4" aria-hidden />{l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </div>
        </aside>
        <div className="acct-content min-w-0">{children}</div>
      </div>
    </div>
  );
}
