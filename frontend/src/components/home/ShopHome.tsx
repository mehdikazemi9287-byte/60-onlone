// General shop homepage in the order big Iranian shops use (owner approval 2026-12-25): slider → one row of
// departments → amazing offers → full product shelves with banners between them → best-sellers → brands.
// Every department appears once in the row and at most once more below it. Data rules: lib/home-shelves.ts.
import Link from "next/link";
import { ChevronLeft, LayoutGrid, Percent } from "lucide-react";
import { IconTile, TestTag } from "@/components/catalog/TestTag";
import { categoryIcon } from "@/components/layout/categoryIcon";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";
import type { Product } from "@/lib/types";
import type { publicHome } from "@/lib/public-home";
import { SHELVES, type Department, type HomeShelves, type ShelfItem, type ShelfKey } from "@/lib/home-shelves";
import { AddRetail, RetryHome } from "./AddRetail";
import { BrandTile } from "./BrandTile";
import { ShopSlider, ShopTrack, type ShopSlide } from "./ShopHomeClient";

const WRAP = "mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8";
const cat = (slug: string) => `/category/${encodeURIComponent(slug)}`;

function Photo({ p, className }: { p: ShelfItem; className: string }) {
  return p.image
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={p.image} alt={p.name} loading="lazy" decoding="async" className={cn("object-contain", className)} />
    : <IconTile slug={p.category} name="" className={className} />;
}

function Price({ p }: { p: ShelfItem }) {
  if (!p.price) return <span className="text-[13px] font-bold text-st-blue">استعلام قیمت</span>;
  const pct = p.old ? Math.round((1 - p.price / p.old) * 100) : 0;
  return (
    <span className="flex flex-col gap-1">
      {p.old && <span className="flex items-center justify-between gap-1">
        <span className="rounded-full bg-[#D3341B] px-2 text-[12px] font-bold leading-5 text-white">{toPersianNum(pct)}٪</span>
        <del className="text-[12px] tabular-nums text-[#6B7680]">{formatPrice(p.old).replace(" تومان", "")}</del>
      </span>}
      <strong className="whitespace-nowrap text-left text-[13px] font-black md:text-[14px] tabular-nums">{formatPrice(p.price)}</strong>
    </span>);
}

function Card({ p, className }: { p: ShelfItem; className?: string }) {
  return (
    <li className={cn("flex w-[148px] shrink-0 snap-start flex-col bg-white p-2 md:p-3 text-st-navy md:w-[178px]", className)}>
      <Link href={`/products/${encodeURIComponent(p.slug)}`} rel={p.test && p.slug.startsWith("test-") ? "nofollow" : undefined} className="flex flex-1 flex-col gap-2">
        <span className="relative block"><Photo p={p} className="aspect-square w-full" />{p.test && <span className="absolute right-0 top-0"><TestTag /></span>}</span>
        <h3 className="line-clamp-2 min-h-[44px] text-[13px] font-medium leading-[22px]">{p.name}</h3>
        <span className="mt-auto"><Price p={p} /></span>
      </Link>
      {p.buyable && <AddRetail product={{ id: p.id, slug: p.slug, name: p.name, description: "", price_minor: p.price!, purchasable: true, image_url: p.image ?? undefined } as Product} />}
    </li>);
}

function Shelf({ slug, items }: { slug: ShelfKey; items: ShelfItem[] }) {
  if (items.length < 4) return null;
  const id = `shelf-${slug}`;
  return (
    <section aria-labelledby={id} className="rounded-2xl border border-[#E1E5EA] bg-white py-4">
      <div className="mb-3 flex items-center justify-between px-4">
        <h2 id={id} className="text-[18px] font-black md:text-[20px]">{SHELVES[slug]}</h2>
        <Link href={cat(slug)} aria-label={`مشاهده همه کالاهای ${SHELVES[slug]}`} className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-st-bg px-3 text-[13px] font-bold hover:bg-[#EAE6DC]">مشاهده همه<ChevronLeft className="h-4 w-4" /></Link>
      </div>
      <div className="px-4"><ShopTrack label={SHELVES[slug]}>{items.map((p) => <Card key={p.id} p={p} className="rounded-xl border border-[#E9EDF2] hover:shadow-md" />)}</ShopTrack></div>
    </section>);
}

/** Departments that have no shelf of their own on this page. */
const BANNERS: { slug: string; title: string; body: string; tone: string }[] = [
  { slug: "books-stationery", title: "کتاب و نوشت‌افزار", body: "برای مدرسه، دانشگاه و کار", tone: "bg-[#CFE8DD]" },
  { slug: "laptop", title: "لپ‌تاپ و لوازم آن", body: "لپ‌تاپ، ماوس، شارژر و کیف", tone: "bg-[#D9D9F6]" },
  { slug: "fashion", title: "مد و پوشاک", body: "لباس، کیف، کفش و عینک", tone: "bg-[#F9D9CC]" },
  { slug: "sports-camping", title: "ورزش و سفر", body: "دوچرخه، کوه و کمپ", tone: "bg-[#CDE6F2]" },
];

function Banners({ departments }: { departments: Department[] }) {
  const list = BANNERS.flatMap((b) => { const d = departments.find((x) => x.slug === b.slug); return d ? [{ ...b, d }] : []; });
  if (list.length < 2) return null;
  return (
    <section aria-label="دسته‌های دیگر" className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
      {list.map(({ slug, title, body, tone, d }) => (
        <Link key={slug} href={cat(slug)} className={cn("flex min-h-[176px] flex-col justify-between gap-3 overflow-hidden rounded-2xl p-4 text-st-navy transition hover:shadow-lg", tone)}>
          <span><strong className="block text-[16px] font-black md:text-[18px]">{title}</strong><span className="mt-1 block text-[12px] leading-5 md:text-[13px]">{body}</span></span>
          {d.image
            // eslint-disable-next-line @next/next/no-img-element
            ? <span className="mr-auto grid h-24 w-24 place-content-center rounded-2xl bg-white p-2"><img src={d.image} alt="" loading="lazy" className="h-20 w-20 object-contain" /></span>
            : <IconTile slug={slug} name={title} color={d.color} className="mr-auto h-24 w-24 !bg-white" />}
        </Link>))}
    </section>);
}

export function ShopHome({ initial, data }: { initial: Awaited<ReturnType<typeof publicHome>>; data: HomeShelves }) {
  const { departments, shelves, deals, best } = data;
  const photos = (k: ShelfKey) => shelves[k].filter((p) => p.image).slice(0, 3).map((p) => ({ src: p.image!, alt: p.name }));
  const slides: ShopSlide[] = [
    { key: "supermarket", title: "خرید سوپرمارکت خانه", body: "چای، حبوبات، روغن، رب و مایحتاج هر روز", label: "رفتن به سوپرمارکت", link: cat("supermarket"), tone: "bg-[#F7D57E] text-st-navy", photos: photos("supermarket") },
    { key: "mobile", title: "موبایل و کالای دیجیتال", body: "گوشی، تبلت، پاوربانک و لوازم جانبی", label: "دیدن موبایل‌ها", link: cat("mobile"), tone: "bg-[#BFD9F5] text-st-navy", photos: photos("mobile") },
    { key: "home", title: "خانه و آشپزخانه", body: "روتختی، حوله، گلدان و روشنایی", label: "دیدن وسایل خانه", link: cat("home-kitchen"), tone: "bg-[#FFB59B] text-st-navy", photos: [], wide: "/stitch/home/campaign-living.webp" },
    { key: "nuts", title: "آجیل، خشکبار و شیرینی", body: "گردو، آجیل، سوهان و میوه‌ی خشک", label: "دیدن آجیل‌ها", link: cat("nuts-local"), tone: "bg-[#CBE3C4] text-st-navy", photos: photos("nuts-local") },
  ].filter((s) => s.wide || s.photos.length === 3);
  // Banners and timed campaigns set in the admin panel stay in the slider; only the built-in filler slide is dropped.
  for (const [i, s] of initial.slides.entries()) if (s.link !== "/category") slides.push({ key: `cms-${i}`, ...s, tone: "bg-[#E9E3D6] text-st-navy", photos: [], wide: s.image });

  const anyShelf = Object.values(shelves).some((l) => l.length >= 4);
  return (
    <div dir="rtl" className="bg-white text-st-navy">
      <ShopSlider slides={slides} />
      <div className={cn(WRAP, "flex flex-col gap-6 py-6 md:gap-8")}>
        {departments.length > 0 && <nav aria-label="دسته‌های کالا" className="-mx-4 flex gap-3 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-10 md:gap-2 md:px-0">
          {departments.slice(0, 9).map((d) => { const Icon = categoryIcon(d.slug, d.name); return (
            <Link key={d.slug} href={cat(d.slug)} className="group flex w-20 shrink-0 flex-col items-center gap-2 text-center text-[13px] font-bold leading-5 md:w-auto">
              <span className="grid h-16 w-16 place-content-center rounded-full text-white transition group-hover:scale-105 md:h-[72px] md:w-[72px]" style={{ background: d.color }}><Icon size={30} strokeWidth={1.7} aria-hidden /></span>
              {d.name}
            </Link>); })}
          <Link href="/category" className="group flex w-20 shrink-0 flex-col items-center gap-2 text-center text-[13px] font-bold leading-5 md:w-auto">
            <span className="grid h-16 w-16 place-content-center rounded-full bg-[#E9EDF2] transition group-hover:scale-105 md:h-[72px] md:w-[72px]"><LayoutGrid size={28} strokeWidth={1.7} aria-hidden /></span>
            همه دسته‌ها
          </Link>
        </nav>}

        {deals.items.length >= 4 && <section id="amazing-deals" aria-labelledby="amazing-title" className="flex flex-col gap-3 rounded-2xl bg-st-orange p-3 md:flex-row md:items-stretch md:p-4">
          <div className="flex items-center justify-between gap-3 px-1 md:w-36 md:shrink-0 md:flex-col md:justify-center md:text-center">
            <Percent className="hidden h-14 w-14 md:block" strokeWidth={2.4} aria-hidden />
            <h2 id="amazing-title" className="text-[22px] font-black md:text-[26px]">شگفت‌انگیز</h2>
            {deals.sample && <TestTag label="تخفیف‌ها نمونه است" />}
          </div>
          <ShopTrack label="شگفت‌انگیز">{deals.items.map((p) => <Card key={p.id} p={p} className="rounded-xl" />)}</ShopTrack>
        </section>}

        <Shelf slug="supermarket" items={shelves.supermarket} />
        <Shelf slug="mobile" items={shelves.mobile} />
        <Banners departments={departments} />
        <Shelf slug="nuts-local" items={shelves["nuts-local"]} />
        <Shelf slug="small-appliances" items={shelves["small-appliances"]} />

        {best.items.length >= 6 && <section aria-labelledby="best-title" className="rounded-2xl border border-[#E1E5EA] bg-white p-4">
          <div className="mb-3 flex items-center gap-2"><h2 id="best-title" className="text-[18px] font-black md:text-[20px]">پرفروش‌ترین‌ها</h2>{best.sample && <TestTag label="رتبه‌ها نمونه است" />}</div>
          <ol className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-4">
            {best.items.map((p, i) => (
              <li key={p.id} className={cn("border-b border-[#EEF1F4]", i > 5 && "hidden sm:block")}>
                <Link href={`/products/${encodeURIComponent(p.slug)}`} className="flex items-center gap-3 py-3">
                  <Photo p={p} className="h-20 w-20 shrink-0" />
                  <span className="w-6 shrink-0 text-center text-[24px] font-black tabular-nums text-st-blue">{toPersianNum(i + 1)}</span>
                  <span className="line-clamp-2 text-[13px] font-medium leading-6">{p.name}</span>
                </Link>
              </li>))}
          </ol>
        </section>}

        <Shelf slug="beauty-health" items={shelves["beauty-health"]} />
        {!anyShelf && <div role="alert" className="rounded-2xl border p-5 text-center">دریافت بخشی از فروشگاه انجام نشد. <RetryHome /></div>}
      </div>
    </div>);
}

/** Shop brands: official logo, else a product photo of that brand, else its first letter (rule in lib/brand-logos). */
export function ShopBrands({ brands }: { brands: { name: string; product_count: number; image_url?: string | null; logo_url?: string | null }[] }) {
  const list = [...brands].filter((b) => b.product_count > 0).sort((a, b) => b.product_count - a.product_count).slice(0, 9);
  if (list.length < 4) return null;
  return (
    <section dir="rtl" aria-labelledby="brands-title" className={cn(WRAP, "bg-white pb-8")}>
      <h2 id="brands-title" className="mb-3 text-[18px] font-black text-st-navy md:text-[20px]">برندها</h2>
      <div className="-mx-4 flex gap-3 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-9 md:px-0">
        {list.map((b) => <BrandTile key={b.name} name={b.name} count={b.product_count} imageUrl={b.image_url ?? null} logoUrl={b.logo_url} />)}
      </div>
    </section>);
}
