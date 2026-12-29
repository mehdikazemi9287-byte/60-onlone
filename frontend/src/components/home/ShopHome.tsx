// General shop homepage, following the approved Stitch design «الگوی بازار ایرانی ۶۰» (project 11446405534524922375,
// docs/design/home-claude-2026-12-13/stitch-home-iranian-60-desktop.png). Differences come from later owner decisions:
//  * packs, bulk and organization entries were taken off this page on 2026-12-20 (one org link stays above the footer);
//    the two wide banners keep the design's yellow/blue form but lead to shop departments;
//  * no countdown: there is no real end time to count to;
//  * supermarket and nuts shelves are added below the digital shelf (owner approval 2026-12-25).
// Data rules: lib/home-shelves.ts.
import Link from "next/link";
import { Car, ChevronLeft, CookingPot, Flame, Headphones, Laptop, LayoutGrid, MapPin, Shirt, ShoppingBasket, Smartphone, Sparkles, TrendingUp, WashingMachine, Wrench, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { IconTile, TestTag } from "@/components/catalog/TestTag";
import { categoryIcon } from "@/components/layout/categoryIcon";
import { brandLogo } from "@/lib/brand-logos";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";
import type { Product } from "@/lib/types";
import type { publicHome } from "@/lib/public-home";
import { SHELVES, type HomeShelves, type ShelfItem, type ShelfKey } from "@/lib/home-shelves";
import { AddRetail, RetryHome } from "./AddRetail";
import { PARTNER_BRANDS } from "./homeMerch";
import { orderBrand } from "@/lib/order-brands";
import { ShopSlider, ShopTrack, type ShopSlide } from "./ShopHomeClient";

const IMG = "/stitch/home";
/** Slide key or built-in picture -> [product art, background]. Other admin banners keep their own picture. */
const BANNER_LOOK: Record<string, [string, string]> = {
  [`${IMG}/hero.webp`]: [`${IMG}/art-main.webp`, "from-[#2455D6] to-[#0B2A7A]"],
  supermarket: [`${IMG}/art-supermarket.webp`, "from-[#0E9F6E] to-[#04533C]"],
  nuts: [`${IMG}/art-nuts.webp`, "from-[#E0364F] to-[#8F0F2C]"],
  [`${IMG}/campaign-grocery.webp`]: [`${IMG}/art-daily.webp`, "from-[#0A93B0] to-[#05506B]"],
};
// Owner 2026-12-29: the department shortcuts are colourful, each with its own icon (our own palette, soft squircles).
const DEPT_LOOK: Record<string, [LucideIcon, string]> = {
  "dept-supermarket": [ShoppingBasket, "from-[#FF8A5B] to-[#F2602F]"],
  "dept-local": [MapPin, "from-[#4FBF8A] to-[#1F9464]"],
  mobile: [Smartphone, "from-[#5AA9F0] to-[#2474C8]"],
  laptop: [Laptop, "from-[#8E8CF0] to-[#5A55C8]"],
  "dept-digital": [Headphones, "from-[#35C2CF] to-[#108C9C]"],
  "small-appliances": [WashingMachine, "from-[#FFC94D] to-[#E99A0B]"],
  "home-kitchen": [CookingPot, "from-[#F27C7C] to-[#CF3F52]"],
  "beauty-health": [Sparkles, "from-[#F58BC0] to-[#D2468E]"],
  fashion: [Shirt, "from-[#B98AE8] to-[#8550C4]"],
  "auto-tools": [Car, "from-[#6F8BA6] to-[#3E5A76]"],
  "dept-tools": [Wrench, "from-[#C9A27A] to-[#96693F]"],
};
const cat = (slug: string) => `/category/${encodeURIComponent(slug)}`;
const ALL = "inline-flex min-h-8 items-center gap-1 text-st-label-sm text-st-blue hover:text-st-navy";

function Photo({ p, className }: { p: ShelfItem; className: string }) {
  return p.image
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={p.image} alt={p.name} loading="lazy" decoding="async" className={cn("object-contain", className)} />
    : <IconTile slug={p.category} name="" className={className} />;
}

export function Card({ p, cols, deal = false, fill = false }: { p: ShelfItem; cols: 6 | 7; deal?: boolean; fill?: boolean }) {
  const pct = p.old && p.price ? Math.round((1 - p.price / p.old) * 100) : 0;
  return (
    <li className={cn("flex w-[148px] shrink-0 snap-start flex-col rounded-st bg-white p-2 text-st-navy", !deal && "border border-st-border", cols === 7 ? "md:w-[calc((100%-48px)/7)]" : "md:w-[calc((100%-40px)/6)]", fill && "w-full md:w-full")}>
      <Link href={`/products/${encodeURIComponent(p.slug)}`} rel={p.test && p.slug.startsWith("test-") ? "nofollow" : undefined} className="flex flex-1 flex-col gap-1">
        <span className="relative flex aspect-square items-center justify-center overflow-hidden rounded-st-sm bg-st-bg p-1">
          <Photo p={p} className="h-full w-full mix-blend-multiply" />
          {p.test && <span className="absolute right-1 top-1"><TestTag /></span>}
        </span>
        <h3 className="line-clamp-2 min-h-[40px] text-st-body-sm">{p.name}</h3>
        <span className="mt-auto flex flex-col gap-1">
          {p.old && <span className="flex items-center justify-between gap-1">
            <span className="rounded-st-sm bg-st-error px-1 text-st-label-sm tabular-nums text-white">{toPersianNum(pct)}٪</span>
            <del className="text-st-body-sm tabular-nums text-st-muted">{formatPrice(p.old).replace(" تومان", "")}</del>
          </span>}
          {p.price ? <strong className="whitespace-nowrap text-left text-[13px] font-bold leading-5 tabular-nums">{formatPrice(p.price)}</strong>
            : <span className="text-st-label-sm text-st-blue">استعلام قیمت</span>}
        </span>
      </Link>
      {p.buyable && <AddRetail product={{ id: p.id, slug: p.slug, name: p.name, description: "", price_minor: p.price!, purchasable: true, image_url: p.image ?? undefined } as Product} />}
    </li>);
}

function Rail({ id, title, icon, tag, href, items, cols }: { id: string; title: string; icon?: ReactNode; tag?: string; href: string; items: ShelfItem[]; cols: 6 | 7 }) {
  // A shelf of icons is not a shop window: it appears once at least three of its products have a photo.
  if (items.length < 4 || items.filter((p) => p.image).length < 3) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-st-lg border border-st-border bg-white p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">{icon}<h2 id={id} className="text-st-h-md">{title}</h2>{tag && <TestTag label={tag} />}</div>
        <Link href={href} aria-label={`مشاهده همه: ${title}`} className={ALL}>مشاهده همه<ChevronLeft className="h-4 w-4" /></Link>
      </div>
      <ShopTrack label={title}>{items.map((p) => <Card key={p.id} p={p} cols={cols} />)}</ShopTrack>
    </section>);
}
const shelfProps = (k: ShelfKey, items: ShelfItem[]) => ({ id: `shelf-${k}`, title: SHELVES[k], href: k === "mobile" ? cat("dept-digital") : cat(k), items });

const CAMPAIGNS = [
  { slug: "home-kitchen", img: "card-home", title: "خانه و آشپزخانه" },
  { slug: "nuts-local", img: "card-nuts", title: "پذیرایی با آجیل و خشکبار" },
  { slug: "supermarket", img: "card-grocery", title: "تأمین مایحتاج ماهانه" },
  { slug: "beauty-health", img: "card-skin", title: "مراقبت روزانه پوست" },
];

/** Brand tile → the brand's own page (owner 2026-12-25). A name without a page yet keeps the search link, never a 404. */
const brandHref = (name: string, live: { name: string }[]) =>
  (live.some((b) => b.name === name) || orderBrand(name) ? "/brand/" : "/search?brand=") + encodeURIComponent(name);

export function ShopHome({ initial, data }: { initial: Awaited<ReturnType<typeof publicHome>>; data: HomeShelves }) {
  const { departments, shelves, deals, best } = data;
  const photos = (k: ShelfKey) => shelves[k].filter((p) => p.image).slice(0, 3).map((p) => ({ src: p.image!, alt: p.name }));
  const slides: ShopSlide[] = [
    { key: "main", badge: "خرید روزانه از ۶۰آنلاین", title: "بازار کامل خانه و دیجیتال با قیمت روشن", body: "", label: "مشاهده پیشنهادها", link: "#amazing-deals", image: `${IMG}/hero.webp`, photos: [] },
    ...([
      { key: "supermarket", badge: "سوپرمارکت", title: "خرید سوپرمارکت خانه", body: "چای، حبوبات، روغن، رب و مایحتاج هر روز", label: "رفتن به سوپرمارکت", link: cat("supermarket"), photos: photos("supermarket") },
      { key: "nuts", badge: "آجیل و خشکبار", title: "آجیل، خشکبار و شیرینی", body: "گردو، آجیل، سوهان و میوه‌ی خشک", label: "دیدن آجیل‌ها", link: cat("nuts-local"), photos: photos("nuts-local") },
    ].filter((s) => s.photos.length === 3)),
  ];
  // Banners and timed campaigns set in the admin panel stay in the slider; only the built-in filler slide is dropped.
  for (const [i, s] of initial.slides.entries()) if (s.link !== "/category") slides.push({ key: `cms-${i}`, badge: "خرید روزانه از ۶۰آنلاین", ...s, photos: [] });
  const round = "inline-flex h-14 w-14 items-center justify-center rounded-[20px] bg-gradient-to-br text-white shadow-sm transition-transform group-hover:-translate-y-0.5 md:h-16 md:w-16 md:rounded-[24px]";
  const quick = "group flex w-16 shrink-0 flex-col items-center gap-1 text-center text-st-body-sm md:w-auto";

  // Owner 2026-12-29: big sharp banners on full colour, built from real catalogue photos (transparent, 1500x800).
  for (const s of slides) {
    const look = BANNER_LOOK[s.key === "supermarket" || s.key === "nuts" ? s.key : s.image ?? ""];
    if (look) [s.art, s.tone] = look;
  }

  return (
    <div dir="rtl" className="bg-white text-st-navy">
      {/* Owner 2026-12-29: from lg up the banner runs edge to edge (like Digikala); phones keep the boxed card. */}
      <div className="mx-auto w-full max-w-[1336px] px-4 pt-4 sm:px-6 lg:max-w-none lg:px-0 lg:pt-0">
        <ShopSlider slides={slides} />
      </div>
      <div className="mx-auto flex w-full max-w-[1336px] flex-col gap-6 px-4 pb-4 pt-6 sm:px-6 lg:px-8">

        {departments.length > 0 && <nav aria-label="دسته‌های کالا" className="-mx-4 flex items-start gap-4 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-12 md:gap-2 md:px-0 md:py-2">
          {departments.slice(0, 11).map((d) => { const [Icon, tone] = DEPT_LOOK[d.slug] ?? [categoryIcon(d.slug, d.name), "from-[#1E3A52] to-[#0C2538]"]; return (
            <Link key={d.slug} href={cat(d.slug)} className={quick}>
              <span className={cn(round, tone)}><Icon className="h-6 w-6 md:h-8 md:w-8" strokeWidth={1.75} aria-hidden /></span>
              <span className="line-clamp-2">{d.name}</span>
            </Link>); })}
          <Link href="/category" className={quick}><span className={cn(round, "from-[#1E3A52] to-[#0C2538]")}><LayoutGrid className="h-6 w-6 md:h-8 md:w-8" aria-hidden /></span>همه</Link>
        </nav>}

        {deals.items.length >= 4 && <section id="amazing-deals" aria-labelledby="amazing-title" className="flex scroll-mt-32 flex-col gap-4 rounded-st-lg bg-st-orange p-4 md:flex-row md:items-stretch">
          <div className="flex items-center justify-between gap-2 md:w-40 md:shrink-0 md:flex-col md:items-start md:p-2">
            <div className="flex items-center gap-1 md:flex-col md:items-start md:gap-2">
              <Flame className="h-6 w-6 md:h-[30px] md:w-[30px]" aria-hidden />
              <h2 id="amazing-title" className="text-st-h-md md:text-st-h-lg">شگفت‌انگیز شصتی</h2>
            </div>
            {deals.sample && <TestTag label="تخفیف‌ها نمونه است" />}
          </div>
          <ShopTrack label="شگفت‌انگیز شصتی">{deals.items.map((p) => <Card key={p.id} p={p} cols={7} deal />)}</ShopTrack>
        </section>}

        <section aria-label="پیشنهاد دسته‌ها" className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-4">
          {CAMPAIGNS.map((c) => (
            <Link key={c.slug} href={cat(c.slug)} className="flex flex-col overflow-hidden rounded-st-md border border-st-border bg-st-bg hover:border-st-navy">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${IMG}/${c.img}.webp`} alt="" loading="lazy" className="h-24 w-full object-cover object-bottom md:h-40" />
              <span className="flex-1 border-t border-st-border bg-white p-2 text-st-title">{c.title}</span>
            </Link>))}
        </section>

        <Rail id="best-title" title="پرفروش‌ترین‌ها" icon={<TrendingUp className="h-5 w-5 text-st-orange" aria-hidden />} tag={best.sample ? "نمونه" : undefined} href="/search?sort=bestselling" items={best.items} cols={7} />

        <section aria-label="دسته‌های دیگر" className="grid gap-2 md:grid-cols-2 md:gap-4">
          {[{ slug: "books-stationery", title: "کتاب و نوشت‌افزار", body: "برای مدرسه، دانشگاه و کار", tone: "bg-st-yellow text-st-navy" }, { slug: "small-appliances", title: "لوازم خانگی برقی", body: "تلویزیون، یخچال، جاروبرقی و لوازم صوتی", tone: "bg-st-blue text-white" }].map((b) => (
            <div key={b.slug} className={cn("flex items-center justify-between gap-4 rounded-st-lg p-6 md:p-8", b.tone)}>
              <div className="flex flex-col gap-1"><p className="text-st-h-md">{b.title}</p><p className="text-st-body-sm">{b.body}</p></div>
              <Link href={cat(b.slug)} aria-label={`مشاهده ${b.title}`} className="inline-flex min-h-11 shrink-0 items-center rounded-st bg-st-orange px-4 text-st-label-sm text-st-navy hover:opacity-90 md:px-6">مشاهده کالاها</Link>
            </div>))}
        </section>

        <Rail {...shelfProps("mobile", shelves.mobile)} cols={6} />
        <Rail {...shelfProps("supermarket", shelves.supermarket)} cols={6} />
        <Rail {...shelfProps("nuts-local", shelves["nuts-local"])} cols={6} />
        <Rail {...shelfProps("small-appliances", shelves["small-appliances"])} cols={6} />
        <Rail {...shelfProps("beauty-health", shelves["beauty-health"])} cols={6} />
        {!Object.values(shelves).some((l) => l.length >= 4) && <div role="alert" className="rounded-st-lg border p-5 text-center">دریافت بخشی از فروشگاه انجام نشد. <RetryHome /></div>}

        <section aria-labelledby="partners-title" className="flex flex-col gap-2">
          <h2 id="partners-title" className="text-st-h-md">برندها و فروشگاه‌های همکار</h2>
          <div className="flex items-stretch gap-2 overflow-x-auto [scrollbar-width:none] md:grid md:grid-cols-7">
            {PARTNER_BRANDS.map((name) => { const logo = brandLogo(name)?.src ?? data.brands.find((b) => b.name === name)?.logo_url; return (
              <Link key={name} href={brandHref(name, data.brands)} title={`کالاهای ${name}`} className="flex min-h-14 shrink-0 items-center justify-center rounded-st border border-st-border bg-st-bg px-6 py-3 hover:border-st-navy md:px-4">
                {logo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={logo} alt={`لوگوی ${name}`} className="h-7 max-w-[96px] object-contain" />
                  : <span className="whitespace-nowrap text-st-title">{name}</span>}
              </Link>); })}
          </div>
        </section>
      </div>
    </div>);
}
