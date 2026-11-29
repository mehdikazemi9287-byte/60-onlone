"use client";
// Shared header + tab switcher for Stitch screen 89 («علاقه‌مندی‌ها و دفترچهٔ نشانی‌ها»).
// The two tabs are real routes (/wishlist, /me/addresses) so each keeps its own URL and behaviour.
// Stat tiles show only real counts: wishlist = slugs saved in this browser; addresses = /me/addresses (when signed in).
import Link from "next/link";
import type { ReactNode } from "react";
import { Heart, MapPin, Truck } from "lucide-react";
import { cn, toPersianNum } from "@/lib/utils";
import { Crumbs, PageHeader, PersonalPage, StatTile, pCard } from "./PersonalShell";

export function WishlistAddressFrame({ active, wishlistCount, addressCount, toolbar, children }: {
  active: "wishlist" | "addresses";
  wishlistCount: number | null;
  addressCount: number | null;
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  const tabs = [
    { id: "wishlist", href: "/wishlist", label: "کالاهای مورد علاقه", short: "علاقه‌مندی‌ها", icon: Heart, count: wishlistCount },
    { id: "addresses", href: "/me/addresses", label: "دفترچهٔ نشانی‌های تحویل", short: "نشانی‌ها", icon: Truck, count: addressCount },
  ] as const;
  return (
    <PersonalPage>
      <Crumbs items={[{ href: "/", label: "خانه" }, { href: "/account", label: "حساب کاربری" }, { label: active === "wishlist" ? "علاقه‌مندی‌ها" : "دفترچهٔ نشانی" }]} />
      <PageHeader
        icon={active === "wishlist" ? <Heart className="h-6 w-6" /> : <MapPin className="h-6 w-6" />}
        title="علاقه‌مندی‌ها و دفترچهٔ نشانی‌ها"
        subtitle="کالاهایی که نشان کرده‌اید و نشانی‌هایی که برای تحویل سفارش ذخیره کرده‌اید."
        aside={
          <>
            {wishlistCount != null && <StatTile icon={<Heart className="h-4 w-4" />} value={`${toPersianNum(wishlistCount)} کالا`} label="نشان‌شده در این مرورگر" />}
            {addressCount != null && <StatTile icon={<MapPin className="h-4 w-4" />} value={`${toPersianNum(addressCount)} نشانی`} label="ثبت‌شده در حساب" />}
          </>
        }
      />
      <div className="mb-4 flex flex-col gap-3 md:mb-5 md:flex-row md:items-center md:justify-between">
        <nav aria-label="بخش‌های این صفحه" className={cn(pCard, "flex gap-1 p-1.5 md:inline-flex")}>
          {tabs.map((t) => {
            const on = t.id === active;
            return (
              <Link key={t.id} href={t.href} aria-current={on ? "page" : undefined}
                className={cn("inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-3 text-sm font-bold transition md:flex-none md:px-5",
                  on ? "bg-mm-navy text-white" : "text-mm-muted hover:bg-[#EEF2F6] hover:text-mm-navy")}>
                <t.icon className="h-4 w-4" aria-hidden /><span className="md:hidden">{t.short}</span><span className="hidden md:inline">{t.label}</span>
                {t.count != null && <span className={cn("rounded-full px-2 text-[11px] tabular-nums", on ? "bg-white/20" : "bg-[#EEF2F6] text-mm-navy")}>{toPersianNum(t.count)}</span>}
              </Link>
            );
          })}
        </nav>
        {toolbar && <div className="flex flex-wrap items-center gap-2">{toolbar}</div>}
      </div>
      {children}
    </PersonalPage>
  );
}
