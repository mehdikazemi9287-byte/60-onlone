"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { BadgePercent, Boxes, Building2, CircleHelp, Flame, Gift, Headphones, Home, LayoutGrid, MapPin, Menu, Moon, PackageSearch, Scale, Search, ShoppingCart, Sparkles, Store, TrendingUp, Truck, User, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { cn, toPersianNum } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { cart as cartApi, categories as categoriesApi } from "@/lib/api";
import type { Category } from "@/lib/types";
import { MegaMenu } from "./MegaMenu";
import { categoryIcon } from "./categoryIcon";
import { ModeSwitch } from "./ModeSwitch";
import { useModeAccess, useShoppingMode } from "@/lib/shopping-mode";
import { DashThemeToggle, useDashTheme } from "@/components/ui/DashTheme";

// Stitch screens _5 (desktop) / _9 (mobile), 2026-12-13: navy promo strip, header (official logo, wide rounded
// search, «ورود | ثبت‌نام», cart), one nav row (mega-menu + quick links). Mobile: compact row + search + fixed
// bottom nav. Visual-only rewrite of Header.tsx (kept untouched): cart count, mode switch and the
// access-dependent organization entry (D-2026-11-29-2) work exactly as before.
// Links whose own page does not exist go to the nearest real page: «شگفت‌انگیزها» → /search?availability=purchasable,
// «پرفروش‌ترین‌ها» → /search?sort=bestselling (backend orders by real units sold in paid/fulfilling/delivered orders).
// Naming (brief 2026-12-13): «پک‌ها» for ready packs before the customer confirms; «سبد خرید» only for the cart.
// layout-review 2026-12-13: one content width for header, pages and footer (Stitch _5 max-w-[1280px]; same gutters as .container-page).
const W = "mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8";
const NAVY = "#0A2735", ORANGE = "#FF6D41";

function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" aria-label="شصت‌آنلاین، صفحهٔ اول" className="group flex flex-shrink-0 items-center gap-2.5">
      <Image src="/brand/60online-app-icon.png" alt="" width={512} height={512} priority className={cn("brand-mark w-auto flex-shrink-0 transition group-hover:scale-[1.03]", compact ? "h-10" : "h-10 md:h-14")} />
      <span className="flex flex-col leading-none">
        <b className={cn("font-black tracking-tight text-[#0A2735]", compact ? "text-base" : "text-[17px] md:text-[22px]")}>شصت‌آنلاین</b>
        {!compact && <small className="mt-1.5 hidden text-[12px] font-medium text-mm-muted md:block">مگامارکت خرید روزانه‌ی خانه</small>}
      </span>
    </Link>
  );
}

function SearchBar({ className, id = "site-search" }: { className?: string; id?: string }) {
  return (
    <form action="/search" method="get" role="search" className={cn("flex-1", className)}>
      <div className="relative">
        <label htmlFor={id} className="sr-only">جستجو در شصت‌آنلاین</label>
        <Search aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-mm-muted" />
        <input id={id} type="search" name="q" placeholder="جستجو در میان کالاها، برندها و پک‌ها…"
          className="h-12 w-full rounded-full border border-[#E3E8EE] bg-[#F4F6F9] pr-12 pl-24 text-[15px] text-mm-text placeholder:text-mm-muted focus:border-[#004E72] focus:bg-white focus:outline-none" />
        <button type="submit" className="absolute left-1.5 top-1.5 flex h-9 items-center justify-center rounded-full px-5 text-sm font-bold text-white transition hover:brightness-95" style={{ background: ORANGE }}>جستجو</button>
      </div>
    </form>
  );
}

/** Desktop nav row (Stitch _5). The organization entry stays access-dependent, as in Header.tsx. */
const QUICK: [string, string, typeof Flame][] = [
  ["شگفت‌انگیزها", "/search?availability=purchasable", Flame],
  ["پرفروش‌ترین‌ها", "/search?sort=bestselling", TrendingUp],
  ["پک‌ها", "/pack-builder", Boxes],
  ["سفارش عمده", "/bulk", PackageSearch],
];
/** Secondary links: shown in the mobile drawer and footer only (layout-review 2026-12-13). */
export const MORE: [string, string][] = [["غرفه‌ها", "/shops"], ["شبکهٔ فروشگاه‌ها", "/stores"], ["۶۰کلاب", "/60club"], ["وامبی: مقایسهٔ قیمت", "/vambi"]];

/** Strip start: the mode switch + ONE entry for entitled members, otherwise nothing (the nav row carries «ورود سازمان‌ها»). */
function ModeArea() {
  const access = useModeAccess();
  if (access.modes.length > 1) return (
    <div className="flex items-center gap-2">
      <span className="text-white/70">حالت خرید:</span><ModeSwitch tone="dark" />
      {access.org ? <Link href="/org" className="lg:hidden inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-white/80 hover:text-white"><Building2 className="h-4 w-4 text-[#F2C14E]" />پنل سازمان</Link>
        : access.staff && <Link href="/benefits" className="lg:hidden inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-white/80 hover:text-white"><Gift className="h-4 w-4 text-[#F2C14E]" />مزایای پرسنل</Link>}
    </div>);
  return <div />;
}

function OrgEntry({ className, onClick }: { className: string; onClick?: () => void }) {
  const access = useModeAccess();
  if (access.loading) return null;
  const [label, href] = access.org ? ["پنل سازمان", "/org"] : access.staff ? ["مزایای پرسنل", "/benefits"] : ["ورود سازمان‌ها", "/org"];
  const Icon = access.staff && !access.org ? Gift : Building2;
  return <Link href={href} onClick={onClick} className={className}><Icon className="h-4 w-4" strokeWidth={1.75} />{label}</Link>;
}

export function SiteHeader() {
  useShoppingMode(); // moves a user who lost an entitlement back to personal on every page
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const { user, token, loading } = useAuth();
  const [cartCount, setCartCount] = useState(0);
  const [navCategories, setNavCategories] = useState<Category[]>([]);
  const [theme, toggleTheme] = useDashTheme();
  useEffect(() => { let cancelled = false; categoriesApi.list().then(items => !cancelled && setNavCategories(items.filter(i => i.product_count > 0).slice(0, 5))).catch(() => {}); return () => { cancelled = true; }; }, []);
  useEffect(() => {
    /* supplier accounts have no cart (backend 403) */
    if (!token || user?.role === "supplier") { setCartCount(0); return; }
    const refresh = () => cartApi.get(token).then(c => setCartCount(c.item_count)).catch(() => {});
    refresh(); window.addEventListener("60online:cart-changed", refresh);
    return () => window.removeEventListener("60online:cart-changed", refresh);
  }, [token, user?.role]);
  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow; document.body.style.overflow = "hidden";
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setMobileOpen(false); };
    window.addEventListener("keydown", escape);
    return () => { document.body.style.overflow = previous; window.removeEventListener("keydown", escape); };
  }, [mobileOpen]);
  useEffect(() => setMobileOpen(false), [pathname]);

  const accountHref = loading ? "/login" : user ? "/account" : "/login";
  const close = () => setMobileOpen(false);
  const active = (href: string) => { const p = pathname ?? ""; const base = href.split("?")[0]; return base !== "/search" && (p === base || p.startsWith(base + "/") || (base === "/pack-builder" && (p === "/packs" || p.startsWith("/packs/")))); };
  const badge = cartCount > 99 ? "۹۹+" : toPersianNum(cartCount);
  const navLink = (href: string) => cn("relative flex h-12 flex-shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-[14px] font-medium text-[#33434C] transition hover:text-[#0A2735]",
    active(href) && "font-bold text-[#0A2735] after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-[#FF6D41]");

  return <>
    {/* (1) thin navy promo strip — the real Yalda campaign page, plus the old utility links */}
    <div className="text-white" style={{ background: NAVY }}>
      <div className={cn(W, "flex h-9 items-center justify-center gap-4 text-[12px] md:h-10 md:justify-between md:text-[13px]")}>
        <div className="hidden md:block"><ModeArea /></div>
        <Link href="/yalda" className="inline-flex min-w-0 items-center gap-2 hover:text-white">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F2C14E] px-2.5 py-0.5 text-[11px] font-black text-[#0A2735]"><Moon className="h-3.5 w-3.5" aria-hidden />جشنواره یلدا</span>
          <span className="truncate text-white/85">آجیل و پک‌های یلدایی ۱۴۰۵ در شصت‌آنلاین</span>
        </Link>
        <div className="hidden items-center gap-5 text-white/80 md:flex">
          <Link href="/orders" className="inline-flex items-center gap-1.5 hover:text-white"><Truck className="h-4 w-4 text-[#F2C14E]" />پیگیری سفارش</Link>
          <Link href="/contact" className="inline-flex items-center gap-1.5 hover:text-white"><Headphones className="h-4 w-4 text-[#F2C14E]" />پشتیبانی</Link>
          <Link href="/help/faq" className="hover:text-white">راهنما</Link>
        </div>
      </div>
    </div>

    <header className="site-header sticky top-0 z-50 bg-white shadow-[0_1px_8px_rgba(10,39,53,0.06)]">
      {/* (2) main row */}
      <div className={W}>
        <div className={cn("flex h-16 items-center gap-3 md:h-20", /^\/(search$|category\/|products\/)/.test(pathname) ? "md:gap-1 lg:gap-8" : "md:gap-8")}>
          <button onClick={() => setMobileOpen(true)} className="header-action -mr-2 lg:hidden" aria-label="باز کردن منوی اصلی" aria-expanded={mobileOpen}><Menu className="h-[22px] w-[22px]" strokeWidth={1.75} /></button>
          <Logo />
          <SearchBar className="hidden max-w-2xl md:block" />
          <div className="mr-auto flex items-center gap-1.5 md:mr-0 md:gap-2">
            <DashThemeToggle theme={theme} onToggle={toggleTheme} size="sm" className="ml-1 md:hidden" />
            <DashThemeToggle theme={theme} onToggle={toggleTheme} className="hidden md:inline-flex" />
            <Link href={accountHref} className="hidden h-12 items-center gap-2 rounded-full border-2 border-[#0A2735] px-4 text-sm font-bold text-[#0A2735] transition hover:bg-[#0A2735] hover:text-white sm:inline-flex">
              <User className="h-5 w-5" strokeWidth={1.75} /><span className="max-w-[9rem] truncate">{user ? user.full_name : "ورود | ثبت‌نام"}</span>
            </Link>
            <Link href="/cart" aria-label={cartCount > 0 ? `سبد خرید، ${badge} کالا` : "سبد خرید"} className="relative inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 text-sm font-bold text-white transition hover:brightness-110 md:h-12 md:px-4" style={{ background: NAVY }}>
              <ShoppingCart className="h-5 w-5" strokeWidth={1.75} /><span className="hidden md:inline">سبد خرید</span>
              {cartCount > 0 && <span className="absolute -top-1.5 -left-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-black text-white ring-2 ring-white" style={{ background: ORANGE }}>{badge}</span>}
            </Link>
          </div>
        </div>
        <div className="pb-2.5 md:hidden"><SearchBar id="site-search-mobile" /></div>
      </div>

      {/* (3) nav row: mega-menu + quick links */}
      <nav aria-label="منوی اصلی" className="hidden border-t border-[#EEF0F3] lg:block">
        <div className={cn(W, "flex h-12 items-center gap-1")}>
          <MegaMenu />
          <span className="mx-2 h-4 w-px bg-line" />
          <div className="flex min-w-0 items-center overflow-hidden">
            {QUICK.map(([label, href, Icon]) => <Link key={href} href={href} aria-current={active(href) ? "page" : undefined} className={navLink(href)}><Icon className={cn("h-4 w-4", href.includes("availability") ? "text-[#FF6D41]" : "text-[#004E72]")} strokeWidth={1.75} />{label}</Link>)}
            <OrgEntry className={navLink("/org")} />
            {/* layout-review: MORE links (غرفه‌ها، شبکه، ۶۰کلاب، وامبی) are no longer repeated here — Stitch _5 has five quick links;
                they stay in the mobile drawer and the footer (MORE is kept for reference, routes unchanged). */}
          </div>
          <div className="mr-auto flex shrink-0 items-center gap-2">
            <Link href="/assistant" className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#F2C14E] px-3 py-1.5 text-[13px] font-bold text-[#0A2735] hover:bg-[#FEF9E7]"><Sparkles className="h-4 w-4 text-[#D4A43A]" strokeWidth={1.75} />60AI</Link>
          </div>
        </div>
      </nav>
    </header>
    <div className="bg-white px-4 pb-2 md:hidden"><ModeSwitch tone="light" className="flex w-full" /></div>

    {mobileOpen && <div className="fixed inset-0 z-[80] lg:hidden" role="dialog" aria-modal="true" aria-label="منوی اصلی">
      <button className="absolute inset-0 bg-ink/30 backdrop-blur-[2px]" onClick={close} aria-label="بستن منو" />
      <aside className="site-header absolute inset-y-0 right-0 flex w-[min(88vw,360px)] flex-col overflow-y-auto bg-white p-4 shadow-soft">
        <div className="flex items-center justify-between border-b border-neutral-100 pb-3"><Logo compact /><button onClick={close} className="flex h-11 w-11 items-center justify-center rounded-full bg-canvas-sunken text-ink" aria-label="بستن منو"><X className="h-5 w-5" /></button></div>
        <nav className="mt-4 space-y-1">
          <Link href="/" onClick={close} className="mobile-menu-link"><Home />خانه</Link>
          <Link href="/category" onClick={close} className="mobile-menu-link"><LayoutGrid />همه دسته‌بندی‌ها</Link>
          <Link href="/search?availability=purchasable" onClick={close} className="mobile-menu-link"><Flame />شگفت‌انگیزها</Link>
          <Link href="/search?sort=bestselling" onClick={close} className="mobile-menu-link"><TrendingUp />پرفروش‌ترین‌ها</Link>
          <Link href="/pack-builder" onClick={close} className="mobile-menu-link"><Boxes />پک‌ها</Link>
          <Link href="/bulk" onClick={close} className="mobile-menu-link"><PackageSearch />سفارش عمده</Link>
          <Link href="/yalda" onClick={close} className="mobile-menu-link"><Moon />یلدا ۱۴۰۵: آجیل و پک‌ها</Link>
          <Link href="/shops" onClick={close} className="mobile-menu-link"><Store />غرفه‌ها</Link>
          <Link href="/stores" onClick={close} className="mobile-menu-link"><MapPin />شبکهٔ فروشگاه‌ها</Link>
          <Link href="/vambi" onClick={close} className="mobile-menu-link"><Scale />وامبی: مقایسهٔ قیمت</Link>
          <Link href="/sell" onClick={close} className="mobile-menu-link"><BadgePercent />در شصت‌آنلاین بفروشید</Link>
          <Link href="/assistant" onClick={close} className="mobile-menu-link"><Sparkles />60AI · دستیار خرید</Link>
          <OrgEntry onClick={close} className="mobile-menu-link" />
          <Link href="/supplier" onClick={close} className="mobile-menu-link"><Store />پورتال تأمین‌کننده</Link>
          <Link href="/help/faq" onClick={close} className="mobile-menu-link"><CircleHelp />راهنما و سوالات متداول</Link>
          <Link href={accountHref} onClick={close} className="mobile-menu-link"><User />حساب کاربری</Link>
        </nav>
        <div className="mt-3 flex min-h-12 items-center justify-between rounded-xl px-3 text-sm font-semibold text-ink-soft"><span>حالت تیره</span><DashThemeToggle theme={theme} onToggle={toggleTheme} /></div>
        <div className="my-4 border-t border-neutral-100" />
        <p className="mb-2 text-xs font-bold text-neutral-400">دسترسی سریع به دسته‌ها</p>
        <div className="grid grid-cols-1 gap-1">{navCategories.map(item => { const Icon = categoryIcon(item.slug, item.name); return <Link key={item.slug} href={`/category/${item.slug}`} onClick={close} className="mobile-menu-link"><Icon />{item.name}</Link>; })}</div>
      </aside>
    </div>}

    {/* (4) mobile fixed bottom nav (Stitch _9): active tab is an orange pill */}
    <nav className="mobile-bottom-nav stitch-bottom-nav" aria-label="ناوبری اصلی موبایل">
      {([["/", "خانه", Home], ["/category", "دسته‌بندی", LayoutGrid], ["/pack-builder", "پک‌ها", Boxes], ["/cart", "سبد خرید", ShoppingCart], [accountHref, "حساب من", User]] as [string, string, typeof Home][]).map(([href, label, Icon]) => {
        const on = href === "/" ? pathname === "/" : active(href);
        const cart = href === "/cart" && cartCount > 0;
        return <Link key={label} href={href} aria-current={on ? "page" : undefined} aria-label={cart ? `سبد خرید، ${badge} کالا` : undefined}>
          <Icon /><span>{label}</span>
          {cart && <span aria-hidden className="absolute right-[calc(50%-20px)] top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-black text-white ring-2 ring-white" style={{ background: ORANGE }}>{badge}</span>}
        </Link>;
      })}
    </nav>
    {!/^\/(assistant|cart|checkout)(\/|$)|^\/me\/proformas\/[^/]+$/.test(pathname ?? "") && <Link href="/assistant" aria-label="60AI، دستیار خرید" className="assistant-fab md:hidden"><Sparkles className="h-6 w-6" strokeWidth={1.8} /><span>60AI</span></Link>}
  </>;
}
