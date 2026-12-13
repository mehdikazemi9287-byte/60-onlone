"use client";
// «پک‌ساز — پک خودت را بساز» (Stitch 2026-12-13: screens _17 desktop / _10 mobile; owner allowed a new look).
// LOGIC IS A VERBATIM COPY of components/home/PackBuilderInteractive.tsx (kept, unchanged): same draft storage key,
// catalog/product APIs, exact totals, two confirmation steps (بررسی → تأیید) before the cart, personal/organizational
// channel rules and PackOrgRequest. Only markup, styling and visible wording («پک» before approval) differ.
// Payload strings sent to the API (request subject, PackOrgRequest purposeLabel) are intentionally unchanged.
import { scopedDraftKey } from "@/lib/client-draft-storage";
import { exactPackTotals, positiveInteger } from "@/lib/pack-input";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Minus, Trash2, Search, ShoppingBasket, ArrowRight } from "lucide-react";
import { apiRequest, cart, newIdempotencyKey } from "@/lib/api";
import { storefront, type Card, type ProductPage, type TaxNode } from "@/lib/storefront";
import { useAuth } from "@/lib/auth-context";
import { useModeAccess } from "@/lib/shopping-mode";
import { formatPrice, toPersianNum } from "@/lib/utils";
import { PackOrgRequest } from "@/components/home/PackOrgRequest";
import { ProductImage, type DraftLine, type PackDraft } from "@/components/home/PackBuilderInteractive";
import { P } from "./stitch-tokens";

const DRAFT_KEY = "60o_pack_builder_draft";
const inputClass = "h-11 w-full rounded-lg border border-[#E9E4DA] bg-white px-3 text-sm text-[#0A2735] placeholder:text-[#8A97A0] focus:border-[#004E72] focus:outline-none focus:ring-4 focus:ring-[#004E72]/10";

export function PackBuilderStitch({ draft, onBack, onStep }: { draft: PackDraft; onBack: () => void; onStep: (step: number) => void }) {
  const { token } = useAuth();
  const router = useRouter();
  const [lines, setLines] = useState(draft.items);
  const [count, setCount] = useState(String(draft.count ?? 1));
  const [details, setDetails] = useState<Record<string, ProductPage>>({});
  const [query, setQuery] = useState(""), [category, setCategory] = useState("");
  const [categories, setCategories] = useState<TaxNode[]>([]), [products, setProducts] = useState<Card[]>([]);
  const [page,setPage]=useState(1),[pages,setPages]=useState(1),[productTotal,setProductTotal]=useState(0);
  const [loading, setLoading] = useState(true), [searchError, setSearchError] = useState("");
  const [refresh, setRefresh] = useState(0), [refreshing, setRefreshing] = useState(false), [error, setError] = useState("");
  const [review, setReview] = useState(false), [busy, setBusy] = useState(false), [done, setDone] = useState<"cart" | "request" | null>(null);
  const [orgOpen, setOrgOpen] = useState(false);
  // D-2026-11-29-2: the organizational path (PackOrgRequest) is offered only to an active purchasing role.
  const orgBuyer = useModeAccess().org;
  const requestKey = useRef<string>("");
  const added = useRef(new Set<string>());
  const packCount = positiveInteger(count) ?? NaN;
  const validCount = Number.isInteger(packCount) && packCount > 0 && packCount <= 100000;
  const slugs = lines.map(l => l.slug).join("|");
  useEffect(() => { apiRequest<{ items: TaxNode[] }>("/storefront/taxonomy").then(r => setCategories(r.items)).catch(() => {}); }, []);
  useEffect(() => {
    let active = true;
    setLoading(true); setSearchError("");
    const timer = setTimeout(() => { const qs = new URLSearchParams({ q: query, category, page_size: "12", page: String(page), sort: "relevance" });
      apiRequest<{ items: Card[]; total: number; total_pages: number }>(`/storefront/products?${qs}`).then(r => { if (active) {setProducts(r.items);setPages(Math.max(1,r.total_pages));setProductTotal(r.total);} })
        .catch(e => { if (active) { setProducts([]); setSearchError(e.message); } }).finally(() => { if (active) setLoading(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [query, category, page]);
  useEffect(() => {
    let active = true;
    setRefreshing(true);
    Promise.all(lines.map(l => storefront.product(l.slug, token).then(d => [l.slug, d] as const).catch(() => [l.slug, null] as const)))
      .then(rows => { if (active) { setDetails(Object.fromEntries(rows.filter((r): r is readonly [string, ProductPage] => r[1] !== null))); setRefreshing(false); } });
    return () => { active = false; };
  }, [slugs, token, refresh]); // eslint-disable-line react-hooks/exhaustive-deps -- quantity edits do not require a new catalog read (same as PackBuilderInteractive).
  useEffect(() => { try { localStorage.setItem(scopedDraftKey(DRAFT_KEY), JSON.stringify({ items: lines, count: validCount ? packCount : 1 })); } catch { /* storage may be unavailable */ } }, [lines, count]); // eslint-disable-line react-hooks/exhaustive-deps
  const update = (next: DraftLine[]) => { setLines(next); setReview(false); setDone(null); requestKey.current = ""; };
  const changeQty = (slug: string, delta: number) => update(lines.map(l => l.slug === slug ? { ...l, quantity: Math.max(1, Math.min(100000, l.quantity + delta)) } : l));
  const add = (p: Card) => {
    if (lines.some(l => l.slug === p.slug)) changeQty(p.slug, 1);
    else update([...lines, { slug: p.slug, title: p.title_fa, quantity: 1, imageUrl: p.image_url, priceMinor: null }]);
  };
  const unpriced = lines.filter(l => details[l.slug]?.price_minor == null);
  const unavailable = lines.filter(l => details[l.slug] && details[l.slug].cta !== "add_to_cart");
  const unresolved = lines.filter(l => !details[l.slug]);
  const totals=exactPackTotals(lines.map(l=>({quantity:l.quantity,priceMinor:details[l.slug]?.price_minor??null})),packCount);
  const total=totals.perPackMinor??0;
  // Estimate from the latest known supplier/list prices — never a sale price (carts use live offers only).
  const knownPrice = (slug: string) => details[slug]?.price_minor ?? details[slug]?.list_price_minor ?? null;
  const estimatedTotals=exactPackTotals(lines.map(l=>({quantity:l.quantity,priceMinor:knownPrice(l.slug)})),packCount);
  const estimate=!refreshing && estimatedTotals.status==="exact"?estimatedTotals.perPackMinor:null;
  const orgOnly = lines.filter(l => !(details[l.slug]?.allowed_channels??["retail","organization"]).includes("retail"));
  const orgAllowed=lines.every(l=>(details[l.slug]?.allowed_channels??["retail","organization"]).includes("organization"));
  const personalAllowed=lines.every(l=>(details[l.slug]?.allowed_channels??["retail","organization"]).includes("retail"));
  const completePrice = lines.length > 0 && !refreshing && !unpriced.length && totals.status==="exact";
  const canBuy = completePrice && !unavailable.length && !unresolved.length;
  const valid = (orgAllowed||personalAllowed) && validCount && lines.length > 0 && !refreshing && !unresolved.length && totals.status!=="invalid";
  const goReview=()=>{setReview(true);window.scrollTo({top:0,behavior:"auto"});};
  async function submit() {
    if (busy || !valid || done) return;
    if (!token) { router.push("/login?next=/pack-builder"); return; }
    setBusy(true); setError("");
    try {
      if (canBuy) {
        for (const l of lines) {
          if (added.current.has(l.slug)) continue;
          // Cart validates offer, stock and quantity on the server; only real SKU IDs are sent.
          await cart.add(token, details[l.slug].product.sku_id, l.quantity * packCount);
          added.current.add(l.slug);
        }
        setDone("cart");
      } else {
        requestKey.current ||= newIdempotencyKey();
        await apiRequest("/requests", { token, method: "POST", headers: { "Idempotency-Key": requestKey.current }, body: JSON.stringify({
          kind: "price", subject: "استعلام قیمت سبد آماده‌ی سفارشی", message: `تعداد سبد آماده: ${packCount}`, organization_id: null,
          items: lines.map(l => ({ slug: l.slug, quantity: l.quantity * packCount })),
        }) });
        setDone("request");
      }
    } catch (e) { setError((e instanceof Error ? e.message : "ثبت ناموفق بود") + (added.current.size ? "؛ اقلام ثبت‌شده در سبد خرید محفوظ‌اند. ادامه فقط اقلام باقی‌مانده را اضافه می‌کند." : "")); }
    finally { setBusy(false); }
  }
  useEffect(() => { onStep(done ? 3 : review ? 2 : 1); }, [done, review, onStep]);
  const locked = busy || added.current.size > 0 || done !== null;
  const units = lines.reduce((n,l) => n+l.quantity,0);
  const priceLine = (slug: string) => refreshing ? "در حال بررسی…" : !details[slug] ? "دریافت اطلاعات ناموفق" : details[slug].price_minor != null ? formatPrice(details[slug].price_minor!) : details[slug].list_price_minor ? `قیمت فهرست ${formatPrice(details[slug].list_price_minor!)}` : "استعلام قیمت";
  const qtyBtn = "flex h-11 w-11 items-center justify-center rounded-lg border border-[#E9E4DA] bg-white text-[#0A2735] disabled:opacity-40";

  // Selected lines. In edit mode they sit in the side panel (Stitch «پک اختصاصی شما»); in review mode they are the main column.
  const composition = <ul className="divide-y divide-[#EFEAE0]">{lines.map(l => <li key={l.slug} className="flex flex-wrap items-center gap-3 py-3">
    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-[#EFEAE0]"><ProductImage src={details[l.slug]?.product.images[0] ?? l.imageUrl} title={l.title} /></div>
    <div className="min-w-0 flex-1"><p className="line-clamp-2 text-sm font-bold text-[#0A2735]">{details[l.slug]?.product.title_fa ?? l.title}</p><p className="mt-1 text-xs tabular-nums text-[#5B6B75]">{priceLine(l.slug)}{details[l.slug]?.org_only && " · ویژه خرید سازمانی"}{details[l.slug]?.cta === "request_quote" && " · خرید مستقیم در دسترس نیست"}</p></div>
    <div className="flex items-center gap-1.5">{!review && <button type="button" disabled={locked || l.quantity <= 1} aria-label={`کاهش تعداد ${l.title}`} onClick={() => changeQty(l.slug, -1)} className={qtyBtn}><Minus className="h-4 w-4" /></button>}<span className="min-w-6 text-center text-sm font-bold tabular-nums text-[#0A2735]">{toPersianNum(l.quantity)}{review && details[l.slug]?.product.unit ? " " + details[l.slug].product.unit : ""}</span>{!review && <><button type="button" disabled={locked} aria-label={`افزایش تعداد ${l.title}`} onClick={() => changeQty(l.slug, 1)} className={qtyBtn}><Plus className="h-4 w-4" /></button><button type="button" disabled={locked} aria-label={`حذف ${l.title}`} onClick={() => update(lines.filter(x => x.slug !== l.slug))} className="flex h-11 w-11 items-center justify-center rounded-lg text-red-700 hover:bg-red-50 disabled:opacity-40"><Trash2 className="h-4 w-4" /></button></>}</div>
  </li>)}</ul>;

  return <section id="custom-builder" className="space-y-5 pb-24 lg:pb-0" aria-labelledby="builder-heading">
    {!locked && <button type="button" onClick={review ? () => setReview(false) : onBack} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#E9E4DA] bg-white px-4 text-sm font-bold text-[#0A2735] hover:border-[#004E72] hover:text-[#004E72]"><ArrowRight className="h-4 w-4" aria-hidden />{review ? "بازگشت به ویرایش پک" : "بازگشت به پک‌ها"}</button>}
    <div className="grid items-start gap-5 rounded-2xl border-2 bg-white p-4 sm:p-6 lg:grid-cols-12 lg:gap-8" style={{ borderColor: P.yellow }}>
      <div className="min-w-0 space-y-4 lg:col-span-8">
        <div>
          <h2 id="builder-heading" className="text-xl font-black text-[#0A2735] md:text-2xl">{review ? "بازبینی پک — مرحله‌ی دوم" : "پک‌ساز — پک خودت را بساز"}</h2>
          <p className="mt-1 text-sm leading-7 text-[#5B6B75]">{review ? "اقلام، تعداد و مبلغ را بررسی کنید و سپس پک را تأیید کنید؛ برای اقلام فاقد قیمت درخواست استعلام ثبت می‌شود." : "اقلام دلخواه را به پک اختصاصی خود اضافه یا کم کنید؛ جمع بر اساس قیمت روز کالاها محاسبه می‌شود."}</p>
        </div>
        {review ? <div className="rounded-xl border border-[#EFEAE0] p-3 sm:p-4" style={{ background: P.warm }}>{composition}</div> : <>
          <div className="grid gap-3 rounded-xl p-3 sm:grid-cols-2 sm:p-4" style={{ background: P.warm }}>
            <label className="space-y-1 text-sm text-[#0A2735]"><span className="font-bold">جستجوی کالا یا برند</span><span className="relative block"><Search className="pointer-events-none absolute right-3 top-3.5 h-4 w-4 text-[#8A97A0]" aria-hidden /><input className={`${inputClass} pr-9`} value={query} onChange={e => {setQuery(e.target.value);setPage(1);}} placeholder="نام کالا یا برند" /></span></label>
            <label className="space-y-1 text-sm text-[#0A2735]"><span className="font-bold">دسته‌بندی</span><select className={inputClass} value={category} onChange={e => {setCategory(e.target.value);setPage(1);}}><option value="">همه دسته‌ها</option>{categories.map(c => <option key={c.slug} value={c.slug}>{c.name_fa}</option>)}</select></label>
          </div>
          {searchError && <p role="alert" className="py-4 text-sm text-red-700">{searchError}</p>}
          {loading ? <div role="status" aria-label="در حال دریافت کالاها" className="grid gap-3 sm:grid-cols-2">{[0,1,2,3].map(i => <div key={i} className="h-24 animate-pulse rounded-xl" style={{ background: P.warm }} />)}</div>
            : <div className="grid gap-3 sm:grid-cols-2">{products.map(p => { const inPack = lines.find(l => l.slug === p.slug); return <article key={p.slug} className="flex min-w-0 items-center gap-3 rounded-xl border p-3" style={{ background: P.warm, borderColor: inPack ? P.navy : P.line }}>
              <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg"><ProductImage src={p.image_url} title={p.title_fa} /></div>
              <div className="min-w-0 flex-1">
                <Link href={`/products/${p.slug}`} className="line-clamp-2 text-sm font-bold leading-6 text-[#0A2735] hover:text-[#004E72]">{p.title_fa}</Link>
                <p className="mt-0.5 text-xs font-bold tabular-nums text-[#5B6B75]">{p.price_minor != null ? formatPrice(p.price_minor) : p.list_price_minor ? `قیمت فهرست ${formatPrice(p.list_price_minor)}` : "استعلام قیمت"}</p>
              </div>
              <button type="button" disabled={locked || (!inPack && lines.length>=50)} onClick={() => add(p)} aria-label={`افزودن ${p.title_fa} به پک`}
                className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border px-3 text-xs font-bold transition hover:text-white disabled:opacity-50" style={{ borderColor: P.navy, color: inPack ? "#fff" : P.navy, background: inPack ? P.navy : "#fff" }}
                onMouseEnter={e => { if (!inPack) { e.currentTarget.style.background = P.navy; e.currentTarget.style.color = "#fff"; } }} onMouseLeave={e => { if (!inPack) { e.currentTarget.style.background = "#fff"; e.currentTarget.style.color = P.navy; } }}>
                {inPack ? <>{toPersianNum(inPack.quantity)} در پک <Plus className="h-3.5 w-3.5" aria-hidden /></> : <>افزودن <Plus className="h-3.5 w-3.5" aria-hidden /></>}
              </button>
            </article>; })}</div>}
          {!loading&&!searchError&&productTotal>0&&<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EFEAE0] p-3 text-xs text-[#5B6B75]"><span>{toPersianNum(productTotal)} کالای قابل افزودن به پک</span>{pages>1&&<nav aria-label="صفحه‌های کالای پک‌ساز" className="flex items-center gap-3"><button type="button" disabled={page<=1} onClick={()=>setPage(v=>v-1)} className="min-h-11 rounded-lg border border-[#E9E4DA] bg-white px-3 disabled:opacity-40">قبلی</button><span className="tabular-nums">{toPersianNum(page)} از {toPersianNum(pages)}</span><button type="button" disabled={page>=pages} onClick={()=>setPage(v=>v+1)} className="min-h-11 rounded-lg border border-[#E9E4DA] bg-white px-3 disabled:opacity-40">بعدی</button></nav>}</div>}
          {!loading && !searchError && !products.length && <p className="py-8 text-center text-sm text-[#5B6B75]">کالایی یافت نشد؛ عبارت یا دسته را تغییر دهید.</p>}
        </>}
      </div>

      <aside className="space-y-3 rounded-xl border border-[#EFEAE0] p-4 sm:p-5 lg:sticky lg:top-40 lg:col-span-4" style={{ background: P.warm }} aria-label="پک اختصاصی شما">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-lg font-black text-[#0A2735]"><ShoppingBasket className="h-5 w-5" style={{ color: P.orange }} aria-hidden /> پک اختصاصی شما</h3>
          <span className="rounded-md px-2 py-0.5 text-xs font-bold tabular-nums" style={{ background: P.yellow, color: P.navy }}>{toPersianNum(units)} قلم</span>
        </div>
        {!review && (lines.length ? <div className="max-h-[360px] overflow-y-auto rounded-lg bg-white px-3">{composition}</div>
          : <p className="rounded-lg border border-dashed border-[#E0D8C8] bg-white p-4 text-center text-sm text-[#5B6B75]">هنوز قلمی انتخاب نشده است.</p>)}
        <p className="text-xs text-[#5B6B75]">{toPersianNum(lines.length)} نوع کالا · {toPersianNum(units)} قلم در هر پک</p>
        <label className="grid grid-cols-2 items-center gap-3 text-sm font-bold text-[#0A2735]">تعداد پک<input aria-label="تعداد پک" type="text" inputMode="numeric" role="spinbutton" aria-valuemin={1} aria-valuemax={100000} aria-valuenow={validCount?packCount:undefined} value={count} disabled={locked} onChange={e => { setCount(e.target.value); setReview(false); requestKey.current = ""; }} className={inputClass} /></label>
        {!validCount && <p role="alert" className="text-xs text-red-700">تعداد پک باید عدد صحیح بین ۱ و ۱۰۰٬۰۰۰ باشد.</p>}
        {lines.length>0&&validCount&&totals.status==="invalid"&&<p role="alert" className="text-xs leading-6 text-red-700">تعداد کل هر قلم در همه پک‌ها حداکثر ۱۰۰٬۰۰۰ است؛ مبلغ هم باید بدون خطای عددی قابل محاسبه باشد.</p>}
        {validCount&&lines.length>0&&<p className="text-xs text-[#5B6B75]">در مجموع {toPersianNum(packCount)} پک و {toPersianNum(units*packCount)} قلم درخواست می‌شود.</p>}
        <dl className="space-y-2 border-t border-[#E9E4DA] pt-3">
          <div className="flex items-center justify-between gap-2 text-sm"><dt className="text-[#5B6B75]">بهای اقلام هر پک</dt><dd className="font-bold tabular-nums text-[#0A2735]">{completePrice ? formatPrice(total) : lines.length ? "استعلام قیمت" : "—"}</dd></div>
          <div className="flex items-center justify-between gap-2"><dt className="text-sm font-bold text-[#0A2735]">جمع کل پک</dt><dd className="text-lg font-black tabular-nums text-[#0A2735]">{completePrice && validCount ? formatPrice(totals.totalMinor!) : lines.length ? "پس از استعلام" : "—"}</dd></div>
        </dl>
        {!completePrice && estimate != null && <div className="rounded-lg bg-white p-3 text-xs leading-6 text-[#0A2735]">
          <p>برآورد هر پک: <b className="tabular-nums">{formatPrice(estimate)}</b>{validCount && packCount > 1 ? <> · برآورد کل: <b className="tabular-nums">{formatPrice(estimatedTotals.totalMinor!)}</b></> : null}</p>
          <p className="text-[#5B6B75]">برآورد بر اساس آخرین قیمت اعلامی تأمین‌کننده است، نه قیمت نهایی؛ قیمت نهایی و موجودی در استعلام تأیید می‌شود.</p></div>}
        {!orgAllowed&&!personalAllowed&&<p role="alert" className="text-xs text-red-700">اقلام شخصی و صرفاً سازمانی را در دو پک جدا ثبت کنید؛ این ترکیب کانال مشترک ندارد.</p>}{!!orgOnly.length && <p className="text-[11px] leading-5 text-[#004E72]">{orgBuyer ? `${toPersianNum(orgOnly.length)} کالای عمده/سازمانی در پک است؛ ثبت فقط از مسیر خرید سازمانی.` : `${toPersianNum(orgOnly.length)} کالای ویژهٔ سازمان‌ها در پک است؛ برای خرید شخصی آن را از پک حذف کنید.`}</p>}
        {!!unpriced.length && !refreshing && <p className="text-[11px] leading-5 text-amber-800">{toPersianNum(unpriced.length)} نوع کالا بدون قیمت؛ جمع نهایی با استعلام.</p>}
        {!!unavailable.length && <p className="text-[11px] leading-5 text-amber-800">{toPersianNum(unavailable.length)} نوع کالا نیازمند تأیید موجودی / فروش.</p>}
        {!refreshing && !!unresolved.length && <button type="button" onClick={() => setRefresh(x => x+1)} className="min-h-11 text-sm font-bold text-[#004E72]">تلاش دوباره برای دریافت قیمت و موجودی</button>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {done ? <div role="status"><p className="mb-3 text-sm text-emerald-800">{done === "cart" ? "پک تأیید شد و به سبد خرید افزوده شد." : "درخواست استعلام ثبت شد."}</p><Link href={done === "cart" ? "/cart" : "/requests"} className="flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-bold text-white" style={{ background: P.navy }}>{done === "cart" ? "مشاهده سبد خرید" : "پیگیری درخواست"}</Link></div>
          : <button type="button" disabled={!valid || busy || (review && !!orgOnly.length && !orgBuyer)} onClick={review ? (orgOnly.length ? () => orgBuyer && setOrgOpen(true) : submit) : goReview} className="min-h-12 w-full rounded-lg px-3 py-3 text-sm font-black text-white transition hover:opacity-90 disabled:opacity-50" style={{ background: review ? P.orange : P.navy }}>{busy ? "در حال ثبت…" : !review ? "بررسی پک و ادامه" : orgOnly.length ? "ادامه در خرید سازمانی" : !token ? "ورود و ادامه" : canBuy ? "تأیید پک و افزودن به سبد" : "ثبت استعلام قیمت"}</button>}
        {orgBuyer && review && valid && !locked && orgAllowed && !orgOnly.length && <button type="button" onClick={() => setOrgOpen(true)} className="min-h-11 w-full rounded-lg border border-[#E9E4DA] bg-white text-sm font-bold text-[#0A2735]">خرید برای سازمان</button>}
        <p className="text-xs leading-5 text-[#5B6B75]">{review && !canBuy ? "برای اقلام فاقد قیمت، درخواست استعلام ثبت می‌شود. پرداخت پس از تأیید قیمت و موجودی است." : review ? "با تأیید، اقلام پک به سبد خرید اضافه می‌شود؛ قیمت و موجودی در زمان ثبت بررسی می‌شود." : "مرحله‌ی اول: بررسی پک. مرحله‌ی دوم: تأیید و افزودن به سبد خرید."}</p>
      </aside>
    </div>
    {!review&&lines.length>0&&<div className="fixed inset-x-4 bottom-20 z-40 flex items-center justify-between gap-3 rounded-2xl border border-[#E9E4DA] bg-white p-3 shadow-lg lg:hidden"><div><b className="text-xs text-[#0A2735]">{toPersianNum(lines.length)} نوع کالا · {validCount?toPersianNum(packCount):"—"} پک</b><p className="mt-1 text-[10px] tabular-nums text-[#5B6B75]">{completePrice&&validCount?formatPrice(totals.totalMinor!):"قیمت نهایی پس از استعلام"}</p></div><button type="button" disabled={!valid||busy} onClick={goReview} className="min-h-11 rounded-lg px-4 text-xs font-bold text-white disabled:opacity-40" style={{background:P.navy}}>بررسی پک</button></div>}
    {orgOpen && orgBuyer && <PackOrgRequest lines={lines.map((l,key) => ({ key, slug:l.slug, name:l.title, qty:l.quantity*packCount, masterProductId:details[l.slug]?.product.master_product_id ?? null, unit:details[l.slug]?.product.unit ?? null }))} purposeLabel="سبد آماده‌ی سفارشی" onClose={() => setOrgOpen(false)} />}
  </section>;
}
