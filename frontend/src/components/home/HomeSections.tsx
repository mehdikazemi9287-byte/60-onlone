"use client";

// Homepage — «مگامارکت» rebuilt 2026-11-30 to marketplace standard (Stitch 65 desktop / 66 mobile; owner instruction
// 2026-11-30 + D-2026-11-29-2). Layout follows common Iranian-marketplace conventions: hero slider with side cards,
// round category row, a «پیشنهادهای امروز» rail, ONE packs section, one product rail per large category, brands,
// booths and the 60Club band. Nothing is copied from any other store.
// Journey rules (docs/design/journey/REPORT.md) still hold: personal shopping only — no bulk/organizational copy;
// exactly one pack entry (the «پک‌ها» section with one «پک خودت را بساز» CTA → /pack-builder).
// Data: the server component (app/page.tsx → lib/server-home.ts) fetches everything WITHOUT a session, so prices are
// always the public personal ones; if a part is missing the same public endpoints are fetched here, also without a
// token. Sections without real data are hidden: there is no discount data (no discount badges, no countdown), no
// sales ranking (no «پرفروش»), no ratings/reviews on rails and no club statistics for guests.

import type { PageContent } from "@/lib/content-types";
import { apiRequest, normalizeProduct } from "@/lib/api";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BadgeCheck, Boxes, Building2, ChevronLeft, ChevronRight, Coins,
  Package, Sparkles, Store, Users, Zap } from "lucide-react";
import { useGoodImages } from "@/lib/imageQuality";
import type { PackDetail, TaxNode } from "@/lib/storefront";
import type { Shop } from "@/lib/shops";
import type { Category, Product } from "@/lib/types";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";
import { loadPackDetails, packImages } from "@/components/packs/PackCard";
import { useAuth } from "@/lib/auth-context";
import { setShoppingMode, useModeAccess, useShoppingMode, type ModeAccess, type ShoppingMode } from "@/lib/shopping-mode";
import { HomeProductCard, ProductImg } from "./HomeProductCard";
import { categoryIcon } from "@/components/layout/categoryIcon";
import { RAIL_CATEGORIES, flatCategories } from "./homeConfig";

export type Brand = { name: string; product_count: number; image_url: string | null; logo_url?: string | null };
export type HomeInitial = {
  cats: Category[] | null; pool: Product[] | null; buyable: Product[] | null; catProducts: Record<string, Product[]> | null;
  packs: PackDetail[] | null; brands: Brand[] | null; shops: Shop[] | null; content: PageContent | null;
};
const EMPTY: HomeInitial = { cats: null, pool: null, buyable: null, catProducts: null, packs: null, brands: null, shops: null, content: null };

const WRAP = "mx-auto flex w-full max-w-[1360px] flex-col gap-5 px-3 py-3 md:gap-8 md:px-10 md:py-6";
const CARD = "rounded-xl bg-white ring-1 ring-[#E9EDF2]";
const BTN = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-bold transition";
const PRIMARY = `${BTN} bg-honey text-mm-deep hover:bg-honey-hover`;
const SECONDARY = `${BTN} border border-mm-navy/25 bg-white text-mm-navy hover:border-mm-navy`;
export const hasImage = (p: Product) => !!p.image_url && !p.image_url.includes("picsum.photos");
export const retail = (p: Product) => !p.org_only && (p.allowed_channels ?? ["retail"]).includes("retail");
export const retailPack = (p: PackDetail) => !p.allowed_channels?.length || p.allowed_channels.includes("retail");

// ── Client fallback: the same public endpoints, never with a session token (personal prices only) ──
async function pub<T>(path: string): Promise<T> {
  const r = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? ""}/api/v1${path}`);
  if (!r.ok) throw new Error(String(r.status));
  return r.json() as Promise<T>;
}
type Rows = { items: Parameters<typeof normalizeProduct>[0][] };
const pubList = (qs: string) => pub<Rows>("/storefront/products?group=family&sort=relevance&" + qs).then((r) => r.items.map(normalizeProduct));

export function useHomeData(initial: HomeInitial, preview: boolean): HomeInitial {
  const [d, setD] = useState<HomeInitial>(initial);
  useEffect(() => {
    let off = false;
    const set = (patch: Partial<HomeInitial>) => !off && setD((x) => ({ ...x, ...patch }));
    if (!initial.pool) pubList("page=1&page_size=48").then((pool) => set({ pool })).catch(() => set({ pool: [] }));
    if (!initial.buyable) pubList("page=1&page_size=36&availability=purchasable").then((buyable) => set({ buyable })).catch(() => set({ buyable: [] }));
    const catsP = initial.cats ? Promise.resolve(initial.cats) : pub<{ items: TaxNode[] }>("/storefront/taxonomy").then((r) => flatCategories(r.items)).catch(() => [] as Category[]);
    if (!initial.cats) catsP.then((cats) => set({ cats }));
    if (!initial.catProducts) catsP.then(async (cats) => {
      const top = cats.slice().sort((a, b) => b.product_count - a.product_count).slice(0, RAIL_CATEGORIES);
      const lists = await Promise.all(top.map((c) => pubList("page=1&page_size=24&category=" + encodeURIComponent(c.slug)).catch(() => [] as Product[])));
      set({ catProducts: Object.fromEntries(top.map((c, i) => [c.slug, lists[i]])) });
    });
    if (!initial.packs) loadPackDetails().then((packs) => set({ packs })).catch(() => set({ packs: [] }));
    if (!initial.brands) pub<{ items: Brand[] }>("/storefront/brands").then((r) => set({ brands: r.items })).catch(() => set({ brands: [] }));
    if (!initial.shops) pub<{ items: Shop[] }>("/shops").then((r) => set({ shops: r.items })).catch(() => set({ shops: [] }));
    if (!initial.content && !preview) apiRequest<{ content: PageContent }>("/content/pages/homepage").then((r) => Array.isArray(r.content?.blocks) && set({ content: r.content })).catch(() => {});
    return () => { off = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return d;
}

const family = (name: string) => name.replace(/[0-9۰-۹]+/g, " ").replace(/(کیلویی|گرمی|گرم|کیلو|عددی|بسته|شماره|لیتری|اینچ)/g, " ").split(/\s+/).filter(Boolean).slice(0, 2).join(" ");
/** Category round-robin, one product per near-duplicate family and per photo. */
export function diversify(list: Product[], limit: number, skip?: Set<number>): Product[] {
  const seen = new Set<string>(), groups = new Map<string, Product[]>();
  for (const p of list) {
    if (skip?.has(p.id)) continue;
    const f = family(p.name);
    if (seen.has(f) || seen.has(p.image_url ?? "")) continue;
    seen.add(f); if (p.image_url) seen.add(p.image_url);
    const k = p.category?.slug ?? "other";
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(p);
  }
  const lists = [...groups.values()], out: Product[] = [];
  for (let r = 0; out.length < limit && lists.some((l) => l.length > r); r++) for (const l of lists) if (l[r] && out.length < limit) out.push(l[r]);
  return out;
}
/** Unique products by family/photo, in the given order (rails of one category). */
export function dedupe(list: Product[], limit: number, skip?: Set<number>): Product[] {
  const seen = new Set<string>(), out: Product[] = [];
  for (const p of list) {
    if (out.length >= limit) break;
    if (skip?.has(p.id)) continue;
    const f = family(p.name);
    if (seen.has(f) || seen.has(p.image_url ?? "")) continue;
    seen.add(f); if (p.image_url) seen.add(p.image_url);
    out.push(p);
  }
  return out;
}

function SectionHead({ icon: Icon, title, sub, href, more = "مشاهده‌ی همه", id, dark = false }: { icon?: typeof Zap; title: string; sub?: string; href?: string; more?: string; id?: string; dark?: boolean }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3 md:mb-4">
      <div className="flex min-w-0 items-center gap-2.5">
        {Icon && <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg md:h-10 md:w-10", dark ? "bg-white/15 text-honey" : "bg-mm-blue text-white")}><Icon className="h-5 w-5" aria-hidden /></span>}
        <div className="min-w-0">
          <h2 id={id} className={cn("text-base font-black md:text-xl", dark ? "text-white" : "text-mm-text")}>{title}</h2>
          {sub && <p className={cn("mt-0.5 line-clamp-1 text-xs md:text-sm", dark ? "text-white/75" : "text-mm-muted")}>{sub}</p>}
        </div>
      </div>
      {href && <Link href={href} className={cn("inline-flex min-h-11 shrink-0 items-center gap-1 text-[13px] font-bold md:text-sm", dark ? "text-honey" : "text-mm-blue")}>{more}<ArrowLeft className="h-4 w-4" aria-hidden /></Link>}
    </div>);
}

// ── Mode context strip ──
function ModeStrip({ mode, access }: { mode: ShoppingMode; access: ModeAccess }) {
  // D-2026-11-29-2: mode is "personal" unless the server grants staff/org (useShoppingMode is fail-closed).
  if (mode === "personal") return (
    <section className="flex items-center gap-3 rounded-xl bg-gradient-to-l from-mm-blue to-mm-navy px-3 py-2.5 text-white md:px-5" aria-label="خرید شخصی">
      <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15 sm:flex"><BadgeCheck className="h-5 w-5 text-honey" aria-hidden /></span>
      <p className="min-w-0 flex-1 text-[13px] leading-6 md:text-sm"><b className="font-black">خرید مستقیم برای همه</b> <span className="hidden text-white/80 sm:inline">— بدون نیاز به کد یا دعوت‌نامه؛ با قیمت تأییدشده‌ی فروشنده بخرید.</span></p>
      <a href="#today" className="hidden min-h-11 shrink-0 items-center rounded-lg bg-white px-4 text-sm font-bold text-mm-blue md:inline-flex">پیشنهادهای امروز</a>
    </section>);
  const staff = mode === "staff";
  const title = staff ? "خرید پرسنل" : "حالت خرید سازمانی فعال است";
  const body: React.ReactNode = access.loading ? "در حال بررسی دسترسی شما…" : staff
    ? <>{access.orgName ? `پرسنل ${access.orgName}؛ ` : ""}{access.openPrograms ? `${toPersianNum(access.openPrograms)} برنامه‌ی مزایای باز دارید.` : "برنامه‌ی مزایای باز ندارید؛ خرید عادی هم ممکن است."}</>
    : <>کالاهایی که این‌جا به سبد می‌افزایید در سبد سازمانی ثبت می‌شوند؛ کارهای سازمان در پنل سازمان انجام می‌شود.</>;
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-honey/50 bg-honey-tint px-4 py-3 md:flex-row md:items-center md:justify-between md:px-6" aria-live="polite" aria-label={title}>
      <div className="flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-mm-navy text-honey">{staff ? <Users className="h-5 w-5" /> : <Building2 className="h-5 w-5" />}</span>
        <p className="text-sm leading-6 text-mm-text md:text-[15px]"><b className="font-black">{title}:</b> {body}</p></div>
      {!access.loading && <button type="button" onClick={() => setShoppingMode("personal")} className={SECONDARY}>بازگشت به خرید شخصی</button>}
    </section>);
}

// ── Hero slider (Stitch 65: dark hero with tag, two CTAs and trust chips) + two stacked side cards ──
type Slide = { key: string; tag: string; title: string; body: string; href: string; cta: string; img?: string; banner?: boolean };
function Hero({ slides, side }: { slides: Slide[]; side: React.ReactNode }) {
  const [i, setI] = useState(0);
  const paused = useRef(false);
  useEffect(() => {
    if (slides.length < 2) return;
    const t = setInterval(() => { if (!paused.current) setI((x) => (x + 1) % slides.length); }, 6000);
    return () => clearInterval(t);
  }, [slides.length]);
  const s = slides[Math.min(i, slides.length - 1)];
  return (
    <section className="grid gap-3 lg:grid-cols-12 lg:gap-5" aria-roledescription="carousel" aria-label="پیشنهادهای ویژه">
      <div className="relative flex min-h-[230px] overflow-hidden rounded-2xl bg-gradient-to-l from-mm-deep via-[#1B2A3A] to-[#3A4250] text-white shadow-sm md:min-h-[320px] lg:col-span-8 lg:min-h-[400px]"
        onMouseEnter={() => (paused.current = true)} onMouseLeave={() => (paused.current = false)}>
        {s.banner && s.img ? <Link href={s.href} className="absolute inset-0" aria-label={s.title}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={s.img} alt={s.title} className="h-full w-full object-cover" /></Link> : <>
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_12%_85%,rgba(3,78,162,0.55),transparent_55%),radial-gradient(circle_at_92%_8%,rgba(194,65,12,0.22),transparent_42%)]" aria-hidden />
          <div className="relative z-10 flex w-full items-center justify-between gap-4 p-5 pb-14 md:p-10" key={s.key}>
            <div className="max-w-xl space-y-3 md:space-y-4">
              {s.tag && <span className="inline-flex items-center gap-1.5 rounded-full bg-[#843C00] px-3 py-1 text-xs font-bold text-white ring-1 ring-[#FFB284]/40 md:text-[13px]"><Zap className="h-3.5 w-3.5 text-honey" aria-hidden />{s.tag}</span>}
              <p className="whitespace-pre-line text-[21px] font-black leading-[1.6] md:text-[34px]">{s.title}</p>
              <p className="line-clamp-2 text-sm leading-7 text-white/80 md:text-base">{s.body}</p>
              <ul className="hidden flex-wrap gap-2 text-xs text-white/85 sm:flex md:text-[13px]" aria-label="ویژگی‌ها">
                <li className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 ring-1 ring-white/15"><BadgeCheck className="h-4 w-4 text-honey" aria-hidden />قیمت از پیشنهاد تأییدشده‌ی فروشنده</li>
                <li className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 ring-1 ring-white/15"><Store className="h-4 w-4 text-honey" aria-hidden />خرید مستقیم از غرفه‌ها</li>
              </ul>
              <div className="flex flex-wrap gap-2 pt-1">
                <Link href={s.href} className={cn(BTN, "bg-[#C2410C] px-6 text-white shadow-sm hover:bg-[#9A3412]")}>{s.cta}<ArrowLeft className="h-4 w-4" aria-hidden /></Link>
                <Link href="/category" className={cn(BTN, "hidden bg-white px-5 text-mm-navy hover:bg-[#EEF4FF] sm:inline-flex")}>همه‌ی دسته‌بندی‌ها</Link>
              </div>
            </div>
            {s.img && <span className="hidden h-44 w-44 shrink-0 rounded-2xl bg-white p-3 sm:block md:h-64 md:w-64"><ProductImg src={s.img} alt="" /></span>}
          </div></>}
        {slides.length > 1 && <div className="absolute bottom-2 left-3 z-10 flex items-center gap-1">
          <button type="button" aria-label="اسلاید قبلی" onClick={() => setI((x) => (x - 1 + slides.length) % slides.length)} className="flex h-11 w-11 items-center justify-center rounded-full bg-black/20 hover:bg-black/30"><ChevronRight className="h-5 w-5" /></button>
          {slides.map((x, n) => <button key={x.key} type="button" aria-label={`اسلاید ${toPersianNum(n + 1)}`} aria-current={n === i} onClick={() => setI(n)} className="flex h-11 w-5 items-center justify-center"><span className={cn("h-2 rounded-full transition-all", n === i ? "w-5 bg-honey" : "w-2 bg-white/50")} /></button>)}
          <button type="button" aria-label="اسلاید بعدی" onClick={() => setI((x) => (x + 1) % slides.length)} className="flex h-11 w-11 items-center justify-center rounded-full bg-black/20 hover:bg-black/30"><ChevronLeft className="h-5 w-5" /></button>
        </div>}
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:col-span-4 lg:grid-cols-1 lg:gap-5">{side}</div>
    </section>);
}
/** Stitch 65 side cards: a light card (icon tile, pill, title, body, full-width dark button) and a dark navy card. */
function SideCard({ href, icon: Icon, tag, title, body, cta, tone }: { href: string; icon: typeof Zap; tag: string; title: string; body: string; cta: string; tone: "light" | "dark" }) {
  const dark = tone === "dark";
  return <Link href={href} className={cn("group flex min-w-0 flex-col justify-between gap-2 overflow-hidden rounded-2xl p-3 sm:gap-3 sm:p-4 transition hover:-translate-y-0.5 hover:shadow-md md:p-5",
    dark ? "bg-gradient-to-b from-[#4A6C9B] via-mm-blue to-mm-navy text-white" : "bg-[#EEF4FF] ring-1 ring-[#DEE9FA]")}>
    <span className="flex items-start justify-between gap-2">
      <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold md:text-xs", dark ? "bg-[#843C00] text-white" : "bg-white text-mm-blue ring-1 ring-[#DEE9FA]")}>{tag}</span>
      <span className={cn("flex h-11 w-11 items-center justify-center rounded-xl", dark ? "bg-white/15 text-honey" : "bg-mm-blue text-white")}><Icon className="h-5 w-5" aria-hidden /></span></span>
    <span><b className={cn("block text-[15px] font-black md:text-lg", dark ? "text-white" : "text-mm-text")}>{title}</b>
      <span className={cn("mt-1 line-clamp-2 hidden text-xs leading-6 sm:block md:text-sm", dark ? "text-white/80" : "text-mm-muted")}>{body}</span></span>
    {dark ? <span className="inline-flex items-center gap-1 text-[13px] font-bold text-honey md:text-sm">{cta}<ArrowLeft className="h-4 w-4 transition group-hover:-translate-x-0.5" aria-hidden /></span>
      : <span className="inline-flex min-h-11 items-center justify-center gap-1 rounded-lg bg-mm-navy px-2 text-center text-[12px] font-bold text-white sm:text-[13px] md:text-sm">{cta}<ArrowLeft className="h-4 w-4 transition group-hover:-translate-x-0.5" aria-hidden /></span>}
  </Link>;
}

// ── Round category row (real categories with products; photo = a real product of that category) ──
type CatPick = { cat: Category; img?: string };
// Categories whose products have no photo at all (live: خانه و آشپزخانه, زیبایی و بهداشت): the category's own icon
// on a soft tint instead of a generic grid (2026-12-02).
function CatIcon({ slug, name }: { slug: string; name: string }) {
  const Icon = categoryIcon(slug, name);
  return <Icon className="h-7 w-7 text-mm-blue" strokeWidth={1.6} aria-hidden />;
}
/** Stitch 65/66 «دسته‌بندی‌های اصلی»: tile grid (8 on desktop, 3×2 on mobile) — round icon/photo, name, product count. */
function Categories({ picks }: { picks: CatPick[] | null }) {
  if (picks && !picks.length) return null;
  return (
    <section aria-labelledby="home-cats">
      <SectionHead id="home-cats" title="دسته‌بندی‌های اصلی خرید خانگی" sub="انتخاب سریع از دسته‌هایی که کالای واقعی دارند" href="/category" more="مشاهده‌ی همه‌ی دسته‌ها" />
      <div className="grid grid-cols-3 gap-2.5 md:grid-cols-4 md:gap-3 lg:grid-cols-8">
        {(picks ?? Array.from({ length: 8 }, () => null)).slice(0, 8).map((c, i) => c ? (
          <Link key={c.cat.slug} href={`/category/${c.cat.slug}`} className={cn(CARD, "group flex flex-col items-center gap-2 px-2 py-4 text-center transition hover:-translate-y-0.5 hover:shadow-md hover:ring-mm-blue/40 md:py-5", i >= 6 && "max-md:hidden")}>
            <span className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-[#EEF4FF] p-2 transition group-hover:bg-[#DEE9FA] md:h-16 md:w-16">
              {c.img ? <ProductImg src={c.img} alt="" /> : <CatIcon slug={c.cat.slug} name={c.cat.name} />}</span>
            <b className="line-clamp-2 text-[13px] font-black leading-5 text-mm-text group-hover:text-mm-blue md:text-sm">{c.cat.name}</b>
            <span className="text-[11px] text-mm-muted md:text-xs">{toPersianNum(c.cat.product_count)} کالا</span>
          </Link>) : <span key={i} className={cn(CARD, "flex h-[132px] animate-pulse flex-col items-center gap-2 py-5", i >= 6 && "max-md:hidden")}><span className="h-14 w-14 rounded-full bg-black/5" /><span className="h-3 w-14 rounded bg-black/5" /></span>)}
      </div>
    </section>);
}

// ── «پیشنهادهای امروز» (Stitch 65/66 «شگفت‌انگیز» band): real products with a verified seller price. No discount,
// strike-through price or countdown — the API has none. Desktop: 4-up grid; mobile: horizontal rows. ──
function Today({ items }: { items: Product[] | null }) {
  if (items && !items.length) return null;
  return (
    <section id="today" className="scroll-mt-40 overflow-hidden rounded-2xl bg-gradient-to-l from-[#B3261E] via-[#843C00] to-mm-deep p-3 shadow-sm md:p-6" aria-labelledby="home-today">
      <div className="mb-3 flex items-center justify-between gap-3 md:mb-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-honey md:h-11 md:w-11"><Zap className="h-5 w-5" aria-hidden /></span>
          <div className="min-w-0"><h2 id="home-today" className="flex flex-wrap items-center gap-2 text-base font-black text-white md:text-2xl">پیشنهادهای امروز
            <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-[#B3261E] md:text-xs">قیمت تأییدشده</span></h2>
            <p className="mt-0.5 line-clamp-1 text-xs text-white/80 md:text-sm">کالاهای موجود با قیمت تأییدشده‌ی فروشنده برای سبد خانوار</p></div>
        </div>
        <Link href="/search?availability=purchasable" className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg bg-white/10 px-3 text-[13px] font-bold text-white ring-1 ring-white/25 hover:bg-white/20 md:text-sm">مشاهده‌ی همه<ArrowLeft className="h-4 w-4" aria-hidden /></Link>
      </div>
      <div role="list" aria-label="پیشنهادهای امروز" className="grid gap-2.5 md:grid-cols-2 md:gap-4 lg:grid-cols-4">
        {(items ?? Array.from({ length: 4 }, () => null)).slice(0, 4).map((p, i) => p
          ? <div role="listitem" key={p.id}><HomeProductCard p={p} rowOnMobile /></div>
          : <span key={i} className="h-[132px] animate-pulse rounded-xl bg-white/15 md:h-[360px]" />)}
      </div>
    </section>);
}

// ── «پک‌ها»: the homepage's ONLY pack entry — real published packs + one «پک خودت را بساز» CTA (Stitch 65 «پک‌های مناسبتی») ──
function Packs({ packs }: { packs: PackDetail[] | null }) {
  const shown = useMemo(() => packs ? packs.filter((p) => p.items.length && retailPack(p)).slice(0, 3) : null, [packs]);
  const good = useGoodImages((shown ?? []).flatMap((p) => p.items.map((i) => i.image_url)));
  const used = new Set<string>();
  return (
    <section id="packs" className={cn(CARD, "scroll-mt-40 p-3 md:p-8")} aria-labelledby="home-packs">
      <div className="mb-4 flex flex-col gap-3 md:mb-6 md:flex-row md:items-end md:justify-between"><div className="flex items-start gap-2.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mm-navy text-honey md:h-11 md:w-11"><Package className="h-5 w-5" aria-hidden /></span>
        <div><h2 id="home-packs" className="flex flex-wrap items-center gap-2 text-base font-black text-mm-text md:text-2xl">سبدهای آماده‌ی خانوار
          <span className="rounded-full bg-[#843C00] px-2 py-0.5 text-[11px] font-bold text-white md:text-xs">بسته‌های آماده</span></h2>
          <p className="mt-1 text-xs text-mm-muted md:text-sm">سبدهای آماده برای خانه و خانواده؛ اقلام و قیمت از کاتالوگ واقعی</p></div></div>
        <Link href="/pack-builder" className={cn(PRIMARY, "shrink-0 self-stretch px-5 md:self-auto")}><Boxes className="h-4 w-4" aria-hidden />سبدت رو خودت بچین</Link></div>
      {shown && !shown.length ? <p className="rounded-xl bg-[#F3F6FA] p-5 text-sm leading-7 text-mm-muted">فعلاً سبد آماده‌ای منتشر نشده است؛ می‌توانید سبدتان را از کالاهای کاتالوگ خودتان بچینید.</p> :
      <div className="grid gap-3 md:grid-cols-3 md:gap-5">
        {(shown ?? [null, null, null]).map((p, i) => {
          if (!p) return <span key={i} className="h-96 animate-pulse rounded-xl bg-black/5" />;
          const pics = packImages(p, good, 3, used);
          const href = `/packs/${p.slug}`;
          const price = p.price_minor != null ? (p.availability === "quote_only" ? `برآورد ${formatPrice(p.price_minor)}` : formatPrice(p.price_minor)) : "قیمت پس از استعلام";
          return (
            <article key={p.slug} className="flex flex-col rounded-xl bg-white p-3 ring-1 ring-[#E4EAF1] transition hover:shadow-md md:p-4">
              <Link href={href} className="relative flex h-44 items-center justify-center gap-2 overflow-hidden rounded-lg bg-[#EEF4FF] p-3 md:h-52" aria-label={p.title_fa}>
                {good === null ? <span className="h-full w-full animate-pulse rounded-lg bg-white/70" />
                  : pics.length ? pics.map((src) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={src} src={src} alt="" loading="lazy" className="aspect-square h-full max-w-[32%] rounded-lg bg-white object-contain p-1.5" />))
                  : <Package className="h-12 w-12 text-mm-muted" strokeWidth={1.4} />}
                <span className="absolute right-2.5 top-2.5 rounded-full bg-mm-blue px-2.5 py-1 text-xs font-bold text-white">{toPersianNum(p.item_count)} قلم کالا</span>
              </Link>
              <h3 className="mt-3 text-base font-black leading-7 text-mm-text md:text-lg"><Link href={href} className="hover:text-mm-blue">{p.title_fa}</Link></h3>
              <p className="mt-1 line-clamp-2 min-h-[48px] text-sm leading-6 text-mm-muted">{p.purpose_fa}</p>
              <dl className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-[#F3F6FA] p-3 text-xs">
                <div><dt className="text-mm-muted">نوع سبد آماده</dt><dd className="mt-0.5 font-bold text-mm-text">{[p.kind_fa, p.tier_fa].filter(Boolean).join(" · ") || "—"}</dd></div>
                <div><dt className="text-mm-muted">حداقل سفارش</dt><dd className="mt-0.5 font-bold text-[#1F7A4D]">{p.min_order_qty > 1 ? `${toPersianNum(p.min_order_qty)} سبد آماده` : "خرید تکی"}</dd></div>
              </dl>
              <div className="mt-auto flex items-baseline justify-between gap-2 pt-4"><span className="text-xs text-mm-muted md:text-sm">قیمت خرید تکی:</span>
                <b className="text-lg font-black tabular-nums text-mm-blue md:text-xl">{price}</b></div>
              <Link href={href} className={cn(BTN, "mt-3 bg-mm-blue text-white hover:bg-mm-navy")}>مشاهده و خرید سبد آماده</Link>
            </article>);
        })}
      </div>}
    </section>);
}

// ── «کالاهای منتخب سبد خانوار» (Stitch 65 «پرفروش و منتخب»; no sales ranking exists, so not «پرفروش»): one section
// with category tabs. Every tab panel is in the HTML (inactive ones `hidden`) so all product links stay crawlable. ──
function Selection({ tabs }: { tabs: { key: string; label: string; href: string; items: Product[] }[] | null }) {
  const [on, setOn] = useState(0);
  if (tabs && !tabs.length) return null;
  return (
    <section aria-labelledby="home-picks" className={cn(CARD, "p-3 md:p-6")}>
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mm-blue text-white md:h-11 md:w-11"><Sparkles className="h-5 w-5" aria-hidden /></span>
          <div className="min-w-0"><h2 id="home-picks" className="text-base font-black text-mm-text md:text-2xl">کالاهای منتخب سبد خانوار</h2>
            <p className="mt-0.5 line-clamp-1 text-xs text-mm-muted md:text-sm">کالاهای دارای عکس و قیمت از دسته‌های پرکالای کاتالوگ</p></div>
        </div>
        {tabs && tabs.length > 1 && <div role="tablist" aria-label="دسته‌ها" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabs.map((t, n) => <button key={t.key} type="button" role="tab" id={`picks-tab-${n}`} aria-controls={`picks-panel-${n}`} aria-selected={n === on} onClick={() => setOn(n)}
            className={cn("inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-[13px] font-bold transition", n === on ? "bg-mm-blue text-white" : "bg-[#EEF2F6] text-mm-muted hover:text-mm-text")}>{t.label}</button>)}
        </div>}
      </div>
      {tabs ? tabs.map((t, n) => (
        <div key={t.key} role="tabpanel" id={`picks-panel-${n}`} aria-labelledby={`picks-tab-${n}`} hidden={n !== on}>
          <div role="list" aria-label={t.label} className="grid gap-2.5 md:grid-cols-3 md:gap-4 lg:grid-cols-5">
            {t.items.map((p, k) => <div role="listitem" key={p.id} className={cn(k >= 6 && "max-md:hidden")}><HomeProductCard p={p} rowOnMobile /></div>)}
          </div>
          <Link href={t.href} className="mt-4 inline-flex min-h-11 items-center gap-1 text-sm font-bold text-mm-blue">مشاهده‌ی همه‌ی {t.label}<ArrowLeft className="h-4 w-4" aria-hidden /></Link>
        </div>))
        : <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-5">{Array.from({ length: 5 }, (_, i) => <span key={i} className="h-[120px] animate-pulse rounded-lg bg-black/5 md:h-[340px]" />)}</div>}
    </section>);
}

// ── Booths (Stitch 65 «غرفه‌ها»: avatar, name + check, bio, a 3-cell fact row, full-width entry button) — real approved shops only ──
const KIND_FA: Record<Shop["kind"], string> = { shop: "غرفه", brand: "برند", partner: "همکار", supplier: "تأمین‌کننده" };
function Booths({ shops }: { shops: Shop[] | null }) {
  const list = (shops ?? []).filter((s) => s.slug).slice(0, 3);
  if (!list.length) return null;
  return (
    <section aria-labelledby="home-booths">
      <SectionHead id="home-booths" icon={Store} title="غرفه‌ها و فروشندگان شصت‌آنلاین" sub="خرید مستقیم از فروشندگان تأییدشده‌ی حاضر در شصت‌آنلاین" href="/shops" more="مشاهده‌ی همه‌ی غرفه‌ها" />
      <div className="grid gap-3 md:grid-cols-3 md:gap-5">
        {list.map((s) => (
          <article key={s.id} className={cn(CARD, "flex min-w-0 flex-col gap-3 p-4 md:p-5")}>
            <div className="flex items-start gap-3">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#EEF4FF] text-xl font-black text-mm-blue">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {s.logo_url ? <img src={s.logo_url} alt={`نشان ${s.title}`} className="h-full w-full object-contain" /> : s.title.replace(/^\[[^\]]*\]\s*/, "").slice(0, 2)}</span>
              <div className="min-w-0 flex-1"><b className="flex items-center gap-1 text-base font-black text-mm-text"><span className="truncate">{s.title}</span><BadgeCheck className="h-4 w-4 shrink-0 text-mm-blue" aria-label="غرفه‌ی تأییدشده" /></b>
                {s.bio && <p className="mt-0.5 line-clamp-2 text-xs leading-6 text-mm-muted md:text-sm">{s.bio}</p>}</div>
              {s.rating_x10 > 0 && <span className="shrink-0 rounded-full bg-[#EDF3EE] px-2 py-0.5 text-[11px] font-bold text-[#1F7A4D]">امتیاز {toPersianNum((s.rating_x10 / 10).toFixed(1))}</span>}
            </div>
            <dl className="grid grid-cols-3 divide-x divide-x-reverse divide-[#E4EAF1] rounded-lg bg-[#F3F6FA] py-2.5 text-center text-xs">
              <div><dt className="text-mm-muted">نوع</dt><dd className="mt-0.5 font-bold text-mm-text">{KIND_FA[s.kind] ?? "غرفه"}</dd></div>
              <div><dt className="text-mm-muted">وضعیت</dt><dd className="mt-0.5 font-bold text-[#843C00]">{s.official ? "رسمی" : "تأییدشده"}</dd></div>
              <div><dt className="text-mm-muted">شهر</dt><dd className="mt-0.5 truncate px-1 font-bold text-mm-text">{s.city || s.province || "—"}</dd></div>
            </dl>
            <Link href={`/shops/${s.slug}`} className={cn(BTN, "mt-auto bg-[#EEF4FF] text-mm-blue hover:bg-[#DEE9FA]")}>ورود به غرفه و خرید مستقیم<ArrowLeft className="h-4 w-4" aria-hidden /></Link>
          </article>))}
      </div>
    </section>);
}

// ── 60Club: real balance/tier for members; for guests only what the club is + sign-in ──
type Loyalty = { balance_coins: number; tier: { name_fa: string } | null };
function Club() {
  const { token, loading } = useAuth();
  const [w, setW] = useState<Loyalty | null>(null);
  useEffect(() => { setW(null); if (token) apiRequest<Loyalty>("/me/loyalty", { token }).then(setW).catch(() => setW(null)); }, [token]);
  return (
    <section className="grid gap-4 overflow-hidden rounded-xl bg-mm-navy p-4 text-white md:grid-cols-[1fr_auto] md:items-center md:p-8" aria-labelledby="home-club">
      <div className="flex items-start gap-3 md:gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-honey text-mm-deep"><Coins className="h-6 w-6" aria-hidden /></span>
        <div><p className="text-sm font-bold text-honey">باشگاه مشتریان</p><h2 id="home-club" className="mt-1 text-xl font-black md:text-2xl">۶۰کلاب</h2>
          <p className="mt-2 max-w-xl text-sm leading-7 text-white/80 md:text-[15px]">با خرید از شصت‌آنلاین سکه‌ی ۶۰کوین جمع کنید و در خریدهای بعدی از آن استفاده کنید.</p></div>
      </div>
      <div className="flex flex-col gap-3 md:min-w-[260px]">
        {token && w ? <div className="grid grid-cols-2 gap-2 rounded-lg bg-white/10 p-3 text-center">
          <span><b className="block text-2xl font-black tabular-nums text-honey">{toPersianNum(w.balance_coins.toLocaleString("en-US"))}</b><span className="text-sm text-white/75">سکه‌ی شما</span></span>
          <span><b className="block text-lg font-black">{w.tier?.name_fa ?? "—"}</b><span className="text-sm text-white/75">سطح شما</span></span></div> : null}
        <div className="flex flex-wrap gap-2">
          <Link href="/60club" className={cn(PRIMARY, "flex-1")}>{!loading && !token ? "آشنایی و عضویت" : "ورود به ۶۰کلاب"}</Link>
          <Link href="/60coin" className={`${BTN} flex-1 bg-white/10 text-white hover:bg-white/20`}>۶۰کوین چیست؟</Link>
        </div>
      </div>
    </section>);
}

export default function FigmaHome({ previewContent, initial = EMPTY }: { previewContent?: PageContent; initial?: HomeInitial } = {}) {
  const [mode] = useShoppingMode();
  const access = useModeAccess();
  const data = useHomeData(initial, !!previewContent);
  const { cats, pool: base, buyable, catProducts } = data;

  // Candidate products (personal channel only, with a real photo). The photo-quality gate runs in the browser:
  // until it answers, the server-rendered list is shown as is; afterwards products with unfit photos drop out.
  const candidates = useMemo(() => {
    if (!base && !catProducts && !buyable) return null;
    const seen = new Set<number>(), out: Product[] = [];
    for (const p of [...(buyable ?? []), ...(base ?? []), ...Object.values(catProducts ?? {}).flat()]) if (!seen.has(p.id) && retail(p) && hasImage(p)) { seen.add(p.id); out.push(p); }
    return out;
  }, [base, buyable, catProducts]);
  const good = useGoodImages((candidates ?? []).map((p) => p.image_url));
  const ok = useMemo(() => (p: Product) => retail(p) && hasImage(p) && (good === null || good.has(p.image_url!)), [good]);
  const pool = useMemo(() => candidates ? candidates.filter(ok) : null, [candidates, ok]);

  const today = useMemo(() => pool && buyable ? diversify(pool.filter((p) => p.purchasable && p.price_minor && (p.stock ?? 1) > 0), 4) : null, [pool]);
  const picks = useMemo(() => {
    if (!cats || !catProducts || !pool) return null;
    const skip = new Set((today ?? []).map((p) => p.id));
    const top = cats.slice().sort((a, b) => b.product_count - a.product_count).slice(0, RAIL_CATEGORIES)
      .map((cat) => ({ key: cat.slug, label: cat.name, href: `/category/${cat.slug}`, items: dedupe((catProducts[cat.slug] ?? []).filter(ok), 10, skip) }))
      .filter((r) => r.items.length >= 2);
    const all = diversify(pool, 10, skip);
    return [...(all.length >= 2 ? [{ key: "all", label: "همه‌ی کالاها", href: "/search", items: all }] : []), ...top.slice(0, 4)];
  }, [cats, catProducts, pool, ok, today]);
  const catPicks = useMemo<CatPick[] | null>(() => {
    if (!cats || !pool) return null;
    const taken = new Set<string>();
    return cats.slice().sort((a, b) => b.product_count - a.product_count).map((cat) => {
      // catProducts were fetched with ?category=<slug>, so they belong to it even when their own category is a deeper leaf
      const own = [...pool.filter((x) => x.category?.slug === cat.slug), ...((catProducts ?? {})[cat.slug] ?? []).filter(ok)].filter((x) => x.image_url);
      const p = own.find((x) => !taken.has(x.image_url!)) ?? own[0];
      const img = p?.image_url ?? cat.image_url ?? undefined;  // taxonomy image: categories whose products are not in the first page
      if (img) taken.add(img);
      return { cat, img };
    });
  }, [cats, pool, catProducts, ok]);

  const configured = previewContent ?? data.content;
  // The content panel can still hide a section it knows about; new sections are always shown.
  const hidden = new Set((configured?.blocks ?? []).filter((b) => b.type === "home_section" && !b.enabled).map((b) => b.key ?? ""));
  const hero = configured?.blocks.find((b) => b.key === "hero");
  const banners = (configured?.blocks ?? []).filter((b) => b.type === "banner" && b.enabled && b.image_url);
  const slides = useMemo<Slide[]>(() => {
    const first: Slide = { key: "main", tag: "خرید روزانه‌ی خانه", title: hero?.title || "خرید روزانه‌ی خانه،\nاز فروشندگان تأییدشده",
      body: hero?.body || "هر کالا را برای خود و خانواده بخرید؛ قیمت فقط از پیشنهاد تأییدشده‌ی فروشنده.",
      href: hero?.link || "/category", cta: hero?.button_label || "شروع خرید", img: hero?.image_url || catPicks?.find((c) => c.img)?.img };
    const admin = banners.map((b): Slide => ({ key: "b-" + b.id, tag: "", title: b.title, body: b.body, href: b.link || "/category", cta: b.button_label || "مشاهده", img: b.image_url, banner: true }));
    const more = (catPicks ?? []).filter((c) => c.img && c.img !== first.img).slice(0, 3).map((c): Slide => ({ key: c.cat.slug, tag: "دسته‌ی پرکالا",
      title: c.cat.name, body: `${toPersianNum(c.cat.product_count)} کالا در این دسته؛ قیمت و موجودی از فروشندگان واقعی.`, href: `/category/${c.cat.slug}`, cta: "مشاهده‌ی کالاها", img: c.img }));
    return [first, ...admin, ...more];
  }, [hero, catPicks, banners.map((b) => b.id).join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  // CMS home_section keys: "picks" = the tabbed selection, "brands" = booths (brand tiles left the homepage with the
  // Stitch 65 layout, 2026-12-04), "packs", "today", "categories", "hero", "mode", "club".
  const order = ["mode", "hero", "categories", "today", "packs", "picks", "brands", "club"].filter((k) => !hidden.has(k));
  const sections: Record<string, React.ReactNode> = {
    mode: <ModeStrip mode={mode} access={access} />,
    hero: <Hero slides={slides} side={<>
      <SideCard href="/assistant" icon={Sparkles} tone="light" tag="60AI" title="دستیار خرید هوشمند" body="بپرسید چه بخرید؛ کالای مناسب، قیمت روز و موجودی را از کاتالوگ واقعی پیدا می‌کند." cta="گفت‌وگو با دستیار" />
      <SideCard href="/60club" icon={Coins} tone="dark" tag="۶۰کلاب" title="باشگاه مشتریان ۶۰کلاب" body="با هر خرید سکه‌ی ۶۰کوین بگیرید و در خرید بعدی خرج کنید." cta="آشنایی با ۶۰کلاب" />
    </>} />,
    categories: <Categories picks={catPicks} />,
    today: <Today items={today} />,
    packs: <Packs packs={data.packs} />,
    picks: <Selection tabs={picks} />,
    brands: <Booths shops={data.shops} />,
    club: <Club />,
  };
  return <div className="bg-mm-bg"><div className={WRAP} dir="rtl">{order.map((key) => <Fragment key={key}>{sections[key]}</Fragment>)}</div></div>;
}
