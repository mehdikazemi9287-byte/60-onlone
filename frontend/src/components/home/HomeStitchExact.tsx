"use client";
// Homepage body built one-to-one from Stitch export _5 (desktop 1440) and _9 (mobile 390), owner 2026-12-13:
// «صفحه‌ی اول باید دقیقاً مثل استیچ باشد». Structure, spacing, sizes, colours, radii and order follow the Stitch
// Tailwind markup (tokens: tailwind.config.ts «st-*»); Material Symbols are replaced by lucide icons of the same size.
// Only the data differs: products, prices, categories and brands come from the real storefront (useHomeData, same
// selection logic as HomeIranian.tsx, which is kept). A discount / old price is shown only when the API gives a real
// original price; there is no real deal end time, so the countdown box is not rendered. Decorative photos
// (hero + 4 campaign banners) are the Stitch images in /public/stitch/home; CMS hero/banner blocks take priority.
// Global header/footer (SiteHeader/SiteFooter, incl. the navy promo strip) are not part of this component.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { LayoutGrid as Apps, ChevronLeft, ChevronRight, Building2 as Building, Flame, Package, ShoppingBasket, Sparkles, TrendingUp } from "lucide-react";
import type { Product } from "@/lib/types";
import { AddRetail } from "./AddRetail";
import { normalizeProduct } from "@/lib/api";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";
import { categoryIcon } from "@/components/layout/categoryIcon";
import { brandLogo } from "@/lib/brand-logos";
import { useHomeData, dedupe, hasImage, retail, retailPack, type HomeInitial } from "./HomeSections";
import { useGoodImages } from "@/lib/imageQuality";
import type { PackDetail } from "@/lib/storefront";
import { DAILY_CATEGORIES, DEFAULT_PACK_TITLE, PARTNER_BRANDS, currentSeason, isMarginal, leadFirst, pickRow, type Season } from "./homeMerch";

const IMG = "/stitch/home";
const norm = (s: string) => s.replace(/[‌\s]+/g, " ").replace(/ي/g, "ی").replace(/ك/g, "ک").trim();

// ── product card (Stitch article: white card, warm square photo, 2-line title, badge + old price, price) ──
function Card({ p, deal = false, className }: { p: Product; deal?: boolean; className?: string }) {
  const price = p.purchasable && p.price_minor ? p.price_minor : null;
  const old = price && p.original_price_minor && p.original_price_minor > price ? p.original_price_minor : null;
  const pct = old && price ? Math.round((1 - price / old) * 10000) / 100 : 0;
  return (
    <article className={cn("flex flex-col justify-between gap-1 rounded-st bg-white p-2 text-st-navy", !deal && "border border-st-border", className)}>
      <Link href={`/products/${p.slug}`} className="flex flex-col gap-1">
        <span className="flex aspect-square items-center justify-center overflow-hidden rounded-st-sm bg-st-bg p-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.image_url!} alt={p.name} loading="lazy" decoding="async" className="h-full w-full object-contain" />
        </span>
        <h3 className={cn("line-clamp-2 text-st-body-sm text-st-navy", deal && "min-h-[40px]")}>{p.name}</h3>
      </Link>
      <div className="flex flex-col gap-1">
        {deal && <div className="flex min-h-4 items-center justify-between">
          {pct > 0 && <span className="rounded-st-sm bg-st-error px-1 text-st-label-sm tabular-nums text-white">{toPersianNum(pct)}٪</span>}
          {old && <span className="text-st-body-sm tabular-nums text-st-muted line-through">{formatPrice(old).replace(" تومان", "")}</span>}
        </div>}
        {price
          ? <span className={cn("text-st-label-lg tabular-nums text-st-navy", deal && "text-left")}>{p.price_from ? "از " : ""}{formatPrice(price)}</span>
          : <Link href={`/requests/new?slug=${encodeURIComponent(p.slug)}&quantity=1`} className="text-st-label-sm text-st-blue hover:text-st-navy">قیمت پس از استعلام</Link>}
      {price && <AddRetail product={p} />}
      </div>
    </article>);
}

// ── horizontal track: desktop shows `cols` cards like the Stitch grid, extra cards scroll; mobile w-36 cards ──
export function Track({ items, cols, deal = false, arrows = false }: { items: Product[]; cols: 6 | 7; deal?: boolean; arrows?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth, behavior: "smooth" });
  const basis = cols === 7 ? "md:w-[calc((100%-48px)/7)]" : "md:w-[calc((100%-40px)/6)]";
  return (
    <div className="relative flex min-w-0 flex-1 items-center">
      <div ref={ref} className="flex w-full snap-x items-stretch gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((p) => <Card key={p.id} p={p} deal={deal} className={cn("w-36 shrink-0 snap-start", basis)} />)}
      </div>
      {arrows && items.length > cols && <>
        <button type="button" onClick={() => move(1)} aria-label="قبلی" className="absolute -right-3 hidden h-8 w-8 items-center justify-center rounded-full border border-st-border bg-white text-st-navy hover:border-st-navy md:inline-flex"><ChevronRight className="h-[18px] w-[18px]" /></button>
        <button type="button" onClick={() => move(-1)} aria-label="بعدی" className="absolute -left-3 hidden h-8 w-8 items-center justify-center rounded-full border border-st-border bg-white text-st-navy hover:border-st-navy md:inline-flex"><ChevronLeft className="h-[18px] w-[18px]" /></button>
      </>}
    </div>);
}

export function BoxRail({ id, title, icon, href, items, cols }: { id: string; title: string; icon?: ReactNode; href: string; items: Product[]; cols: 6 | 7 }) {
  if (items.length < 4) return null;
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex flex-col gap-4 rounded-st-lg border border-st-border bg-white p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1">{icon}<h2 id={`${id}-title`} className="text-st-h-md text-st-navy">{title}</h2></div>
        <Link href={href} className="inline-flex items-center gap-1 text-st-label-sm text-st-blue hover:text-st-navy">مشاهده همه<ChevronLeft className="h-4 w-4" /></Link>
      </div>
      <Track items={items} cols={cols} />
    </section>);
}

type Slide = { title: string; body: string; link: string; label: string; image: string };
export function Hero({ slides }: { slides: Slide[] }) {
  const [i, setI] = useState(0);
  useEffect(() => { if (slides.length < 2) return; const t = setInterval(() => setI((x) => (x + 1) % slides.length), 6000); return () => clearInterval(t); }, [slides.length]);
  const s = slides[i];
  const title = s?.title || "بازار آنلاین کالاهای روزانه‌ی خانه";
  const img = s?.image || `${IMG}/hero.webp`;
  return (
    <section aria-label="اسلایدر اصلی" className="relative flex flex-col overflow-hidden rounded-st-lg bg-st-navy text-white md:grid md:min-h-[340px] md:grid-cols-12 md:items-stretch">
      <div className="relative h-44 w-full md:order-2 md:col-span-6 md:h-auto md:min-h-[340px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={img} alt={s?.image ? s.title : ""} className="absolute inset-0 h-full w-full object-cover" />
      </div>
      <div className="flex flex-col justify-center gap-2 p-4 pb-8 md:order-1 md:col-span-6 md:gap-4 md:p-8">
        <div className="flex items-center"><span className="rounded-full bg-st-yellow px-2 py-1 text-st-label-sm text-st-navy md:px-4">خرید روزانه از ۶۰آنلاین</span></div>
        <p className="text-balance text-st-display-m text-white md:text-st-display">{title}</p>
        {s?.body && <p className="max-w-md text-st-body text-white/80">{s.body}</p>}
        <div><Link href={s?.link || "#amazing-deals"} className="inline-flex items-center justify-center rounded-st bg-st-orange px-6 py-2 text-st-label-lg text-st-navy hover:opacity-90 md:px-8">{s?.label || "مشاهده پیشنهادها"}</Link></div>
      </div>
      {slides.length > 1 && <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-st-navy px-2 py-1 md:bottom-4">
        {slides.map((_, k) => <button key={k} type="button" onClick={() => setI(k)} aria-label={`اسلاید ${toPersianNum(k + 1)}`}
          className={cn("h-2 rounded-full transition-colors", k === i ? "w-6 bg-st-orange" : "w-2 bg-st-border opacity-70")} />)}
      </div>}
    </section>);
}

// «پرفروش‌ترین‌ها»: real units sold only (same rule and endpoint as HomeIranian).
const BEST_MIN = 4;
type BestRows = { items: Parameters<typeof normalizeProduct>[0][]; items_with_sales?: number };
function useBestsellers(): Product[] {
  const [best, setBest] = useState<Product[]>([]);
  useEffect(() => {
    let off = false;
    fetch(`${process.env.NEXT_PUBLIC_API_URL ?? ""}/api/v1/storefront/products?group=family&sort=bestselling&page=1&page_size=24`)
      .then((r) => (r.ok ? (r.json() as Promise<BestRows>) : Promise.reject(new Error(String(r.status)))))
      .then((r) => { if (!off) setBest(r.items.slice(0, Math.max(0, r.items_with_sales ?? 0)).map(normalizeProduct)); })
      .catch(() => {});
    return () => { off = true; };
  }, []);
  return best;
}

// Row sources fetched from the same public storefront endpoint (no session → personal prices only).
type Rows = { items: Parameters<typeof normalizeProduct>[0][] };
const list = (qs: string): Promise<Product[]> =>
  fetch(`${process.env.NEXT_PUBLIC_API_URL ?? ""}/api/v1/storefront/products?group=family&sort=relevance&${qs}`)
    .then((r) => (r.ok ? (r.json() as Promise<Rows>) : Promise.reject(new Error(String(r.status))))).then((r) => r.items.map(normalizeProduct)).catch(() => []);
type Merch = { season: Product[]; lead: Product[]; partners: Record<string, Product[]>; daily: Product[] };
function useMerch(cats: { slug: string; name: string }[], season: Season | null): Merch | null {
  const [m, setM] = useState<Merch | null>(null);
  const key = cats.map((c) => c.slug).join(",") + "|" + (season?.key ?? "");
  useEffect(() => {
    if (!cats.length) return;
    let off = false;
    const seasonCats = season ? cats.filter((c) => season.cats.test(`${c.name} ${c.slug}`)).slice(0, 4) : [];
    const dailyCats = cats.filter((c) => DAILY_CATEGORIES.test(`${c.name} ${c.slug}`) && !isMarginal({ name: "", category: { name: c.name, slug: c.slug } } as Product)).slice(0, 6);
    const enc = encodeURIComponent;
    Promise.all([
      Promise.all(seasonCats.map((c) => list(`page=1&page_size=24&category=${enc(c.slug)}`))).then((l) => l.flat()),
      season?.leadBrand ? list(`page=1&page_size=12&brand=${enc(season.leadBrand)}`).then((l) => l.filter((p) => !seasonCats.length || seasonCats.some((c) => c.slug === p.category?.slug))) : Promise.resolve([]),
      Promise.all(PARTNER_BRANDS.map((b) => list(`page=1&page_size=8&brand=${enc(b)}`))).then((l) => Object.fromEntries(PARTNER_BRANDS.map((b, i) => [b, l[i]]))),
      Promise.all(dailyCats.map((c) => list(`page=1&page_size=12&category=${enc(c.slug)}`))).then((l) => l.flat()),
    ]).then(([seasonItems, lead, partners, daily]) => { if (!off) setM({ season: seasonItems, lead, partners, daily }); });
    return () => { off = true; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return m;
}

/** CMS «home_section» block for a row: disabled → row hidden; body = product slugs to pin (one per line). */
function useRowConfig(blocks: { type: string; key?: string; enabled: boolean; body: string }[]) {
  return (k: string) => {
    const b = blocks.find((x) => x.type === "home_section" && x.key === k);
    return { hidden: !!b && !b.enabled, pins: (b?.body ?? "").split(/[\s,،]+/).map((x) => x.trim()).filter(Boolean) };
  };
}

function PackTile({ p, good }: { p: PackDetail; good: Set<string> | null }) {
  const img = p.cover_image_url || p.image_url || p.items.find((i) => i.image_url && (!good || good.has(i.image_url)))?.image_url || null;
  return (
    <Link href="/pack-builder" className="flex w-36 shrink-0 snap-start flex-col justify-between gap-1 rounded-st border border-st-border bg-white p-2 text-st-navy md:w-[calc((100%-40px)/6)]">
      <span className="flex aspect-square items-center justify-center overflow-hidden rounded-st-sm bg-st-bg p-1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {img ? <img src={img} alt={p.title_fa} loading="lazy" className="h-full w-full object-contain" /> : <ShoppingBasket className="h-10 w-10 text-st-muted" aria-hidden />}
      </span>
      <h3 className="line-clamp-2 text-st-body-sm text-st-navy">{p.title_fa}</h3>
      <span className="text-st-body-sm text-st-muted">{toPersianNum(p.item_count)} قلم{p.household_size ? ` · ${toPersianNum(p.household_size)} نفر` : ""}</span>
      {p.availability === "purchasable" && p.price_minor ? <span className="text-st-label-lg tabular-nums text-st-navy">{formatPrice(p.price_minor)}</span>
        : <span className="text-st-label-sm text-st-blue">قیمت پس از استعلام</span>}
    </Link>);
}

const QUICK = "flex w-16 shrink-0 flex-col items-center gap-1 text-center md:w-auto";
const CIRCLE = "inline-flex h-12 w-12 items-center justify-center rounded-full md:h-14 md:w-14";

export default function HomeStitchExact({ initial }: { initial: HomeInitial }) {
  const d = useHomeData(initial, false);
  const bestAll = useBestsellers();
  const blocks = (d.content?.blocks ?? []).filter((b) => b.enabled);
  const slides: Slide[] = blocks.filter((b) => b.type === "hero").map((b) => ({ title: b.title, body: b.body, link: b.link, label: b.button_label, image: b.image_url }));
  const cats = useMemo(() => (d.cats ?? []).filter((c) => c.product_count > 0).sort((a, b) => b.product_count - a.product_count), [d.cats]);
  const season = currentSeason();
  const row = useRowConfig(d.content?.blocks ?? []);
  const merch = useMerch(cats, season);
  const all = useMemo(() => [...(d.pool ?? []), ...(d.buyable ?? []), ...Object.values(d.catProducts ?? {}).flat(), ...(merch ? [...merch.season, ...merch.lead, ...Object.values(merch.partners).flat(), ...merch.daily] : [])], [d.pool, d.buyable, d.catProducts, merch]);
  const good = useGoodImages(all.map((p) => p.image_url));
  const bySlug = useMemo(() => new Map(all.map((p) => [p.slug, p])), [all]);
  const pinsOf = (k: string) => row(k).pins.map((sl) => bySlug.get(sl)).filter((p): p is Product => !!p);
  const bestIds = useMemo(() => new Set(bestAll.map((p) => p.id)), [bestAll]);
  const buyable = useMemo(() => (d.buyable ?? []).filter((p) => retail(p) && hasImage(p)), [d.buyable]);
  const deals = useMemo(() => buyable.filter((p) => (p.original_price_minor ?? 0) > (p.price_minor ?? 0)), [buyable]);
  const realDeals = deals.length >= 4;
  // (الف) season row: lead brand first, then the season's categories; outside a season → real deals / today's offers
  const seasonRow = useMemo(() => {
    if (!season || !merch) return [];
    const lead = pickRow(leadFirst(merch.lead, season.leadBrand), 6, { good, best: bestIds, pins: pinsOf(season.key) });
    return [...lead, ...pickRow(merch.season, 14 - lead.length, { good, best: bestIds, skip: new Set(lead.map((p) => p.id)) })];
  }, [season, merch, good, bestIds, bySlug]); // eslint-disable-line react-hooks/exhaustive-deps
  const bandItems = seasonRow.length >= 4 ? seasonRow : pickRow(realDeals ? deals : buyable.length >= 4 ? buyable : d.pool ?? [], 14, { good, best: bestIds, pins: pinsOf("today") });
  const bandTitle = seasonRow.length >= 4 ? season!.rowTitle : realDeals ? "شگفت‌انگیز شصتی" : "پیشنهادهای امروز";
  const used = new Set(bandItems.map((p) => p.id));
  // (ب) ready packs: season packs first
  const packs = useMemo(() => {
    const ps = (d.packs ?? []).filter(retailPack);
    return season ? [...ps.filter((p) => season.packs.test(`${p.occasion ?? ""} ${p.title_fa}`)), ...ps.filter((p) => !season.packs.test(`${p.occasion ?? ""} ${p.title_fa}`))] : ps;
  }, [d.packs, season]);
  const packGood = useGoodImages(packs.flatMap((p) => p.items.map((i) => i.image_url)));
  // (ج) partner brands: max 2 items each, in PARTNER_BRANDS order
  const partnerRow = useMemo(() => {
    if (!merch) return [];
    const out: Product[] = [...pinsOf("partners")];
    for (const b of PARTNER_BRANDS) out.push(...pickRow(merch.partners[b] ?? [], 2, { good, best: bestIds, skip: new Set([...used, ...out.map((p) => p.id)]) }));
    return out;
  }, [merch, good, bestIds, bySlug, bandItems]); // eslint-disable-line react-hooks/exhaustive-deps
  // (د) daily needs with category variety
  const dailyRow = useMemo(() => merch ? pickRow(merch.daily, 14, { good, best: bestIds, pins: pinsOf("daily"), skip: new Set([...used, ...partnerRow.map((p) => p.id)]) }) : [], [merch, good, bestIds, partnerRow, bySlug]); // eslint-disable-line react-hooks/exhaustive-deps
  const best = useMemo(() => dedupe(bestAll.filter((p) => retail(p) && hasImage(p) && !isMarginal(p)), 14), [bestAll]);
  const showBest = best.length >= BEST_MIN;
  // (ه) digital/mobile only with ≥4 photographed items (quote-only allowed)
  const railCat = cats.find((c) => /دیجیتال|موبایل|digital|mobile/i.test(c.name + c.slug));
  const railItems = useMemo(() => railCat ? dedupe([...pinsOf("digital"), ...(d.catProducts?.[railCat.slug] ?? [])].filter((p) => retail(p) && hasImage(p) && (!good || good.has(p.image_url!))), 14) : [], [railCat, d.catProducts, good, bySlug]); // eslint-disable-line react-hooks/exhaustive-deps
  const catFor = (re: RegExp) => cats.find((c) => re.test(c.name + " " + c.slug));
  const cmsBanners = blocks.filter((b) => b.type === "banner" && b.image_url).slice(0, 4);
  const campaigns = cmsBanners.length === 4
    ? cmsBanners.map((b) => ({ key: b.id, href: b.link || "/search", img: b.image_url, alt: b.title, title: b.title }))
    : [
      { key: "living", img: `${IMG}/campaign-living.webp`, alt: "دکوراسیون آرام خانه", title: "چیدمان آرام نشیمن", re: /خانه|دکور|home|decor/i, q: "دکوراسیون" },
      { key: "yalda", img: `${IMG}/campaign-yalda.webp`, alt: "آجیل و خشکبار یلدا", title: "پذیرایی تازه شب یلدا", href: "/yalda" },
      { key: "grocery", img: `${IMG}/campaign-grocery.webp`, alt: "سبد خواروبار خانوار", title: "تأمین مایحتاج ماهانه", re: /سوپرمارکت|خواربار|اساسی|grocery|supermarket/i, q: "خواربار" },
      { key: "skin", img: `${IMG}/campaign-skin.webp`, alt: "مراقبت پوست و زیبایی", title: "مراقبت روزانه پوست", re: /آرایش|بهداشت|پوست|beauty|cosmetic/i, q: "مراقبت پوست" },
    ].map((c) => { const cat = c.re ? catFor(c.re) : undefined; return { ...c, href: c.href ?? (cat ? `/category/${cat.slug}` : `/search?q=${encodeURIComponent(c.q ?? "")}`) }; });
  const apiBrands = new Map((d.brands ?? []).map((b) => [norm(b.name), b as typeof b & { logo_url?: string | null }]));
  const partners = PARTNER_BRANDS.map((name) => ({ name, logo: brandLogo(name)?.src ?? apiBrands.get(norm(name))?.logo_url ?? null }));

  return (
    <div dir="rtl" className="bg-white font-sans text-st-navy antialiased">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 py-4">
        {/* (3) hero slider */}
        <Hero slides={slides} />

        {/* (4) 12 round quick-access icons: 9 real categories + پک‌ها / خرید عمده / همه */}
        <nav aria-label="دسترسی سریع دسته‌ها" className="-mx-4 flex items-start gap-4 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-12 md:gap-2 md:overflow-visible md:px-0 md:py-2">
          {cats.slice(0, 9).map((c) => { const Icon = categoryIcon(c.slug, c.name); return (
            <Link key={c.slug} href={`/category/${c.slug}`} className={cn(QUICK, "group")}>
              <span className={cn(CIRCLE, "border border-st-border bg-st-bg transition-colors group-hover:border-st-navy")}><Icon className="h-5 w-5 text-st-navy md:h-6 md:w-6" strokeWidth={1.75} aria-hidden /></span>
              <span className="line-clamp-2 text-st-body-sm text-st-navy">{c.name}</span>
            </Link>); })}
          <Link href="/pack-builder" className={QUICK}>
            <span className={cn(CIRCLE, "bg-st-orange text-st-navy ring-2 ring-st-orange ring-offset-2")}><ShoppingBasket className="h-5 w-5 md:h-6 md:w-6" /></span>
            <span className="text-st-label-sm text-st-navy">پک‌ها</span>
          </Link>
          <Link href="/bulk" className={QUICK}>
            <span className={cn(CIRCLE, "bg-st-yellow text-st-navy ring-2 ring-st-yellow ring-offset-2")}><Package className="h-5 w-5 md:h-6 md:w-6" /></span>
            <span className="text-st-label-sm text-st-navy">خرید عمده</span>
          </Link>
          <Link href="/category" className={QUICK}>
            <span className={cn(CIRCLE, "bg-st-navy text-white")}><Apps className="h-5 w-5 md:h-6 md:w-6" /></span>
            <span className="text-st-body-sm text-st-navy">همه</span>
          </Link>
        </nav>

        {/* (5) orange deal band — title column (no countdown: no real end time) + 7 white cards */}
        {bandItems.length >= 4 && !row(season?.key ?? "today").hidden && <section id="amazing-deals" aria-labelledby="amazing-heading" className="relative flex flex-col gap-4 rounded-st-lg bg-st-orange p-4 md:flex-row md:items-stretch">
          <div className="flex items-center justify-between gap-2 md:w-44 md:shrink-0 md:flex-col md:items-stretch md:p-2">
            <div className="flex items-center gap-1 md:flex-col md:items-start md:gap-2">
              <Flame className="h-6 w-6 text-st-navy md:h-[30px] md:w-[30px]" />
              <h2 id="amazing-heading" className="text-st-h-md text-st-navy md:text-st-h-lg">{bandTitle}</h2>
            </div>
            <Link href={seasonRow.length >= 4 && season?.key === "yalda" ? "/yalda" : "/search?availability=purchasable"} className="inline-flex items-center gap-1 text-st-label-sm text-st-navy hover:underline"><span className="md:hidden">همه</span><span className="hidden md:inline">مشاهده همه</span><ChevronLeft className="h-4 w-4" /></Link>
          </div>
          <Track items={bandItems} cols={7} deal arrows />
        </section>}

        {/* (6) 4 campaign banners (Stitch photos, or CMS banners when 4 are set) */}
        <section aria-label="کمپین‌های ویژه" className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-4">
          {campaigns.map((c) => (
            <Link key={c.key} href={c.href} className="relative flex flex-col overflow-hidden rounded-st-md border border-st-border bg-st-bg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={c.img} alt={c.alt} loading="lazy" className="h-24 w-full object-cover md:h-40" />
              <div className="flex-1 border-t border-st-border bg-white p-2"><h3 className="text-st-title text-st-navy">{c.title}</h3></div>
            </Link>))}
        </section>

        {/* (ب) ready packs (real pack cards → /pack-builder) */}
        {packs.length >= 2 && !row("packs").hidden && <section id="packs-row" aria-labelledby="packs-row-title" className="flex flex-col gap-4 rounded-st-lg border border-st-border bg-white p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1"><ShoppingBasket className="h-5 w-5 text-st-orange" aria-hidden /><h2 id="packs-row-title" className="text-st-h-md text-st-navy">{season?.packTitle ?? DEFAULT_PACK_TITLE}</h2></div>
            <Link href="/pack-builder" className="inline-flex items-center gap-1 text-st-label-sm text-st-blue hover:text-st-navy">مشاهده همه<ChevronLeft className="h-4 w-4" /></Link>
          </div>
          <div className="flex snap-x items-stretch gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{packs.slice(0, 12).map((p) => <PackTile key={p.id} p={p} good={packGood} />)}</div>
        </section>}

        {/* (ج) contracted partner brands' products: max 2 per brand, list order */}
        {!row("partners").hidden && <BoxRail id="partners-row" title="برندهای همکار ۶۰آنلاین" icon={<Sparkles className="h-5 w-5 text-st-orange" />} href="/search" items={partnerRow} cols={7} />}

        {/* real best-sellers (only with real sales) */}
        {showBest && <BoxRail id="bestsellers-box" title="پرفروش‌ترین‌ها" icon={<TrendingUp className="h-5 w-5 text-st-orange" />} href="/search?sort=bestselling" items={best} cols={7} />}

        {/* (8) two wide banners */}
        <section id="ready-baskets-row" aria-label="پک‌ها و سفارش عمده" className="flex flex-col gap-2 md:grid md:grid-cols-2 md:items-stretch md:gap-4">
          <div className="flex items-center justify-between gap-4 rounded-st-lg bg-st-yellow p-6 text-st-navy md:p-8">
            <div className="flex flex-col gap-1"><h2 className="text-st-h-md text-st-navy">پک‌های یلدا و خانوار</h2><p className="text-st-body-sm text-st-navy">پک‌های آماده، یا پک خودت را بساز</p></div>
            <Link href="/pack-builder" className="shrink-0 rounded-st bg-st-orange px-4 py-2 text-st-label-sm text-st-navy hover:opacity-90 md:px-6">مشاهده پک‌ها</Link>
          </div>
          <div className="flex items-center justify-between gap-4 rounded-st-lg bg-st-blue p-6 text-white md:p-8">
            <div className="flex flex-col gap-1">
              <h2 className="text-st-h-md text-white"><span className="md:hidden">سفارش عمده و مراسم</span><span className="hidden md:inline">سفارش عمده و مراسم (عروسی، افطاری، نذری)</span></h2>
              <p className="text-st-body-sm text-white opacity-90"><span className="md:hidden">عروسی، افطاری، نذری با قیمت عمده</span><span className="hidden md:inline">ثبت درخواست مستقیم با قیمت عمده</span></p>
            </div>
            <Link href="/bulk" className="shrink-0 rounded-st bg-st-orange px-4 py-2 text-st-label-sm text-st-navy hover:opacity-90 md:px-6">ثبت درخواست</Link>
          </div>
        </section>

        {/* (د) daily household needs */}
        {!row("daily").hidden && <BoxRail id="daily-row" title="مایحتاج روزانه‌ی خانه" href={catFor(/سوپرمارکت|خواربار|اساسی|supermarket|grocery/i) ? `/category/${catFor(/سوپرمارکت|خواربار|اساسی|supermarket|grocery/i)!.slug}` : "/category"} items={dailyRow} cols={7} />}

        {/* (ه) digital / mobile only with ≥4 photographed items */}
        {railCat && !row("digital").hidden && <BoxRail id="digital-mobile-row" title={railCat.name} href={`/category/${railCat.slug}`} items={railItems} cols={6} />}

        {/* (10) contracted partner brands only (PARTNER_BRANDS) */}
        <section aria-labelledby="partners-title" className="flex flex-col gap-2">
          <h2 id="partners-title" className="text-st-h-md text-st-navy">برندها و فروشگاه‌های همکار</h2>
          <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] md:grid md:grid-cols-7 md:overflow-visible">
            {partners.map((b) => (
              <Link key={b.name} href={`/search?brand=${encodeURIComponent(b.name)}`} title={`کالاهای ${b.name}`}
                className="flex min-h-14 shrink-0 items-center justify-center rounded-st border border-st-border bg-st-bg px-6 py-4 text-center hover:border-st-navy md:px-4">
                {b.logo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={b.logo} alt={`لوگوی ${b.name}`} className="h-6 max-w-[96px] object-contain" />
                  : <span className="whitespace-nowrap text-st-title text-st-navy">{b.name}</span>}
              </Link>))}
          </div>
        </section>

        {/* (11) slim org band */}
        <Link href="/org" id="org-band" aria-label="ورود به درگاه سازمانی" className="flex items-center justify-between gap-2 rounded-st-md bg-st-navy p-4 text-white md:gap-4 md:px-8">
          <span className="flex items-center gap-2">
            <Building className="h-5 w-5 shrink-0 text-st-yellow md:h-6 md:w-6" />
            <span className="text-st-title text-white md:text-st-h-md"><span className="md:hidden">خرید سازمانی دارید؟</span><span className="hidden md:inline">خرید سازمانی دارید؟ وارد درگاه سازمان شوید</span></span>
          </span>
          <span className="shrink-0 rounded-st border border-white px-4 py-1 text-st-label-sm text-white hover:bg-st-blue md:px-6 md:text-st-label-lg">ورود به درگاه سازمانی</span>
        </Link>
      </div>
    </div>);
}
