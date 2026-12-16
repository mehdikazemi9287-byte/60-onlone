"use client";
// /yalda — launch v1 focus (nuts & dried fruit, Yalda). Rebuilt 2026-12-02 (owner: «همه رو درست کن»):
// - the «آجیل و خشکبار» link pointed to /category/supermarket--dried-nuts, which is 404 on live; live slug is nuts-local
// - unstyled page → hero + pack cards + a rail of real nuts products. Data only from the storefront API (no invented
//   prices: unpriced items say so). D-2026-11-29-2: org panel link only for purchasing roles.
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Building2, Moon, Package, RefreshCw, ShoppingBag } from "lucide-react";
import { storefront, type PackSummary } from "@/lib/storefront";
import { apiRequest, normalizeProduct } from "@/lib/api";
import type { Product } from "@/lib/types";
import { formatPrice, toPersianNum } from "@/lib/utils";
import { useModeAccess } from "@/lib/shopping-mode";
import { HomeProductCard } from "@/components/home/HomeProductCard";

export const NUTS_CATEGORY = "nuts-local";

export default function YaldaCatalog() {
  const access = useModeAccess();
  const [items, setItems] = useState<PackSummary[] | null>(null);
  const [nuts, setNuts] = useState<Product[] | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let live = true; setItems(null); setError("");
    storefront.packs("kind=occasion")
      .then((r) => { if (live) setItems(r.items.filter((p) => ["یلدا", "yalda"].includes((p.occasion ?? "").trim().toLowerCase()))); })
      .catch((e) => { if (live) setError(e.message); });
    apiRequest<{ items: Parameters<typeof normalizeProduct>[0][] }>(`/storefront/products?group=family&sort=relevance&page=1&page_size=12&category=${NUTS_CATEGORY}`)
      .then((r) => { if (live) setNuts(r.items.map(normalizeProduct).filter((p) => p.image_url)); })
      .catch(() => { if (live) setNuts([]); });
    return () => { live = false; };
  }, [retry]);

  return (
    <div dir="rtl" className="container-page space-y-6 py-6 md:py-10">
      <header className="relative overflow-hidden rounded-2xl bg-gradient-to-l from-mm-blue via-mm-navy to-mm-deep p-6 text-white md:p-10">
        <span aria-hidden className="absolute -left-12 -top-12 h-48 w-48 rounded-full bg-honey/25 blur-3xl" />
        <span aria-hidden className="absolute bottom-0 left-10 h-24 w-24 rounded-full bg-[#9B3B3B]/30 blur-2xl" />
        <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-honey ring-1 ring-white/15">
          <Moon className="h-3.5 w-3.5" aria-hidden />شصت‌آنلاین · شب یلدا ۱۴۰۵</p>
        <h1 className="mb-3 text-2xl font-black leading-tight md:text-4xl">آجیل و سبدهای آماده‌ی یلدا</h1>
        <p className="mb-6 max-w-2xl text-sm leading-7 text-white/80 md:text-base">
          ترکیب و تعداد اقلام هر سبد آماده را بررسی کنید. قیمت، موجودی و زمان آماده‌سازی هر سبد آماده از اطلاعات ثبت‌شدهٔ تأمین‌کننده نمایش داده می‌شود.</p>
        <nav className="flex flex-wrap gap-3" aria-label="میان‌برهای یلدا">
          <Link className="inline-flex items-center gap-2 rounded-xl bg-honey px-5 py-3 font-black text-mm-navy transition hover:bg-honey-hover" href={`/category/${NUTS_CATEGORY}`}>
            <ShoppingBag className="h-4 w-4" aria-hidden />مشاهدهٔ آجیل و خشکبار</Link>
          <Link className="rounded-xl px-5 py-3 font-bold text-white ring-1 ring-white/30 transition hover:bg-white/10" href="/pack-builder">سبدت رو خودت بچین</Link>
          {access.org
            ? <Link className="inline-flex items-center gap-2 rounded-xl px-5 py-3 font-bold text-white ring-1 ring-white/30 transition hover:bg-white/10" href="/org"><Building2 className="h-4 w-4" aria-hidden />پنل سفارش سازمانی</Link>
            : <Link className="inline-flex items-center gap-2 rounded-xl px-5 py-3 font-bold text-white ring-1 ring-white/30 transition hover:bg-white/10" href="/business"><Building2 className="h-4 w-4" aria-hidden />ورود سازمان‌ها</Link>}
        </nav>
      </header>

      <section aria-labelledby="yalda-packs" className="rounded-2xl bg-white p-4 ring-1 ring-[#E9EDF2] md:p-6">
        <div className="mb-4 flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-mm-navy text-honey"><Package className="h-5 w-5" aria-hidden /></span>
          <h2 id="yalda-packs" className="text-lg font-black text-mm-text md:text-xl">سبدهای آماده‌ی یلدا</h2>
        </div>
        {error ? (
          <p role="alert" className="flex items-center gap-3 text-sm text-red-700">{error}
            <button onClick={() => setRetry((n) => n + 1)} className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-bold text-mm-blue ring-1 ring-mm-blue/30"><RefreshCw className="h-3.5 w-3.5" aria-hidden />تلاش مجدد</button></p>
        ) : items === null ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="در حال دریافت سبدهای آماده‌ی منتشرشده">
            {Array.from({ length: 3 }, (_, i) => <span key={i} className="h-56 animate-pulse rounded-2xl bg-black/5" />)}</div>
        ) : items.length === 0 ? (
          <div className="rounded-xl bg-honey-tint/60 p-5 text-sm leading-7 text-mm-text">
            <b className="block">سبدهای آماده‌ی یلدا در حال آماده‌سازی هستند</b>
            پس از ثبت و تأیید ترکیب و اطلاعات تأمین، سبدهای آماده‌ی منتشرشده در همین صفحه نمایش داده می‌شوند.</div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((p) => (
              <article key={p.id} className="group flex flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-[#E9EDF2] transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(15,35,65,0.10)]">
                <div className="relative flex h-40 items-center justify-center bg-gradient-to-br from-honey-tint to-white">
                  {p.image_url
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={p.image_url} alt={p.title_fa} loading="lazy" className="h-full w-full object-contain p-3" />
                    : <Moon className="h-12 w-12 text-honey-hover" aria-hidden />}
                  <span className="absolute right-3 top-3 rounded-full bg-mm-navy px-2.5 py-1 text-[11px] font-bold text-white">{toPersianNum(p.item_count)} قلم</span>
                </div>
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <h3 className="text-base font-black text-mm-text">{p.title_fa}</h3>
                  {p.purpose_fa && <p className="line-clamp-2 text-sm leading-6 text-mm-muted">{p.purpose_fa}</p>}
                  <p className="text-xs text-mm-muted">حداقل سفارش {toPersianNum(p.min_order_qty)} سبد آماده</p>
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#EEF0F3] pt-3">
                    <b className="text-sm text-mm-text">{p.price_minor != null ? formatPrice(p.price_minor) : "قیمت پس از تأیید تأمین"}</b>
                    <Link href={"/packs/" + encodeURIComponent(p.slug)} className="inline-flex items-center gap-1 rounded-lg bg-mm-navy px-3 py-2 text-xs font-bold text-white transition hover:bg-mm-deep">
                      ترکیب و سفارش<ArrowLeft className="h-3.5 w-3.5" aria-hidden /></Link>
                  </div>
                </div>
              </article>))}
            {/* layout-review: with fewer than 3 published packs the row is filled with real next steps, not blank space */}
            {items.length < 3 && ([["پک یلدای خودت را بساز", "اقلام و تعداد را خودت انتخاب کن", "/pack-builder"], ["سفارش عمده‌ی یلدا", "برای سازمان، هیئت یا مراسم؛ پیش‌فاکتور بگیر", "/bulk"]] as const).slice(0, 3 - items.length).map(([t, d, href]) => (
              <Link key={href} href={href} className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-honey-hover/40 bg-honey-tint/40 p-6 text-center transition hover:bg-honey-tint">
                <Moon className="h-10 w-10 text-honey-hover" aria-hidden />
                <b className="text-base font-black text-mm-text">{t}</b>
                <span className="text-sm text-mm-muted">{d}</span>
                <span className="mt-2 inline-flex items-center gap-1 rounded-lg bg-mm-navy px-3 py-2 text-xs font-bold text-white">شروع<ArrowLeft className="h-3.5 w-3.5" aria-hidden /></span>
              </Link>))}
          </div>
        )}
      </section>

      {nuts && nuts.length > 0 && (
        <section aria-labelledby="yalda-nuts" className="rounded-2xl bg-white p-4 ring-1 ring-[#E9EDF2] md:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 id="yalda-nuts" className="text-lg font-black text-mm-text md:text-xl">آجیل و خشکبار برای شب یلدا</h2>
            <Link href={`/category/${NUTS_CATEGORY}`} className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-mm-blue">همه<ArrowLeft className="h-4 w-4" aria-hidden /></Link>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
            {nuts.slice(0, 12).map((p) => <HomeProductCard key={p.id} p={p} />)}
          </div>
        </section>
      )}
    </div>
  );
}
