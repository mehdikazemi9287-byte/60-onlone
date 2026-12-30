"use client";
// Stitch 075: follow button and the sections under the goods list. Every section is hidden when the shop has nothing real for it.
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BadgeCheck, FileText, Heart, Images, Package, ScrollText, Truck } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { Booth } from "@/lib/shops";
import { faDate, toPersianNum } from "@/lib/utils";
import { Stars, faAverage } from "@/components/stitch/reviews/ReviewBits";

export function FollowShop({ slug, followers }: { slug: string; followers: number }) {
  const { token } = useAuth(), router = useRouter(), path = usePathname();
  const [s, setS] = useState({ following: false, followers }), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const url = `/me/shop-follows/${encodeURIComponent(slug)}`;
  useEffect(() => { if (token) apiRequest<typeof s>(url, { token }).then(setS).catch(() => {}); }, [token, url]);
  const toggle = async () => {
    if (!token) { router.push(`/login?next=${encodeURIComponent(path)}`); return; }
    setBusy(true); setFailed(false);
    try { setS(await apiRequest<typeof s>(url, { token, method: "PUT", body: JSON.stringify({ following: !s.following }) })); } catch { setFailed(true); } finally { setBusy(false); }
  };
  return <div className="flex flex-wrap items-center gap-3">
    <button type="button" onClick={toggle} disabled={busy} aria-pressed={s.following} className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-60 ${s.following ? "border border-mm-navy bg-white text-mm-navy" : "bg-mm-navy text-white"}`}>
      <Heart className={`h-4 w-4 ${s.following ? "fill-current" : ""}`} aria-hidden />{s.following ? "دنبال می‌کنید" : "دنبال کردن غرفه"}</button>
    {s.followers > 0 && <span className="text-xs text-neutral-500">{toPersianNum(s.followers)} دنبال‌کننده</span>}
    {failed && <span role="alert" className="text-xs text-danger-700">انجام نشد؛ دوباره بزنید.</span>}
  </div>;
}

/** Separate from «برند رسمی»: shown only when an admin checked at least one licence; opens to the licence titles. */
export function CheckedDocuments({ booth }: { booth: Booth }) {
  if (!booth.licences.length) return null;
  return <details>
    <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-1 rounded-full bg-mm-mint px-2.5 text-[11px] font-bold text-success-700"><BadgeCheck className="h-3.5 w-3.5" aria-hidden />مدارک بررسی‌شده</summary>
    <ul className="mt-1 text-xs leading-6 text-neutral-700">{booth.licences.map((l) => <li key={l.title + l.number}>{l.title}</li>)}</ul>
  </details>;
}

const H = "mb-3 flex items-center gap-2 text-base font-black text-neutral-900 md:text-lg", card = "rounded-2xl border border-line bg-white p-4 md:p-5";
const mb = (n: number) => toPersianNum(Math.max(0.1, Math.round(n / 104857.6) / 10)).replace(".", "٫");
export function BoothSections({ booth, slug }: { booth: Booth; slug: string }) {
  const fileUrl = (id: number) => `/api/v1/shops/${encodeURIComponent(slug)}/files/${id}`;
  const pdfs = (booth.files ?? []).filter((f) => f.kind === "catalog"), photos = (booth.files ?? []).filter((f) => f.kind === "gallery");
  const terms = [["شرایط فروش عمده", booth.wholesale_terms, ScrollText], ["ارسال و تحویل", booth.delivery_terms, Truck]] as const;
  return <>
    {booth.packs.length > 0 && <section aria-labelledby="shop-packs" className="mt-10"><h2 id="shop-packs" className={`${H} scroll-mt-40`}><Package className="h-5 w-5" aria-hidden />پک‌هایی با کالای این غرفه</h2>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">{booth.packs.map((p) => <li key={p.slug}><Link href={`/packs/${p.slug}`} className="block rounded-2xl border border-line bg-white p-3 text-sm font-bold hover:border-mm-navy">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.image_url && <img src={p.image_url} alt="" loading="lazy" className="mb-2 aspect-square w-full rounded-xl object-contain" />}{p.title_fa}</Link></li>)}</ul></section>}
    {terms.some(([, t]) => t) && <section aria-label="شرایط غرفه" id="shop-terms" className="mt-10 grid scroll-mt-40 gap-4 md:grid-cols-2">{terms.map(([title, text, Icon]) => text && <div key={title} className={card}><h2 className={H}><Icon className="h-5 w-5" aria-hidden />{title}</h2><p className="whitespace-pre-line text-sm leading-7 text-neutral-700">{text}</p></div>)}</section>}
    {pdfs.length > 0 && <section aria-labelledby="shop-catalog" className={`mt-6 ${card}`}><h2 id="shop-catalog" className={`${H} scroll-mt-40`}><FileText className="h-5 w-5" aria-hidden />کاتالوگ</h2>
      <ul className="grid gap-2 text-sm">{pdfs.map((f) => <li key={f.id}><a href={fileUrl(f.id)} className="inline-flex min-h-11 items-center gap-2 font-bold text-mm-blue underline">{f.title}<span className="text-xs font-normal text-neutral-500">PDF، {mb(f.size_bytes)} مگابایت</span></a></li>)}</ul></section>}
    {photos.length > 0 && <section aria-labelledby="shop-gallery" className="mt-10"><h2 id="shop-gallery" className={`${H} scroll-mt-40`}><Images className="h-5 w-5" aria-hidden />گالری</h2>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">{photos.map((f) => <li key={f.id}><a href={fileUrl(f.id)} className="block overflow-hidden rounded-2xl border border-line bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={fileUrl(f.id)} alt={f.title} loading="lazy" className="aspect-square w-full object-cover" /><span className="block truncate p-2 text-xs">{f.title}</span></a></li>)}</ul></section>}
    {booth.shipping && <section aria-labelledby="shop-ship" className={`mt-6 ${card}`}><h2 id="shop-ship" className={H}><Truck className="h-5 w-5" aria-hidden />محدودهٔ ارسال</h2>
      <p className="text-sm leading-7 text-neutral-700">{booth.shipping.all_goods ? "" : "بسته به کالا: "}{[booth.shipping.country && "سراسر کشور", booth.shipping.provinces.join("، ")].filter(Boolean).join("؛ ")}</p></section>}
    {booth.licences.length > 0 && <section aria-labelledby="shop-lic" className={`mt-6 ${card}`}><h2 id="shop-lic" className={H}><BadgeCheck className="h-5 w-5" aria-hidden />مجوزهای بررسی‌شده</h2>
      <ul className="grid gap-2 text-sm sm:grid-cols-2">{booth.licences.map((l) => <li key={l.title + l.number}><b>{l.title}</b> · شماره <span dir="ltr">{l.number}</span></li>)}</ul></section>}
    {booth.reviews.count > 0 && <section aria-labelledby="shop-reviews" className="mt-10"><h2 id="shop-reviews" className={`${H} scroll-mt-40`}>نظر خریداران کالاهای غرفه</h2>
      <p className="mb-3 flex items-center gap-2 text-sm"><strong className="text-xl">{faAverage(booth.reviews.average!)}</strong><Stars value={booth.reviews.average!} /><span className="text-neutral-500">از {toPersianNum(booth.reviews.count)} نظر تأییدشده</span></p>
      <ul className="grid gap-3 md:grid-cols-2">{booth.reviews.items.map((r) => <li key={r.id} className={card}><Stars value={r.rating} /><p className="mt-2 line-clamp-4 text-sm leading-7">{r.body}</p>
        <p className="mt-2 text-xs text-neutral-500">{r.author} · {faDate(r.created_at)} · <Link href={`/products/${r.product_slug}#reviews`} className="underline">{r.product_title}</Link></p></li>)}</ul></section>}
  </>;
}
