"use client";
// Stitch 93 shop booth pieces. ShopItemCard renders only fields of the public retail endpoint: the image is
// the product's own catalog photo when the backend returns one, otherwise a neutral icon — never a placeholder photo). ShopMoreItems appends
// later pages from the same public endpoint (shops.page), so prices stay retail-only.
import { useState } from "react";
import Link from "next/link";
import { Package, ChevronLeft } from "lucide-react";
import { shops, type ShopItem } from "@/lib/shops";
import { formatPrice, toPersianNum } from "@/lib/utils";

export function ShopItemCard({ item }: { item: ShopItem }) {
  return (
    <Link href={`/products/${item.slug}`} className="flex h-full flex-col rounded-2xl border border-line bg-white p-3 transition hover:border-mm-navy hover:shadow-[0_10px_30px_-22px_rgba(10,39,53,0.45)]">
      <span className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl bg-[#EEF3F9] text-mm-blue/60" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {item.image_url ? <img src={item.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full bg-white object-contain p-2" /> : <Package className="h-9 w-9" />}</span>
      <span className="mt-3 line-clamp-2 min-h-[3rem] text-sm font-bold leading-6 text-neutral-900">{item.title}</span>
      <span className="mt-auto flex items-end justify-between gap-2 pt-2">
        <span className="text-sm font-black tabular-nums text-brand-navy">{item.price_minor !== null ? formatPrice(item.price_minor) : "استعلام قیمت"}</span>
        {item.in_stock ? <span className="rounded-full bg-mm-mint px-2 py-0.5 text-[10px] font-bold text-success-700">موجود</span>
          : <span className="rounded-full bg-danger-50 px-2 py-0.5 text-[10px] font-bold text-danger-700">ناموجود</span>}
      </span>
      {item.min_order_quantity > 1 && <span className="mt-1 text-[11px] text-neutral-500">حداقل سفارش: {toPersianNum(item.min_order_quantity)} عدد</span>}
    </Link>
  );
}

export function ShopMoreItems({ slug, loaded, total, pageSize }: { slug: string; loaded: number; total: number; pageSize: number }) {
  const [extra, setExtra] = useState<ShopItem[]>([]), [page, setPage] = useState(1), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const shown = loaded + extra.length;
  const more = async () => {
    setBusy(true); setFailed(false);
    try { const r = await shops.page(slug, page + 1); setExtra((x) => [...x, ...r.items]); setPage(page + 1); }
    catch { setFailed(true); } finally { setBusy(false); }
  };
  return <>
    {extra.map((it) => <li key={it.slug}><ShopItemCard item={it} /></li>)}
    {shown < total && pageSize > 0 && (
      <li className="col-span-full mt-2 text-center">
        <button type="button" onClick={more} disabled={busy} className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-line-strong bg-white px-6 text-sm font-bold text-brand-navy disabled:opacity-50">
          {busy ? "در حال دریافت…" : "کالاهای بیشتر"}<ChevronLeft className="h-4 w-4" aria-hidden />
        </button>
        {failed && <p role="alert" className="mt-2 text-xs text-danger-700">دریافت کالاهای بیشتر ناموفق بود.</p>}
      </li>)}
  </>;
}
