"use client";

// 2026-12-13 Stitch _2 (desktop) / _11 (mobile) layout of ProductDetail.tsx (kept unchanged as the previous version).
// Only the arrangement changed: one product card with gallery | info (brand, rating, H1, summary, variants, key specs) |
// buy box, then specs + sellers. This public route uses anonymous offers and supports the local guest basket.
// Rating appears only from approved reviews passed by page.tsx; no sales count / discount badge (no API).

// Marketplace product page — layout from Stitch 08 (desktop) / 12 (mobile); 2026-12-08 wave 1 restyle to the
// Stitch 12-07 harmonized screens 164/165 (warm cream canvas, warm-sand buy box, orange add-to-cart, soft-yellow
// bulk hint) plus the tiered quantity price block of Stitch 73/81 — built only from the eligible offer's real
// retail tiers (organization tiers stay inside the org path, visible only to entitled org members).
// Everything comes from /storefront/products/:slug — REAL products and sellers only. A price appears only
// from a seller offer whose price and stock were confirmed in the last 24h; otherwise the page offers a
// quote / purchase request instead of any estimated price. Customer reviews come from page.tsx (approved only,
// wave 3). Stitch elements without an API (discount badges, customization services, seller phone) are intentionally not rendered.

import { IconTile, TEST_COLOR, TestTag } from "@/components/catalog/TestTag";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { AlertTriangle, BadgeCheck, Star, Building2, CheckCircle2, ChevronLeft, Clock, Layers, PackageCheck, Receipt, ShieldCheck, ShoppingCart, Store, User } from "lucide-react";
import { addProductToOrgDraft } from "@/lib/procurement/draft";
import { apiRequest, cart as cartApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { setShoppingMode, useModeAccess, useShoppingMode } from "@/lib/shopping-mode";
import { useOrganization } from "@/components/organization/Dashboard";
import { PRICING_MODE_FA, SALE_BLOCKER_FA, type Card, type Offer, type ProductPage } from "@/lib/storefront";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";
import { isTinyImage } from "@/components/product/ProductCard";
import {LocalBag,localAdd} from "./LocalBag";
import { ProductGallery } from "@/components/stitch/product/ProductGallery";
import { QtyStepper } from "@/components/stitch/product/QtyStepper";
import { SpecPanel } from "@/components/stitch/product/SpecPanel";

const STOCK_FA: Record<Offer["stock_state"], string> = { in_stock: "موجود", out_of_stock: "ناموجود", unknown: "موجودی تأییدنشده" };
const card = "rounded-[18px] border border-[#E4E2DD] bg-white";

function OrgRequestBox({ product }: { product: { name: string; master_product_id?: number | null; image_url?: string | null; sku?: string } }) {
  const [qty, setQty] = useState(1);
  const [lines, setLines] = useState<number | null>(null);
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-bold text-mm-text">تعداد درخواست سازمانی</span>
        <QtyStepper value={qty} min={1} max={100000} onChange={setQty} label="تعداد برای درخواست سازمانی" />
      </div>
      {lines == null ? (
        <button type="button" onClick={() => setLines(addProductToOrgDraft(product, qty))}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 text-sm font-bold text-white hover:bg-brand-blueDark">
          <Building2 className="h-4 w-4" aria-hidden="true" />افزودن به درخواست سازمانی</button>
      ) : (
        <Link href="/organization/compose" className="flex h-12 items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white">
          افزوده شد · ادامه در میز سفارش ({toPersianNum(lines)} قلم)
        </Link>
      )}
    </div>
  );
}

function StockAlert({ slug }: { slug: string }) {
  const { token } = useAuth();
  const router = useRouter();
  const [status, setStatus] = useState<string | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { if (token) apiRequest<{ status: string | null }>(`/storefront/products/${encodeURIComponent(slug)}/alert`, { token }).then((r) => setStatus(r.status)).catch(() => {}); }, [token, slug]);
  const toggle = async () => {
    if (!token) { router.push(`/login?next=/products/${encodeURIComponent(slug)}`); return; }
    setBusy(true);
    try { const r = await apiRequest<{ status: string }>(`/storefront/products/${encodeURIComponent(slug)}/alert`, { token, method: status === "active" ? "DELETE" : "POST" }); setStatus(r.status); }
    catch { /* already available or not found: the page state stays honest */ } finally { setBusy(false); }
  };
  return (
    <button type="button" onClick={toggle} disabled={busy} className="flex h-11 w-full items-center justify-center rounded-xl border border-neutral-200 bg-mm-bg text-sm font-bold text-ink hover:border-ink disabled:opacity-60">
      {status === "active" ? "خبرم می‌کنید ✓ (لغو)" : status === "notified" ? "موجود شد؛ اطلاع داده شد" : "موجود شد خبرم کن"}
    </button>
  );
}

function MiniCard({ c, category }: { c: Card; category?: { slug: string; name_fa: string } }) {
  const [bad, setBad] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => { const el = ref.current; if (el?.complete && (el.naturalWidth === 0 || isTinyImage(el))) setBad(true); }, []);
  return (
    <Link href={`/products/${c.slug}`} className="flex min-w-0 flex-col gap-2 rounded-2xl border border-neutral-200 bg-white p-3 transition-colors hover:border-ink">
      <span className="flex aspect-square items-center justify-center overflow-hidden rounded-xl bg-mm-bg">
        {c.image_url && !bad ? <Image unoptimized width={300} height={300} ref={ref} src={c.image_url} alt={c.title_fa} className="h-full w-full object-contain p-2"
          onError={() => setBad(true)} onLoad={(e) => { if (isTinyImage(e.currentTarget)) setBad(true); }} /> : <IconTile slug={category?.slug ?? ""} name={category?.name_fa ?? ""} />}
      </span>
      <span className="line-clamp-2 min-h-[40px] text-sm font-bold text-mm-text">{c.title_fa}</span>
      <span className="text-xs text-mm-muted">{c.brand_fa}{c.variant_count > 1 ? ` · ${toPersianNum(c.variant_count)} مدل` : ""}</span>
      <span className="text-sm font-black text-ink">{c.price_minor != null ? formatPrice(c.price_minor) : "استعلام قیمت"}</span>
    </Link>
  );
}

/** Radio card for a purchase path (Stitch «انتخاب شیوه خرید و ساختار قیمت»). */
function ModeCard({ selected, onSelect, title, subtitle, price, priceNote, children }: {
  selected: boolean; onSelect: () => void; title: string; subtitle: string; price: React.ReactNode; priceNote?: string; children?: React.ReactNode;
}) {
  return (
    <button type="button" role="radio" aria-checked={selected} onClick={onSelect}
      className={cn("w-full rounded-xl border p-3.5 text-right transition-colors", selected ? "border-petrol bg-white ring-1 ring-petrol" : "border-warm-beige bg-white/70 hover:border-neutral-300")}>
      <span className="flex items-start gap-3">
        <span className={cn("mt-1 flex h-5 w-5 flex-none items-center justify-center rounded-full border-2", selected ? "border-ink" : "border-neutral-300 bg-white")}>
          {selected && <span className="h-2.5 w-2.5 rounded-full bg-ink" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-black text-mm-text">{title}</span>
          <span className="mt-0.5 block text-xs leading-5 text-mm-muted">{subtitle}</span>
        </span>
        <span className="flex-none text-left">
          <span className="block text-base font-black tabular-nums text-ink">{price}</span>
          {priceNote && <span className="block text-[11px] text-mm-muted">{priceNote}</span>}
        </span>
      </span>
      {children}
    </button>
  );
}

type RetailTier = { min_qty: number; max_qty: number | null; unit_price_minor: number };
function tierFor(tiers: RetailTier[], qty: number) {
  return tiers.find((t) => qty >= t.min_qty && (t.max_qty == null || qty <= t.max_qty)) ?? null;
}
// Same rounding idea as the backend gross price shown on the page (net × (1 + VAT)); display only.
function gross(net: number, vatBps: number) { return Math.round(net * (10000 + vatBps) / 10000); }

/** Stitch 73/81 «قیمت پلکانی»: one row per real retail tier of the eligible offer; the row for the chosen quantity is highlighted. */
function TierBlock({ tiers, qty, base, vatBps }: { tiers: RetailTier[]; qty: number; base: number | null; vatBps: number }) {
  const rows = [...tiers].sort((a, b) => a.min_qty - b.min_qty);
  return (
    <section aria-label="قیمت پلکانی" className="rounded-xl border border-warm-beige bg-white p-3">
      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-black text-ink"><Layers className="h-4 w-4 text-cta" aria-hidden="true" />قیمت پلکانی بر اساس تعداد</h3>
      <ul className="grid grid-cols-2 gap-2">
        {rows.map((t) => {
          const on = qty >= t.min_qty && (t.max_qty == null || qty <= t.max_qty);
          const g = gross(t.unit_price_minor, vatBps);
          const pct = base && g < base ? Math.round((1 - g / base) * 100) : 0;
          return (
            <li key={`${t.min_qty}-${t.max_qty}`} aria-current={on ? "true" : undefined}
              className={cn("flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs", on ? "bg-warm-peach ring-1 ring-cta/40" : "bg-warm-cream")}>
              <span className="font-bold text-mm-text">{toPersianNum(t.min_qty)}{t.max_qty ? ` تا ${toPersianNum(t.max_qty)}` : "+"} عدد</span>
              <span className="flex items-center gap-2">
                {pct > 0 && <span className="rounded-full bg-cta px-1.5 text-[10px] font-black leading-5 text-white">{toPersianNum(pct)}٪ کمتر</span>}
                <span className="font-black tabular-nums text-ink">{formatPrice(g)}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[11px] leading-5 text-mm-muted">قیمت هر عدد با مالیات بر ارزش افزوده؛ مبلغ نهایی در سبد خرید محاسبه می‌شود.</p>
    </section>
  );
}

export default function ProductDetailStitch({ initial, reviews, rating }: { initial: ProductPage; reviews?: React.ReactNode; rating?: { average: number; count: number } | null }) {
  const { token } = useAuth();
  const d = initial;
  const eligible = d.offers.find((o) => o.eligible);
  const moq = eligible?.min_order_quantity ?? 1;
  const [qty, setQty] = useState(moq);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const p = d.product;
  const allowed = d.allowed_channels ?? p.allowed_channels ?? ["retail", "organization"];
  const personalAllowed = allowed.includes("retail"), orgAllowed = allowed.includes("organization");
  const org = useOrganization(!!token);
  const inOrg = org.orgs.length > 0;
  const [globalMode] = useShoppingMode();
  // D-2026-11-29-2: the organizational/bulk path (org card, org prices, OrgRequestBox) exists only for an active
  // purchasing role; visitors and ordinary customers see personal buying alone.
  const orgBuyer = useModeAccess().org;

  useEffect(() => { setQty(moq); setMsg(null); }, [p.slug, moq]);

  const comingSoon = d.cta === "coming_soon" || d.cta === "unavailable"; // "unavailable" = live 2026-11-28 launch scope
  const showPersonal = !comingSoon && (d.cta === "add_to_cart" || personalAllowed);
  const showOrg = !comingSoon && orgAllowed && orgBuyer;
  const orgOnlyHidden = !comingSoon && !showPersonal && !showOrg;
  // Which purchase path is open: follows the header shopping mode, never changes it.
  const [picked, setPicked] = useState<"personal" | "org" | null>(null);
  const mode: "personal" | "org" = picked ?? (globalMode === "org" && showOrg ? "org" : showPersonal ? "personal" : "org");

  const add = async () => {

    if (busy) return;
    setBusy(true); setMsg(null);
    try {
      if(token){setShoppingMode("personal");await cartApi.add(token, p.sku_id, qty);}
      else localAdd(p.sku_id,p.title_fa,appliedUnit,qty);
       setMsg({ ok: true, text: "به سبد خرید افزوده شد." }); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : "افزودن ناموفق بود" }); }
    finally { setBusy(false); }
  };

  const unitGross = d.price_minor != null ? (d.price_incl_vat_minor ?? d.price_minor) : null;
  const hasQtyTiers = (eligible?.tiers.retail.length ?? 0) > 0;
  // Unit price (incl. VAT) that applies to the chosen quantity: the matching retail tier, else the base price.
  // Display only — the cart re-prices server-side (cart_service → sale_eligibility.unit_price).
  const activeTier = hasQtyTiers ? tierFor(eligible!.tiers.retail, qty) : null;
  const appliedUnit = activeTier ? gross(activeTier.unit_price_minor, d.vat_bps ?? 0) : unitGross;
  const colorOf=(a:Record<string,unknown>)=>[a.color,a.colour,a["رنگ"]].find((v):v is string=>typeof v==="string"&&!!v.trim());
  const hasColors=d.variants.some(v=>colorOf(v.attributes));
  const specGroups = (d.spec_groups ?? []).filter((g) => g.items.length > 0);
  // Stitch «ویژگی‌های اصلی»: the first four real spec rows (API), never invented copy.
  const keySpecs = (specGroups.length ? specGroups.flatMap((g) => g.items.map((i) => ({ label: i.label_fa, value: i.value_fa })))
    : p.specs.filter((x) => x.value != null && typeof x.value !== "object").map((x) => ({ label: x.label, value: String(x.value) }))).slice(0, 4);
  const seller = eligible ?? d.offers[0];
  const lastCategory = d.breadcrumbs[d.breadcrumbs.length - 1];
  const cartBar = d.cta === "add_to_cart" && mode === "personal";

  const msgBox = msg && <p role="status" className={cn("rounded-xl px-3 py-2 text-sm", msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800")}>{msg.text}{msg.ok && <> — <Link href={token?"/cart":"#guest-cart"} className="font-bold underline">مشاهده سبد</Link></>}</p>;

  const personalPrice=unitGross!=null?formatPrice(unitGross):<span className="text-sm text-amber-800">استعلام قیمت</span>;
  const personalPriceNote=unitGross!=null&&d.vat_bps?"با مالیات بر ارزش افزوده":undefined;
  const warranty=specGroups.flatMap(g=>g.items).find(i=>/گارانتی|ضمانت/.test(i.label_fa))?.value_fa;
  return (
    <div className={cn("bg-[#F6F4EF]", cartBar && "pb-28 lg:pb-0")} dir="rtl">
      <div className="container-page py-4 lg:py-6">
        <nav aria-label="مسیر" className="mb-6 flex flex-wrap items-center gap-2 text-xs leading-5 text-[#304A59]">
          <Link href="/" className="transition-colors duration-150 hover:text-[#0A2735]">صفحه اصلی</Link>
          {d.breadcrumbs.map((b) => <span key={b.slug} className="flex items-center gap-1"><ChevronLeft className="h-3 w-3" aria-hidden="true" /><Link href={`/category/${b.slug}`} className="hover:text-ink">{b.name_fa}</Link></span>)}
          <span className="flex min-w-0 items-center gap-1"><ChevronLeft className="h-3 w-3" aria-hidden="true" /><span aria-current="page" className="max-w-[16rem] truncate font-medium text-[#0A2735]">{p.title_fa}</span></span>
        </nav>



        <section aria-label="مشخصات و خرید کالا" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)] lg:gap-x-8 lg:gap-y-6 lg:rounded-[18px] lg:border lg:border-[#E4E2DD] lg:bg-white lg:p-8 xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(300px,3fr)] xl:items-start">
          {/* Stitch _11 mobile order: gallery → info → buy box; _2 desktop: three columns in one card. */}
          {!p.images.length
            ? <div className="relative aspect-square lg:col-start-1 lg:row-start-1"><IconTile slug={d.breadcrumbs.at(-1)?.slug ?? ""} name={d.breadcrumbs.at(-1)?.name_fa ?? ""} color={d.test_good ? TEST_COLOR : undefined} />
                <span className="absolute inset-x-0 bottom-4 text-center text-xs text-[#304A59]">عکس این کالا هنوز ثبت نشده است</span></div>
            : <ProductGallery images={p.images} title={p.title_fa} className="lg:col-start-1 lg:row-start-1" />}

          <div className={cn(card, "min-w-0 space-y-4 p-4 lg:col-start-1 lg:row-start-2 lg:border-0 lg:p-0 xl:col-start-2 xl:row-start-1")}>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {p.brand_fa && <span className="rounded-[6px] bg-[#F6F4EF] px-2 py-1 text-xs font-medium leading-4 text-[#004E72]">{p.brand_fa}</span>}
              {p.brand_fa && lastCategory && <span aria-hidden="true" className="text-mm-muted">•</span>}
              {lastCategory && <Link href={`/category/${lastCategory.slug}`} className="rounded-[6px] bg-[#F6F4EF] px-2 py-1 text-xs font-medium leading-4 text-[#004E72] hover:text-[#0A2735]">{lastCategory.name_fa}</Link>}
              {rating && rating.count > 0 && (
                <a href="#reviews" className="ms-auto flex items-center gap-1 rounded-[6px] bg-[#F2C14E] px-2 py-1 text-xs font-medium leading-4 tabular-nums text-[#0A2735]">
                  <Star className="h-3.5 w-3.5 fill-[#0A2735] text-[#0A2735]" aria-hidden="true" />{toPersianNum(rating.average.toFixed(1))}
                  <span>({toPersianNum(rating.count)} دیدگاه)</span></a>)}
            </div>
            <div>
              <h1 className="text-balance text-[24px] font-bold leading-[34px] text-[#0A2735]">{p.title_fa}</h1>
              {p.variant_label && <p className="mt-1 text-sm text-mm-muted">{p.variant_label}</p>}
              {d.test_price_minor ? <p className="mt-3 flex items-center gap-2 text-lg font-black text-[#0A2735]">{formatPrice(d.test_price_minor)}<TestTag good={d.test_good} label={d.test_good ? "کالای تست" : "قیمت تست"} /></p> : null}
              {d.source_price_minor && d.price_minor == null ? <p className="mt-3 flex items-baseline gap-2 text-lg font-black tabular-nums text-[#0A2735]">{formatPrice(d.source_price_minor)}<span className="text-xs font-bold text-mm-muted">قیمت فهرست {p.brand_fa ?? "تأمین‌کننده"}</span></p> : null}
              <p className="mt-2 text-xs text-mm-muted">کد کالا: <span dir="ltr" className="font-bold">{p.sku}</span></p>
            </div>
            {p.description_fa && (
              <p className="line-clamp-3 text-pretty text-sm leading-[22px] text-[#304A59]">{p.description_fa}</p>)}
            {p.description_fa && <a href="#desc-h" className="-mt-2 inline-block text-xs font-bold text-mm-blue hover:underline">ادامهٔ معرفی کالا</a>}
            {d.variants.length > 1 && (
              <div>
                <p className="mb-2 text-sm font-black text-mm-text">{hasColors?"انتخاب رنگ و مدل":"انتخاب مدل / اندازه"}</p>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="انتخاب مدل">
                  {d.variants.map((v) => (
                    <Link key={v.slug} href={`/products/${v.slug}`} role="radio" aria-checked={v.selected} scroll={false}
                      className={cn("rounded-xl border px-3 py-2 text-sm font-bold", v.selected ? "border-ink bg-ink text-white" : "border-neutral-200 bg-white text-mm-text hover:border-ink")}>
                      {colorOf(v.attributes) && <span className="block">{colorOf(v.attributes)}</span>}{v.label ?? v.title_fa}
                      {v.price_minor != null && <span className="block text-[11px] font-normal opacity-80">{formatPrice(v.price_minor)}</span>}
                    </Link>))}
                </div>
              </div>
            )}

            {keySpecs.length > 0 && (
              <div>
                <h2 className="mb-1 text-[15px] font-semibold leading-6 text-[#0A2735]">ویژگی‌های اصلی</h2>
                <ul className="grid grid-cols-2 gap-2">
                  {keySpecs.map((k, i) => (
                    <li key={`${k.label}-${i}`} className="flex items-start gap-1 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-[#304A59]">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-[#004E72]" aria-hidden="true" />
                      <span className="min-w-0 break-words"><span className="text-mm-muted">{k.label}:</span> <span className="font-bold">{k.value}</span></span>
                    </li>))}
                </ul>
                {(specGroups.length > 0 || p.specs.length > 0) && <a href="#spec-h" className="mt-2 inline-block text-xs font-bold text-mm-blue hover:underline">مشاهده همه ویژگی‌ها فنی</a>}
              </div>)}
          </div>

          <aside aria-label="خرید" className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 xl:col-start-3 xl:row-span-1">
            <div className="lg:sticky lg:top-4">
              <div className="rounded-[14px] border border-[#E4E2DD] bg-[#F6F4EF] p-4 sm:p-6">
                {seller && (
                  <div className="mb-4 flex items-center gap-3 border-b border-[#E4E2DD] pb-2">
                    <Store className="h-5 w-5 flex-none text-[#004E72]" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold leading-5 text-[#0A2735]">{seller.seller}
                        {seller.provenance === "test" && <span className="mr-2 rounded bg-violet-100 px-1.5 text-[10px] font-bold text-violet-800">TEST</span>}</span>
                      <span className="block text-xs leading-5 text-[#304A59]">{eligible ? "فروشندهٔ دارای قیمت تأییدشده" : "تأمین‌کنندهٔ این کالا"}{seller.seller_city ? ` · ${seller.seller_city}` : ""}</span>
                    </span>
                  </div>
                )}

                {comingSoon ? (
                  <div className="space-y-2">
                    <p className="rounded-xl bg-honey-tint px-3 py-3 text-center text-base font-black text-ink ring-1 ring-honey/50">{d.test_good ? "کالای تست" : "به‌زودی"}</p>
                    {d.sale_blocker && SALE_BLOCKER_FA[d.sale_blocker] && <p className="text-xs leading-6 text-mm-muted">{SALE_BLOCKER_FA[d.sale_blocker]}</p>}
                  </div>
                ) : (
                  <>
                    {!orgOnlyHidden && <div className="mb-3 flex items-center justify-between gap-2">
                      <h2 className="flex items-center gap-2 text-sm font-black text-mm-text"><Layers className="h-4 w-4" aria-hidden="true" />انتخاب شیوهٔ خرید و ساختار قیمت</h2>
                    </div>}
                    <div role="radiogroup" aria-label="شیوهٔ خرید" className="space-y-2.5">
                      {showOrg && (
                        <ModeCard selected={mode === "org"} onSelect={() => setPicked("org")} title="خرید عمده و سازمانی"
                          subtitle="ثبت در میز سفارش سازمان؛ قیمت پلکانی یا قراردادی"
                          price={<span className="text-sm text-mm-muted">درخواست خرید</span>} />
                      )}
                      {showPersonal && (
                        <ModeCard selected={mode === "personal"} onSelect={() => setPicked("personal")} title="خرید تک و خانوار"
                          subtitle={eligible ? `حداقل سفارش: ${toPersianNum(moq)}${eligible.max_order_quantity ? ` · حداکثر ${toPersianNum(eligible.max_order_quantity)}` : ""}` : "خرید شخصی"}
                          price={personalPrice} priceNote={personalPriceNote} />
                      )}
                    </div>
                    {!orgAllowed && orgBuyer && <p className="mt-2 text-xs text-mm-muted">این کالا فقط برای خرید شخصی عرضه می‌شود.</p>}
                    {orgOnlyHidden && <p className="rounded-lg bg-mm-bg px-3 py-3 text-xs leading-6 text-mm-muted">این کالا فقط برای سازمان‌های طرف قرارداد عرضه می‌شود. <Link href="/business" className="font-bold text-mm-blue underline">ورود سازمان‌ها</Link></p>}
                    {d.org_only && showOrg && <p className="mt-2 rounded-lg bg-sky-50 px-3 py-2 text-xs font-bold text-sky-900">بسته‌بندی عمده / ویژه سازمان‌ها؛ فقط از مسیر خرید سازمانی قابل سفارش است.</p>}

                    <div className="mt-4 space-y-3">
                      {mode === "personal" && showPersonal && (
                        <>
                          {d.price_minor != null ? (
                            <div className="space-y-0.5">
                              {d.unit_price && <p className="text-xs font-bold text-mm-text tabular-nums">{d.unit_price.label_fa}: {formatPrice(Math.round(d.unit_price.price_minor * (1 + (d.vat_bps ?? 0) / 10000)))}</p>}
                              {d.vat_bps ? <p className="text-[11px] text-mm-muted">با احتساب {toPersianNum(d.vat_bps / 100)}٪ مالیات بر ارزش افزوده</p> : null}
                              <p className="flex items-center gap-1 text-xs text-emerald-700"><CheckCircle2 className="h-4 w-4" /> قیمت و موجودی تأییدشده فروشنده (۲۴ ساعت اخیر)</p>
                            </div>
                          ) : (
                            <div>
                              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-900">{SALE_BLOCKER_FA[d.sale_blocker ?? ""] ?? "خرید مستقیم این کالا فعلاً ممکن نیست."}</p>
                            </div>
                          )}

                          {d.cta === "add_to_cart" && hasQtyTiers && eligible && <div className="lg:hidden"><TierBlock tiers={eligible.tiers.retail} qty={qty} base={unitGross} vatBps={d.vat_bps ?? 0} /></div>}
                          {d.cta === "add_to_cart" ? (
                            <div className="hidden space-y-3 lg:block">
                              {hasQtyTiers && eligible && <TierBlock tiers={eligible.tiers.retail} qty={qty} base={unitGross} vatBps={d.vat_bps ?? 0} />}
                              <div className="flex items-center justify-between gap-3 rounded-[10px] border border-[#E4E2DD] bg-white px-4 py-1">
                                <span className="text-xs font-medium text-[#304A59]">تعداد<span className="block text-xs font-normal text-mm-muted">حداقل {toPersianNum(moq)} عدد</span></span>
                                <QtyStepper value={qty} min={moq} max={eligible?.max_order_quantity ?? 999} onChange={setQty} label="تعداد" />
                              </div>
                              {appliedUnit != null && (
                                <p className="flex items-center justify-between text-sm"><span className="font-bold text-mm-text">جمع برآورد{hasQtyTiers ? " با قیمت پلکانی" : ""}</span><span className="font-black tabular-nums text-ink">{formatPrice(appliedUnit * qty)}</span></p>
                              )}
                              <button type="button" onClick={add} disabled={busy} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-[#FF6D41] px-6 py-2 text-sm font-semibold leading-5 text-[#0A2735] transition-opacity duration-150 hover:opacity-90 active:scale-[0.99] disabled:opacity-60">
                                <ShoppingCart className="h-4 w-4" aria-hidden="true" />{busy ? "در حال افزودن…" : "افزودن به سبد خرید"}</button>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center justify-between gap-3 rounded-xl bg-white p-3">
                                <span className="text-sm font-bold text-mm-text">تعداد</span>
                                <QtyStepper value={qty} min={1} max={100000} onChange={setQty} label="تعداد" />
                              </div>
                              <Link href={`/requests/new?slug=${encodeURIComponent(p.slug)}&quantity=${qty}`}
                                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-ink px-3 py-3 text-center text-sm font-bold text-white hover:bg-brand-blueDark">
                                <Receipt className="h-4 w-4" aria-hidden="true" />استعلام قیمت / درخواست خرید</Link>
                              {d.cta === "request_quote" && <StockAlert slug={p.slug} />}
                            </>
                          )}
                          <div className={cn(d.cta === "add_to_cart" && "hidden lg:block")}>{msgBox}</div>
                          {/* Stitch 164: soft-yellow bulk hint → the public «سفارش عمده و مراسم» section (D-2026-12-07-1). */}
                          <Link href="/bulk" className="block rounded-xl border border-sun/60 bg-sun-soft/90 p-2.5 text-center text-xs font-bold text-petrol hover:bg-sun-soft">
                            تعداد بالا یا خرید مراسم؟ ثبت در «سفارش عمده و مراسم»</Link>
                        </>
                      )}
                      {mode === "org" && showOrg && (
                        inOrg ? <OrgRequestBox product={{ name: p.title_fa, master_product_id: p.master_product_id, image_url: p.images[0], sku: p.sku }} />
                          : <Link href="/org" className="flex h-12 items-center justify-center gap-2 rounded-xl border border-ink text-sm font-bold text-ink hover:bg-ink hover:text-white">
                              <Building2 className="h-4 w-4" aria-hidden="true" />خرید عمده یا سازمانی این کالا</Link>
                      )}
                    </div>
                  </>
                )}

                {seller&&<p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">{STOCK_FA[seller.stock_state]}{seller.available!=null&&seller.available>0&&seller.available<=5&&` · تنها ${toPersianNum(seller.available)} عدد باقی مانده`}</p>}
                {!d.test_good && <ul className="mt-5 space-y-2 border-t border-warm-beige pt-4 text-xs leading-6 text-mm-muted">
                  <li>گارانتی · {warranty||"اطلاعاتی ثبت نشده است"}</li>
                  <li>ارسال · {seller?.lead_time_days!=null?`زمان تأمین ${toPersianNum(seller.lead_time_days)} روز`:"بررسی روش ارسال در سبد خرید"}</li>
                  <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 flex-none text-ink" aria-hidden="true" />مشخصات کالا از منبع رسمی برند ثبت شده است. قیمتی که می‌بینید همیشه قیمت تأییدشده فروشنده است، نه قیمت تخمینی.</li>
                  {showOrg && <li className="flex gap-2"><Building2 className="mt-0.5 h-4 w-4 flex-none text-ink" aria-hidden="true" />خرید سازمانی از مسیر میز سفارش سازمان ثبت و پیگیری می‌شود.</li>}
                </ul>}
              </div>
            </div>
          </aside>
        </section>

        <LocalBag slug={p.slug} token={token}/>
        <nav aria-label="خدمات خرید" className="mt-5 flex flex-wrap justify-around gap-4 rounded-2xl border bg-white p-5 text-sm font-bold">
          <Link href="/help/buying">راهنمای خرید و پرداخت</Link>
          <Link href="/help/returns">شرایط بازگشت و حق انصراف</Link>
          <Link href="/orders">پیگیری ارسال</Link>
        </nav>
        <div className="mt-4 grid gap-4 lg:mt-6 lg:grid-cols-12 lg:items-start lg:gap-6">
          <div className="min-w-0 lg:col-span-7 xl:col-span-8">
            <SpecPanel description={p.description_fa} groups={specGroups} specs={p.specs} />
          </div>
          <div className="min-w-0 space-y-4 lg:col-span-5 xl:col-span-4">
              {!d.test_good && <section aria-label="فروشندگان" className={cn(card, "p-4 sm:p-5")}>
                <h2 className="mb-3 flex items-center gap-2 text-base font-black text-mm-text"><Store className="h-5 w-5" aria-hidden="true" /> فروشندگان این کالا</h2>
                {!d.offers.length ? (
                  <p className="text-sm leading-7 text-neutral-600">با ثبت استعلام، درخواست شما برای تأمین‌کنندگان این کالا ارسال می‌شود و قیمت روز، موجودی و زمان تحویل به شما اعلام می‌شود.</p>
                ) : (
                  <ul className="space-y-2">
                    {d.offers.map((o) => (
                      <li key={o.offer_id} className="rounded-xl bg-warm-cream p-3">
                        <div className="flex items-start justify-between gap-3">
                          <p className="min-w-0 font-bold text-mm-text">{o.seller}{o.seller_city ? <span className="text-xs font-normal text-mm-muted"> · {o.seller_city}</span> : null}
                            {o.provenance === "test" && <span className="mr-2 rounded bg-violet-100 px-1.5 text-[10px] font-bold text-violet-800">TEST</span>}</p>
                          <div className="flex-none text-left text-sm font-black text-ink">{o.price_minor != null ? formatPrice(o.price_minor) : <span className="text-xs font-bold text-amber-700">قیمت تأییدنشده</span>}</div>
                        </div>
                        <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-mm-muted">
                          <span>{PRICING_MODE_FA[o.pricing_mode] ?? o.pricing_mode}</span>
                          <span className="flex items-center gap-1"><PackageCheck className="h-3.5 w-3.5" />{STOCK_FA[o.stock_state]}{o.available != null && o.stock_state === "in_stock" ? ` (${toPersianNum(o.available)})` : ""}</span>
                          <span>حداقل سفارش: {toPersianNum(o.min_order_quantity)}{o.max_order_quantity ? ` · حداکثر ${toPersianNum(o.max_order_quantity)}` : ""}</span>
                          {o.lead_time_days != null && <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />تأمین {toPersianNum(o.lead_time_days)} روز</span>}
                        </p>
                        {(o.tiers.retail.length > 0) && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {o.tiers.retail.map((t, i) => <span key={`r${i}`} className="rounded-lg bg-white px-2 py-1 text-[11px] text-mm-text ring-1 ring-neutral-200"><User className="ml-1 inline h-3 w-3" aria-hidden="true" />{toPersianNum(t.min_qty)}{t.max_qty ? `–${toPersianNum(t.max_qty)}` : "+"} عدد: {formatPrice(t.unit_price_minor)}</span>)}
                          </div>)}
                      </li>))}
                  </ul>
                )}
                {!d.sales_enabled && d.offers.some((o) => o.price_minor != null) && (
                  <p className="mt-2 flex items-start gap-1 text-xs text-amber-800"><AlertTriangle className="h-4 w-4 flex-none" /> خرید آنلاین تا اتصال درگاه پرداخت فعال نیست؛ از «درخواست خرید» استفاده کنید.</p>)}
              </section>}

          </div>
        </div>

        {/* Customer reviews (Stitch 78, wave 3): server-rendered section passed in by page.tsx. */}
        {reviews}

        {d.alternatives.length > 0 && <section className="mt-8"><h2 className="mb-3 flex items-center gap-2 text-lg font-black text-mm-text md:text-[22px]"><BadgeCheck className="h-5 w-5 text-honey" aria-hidden="true" />جایگزین‌های هم‌نوع</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{d.alternatives.slice(0, 8).map((c) => <MiniCard key={c.slug} c={c} category={d.breadcrumbs.at(-1)} />)}</div></section>}
        {d.related.length > 0 && <section className="mt-8"><h2 className="mb-3 text-lg font-black text-mm-text md:text-[22px]">کالاهای مرتبط</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{d.related.slice(0, 8).map((c) => <MiniCard key={c.slug} c={c} category={d.breadcrumbs.at(-1)} />)}</div></section>}
      </div>

      {cartBar && (
        // Mobile sticky purchase bar (Stitch 12): quantity stepper + add to cart with the live total.
        // Below 768px it sits on top of the site's bottom tab bar (64px + safe area); the 60AI button is lifted
        // above it on this page only (scoped <style>, removed when the bar unmounts).
        <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-40 border-t border-neutral-200 bg-white/95 px-4 pb-3 pt-3 shadow-[0_-4px_16px_rgba(10,39,53,0.06)] backdrop-blur md:bottom-0 md:pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
          <style>{"@media (max-width:767px){.assistant-fab{bottom:calc(148px + env(safe-area-inset-bottom))!important}button.fixed.bottom-20.left-4{bottom:calc(212px + env(safe-area-inset-bottom))!important}}"
            + "@media (min-width:768px) and (max-width:1023px){button.fixed.bottom-20.left-4{bottom:88px!important}}"}</style>
          {msgBox && <div className="mb-2">{msgBox}</div>}
          <div className="flex items-center gap-2">
            <QtyStepper value={qty} min={moq} max={eligible?.max_order_quantity ?? 999} onChange={setQty} label="تعداد" className="h-12 flex-none" compact />
            <button type="button" onClick={add} disabled={busy} className="flex h-12 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl bg-cta px-3 text-white hover:bg-cta-hover disabled:opacity-60">
              <span className="flex items-center gap-1.5 whitespace-nowrap text-sm font-bold"><ShoppingCart className="h-4 w-4" aria-hidden="true" />{busy ? "در حال افزودن…" : "افزودن به سبد"}</span>
              {unitGross != null && <span className="truncate text-[13px] font-black tabular-nums">{formatPrice((appliedUnit ?? unitGross) * qty)}</span>}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
