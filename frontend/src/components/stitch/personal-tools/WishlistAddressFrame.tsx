"use client";
// Page frame for two account pages of the Stitch 2026-12-07 set:
//   /me/addresses → 174/175 «مدیریت نشانی‌ها، کیف پول و کارت‌های بانکی»
//   /wishlist     → 176/177 «علاقه‌مندی‌ها و اطلاعات حساب کاربری»
// (Earlier these two shared the Stitch 89 tab switcher; the account sidebar in components/account/PersonalShell.tsx
// now links both, so the tab bar is no longer rendered.) Stat tiles show only real counts:
// wishlist = slugs saved in this browser; addresses = /me/addresses (when signed in).
import type { ReactNode } from "react";
import { Heart, MapPin } from "lucide-react";
import { toPersianNum } from "@/lib/utils";
import { Crumbs, PageHeader, PersonalPage, StatTile } from "./PersonalShell";

export function WishlistAddressFrame({ active, wishlistCount, addressCount, toolbar, children }: {
  active: "wishlist" | "addresses";
  wishlistCount: number | null;
  addressCount: number | null;
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  const isWish = active === "wishlist";
  return (
    <PersonalPage>
      <Crumbs items={[{ href: "/", label: "خانه" }, { href: "/account", label: "حساب کاربری" }, { label: isWish ? "علاقه‌مندی‌ها و اطلاعات حساب" : "نشانی‌ها و کیف پول" }]} />
      <PageHeader
        icon={isWish ? <Heart className="h-6 w-6" /> : <MapPin className="h-6 w-6" />}
        title={isWish ? "علاقه‌مندی‌ها و اطلاعات حساب" : "نشانی‌ها، کیف پول و کارت‌های بانکی"}
        subtitle={isWish
          ? "کالاهایی که نشان کرده‌اید و مشخصات حسابی که برای فاکتور و پیگیری سفارش به کار می‌رود."
          : "نشانی‌های تحویل سفارش، موجودی کیف پول و کارت‌های بازگشت وجه در یک جا."}
        aside={
          <>
            {isWish && wishlistCount != null && <StatTile icon={<Heart className="h-4 w-4" />} value={`${toPersianNum(wishlistCount)} کالا`} label="نشان‌شده در این مرورگر" />}
            {addressCount != null && <StatTile icon={<MapPin className="h-4 w-4" />} value={`${toPersianNum(addressCount)} نشانی`} label="ثبت‌شده در حساب" />}
          </>
        }
        actions={toolbar}
      />
      {children}
    </PersonalPage>
  );
}
