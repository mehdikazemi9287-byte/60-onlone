"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Boxes, ChevronLeft, Flame, LogIn, PackageSearch, ShoppingCart } from "lucide-react";
import { categories as categoriesApi } from "@/lib/api";
import type { TaxNode } from "@/lib/storefront";
import { categoryIcon } from "@/components/layout/categoryIcon";
import { toPersianNum } from "@/lib/utils";

// layout-review 2026-12-13: guest / empty cart — an invitation to shop (real departments with real products,
// packs, bulk order) instead of one line on a blank page. Cart logic is untouched; only links are shown.
const QUICK: [string, string, string, typeof Boxes][] = [
  ["پک‌های آماده", "پک‌های آماده را ببینید یا پک خودتان را بسازید", "/pack-builder", Boxes],
  ["شگفت‌انگیزها", "کالاهای قابل خرید با قیمت تأییدشده", "/search?availability=purchasable", Flame],
  ["سفارش عمده و مراسم", "فهرست خرید مراسم و پیش‌فاکتور", "/bulk", PackageSearch],
];

export function CartEmptyState({ guest }: { guest: boolean }) {
  const [depts, setDepts] = useState<TaxNode[] | null>(null);
  useEffect(() => { let off = false; categoriesApi.tree().then((t) => { if (!off) setDepts(t.filter((d) => d.product_count > 0)); }).catch(() => { if (!off) setDepts([]); }); return () => { off = true; }; }, []);
  return (
    <div className="space-y-6">
      <section className="grid items-center gap-6 rounded-2xl border border-warm-beige bg-white p-6 shadow-sm md:grid-cols-[auto_1fr_auto] md:p-8">
        <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-warm-peach text-cta md:mx-0"><ShoppingCart className="h-9 w-9" strokeWidth={1.5} aria-hidden /></span>
        <div className="text-center md:text-right">
          <h2 className="text-lg font-black text-brand-navy md:text-xl">{guest ? "برای دیدن سبد خرید وارد شوید" : "سبد خرید شما خالی است"}</h2>
          <p className="mt-1.5 text-sm leading-7 text-mm-muted">
            {guest ? "سبد خرید روی حساب شما نگه داشته می‌شود تا در موبایل و رایانه یکی باشد. وارد شوید یا از دسته‌ها خرید را شروع کنید." : "از دسته‌ها، پک‌های آماده یا سفارش عمده شروع کنید."}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row md:flex-col lg:flex-row">
          {guest ? <>
            <Link href="/login?next=/cart" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#FF6D41] px-5 text-sm font-bold text-white hover:brightness-95"><LogIn className="h-4 w-4" aria-hidden />ورود به حساب</Link>
            <Link href="/register" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-brand-navy/25 px-5 text-sm font-bold text-brand-navy hover:bg-brand-navy hover:text-white">ثبت‌نام</Link>
          </> : <Link href="/search" className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#FF6D41] px-5 text-sm font-bold text-white hover:brightness-95">مشاهدهٔ کالاها<ChevronLeft className="h-4 w-4" aria-hidden /></Link>}
        </div>
      </section>

      <ul className="grid gap-3 sm:grid-cols-3">
        {QUICK.map(([t, d, href, Icon]) => (
          <li key={href}><Link href={href} className="flex h-full items-center gap-3 rounded-xl border border-warm-beige bg-white p-4 transition hover:border-brand-navy">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warm-sand text-[#004E72]"><Icon className="h-5 w-5" aria-hidden /></span>
            <span className="min-w-0"><b className="block text-sm font-black text-brand-navy">{t}</b><small className="block text-xs leading-6 text-mm-muted">{d}</small></span>
          </Link></li>))}
      </ul>

      {depts && depts.length > 0 && (
        <section aria-labelledby="cart-depts" className="rounded-2xl border border-warm-beige bg-white p-5 md:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 id="cart-depts" className="text-base font-black text-brand-navy md:text-lg">خرید از دسته‌ها</h2>
            <Link href="/category" className="text-xs font-bold text-[#004E72] hover:underline">همهٔ دسته‌بندی‌ها</Link>
          </div>
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {depts.slice(0, 12).map((n) => { const Icon = categoryIcon(n.slug, n.name_fa); return (
              <li key={n.slug}><Link href={`/category/${n.slug}`} className="flex h-full flex-col items-center gap-2 rounded-xl bg-warm-cream p-3 text-center transition hover:bg-warm-peach">
                <Icon className="h-6 w-6 text-[#004E72]" strokeWidth={1.6} aria-hidden />
                <b className="line-clamp-1 text-xs text-brand-navy">{n.name_fa}</b>
                <small className="text-[11px] tabular-nums text-mm-muted">{toPersianNum(n.product_count)} کالا</small>
              </Link></li>); })}
          </ul>
        </section>
      )}
    </div>
  );
}
