"use client";
// Stitch screen _16 «دسته‌بندی کالاها» (2026-12-13). UI only — same data as components/catalog/CategoryIndex (kept, unchanged):
// taxonomy from /storefront taxonomy (server copy for first HTML + useTaxonomy client fetch), nodes with real products only.
// Names, counts and images (TaxNode.image_url) come from the API; no image → category icon (never a placeholder photo).
import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, Info, LayoutGrid, Package } from "lucide-react";
import type { TaxNode } from "@/lib/storefront";
import { useTaxonomy } from "@/components/layout/MegaMenu";
import { categoryIcon } from "@/components/layout/categoryIcon";
import { cn, toPersianNum } from "@/lib/utils";

function NodeThumb({ node, size }: { node: TaxNode; size: string }) {
  const [failed, setFailed] = useState(false);
  const Icon = categoryIcon(node.slug, node.name_fa);
  return (
    <span className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1 ring-1 ring-warm-beige", size)}>
      {node.image_url && !failed
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={node.image_url} alt={node.name_fa} loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-contain" />
        : <Icon className="h-1/2 w-1/2 text-brand-navyLight" strokeWidth={1.5} aria-hidden="true" />}
    </span>
  );
}

export function CategoryBrowser({ initialTree }: { initialTree?: TaxNode[] }) {
  const fetched = useTaxonomy();
  const tree = fetched ?? (initialTree ? initialTree.filter((n) => n.product_count > 0) : null);
  const [active, setActive] = useState(0);
  const current = tree?.[active];

  return (
    <div className="bg-warm-cream pb-12" dir="rtl">
      <div className="container-page space-y-5 py-5 md:space-y-6 md:py-8">
        {/* Breadcrumb + title */}
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <nav aria-label="مسیر" className="mb-2 flex items-center gap-1 text-xs text-mm-muted">
              <Link href="/" className="hover:text-brand-navyLight">صفحه اصلی</Link>
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="font-bold text-brand-navy">دسته‌بندی کالاها</span>
            </nav>
            <h1 className="text-2xl font-black text-brand-navy md:text-3xl">دسته‌بندی کالاها</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {tree && tree.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-mm-muted ring-1 ring-warm-beige">
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />{toPersianNum(tree.length)} دسته‌بندی اصلی
              </span>
            )}
            <Link href="/search" className="inline-flex min-h-9 items-center gap-1 rounded-full bg-brand-navy px-3.5 text-xs font-bold text-white hover:bg-brand-navyLight">
              همهٔ کالاها<ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {tree === null ? (
          <div className="grid grid-cols-[92px_1fr] gap-3 md:grid-cols-[17rem_1fr] md:gap-6">
            <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-20 rounded-xl md:h-12" />)}</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-24 rounded-xl" />)}</div>
          </div>
        ) : !tree.length ? (
          <div className="rounded-xl border border-warm-beige bg-white p-8 text-center text-mm-muted">هنوز دسته‌ای با کالای واقعی ثبت نشده است.</div>
        ) : (
          <div className="grid grid-cols-[92px_1fr] gap-3 md:grid-cols-[17rem_1fr] md:gap-6">
            {/* Right rail: main categories */}
            <ul aria-label="فهرست دسته‌های اصلی" className="sticky top-24 md:top-40 space-y-1.5 self-start md:rounded-xl md:border md:border-warm-beige md:bg-white md:p-2.5 md:shadow-sm">
              {tree.map((n, i) => {
                const Icon = categoryIcon(n.slug, n.name_fa);
                const on = i === active;
                return (
                  <li key={n.slug}>
                    <button type="button" onClick={() => setActive(i)} aria-pressed={on}
                      className={cn("flex w-full flex-col items-center gap-1.5 rounded-xl px-1.5 py-3 text-center text-[11px] leading-5 transition md:min-h-12 md:flex-row md:gap-3 md:rounded-lg md:px-3 md:py-2 md:text-right md:text-sm",
                        on ? "bg-brand-navy font-bold text-white shadow-sm" : "bg-white text-brand-navy ring-1 ring-warm-beige hover:bg-warm-peach md:ring-0")}>
                      <Icon className={cn("h-5 w-5 shrink-0", on ? "text-[#F2C14E]" : "text-brand-navyLight")} strokeWidth={1.6} aria-hidden="true" />
                      <span className="md:flex-1">{n.name_fa}</span>
                      <span className={cn("hidden rounded-full px-2 text-[11px] tabular-nums md:inline", on ? "bg-white/15 text-white" : "bg-warm-cream text-mm-muted")}>{toPersianNum(n.product_count)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {/* Left panel: sub-categories of the active one */}
            {current && (
              <section aria-labelledby="active-cat-title" className="min-w-0 space-y-5 rounded-xl border border-warm-beige bg-white p-4 shadow-sm md:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 id="active-cat-title" className="text-lg font-black text-brand-navy md:text-xl">{current.name_fa}</h2>
                    <p className="mt-0.5 text-xs text-mm-muted">{toPersianNum(current.product_count)} کالا در این دسته</p>
                  </div>
                  <Link href={`/category/${current.slug}`} className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-brand-navy px-3.5 text-xs font-bold text-brand-navy hover:bg-brand-navy hover:text-white">
                    مشاهده همه کالاهای این دسته<ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>

                {current.children.length ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {current.children.map((c) => (
                      <div key={c.slug} className="flex h-full flex-col gap-2 rounded-xl border border-warm-beige bg-warm-cream p-3 transition hover:border-brand-navy">
                        <Link href={`/category/${c.slug}`} className="flex items-center gap-3">
                          <NodeThumb node={c} size="h-16 w-16 md:h-20 md:w-20" />
                          <span className="flex min-w-0 flex-col gap-1">
                            <b className="line-clamp-2 text-sm text-brand-navy">{c.name_fa}</b>
                            <small className="text-xs tabular-nums text-mm-muted">{toPersianNum(c.product_count)} کالا</small>
                          </span>
                        </Link>
                        {c.children.length > 0 && (
                          <ul className="flex flex-wrap gap-1.5 border-t border-warm-beige pt-2" aria-label={`زیرشاخه‌های ${c.name_fa}`}>
                            {/* layout-review: at most 6 chips + «بیشتر» so cards in a row stay similar in height */}
                            {c.children.slice(0, 6).map((s) => (
                              <li key={s.slug}>
                                <Link href={`/category/${s.slug}`} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-white px-2.5 text-[11px] text-brand-navy ring-1 ring-warm-beige hover:ring-brand-navy">
                                  {s.name_fa}<span className="tabular-nums text-mm-muted">{toPersianNum(s.product_count)}</span>
                                </Link>
                              </li>
                            ))}
                            {c.children.length > 6 && (
                              <li><Link href={`/category/${c.slug}`} className="inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold text-[#004E72] hover:underline">
                                {toPersianNum(c.children.length - 6)} زیرشاخهٔ دیگر<ChevronLeft className="h-3 w-3" aria-hidden="true" /></Link></li>
                            )}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <Link href={`/category/${current.slug}`} className="flex flex-col items-center gap-3 rounded-xl bg-warm-cream px-4 py-10 text-center hover:bg-warm-peach">
                    <NodeThumb node={current} size="h-20 w-20" />
                    <b className="text-sm text-brand-navy">مشاهدهٔ همهٔ کالاهای {current.name_fa}</b>
                    <small className="text-xs text-mm-muted">{toPersianNum(current.product_count)} کالای واقعی در این دسته</small>
                  </Link>
                )}

                {/* Packs entry (route /packs exists; no invented occasion copy) */}
                <Link href="/pack-builder" className="flex flex-col gap-3 rounded-xl bg-[#F2C14E] p-4 text-brand-navy hover:opacity-95 sm:flex-row sm:items-center sm:justify-between md:p-5">
                  <span className="flex items-center gap-3">
                    <Package className="h-7 w-7 shrink-0" strokeWidth={1.6} aria-hidden="true" />
                    <span>
                      <b className="block text-base md:text-lg">پک‌های آماده</b>
                      <small className="text-xs md:text-sm">پک‌های آماده را ببینید، یا پک خودتان را بسازید</small>
                    </span>
                  </span>
                  <span className="inline-flex w-fit items-center gap-1 rounded-lg bg-brand-navy px-3.5 py-2 text-xs font-bold text-white">
                    مشاهده پک‌ها<ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </span>
                </Link>
              </section>
            )}
          </div>
        )}

        <p className="flex items-center gap-1.5 text-[11px] text-mm-muted"><Info className="h-4 w-4 shrink-0 text-brand-navyLight" aria-hidden="true" />قیمت‌ها فقط از پیشنهادهای تأییدشدهٔ فروشندگان نمایش داده می‌شود.</p>
      </div>
    </div>
  );
}
