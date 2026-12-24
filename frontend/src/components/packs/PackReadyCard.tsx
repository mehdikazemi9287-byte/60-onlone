"use client";
// «پک‌های آماده» card in the Stitch 2026-12-13 look (screens _17/_10): 4:3 media of the pack's REAL item photos
// (quality-gated), title, yellow «N قلم» badge, purpose, real price or «پس از استعلام», orange primary action.
// Same props/behaviour as PackGridCard (kept): select → summary panel → two-step review; customize; compare.
import Link from "next/link";
import { Package, Check, SlidersHorizontal } from "lucide-react";
import type { PackDetail } from "@/lib/storefront";
import { formatPrice, toPersianNum } from "@/lib/utils";
import { packImages } from "./PackCard";
import { P } from "./stitch-tokens";

export function PackReadyCard({ p, good, used, selected, onSelect, onCustomize, compare, orgBuyer = false }: {
  p: PackDetail; good: Set<string> | null; used?: Set<string>; selected: boolean; orgBuyer?: boolean;
  onSelect: () => void; onCustomize: () => void; compare: { picked: boolean; onPick: () => void };
}) {
  const pics = packImages(p, good, 3, used);
  const href = `/packs/${p.slug}`;
  // «قیمت سازمانی» badge only for an active purchasing role (D-2026-11-29-2).
  const orgChannel = orgBuyer && p.allowed_channels?.includes("organization");
  return (
    <article className={`flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-[18px] border border-[#E4E2DD] bg-white transition-shadow duration-150 hover:shadow-[0_8px_24px_rgba(10,39,53,0.08)] ${selected ? "ring-2 ring-[#FF6D41]" : ""}`}>
      <div>
      <Link href={href} aria-label={`جزئیات ${p.title_fa}`} className="relative block aspect-[4/3] overflow-hidden bg-[#F6F4EF]">
        {good === null ? <span className="absolute inset-3 animate-pulse rounded-lg bg-white/70" />
          : pics.length ? (
            <span className="absolute inset-0 grid grid-cols-3 items-center gap-2 p-4">
              {pics.map((src) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={src} src={src} alt="" loading="lazy" className="aspect-square w-full rounded-[10px] bg-white object-contain p-1.5" />
              ))}
            </span>)
          : <span className="absolute inset-0 flex items-center justify-center"><Package className="h-10 w-10 text-[#8A97A0]" strokeWidth={1.25} aria-hidden /></span>}
        {orgChannel && <span className="absolute right-3 top-3 rounded-md px-2 py-0.5 text-[10px] font-bold text-white" style={{ background: P.blue }}>قیمت سازمانی</span>}
      </Link>
      <div className="flex flex-col gap-2 p-6">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-lg font-bold leading-7 text-[#0A2735]"><Link href={href} className="hover:text-[#004E72]">{p.title_fa}</Link></h3>
          <span className="mt-1 shrink-0 rounded-[6px] bg-[#F2C14E] px-2 py-1 text-xs font-medium leading-4 tabular-nums text-[#0A2735]">{toPersianNum(p.item_count)} قلم</span>
        </div>
        <p className="text-[11px] leading-4 text-[#304A59]/80">{p.kind_fa}{p.tier_fa ? ` · ${p.tier_fa}` : ""}{p.min_order_qty > 1 ? ` · حداقل ${toPersianNum(p.min_order_qty)} پک` : ""}</p>
        <p className="line-clamp-2 text-xs leading-5 text-[#304A59]">{p.purpose_fa}</p>
      </div>
      </div>
      <div>
      <div className="flex items-center justify-between gap-4 border-t border-[#E4E2DD] px-6 pb-3 pt-2">
        <b className={`text-lg font-bold leading-7 tabular-nums ${p.price_minor != null ? "text-[#0A2735]" : "text-[#004E72]"}`}>{p.price_minor != null ? formatPrice(p.price_minor) : "پس از استعلام"}</b>
        <button type="button" onClick={onSelect} aria-pressed={selected} className="inline-flex min-h-9 items-center justify-center gap-1 rounded-[10px] bg-[#FF6D41] px-4 py-1 text-xs font-medium leading-4 text-[#0A2735] transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FF6D41]/30">
          {selected ? <><Check className="h-4 w-4" aria-hidden /> انتخاب شد</> : "انتخاب این پک"}
        </button>
      </div>
      <div className="flex items-center justify-between gap-2 px-6 pb-4">
        <button type="button" onClick={onCustomize} className="inline-flex min-h-9 items-center gap-1 rounded-[10px] text-xs font-medium text-[#004E72] hover:underline"><SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden /> شخصی‌سازی</button>
        <label className="flex min-h-10 cursor-pointer items-center gap-1.5 text-[11px] text-[#5B6B75]">
          <input type="checkbox" checked={compare.picked} onChange={compare.onPick} className="h-4 w-4 accent-[#004E72]" /> مقایسه
        </label>
      </div>
      </div>
    </article>
  );
}
