"use client";
import { useState } from "react";
import type { TaxNode } from "@/lib/storefront";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, Info, LayoutGrid, Search } from "lucide-react";
import { useTaxonomy } from "@/components/layout/MegaMenu";
import { categoryIcon } from "@/components/layout/categoryIcon";
import { cn, toPersianNum } from "@/lib/utils";

// Real taxonomy only: a node appears when at least one REAL product sits under it.
// Visual language: Stitch 74/75 (breadcrumb band, white rounded-xl cards, navy active state, honey hover).
// Layout: right rail of main categories, subcategory tiles beside it — same on app and desktop.
/** `initialTree` = server-fetched taxonomy (app/category/page.tsx) so names and links are in the first HTML (SEO);
 *  same filter as useTaxonomy (nodes with real products only). Without it, the client fetch runs as before. */
export function CategoryIndex({ initialTree }: { initialTree?: TaxNode[] }) {
  const fetched = useTaxonomy();
  const tree = fetched ?? (initialTree ? initialTree.filter((n) => n.product_count > 0) : null);
  const [active, setActive] = useState(0);
  const current = tree?.[active];
  return (
    <div className="bg-mm-bg pb-10" dir="rtl">
      <div className="border-b border-line bg-white">
        <div className="container-page flex flex-col gap-3 py-4 md:flex-row md:items-center md:justify-between">
          <nav aria-label="مسیر" className="flex items-center gap-1.5 text-xs text-mm-muted">
            <Link href="/" className="hover:text-mm-blue">شصت‌آنلاین</Link><ChevronLeft className="h-3.5 w-3.5" /><span className="font-bold text-mm-text">دسته‌بندی‌ها</span>
          </nav>
          <form role="search" action="/search" className="relative w-full md:w-96">
            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-mm-muted" />
            <input name="q" aria-label="جستجوی کالا" placeholder="جستجوی کالا، برند یا کد کالا"
              className="h-12 w-full rounded-xl bg-mm-bg pl-4 pr-11 text-sm text-mm-text ring-1 ring-line placeholder:text-mm-muted focus:bg-white focus:outline-none focus:ring-2 focus:ring-mm-blue md:h-11" />
          </form>
        </div>
      </div>

      <div className="container-page space-y-4 py-4 md:space-y-6 md:py-6">
        <div className="flex flex-col gap-3 rounded-xl bg-gradient-to-l from-mm-blue to-mm-navy p-5 text-white md:flex-row md:items-end md:justify-between md:border md:border-line md:bg-none md:bg-white md:text-mm-text md:shadow-sm">
          <div>
            <h1 className="text-[22px] font-black md:text-2xl">دسته‌بندی کالاها</h1>
            <p className="mt-1 text-xs text-white/80 md:text-sm md:text-mm-muted">ساختار دسته‌ها از کالاهای واقعی کاتالوگ ساخته شده است؛ دستهٔ بدون کالا نمایش داده نمی‌شود.</p>
          </div>
          {tree && tree.length > 0 && <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold md:bg-mm-bg md:text-mm-muted">
            <LayoutGrid className="h-3.5 w-3.5" />{toPersianNum(tree.length)} دستهٔ اصلی</span>}
        </div>

        {tree === null ? (
          <div className="grid grid-cols-[96px_1fr] gap-3 md:grid-cols-[17rem_1fr] md:gap-6">
            <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-20 rounded-xl md:h-12" />)}</div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton h-28 rounded-xl" />)}</div>
          </div>
        ) : !tree.length ? (
          <div className="rounded-xl border border-line bg-white p-8 text-center text-mm-muted">هنوز دسته‌ای با کالای واقعی ثبت نشده است.</div>
        ) : (
          <div className="grid grid-cols-[92px_1fr] gap-3 md:grid-cols-[17rem_1fr] md:gap-6">
            <ul className="sticky top-24 space-y-1.5 self-start md:rounded-xl md:border md:border-line md:bg-white md:p-3 md:shadow-sm" aria-label="دسته‌های اصلی">
              {tree.map((n, i) => {
                const Icon = categoryIcon(n.slug, n.name_fa);
                const on = i === active;
                return <li key={n.slug}>
                  <button type="button" onClick={() => setActive(i)} aria-pressed={on}
                    className={cn("flex w-full flex-col items-center gap-1.5 rounded-xl px-1.5 py-3 text-center text-[11px] leading-5 transition md:min-h-11 md:flex-row md:gap-3 md:rounded-lg md:px-3 md:py-2 md:text-right md:text-sm",
                      on ? "bg-mm-navy font-bold text-white shadow-sm" : "bg-white text-mm-text ring-1 ring-line hover:bg-honey-tint md:ring-0")}>
                    <Icon className={cn("h-5 w-5 shrink-0", !on && "text-mm-blue")} strokeWidth={1.6} />
                    <span className="md:flex-1">{n.name_fa}</span>
                    <span className={cn("hidden text-[11px] tabular-nums md:inline", on ? "text-white/70" : "text-mm-muted")}>{toPersianNum(n.product_count)}</span>
                  </button></li>;
              })}
            </ul>

            {current && <section aria-labelledby="cat-current" className="min-w-0 rounded-xl border border-line bg-white p-4 shadow-sm md:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 id="cat-current" className="text-base font-black text-mm-text md:text-lg">{current.name_fa}</h2>
                <Link href={`/category/${current.slug}`} className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-mm-navy px-3.5 text-xs font-bold text-white hover:bg-mm-blue">
                  همهٔ {toPersianNum(current.product_count)} کالا<ArrowLeft className="h-3.5 w-3.5" /></Link>
              </div>
              {current.children.length ? (
                <div className="space-y-6">
                  {current.children.map((c) => {
                    const Icon = categoryIcon(c.slug, c.name_fa);
                    return <div key={c.slug}>
                      <Link href={`/category/${c.slug}`} className="group mb-3 flex items-center gap-3 rounded-xl bg-mm-bg p-3 hover:bg-honey-tint">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white text-mm-blue shadow-sm">{c.cover_image_url
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={c.cover_image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
                          : <Icon className="h-5 w-5" strokeWidth={1.6} />}</span>
                        <span className="flex-1"><b className="block text-sm text-mm-text">{c.name_fa}</b><small className="text-[11px] text-mm-muted">{toPersianNum(c.product_count)} کالا</small></span>
                        <ArrowLeft className="h-4 w-4 text-mm-muted transition group-hover:-translate-x-0.5 group-hover:text-mm-blue" />
                      </Link>
                      {c.children.length > 0 && <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                        {c.children.map((s) => <Link key={s.slug} href={`/category/${s.slug}`}
                          className="flex min-h-12 items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs text-mm-text ring-1 ring-line hover:bg-honey-tint hover:ring-honey">
                          <span className="line-clamp-2">{s.name_fa}</span><span className="text-[10px] tabular-nums text-mm-muted">{toPersianNum(s.product_count)}</span></Link>)}
                      </div>}
                    </div>;
                  })}
                </div>
              ) : (
                <Link href={`/category/${current.slug}`} className="flex flex-col items-center gap-3 rounded-xl bg-mm-bg px-4 py-10 text-center hover:bg-honey-tint">
                  {(() => { const Icon = categoryIcon(current.slug, current.name_fa); return <span className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl bg-white text-mm-blue shadow-sm">{current.cover_image_url
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={current.cover_image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
                    : <Icon className="h-8 w-8" strokeWidth={1.4} />}</span>; })()}
                  <b className="text-sm text-mm-text">مشاهدهٔ همهٔ کالاهای {current.name_fa}</b>
                  <small className="text-xs text-mm-muted">{toPersianNum(current.product_count)} کالای واقعی در این دسته</small>
                </Link>
              )}
            </section>}
          </div>
        )}

        <p className="flex items-center gap-1.5 text-[11px] text-mm-muted"><Info className="h-4 w-4 shrink-0 text-mm-blue" />قیمت‌ها فقط از پیشنهادهای تأییدشدهٔ فروشندگان نمایش داده می‌شود.</p>
      </div>
    </div>
  );
}
