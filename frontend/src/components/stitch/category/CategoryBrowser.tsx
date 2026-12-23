"use client";
// Stitch screen _16 «دسته‌بندی کالاها» (2026-12-13). UI only — same data as components/catalog/CategoryIndex (kept, unchanged):
// taxonomy from /storefront taxonomy (server copy for first HTML + useTaxonomy client fetch), nodes with real products only.
// Names, counts and images (TaxNode.image_url) come from the API; no image → category icon (never a placeholder photo).
import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, Info, LayoutGrid, Package } from "lucide-react";
import type { TaxNode } from "@/lib/storefront";
import { soon, SoonTag, tint, useTaxonomy } from "@/components/layout/MegaMenu";
import { categoryIcon } from "@/components/layout/categoryIcon";
import { cn, toPersianNum } from "@/lib/utils";

function NodeThumb({ node, size }: { node: TaxNode; size: string }) {
  const [failed, setFailed] = useState(false);
  const Icon = categoryIcon(node.slug, node.name_fa);
  return (
    <span className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-white p-1", size)}>
      {node.image_url && !failed
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={node.image_url} alt={node.name_fa} loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-contain" />
        : <Icon className="h-1/2 w-1/2 text-brand-navyLight" strokeWidth={1.5} aria-hidden="true" />}
    </span>
  );
}

export function CategoryBrowser({ initialTree }: { initialTree?: TaxNode[] }) {
  const fetched = useTaxonomy();
  const tree = fetched ?? (initialTree ?? null);
  const [active, setActive] = useState(0);
  const current = tree?.[active];

  return (
    <div className="bg-[#F6F4EF] pb-12" dir="rtl">
      <div className="container-page flex flex-col gap-6 py-6">
        {/* Breadcrumb + title */}
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <nav aria-label="مسیر" className="mb-1 flex items-center gap-1 text-xs leading-5 text-[#304A59]">
              <Link href="/" className="hover:text-[#0A2735]">صفحه اصلی</Link>
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="text-[#0A2735]">دسته‌بندی کالاها</span>
            </nav>
            <h1 className="text-[28px] font-extrabold leading-[38px] text-[#0A2735] md:text-[36px] md:leading-[48px]">دسته‌بندی کالاها</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {tree && tree.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E2DD] bg-white px-4 py-1 text-xs leading-5 tabular-nums text-[#304A59]">
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />{toPersianNum(tree.length)} دسته‌بندی اصلی
              </span>
            )}
            <Link href="/search" className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[#E4E2DD] bg-white px-4 text-xs font-medium text-[#004E72] hover:border-[#0A2735]">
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
          <div className="grid grid-cols-[92px_1fr] gap-3 md:grid-cols-12 md:gap-6">
            {/* Right rail: main categories */}
            <ul aria-label="فهرست دسته‌های اصلی" className="sticky top-24 md:top-40 flex flex-col gap-1 self-start md:col-span-4 md:rounded-[18px] md:border md:border-[#E4E2DD] md:bg-white md:p-2 lg:col-span-3">
              {tree.map((n, i) => {
                const Icon = categoryIcon(n.slug, n.name_fa);
                const on = i === active;
                return (
                  <li key={n.slug}>
                    <button type="button" onClick={() => setActive(i)} aria-pressed={on}
                      className={cn("flex w-full flex-col items-center gap-1.5 rounded-[10px] px-1.5 py-3 text-center text-[11px] leading-5 transition-colors duration-150 md:min-h-11 md:flex-row md:gap-2 md:px-4 md:py-2 md:text-right md:text-[15px] md:font-semibold md:leading-6",
                        on ? "bg-white font-bold text-[#0A2735] ring-2 ring-[#0A2735] md:bg-[#F6F4EF] md:ring-0" : "bg-white text-[#304A59] ring-1 ring-[#E4E2DD] hover:bg-[#F6F4EF] hover:text-[#0A2735] md:ring-0")}>
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl md:h-8 md:w-8 md:rounded-xl" style={{ background: on ? n.color : tint(n.color), color: on ? "#fff" : n.color }}>
                        <Icon className="h-5 w-5 md:h-4 md:w-4" strokeWidth={1.8} aria-hidden="true" /></span>
                      <span className="md:flex-1">{n.name_fa}</span>
                      <span className="hidden text-xs font-medium tabular-nums text-[#304A59] md:inline">{soon(n) ? <SoonTag /> : toPersianNum(n.product_count)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {/* Left panel: sub-categories of the active one */}
            {current && (
              <section aria-labelledby="active-cat-title" className="flex min-w-0 flex-col gap-6 rounded-[18px] border border-[#E4E2DD] bg-white p-3 md:col-span-8 md:p-6 lg:col-span-9">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] p-4" style={{ background: `linear-gradient(120deg, ${tint(current.color, "33")}, ${tint(current.color, "0D")})` }}>
                  <div>
                    <h2 id="active-cat-title" className="text-2xl font-bold leading-[34px] text-[#0A2735]">{current.name_fa}</h2>
                    <p className="mt-1 text-xs leading-5 text-[#304A59]">{soon(current) ? "به‌زودی؛ شماره بگذارید تا خبرتان کنیم" : `${toPersianNum(current.product_count)} کالا در این دسته`}</p>
                  </div>
                  <Link href={`/category/${current.slug}`} className="inline-flex min-h-10 items-center gap-1 rounded-[10px] border border-[#E4E2DD] bg-[#F6F4EF] px-4 py-2 text-xs font-medium text-[#004E72] transition-colors duration-150 hover:bg-[#F2F1EC]">
                    {soon(current) ? "خبرم کن" : "مشاهده همه کالاهای این دسته"}<ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>

                {current.children.length ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {current.children.map((c) => (
                      <div key={c.slug + c.name_fa} className="flex h-full flex-col gap-2 rounded-[14px] border border-[#E4E2DD] bg-[#F6F4EF] p-4 transition-colors duration-150 hover:border-[#0A2735]">
                        <Link href={`/category/${c.slug}`} className="flex items-center gap-4">
                          <NodeThumb node={c} size="h-16 w-16 md:h-20 md:w-20" />
                          <span className="flex min-w-0 flex-col gap-1">
                            <b className="line-clamp-2 text-[15px] font-semibold leading-6 text-[#0A2735]">{c.name_fa}</b>
                            <small className="text-xs leading-5 tabular-nums text-[#304A59]">{soon(c) ? <SoonTag /> : `${toPersianNum(c.product_count)} کالا`}</small>
                          </span>
                        </Link>
                        {c.children.length > 0 && (
                          <ul className="flex flex-wrap gap-1.5 border-t border-warm-beige pt-2" aria-label={`زیرشاخه‌های ${c.name_fa}`}>
                            {/* layout-review: at most 6 chips + «بیشتر» so cards in a row stay similar in height */}
                            {c.children.slice(0, 9).map((s) => (
                              <li key={s.slug}>
                                <Link href={`/category/${s.slug}`} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-white px-2.5 text-[11px] text-brand-navy ring-1 ring-warm-beige hover:ring-brand-navy">
                                  {s.name_fa}{soon(s) ? <SoonTag /> : <span className="tabular-nums text-mm-muted">{toPersianNum(s.product_count)}</span>}
                                </Link>
                              </li>
                            ))}
                            {c.children.length > 9 && (
                              <li><Link href={`/category/${c.slug}`} className="inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold text-[#004E72] hover:underline">
                                {toPersianNum(c.children.length - 9)} زیرشاخهٔ دیگر<ChevronLeft className="h-3 w-3" aria-hidden="true" /></Link></li>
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
                <Link href="/pack-builder" className="flex flex-col gap-3 rounded-[14px] bg-[#F2C14E] p-4 text-[#0A2735] hover:opacity-95 sm:flex-row sm:items-center sm:justify-between md:p-6">
                  <span className="flex items-center gap-3">
                    <Package className="h-7 w-7 shrink-0" strokeWidth={1.6} aria-hidden="true" />
                    <span>
                      <b className="block text-base md:text-lg">پک‌های آماده</b>
                      <small className="text-xs md:text-sm">پک‌های آماده را ببینید، یا پک خودتان را بسازید</small>
                    </span>
                  </span>
                  <span className="inline-flex w-fit items-center gap-1 rounded-[10px] bg-[#0A2735] px-4 py-2 text-xs font-semibold text-white">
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
