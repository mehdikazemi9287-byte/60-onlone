"use client";
// Selected ready-pack summary for the Stitch 2026-12-13 «پک‌ها» page. Same logic as PackSummaryPanel (kept):
// totals from useSummaryTotals, min order quantity, continue → the two-step review in the pack builder.
import Link from "next/link";
import { ShoppingBasket, Minus, Plus, X, FolderOpen, ArrowLeft } from "lucide-react";
import type { PackDetail } from "@/lib/storefront";
import { formatPrice, toPersianNum } from "@/lib/utils";
import { useSummaryTotals } from "./PackSummaryPanel";
import { P, pBtnNavy, pBtnOutline } from "./stitch-tokens";

type Props = {
  pack: PackDetail | null; count: string; setCount: (v: string) => void; onContinue: () => void; onClear: () => void;
  savedItems: number | null; onResumeSaved: () => void;
};

export function PackSelectPanel({ pack, count, setCount, onContinue, onClear, savedItems, onResumeSaved }: Props) {
  const { n, min, valid, total } = useSummaryTotals(pack, count);
  const step = (d: number) => setCount(String(Math.min(100000, Math.max(min, (n ?? min) + d))));
  return (
    <aside aria-label="پک انتخاب‌شده" className="hidden rounded-2xl border border-[#E9E4DA] p-5 lg:sticky lg:top-40 lg:block" style={{ background: P.warm }}>
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-base font-black text-[#0A2735]"><ShoppingBasket className="h-5 w-5" style={{ color: P.orange }} aria-hidden /> پک انتخاب‌شده</h2>
        {pack && <button type="button" onClick={onClear} aria-label="حذف انتخاب" className="flex h-9 w-9 items-center justify-center rounded-lg text-[#8A97A0] hover:bg-white hover:text-[#0A2735]"><X className="h-4 w-4" /></button>}
      </div>
      {!pack ? (
        <p className="mt-4 rounded-xl border border-dashed border-[#E0D8C8] bg-white p-4 text-center text-xs leading-6 text-[#5B6B75]">یکی از پک‌های آماده را انتخاب کنید یا در «پک‌ساز» پک خودتان را بسازید.</p>
      ) : (
        <div className="mt-4 space-y-4">
          <div>
            <p className="text-[11px] text-[#5B6B75]">{pack.kind_fa}{pack.tier_fa ? ` · ${pack.tier_fa}` : ""}</p>
            <p className="mt-0.5 line-clamp-2 text-sm font-bold text-[#0A2735]">{pack.title_fa}</p>
            <p className="mt-1 text-[11px] text-[#5B6B75]">{toPersianNum(pack.item_count)} قلم کالا · {toPersianNum(pack.unit_count)} واحد در هر پک</p>
          </div>
          <div>
            <label htmlFor="pack-select-count" className="text-xs font-bold text-[#0A2735]">تعداد پک</label>
            <div className="mt-1 flex items-center gap-2">
              <button type="button" aria-label="کاهش" onClick={() => step(-10)} className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#E9E4DA] bg-white"><Minus className="h-4 w-4" /></button>
              <input id="pack-select-count" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} className="h-11 min-w-0 flex-1 rounded-lg border border-[#E9E4DA] bg-white text-center text-sm font-bold" />
              <button type="button" aria-label="افزایش" onClick={() => step(10)} className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#E9E4DA] bg-white"><Plus className="h-4 w-4" /></button>
            </div>
            <p className={`mt-1 text-[11px] ${n && n < min ? "text-[#B45309]" : "text-[#5B6B75]"}`}>حداقل سفارش: {toPersianNum(min)} پک</p>
          </div>
          <dl className="space-y-2 border-t border-[#E9E4DA] pt-3 text-xs">
            <div className="flex justify-between"><dt className="text-[#5B6B75]">قیمت هر پک</dt><dd className="font-bold tabular-nums text-[#0A2735]">{pack.price_minor != null ? formatPrice(pack.price_minor) : "پس از استعلام"}</dd></div>
            <div className="flex justify-between"><dt className="text-[#5B6B75]">جمع کل</dt><dd className="text-sm font-black tabular-nums text-[#0A2735]">{total != null ? formatPrice(total) : "پس از استعلام"}</dd></div>
          </dl>
          <p className="text-[11px] leading-5 text-[#5B6B75]">قیمت، موجودی و شرایط ارسال در مرحله‌ی بررسی دوباره از سامانه گرفته می‌شود.</p>
          <button type="button" disabled={!valid} onClick={onContinue} className={`${pBtnNavy} w-full`}>بررسی پک و ادامه <ArrowLeft className="h-4 w-4" aria-hidden /></button>
          <Link href={`/packs/${pack.slug}`} className={`${pBtnOutline} w-full`}>جزئیات کامل پک</Link>
        </div>
      )}
      <div className="mt-4 space-y-1 border-t border-[#E9E4DA] pt-3">
        {savedItems ? <button type="button" onClick={onResumeSaved} className="flex min-h-11 items-center gap-1.5 text-xs font-bold text-[#004E72] hover:underline">ادامه پک ذخیره‌شده ({toPersianNum(savedItems)} نوع کالا)</button> : null}
        <Link href="/account/packs" className="flex min-h-11 items-center gap-1.5 text-xs font-bold text-[#004E72] hover:underline"><FolderOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden /> پک‌های ذخیره‌شده در حساب</Link>
      </div>
    </aside>
  );
}

// Sits above the site's mobile bottom nav (68px, <768px); bottom of viewport on tablets. Same logic as PackSummaryBar.
export function PackSelectBar({ pack, count, onContinue }: Pick<Props, "pack" | "count" | "onContinue">) {
  const { n, valid, total } = useSummaryTotals(pack, count);
  if (!pack) return null;
  return (
    <div className="fixed inset-x-0 bottom-[68px] z-40 border-t border-[#E9E4DA] bg-white/95 px-4 pb-3 pt-3 shadow-[0_-4px_16px_rgba(10,39,53,0.06)] backdrop-blur-md md:bottom-0 md:pb-[calc(env(safe-area-inset-bottom)+12px)] lg:hidden" dir="rtl">
      <div className="mx-auto flex max-w-xl items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="line-clamp-1 text-xs font-bold text-[#0A2735]">{pack.title_fa}{n ? ` · ${toPersianNum(n)} پک` : ""}</p>
          <p className="text-[11px] tabular-nums text-[#5B6B75]">جمع کل: {total != null ? formatPrice(total) : "پس از استعلام"}</p>
        </div>
        <button type="button" disabled={!valid} onClick={onContinue} className={`${pBtnNavy} shrink-0 text-xs`}>بررسی پک</button>
      </div>
    </div>
  );
}
