"use client";
// Homepage «الگوی بازار ایرانی ۶۰» (owner instruction 2026-12-13; Stitch project 11446405534524922375).
// Stitch export: docs/design/stitch-2026-12-13/screens/_5 (desktop), _9 (mobile) on branch design/stitch-export-2026-12-13.
// Layout follows the familiar Iranian-marketplace pattern; all products, prices, images, categories and brands come
// from the real storefront API (useHomeData). Nothing is invented: a section with no real data is not rendered.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Boxes, Building2, ChevronLeft, ChevronRight, LayoutGrid, PackageOpen } from "lucide-react";
import type { Product } from "@/lib/types";
import { normalizeProduct } from "@/lib/api";
import { cn, toPersianNum } from "@/lib/utils";
import { categoryIcon } from "@/components/layout/categoryIcon";
import { HomeProductCard } from "./HomeProductCard";
import { BrandTile } from "./BrandTile";
import { brandLogo } from "@/lib/brand-logos";
import { useHomeData, diversify, dedupe, hasImage, retail, type HomeInitial } from "./HomeSections";

const WRAP = "mx-auto w-full max-w-[1280px] px-3 md:px-6";
const NAVY = "#0A2735", ORANGE = "#FF6D41";

function Rail({ title, href, items, tone = "plain", id }: { title: string; href?: string; items: Product[]; tone?: "plain" | "deal"; id?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * -ref.current.clientWidth * 0.8, behavior: "smooth" });
  if (items.length < 4) return null;
  const deal = tone === "deal";
  return (
    <section id={id} aria-label={title} className={cn("rounded-2xl p-3 md:p-5", deal ? "" : "bg-white ring-1 ring-[#E9EDF2]")} style={deal ? { background: ORANGE } : undefined}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className={cn("text-lg font-black md:text-xl", deal ? "text-white" : "text-mm-text")}>{title}</h2>
        <div className="flex items-center gap-2">
          {href && <Link href={href} className={cn("inline-flex min-h-11 items-center gap-1 px-2 text-sm font-bold", deal ? "text-white" : "text-mm-blue")}>مشاهده همه<ArrowLeft className="h-4 w-4" aria-hidden /></Link>}
          <button type="button" onClick={() => move(-1)} aria-label="قبلی" className="hidden h-10 w-10 items-center justify-center rounded-full bg-white shadow md:inline-flex"><ChevronRight className="h-5 w-5" aria-hidden /></button>
          <button type="button" onClick={() => move(1)} aria-label="بعدی" className="hidden h-10 w-10 items-center justify-center rounded-full bg-white shadow md:inline-flex"><ChevronLeft className="h-5 w-5" aria-hidden /></button>
        </div>
      </div>
      <div ref={ref} className="flex snap-x gap-3 overflow-x-auto pb-1 [scrollbar-width:none]">
        {items.map((p) => <div key={p.id} className="w-[46%] shrink-0 snap-start sm:w-[30%] md:w-[19%] lg:w-[15.5%]"><HomeProductCard p={p} /></div>)}
      </div>
    </section>);
}

function Hero({ slides, photos = [] }: { slides: { title: string; body: string; link: string; label: string; image: string }[]; photos?: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => { if (slides.length < 2) return; const t = setInterval(() => setI((x) => (x + 1) % slides.length), 6000); return () => clearInterval(t); }, [slides.length]);
  const s = slides[i] ?? null;
  return (
    <section aria-label="ویترین" className="relative overflow-hidden rounded-2xl text-white" style={{ background: NAVY }}>
      <div className="grid min-h-[220px] md:min-h-[340px] md:grid-cols-2">
        <div className="order-2 flex flex-col justify-center gap-3 p-6 md:order-1 md:p-10">
          <span className="self-start rounded-full px-3 py-1 text-xs font-bold" style={{ background: "#F2C14E", color: NAVY }}>ویژه‌نامه یلدای ۶۰آنلاین</span>
          <p className="text-2xl font-black leading-[1.5] md:text-4xl">{s?.title || "بازار کامل خانه و دیجیتال با قیمت روشن"}</p>
          {(s?.body || !s) && <p className="max-w-md text-sm leading-7 text-[#C9D6DC] md:text-base">{s?.body || "از کالای دیجیتال و لوازم خانه تا آجیل شب یلدا، از فروشندگان تأییدشده."}</p>}
          <Link href={s?.link || "#deals"} className="inline-flex min-h-11 items-center self-start rounded-xl px-6 text-sm font-bold text-white" style={{ background: ORANGE }}>{s?.label || "مشاهده پیشنهادها"}</Link>
        </div>
        {!s?.image && photos.length === 3 && <div aria-hidden className="order-1 grid grid-cols-3 gap-3 bg-white/5 p-4 md:order-2 md:p-8">{photos.map((src) => <span key={src} className="flex items-center justify-center rounded-2xl bg-white p-3">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={src} alt="" className="max-h-40 w-full object-contain md:max-h-56" /></span>)}</div>}
        {s?.image && <div className="order-1 md:order-2">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={s.image} alt="" className="h-48 w-full object-cover md:h-full" /></div>}
      </div>
      {slides.length > 1 && <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
        {slides.map((_, k) => <button key={k} type="button" onClick={() => setI(k)} aria-label={`اسلاید ${toPersianNum(k + 1)}`} className={cn("h-2 rounded-full transition-all", k === i ? "w-6 bg-white" : "w-2 bg-white/50")} />)}
      </div>}
    </section>);
}

// «پرفروش‌ترین‌ها»: real units sold (backend sort=bestselling counts paid/fulfilling/delivered orders only).
// Shown only when at least BEST_MIN products have real sales; otherwise the rail stays «کالاهای منتخب».
const BEST_MIN = 4;
type BestRows = { items: Parameters<typeof normalizeProduct>[0][]; items_with_sales?: number };
function useBestsellers(): Product[] {
  const [best, setBest] = useState<Product[]>([]);
  useEffect(() => {
    let off = false;
    fetch(`${process.env.NEXT_PUBLIC_API_URL ?? ""}/api/v1/storefront/products?group=family&sort=bestselling&page=1&page_size=24`)
      .then((r) => (r.ok ? (r.json() as Promise<BestRows>) : Promise.reject(new Error(String(r.status)))))
      .then((r) => {
        // Sold items come first; keep only those (never pad with unsold items under a «best-selling» title).
        const sold = r.items.slice(0, Math.max(0, r.items_with_sales ?? 0)).map(normalizeProduct);
        if (!off) setBest(sold);
      })
      .catch(() => {}); // on error the rail simply stays «کالاهای منتخب»
    return () => { off = true; };
  }, []);
  return best;
}

export default function HomeIranian({ initial }: { initial: HomeInitial }) {
  const d = useHomeData(initial, false);
  const bestAll = useBestsellers();
  const blocks = (d.content?.blocks ?? []).filter((b) => b.enabled);
  const slides = blocks.filter((b) => b.type === "hero").map((b) => ({ title: b.title, body: b.body, link: b.link, label: b.button_label, image: b.image_url }));
  const cats = useMemo(() => (d.cats ?? []).filter((c) => c.product_count > 0).sort((a, b) => b.product_count - a.product_count), [d.cats]);
  const buyable = useMemo(() => (d.buyable ?? []).filter((p) => retail(p) && hasImage(p)), [d.buyable]);
  const deals = useMemo(() => buyable.filter((p) => (p.original_price_minor ?? 0) > (p.price_minor ?? 0)), [buyable]);
  const pooled = useMemo(() => (d.pool ?? []).filter((p) => retail(p) && hasImage(p)), [d.pool]);
  const dealRail = useMemo(() => dedupe(deals.length >= 4 ? deals : buyable.length >= 4 ? buyable : pooled, 14), [deals, buyable, pooled]);
  const used = useMemo(() => new Set(dealRail.map((p) => p.id)), [dealRail]);
  const picks = useMemo(() => diversify(pooled, 14, used), [pooled, used]);
  const best = useMemo(() => dedupe(bestAll.filter((p) => retail(p) && hasImage(p)), 14), [bestAll]);
  const showBest = best.length >= BEST_MIN;
  const railCat = cats.find((c) => /دیجیتال|موبایل|digital|mobile/i.test(c.name + c.slug)) ?? cats[0];
  const railItems = useMemo(() => railCat ? dedupe((d.catProducts?.[railCat.slug] ?? []).filter((p) => retail(p) && hasImage(p)), 14) : [], [railCat, d.catProducts]);
  const banners = blocks.filter((b) => b.type === "banner" && b.image_url).slice(0, 4);
  const catBanners = cats.slice(0, 4).map((c) => ({ c, img: (d.catProducts?.[c.slug] ?? []).find(hasImage)?.image_url ?? c.image_url ?? null })).filter((x) => x.img);
  // Owner 2026-12-13: homepage brands only with an official logo (static list or admin-approved logo_url).
  const brands = (d.brands ?? []).filter((b) => brandLogo(b.name) || b.logo_url).sort((a, b) => b.product_count - a.product_count).slice(0, 8);

  return (
    <div dir="rtl" className="bg-white pb-8">
      <div className="py-2 text-center text-xs font-bold text-white md:text-sm" style={{ background: NAVY }}>
        <Link href="/pack-builder" className="hover:underline">جشنواره یلدا — پیشنهادهای ویژه یلدایی برای خرید خانوار و پک‌های مناسبتی</Link>
      </div>
      <div className={cn(WRAP, "flex flex-col gap-6 pt-4 md:gap-8 md:pt-6")}>
        <Hero slides={slides} photos={pooled.slice(0, 3).map((p) => p.image_url!)} />

        <nav aria-label="دسترسی سریع" className="-mx-3 flex gap-4 overflow-x-auto px-3 pb-1 md:mx-0 md:justify-between md:px-0">
          {cats.slice(0, 9).map((c) => { const Icon = categoryIcon(c.slug, c.name); return (
            <Link key={c.slug} href={`/category/${c.slug}`} className="flex w-[76px] shrink-0 flex-col items-center gap-2 text-center text-xs font-bold text-mm-text">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#F3F1EC]"><Icon className="h-7 w-7 text-mm-navy" aria-hidden /></span>{c.name}</Link>); })}
          <Link href="/pack-builder" className="flex w-[76px] shrink-0 flex-col items-center gap-2 text-center text-xs font-bold text-mm-text">
            <span className="flex h-16 w-16 items-center justify-center rounded-full ring-2" style={{ background: "#FDF1CF", ["--tw-ring-color" as string]: "#F2C14E" }}><PackageOpen className="h-7 w-7 text-mm-navy" aria-hidden /></span>پک‌ها</Link>
          <Link href="/bulk" className="flex w-[76px] shrink-0 flex-col items-center gap-2 text-center text-xs font-bold text-mm-text">
            <span className="flex h-16 w-16 items-center justify-center rounded-full ring-2" style={{ background: "#FFE9DF", ["--tw-ring-color" as string]: ORANGE }}><Boxes className="h-7 w-7 text-mm-navy" aria-hidden /></span>خرید عمده</Link>
          <Link href="/search" className="flex w-[76px] shrink-0 flex-col items-center gap-2 text-center text-xs font-bold text-mm-text">
            <span className="flex h-16 w-16 items-center justify-center rounded-full" style={{ background: NAVY }}><LayoutGrid className="h-7 w-7 text-white" aria-hidden /></span>همه</Link>
        </nav>

        <Rail id="deals" tone="deal" title={deals.length >= 4 ? "شگفت‌انگیز شصتی" : "پیشنهادهای امروز"} href="/search?availability=purchasable" items={dealRail} />

        {(banners.length === 4 || catBanners.length === 4) && <section aria-label="بنرها" className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {banners.length === 4
            ? banners.map((b) => <Link key={b.id} href={b.link || "/search"} className="overflow-hidden rounded-2xl bg-[#F3F1EC]">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={b.image_url} alt={b.title} className="aspect-[4/3] w-full object-cover" /><span className="block p-3 text-sm font-bold text-mm-text">{b.title}</span></Link>)
            : catBanners.map(({ c, img }) => <Link key={c.slug} href={`/category/${c.slug}`} className="flex flex-col overflow-hidden rounded-2xl bg-[#F6F4EF]">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={img!} alt={c.name} className="aspect-[4/3] w-full object-contain p-4" /><span className="block p-3 text-sm font-bold text-mm-text">خرید {c.name}</span></Link>)}
        </section>}

        {showBest
          ? <Rail title="پرفروش‌ترین‌ها" href="/search?sort=bestselling" items={best} />
          : <Rail title="کالاهای منتخب" href="/search" items={picks} />}

        <section aria-label="پک‌ها و سفارش عمده" className="grid gap-3 md:grid-cols-2">
          <Link href="/pack-builder" className="flex items-center justify-between gap-4 rounded-2xl p-6" style={{ background: "#FDF1CF" }}>
            <span><span className="block text-lg font-black text-mm-text md:text-xl">پک‌های یلدا و خانوار</span><span className="mt-1 block text-sm text-[#5B4A10]">پک‌های آماده، یا پک خودت را بساز</span></span>
            <span className="inline-flex min-h-11 shrink-0 items-center rounded-xl px-4 text-sm font-bold text-white" style={{ background: NAVY }}>مشاهده پک‌ها</span>
          </Link>
          <Link href="/bulk" className="flex items-center justify-between gap-4 rounded-2xl p-6 text-white" style={{ background: "#004E72" }}>
            <span><span className="block text-lg font-black md:text-xl">سفارش عمده و مراسم</span><span className="mt-1 block text-sm text-[#CFE0E8]">عروسی، افطاری، نذری با قیمت عمده</span></span>
            <span className="inline-flex min-h-11 shrink-0 items-center rounded-xl px-4 text-sm font-bold text-white" style={{ background: ORANGE }}>ثبت درخواست</span>
          </Link>
        </section>

        {railCat && <Rail title={railCat.name} href={`/category/${railCat.slug}`} items={railItems} />}

        {brands.length >= 1 && <section aria-label="برندها">
          <h2 className="mb-3 text-lg font-black text-mm-text md:text-xl">برندها و فروشگاه‌های همکار</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">{brands.map((b) => <BrandTile key={b.name} name={b.name} count={b.product_count} imageUrl={b.image_url} logoUrl={b.logo_url} />)}</div>
        </section>}

        <Link href="/org" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl px-6 py-4 text-white" style={{ background: NAVY }}>
          <span className="flex items-center gap-2 text-sm font-bold md:text-base"><Building2 className="h-5 w-5" aria-hidden />خرید سازمانی دارید؟ وارد درگاه سازمان شوید</span>
          <span className="inline-flex min-h-11 items-center rounded-xl border border-white/60 px-4 text-sm font-bold">ورود به درگاه سازمانی</span>
        </Link>
      </div>
    </div>);
}
