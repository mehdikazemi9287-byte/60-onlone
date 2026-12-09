"use client";

// Stitch 58 «کاتالوگ ورق‌زدنی» — modal that pages through a published catalog's REAL packs (one spread per pack:
// image page + details page). Data: GET /storefront/pack-catalogs/:slug (only published, visible packs).
// Hidden (no API): zoom levels, PDF download and size, tender tracking code, «ارسال به مسئول خرید» by e-mail
// (the button scrolls to the request form instead), «نشان‌کردن».

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen, ClipboardCopy, ExternalLink, Package, Send, Wand2, X } from "lucide-react";
import { packCatalogs, type PackCatalog } from "@/lib/orgcat";
import { errText } from "@/lib/commerce";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";

export function CatalogFlipbookButton({ slug, title }: { slug: string; title: string }) {
  const [open, setOpen] = useState(false);
  // deep link: /packs/catalogs?open=<slug> opens this catalog directly
  useEffect(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("open") === slug) setOpen(true);
  }, [slug]);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-mm-navy px-4 text-sm font-bold text-white transition hover:bg-mm-deep">
        <BookOpen className="h-4 w-4" aria-hidden />ورق‌زدن آنلاین کاتالوگ
      </button>
      {open && <CatalogFlipbook slug={slug} title={title} onClose={() => setOpen(false)} />}
    </>
  );
}

export function CatalogFlipbook({ slug, title, onClose }: { slug: string; title: string; onClose: () => void }) {
  const [catalog, setCatalog] = useState<PackCatalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [copied, setCopied] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => { packCatalogs.get(slug).then((r) => setCatalog(r.catalog)).catch((e) => setError(errText(e, "کاتالوگ بارگذاری نشد"))); }, [slug]);
  const count = catalog?.packs.length ?? 0;
  const go = useCallback((d: number) => setPage((p) => Math.min(Math.max(p + d, 0), Math.max(count - 1, 0))), [count]);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") go(1);   // RTL: left = next
      if (e.key === "ArrowRight") go(-1);
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; prev?.focus?.(); };
  }, [go, onClose]);

  const p = catalog?.packs[page];
  const share = () => {
    const url = `${window.location.origin}/packs/catalogs?open=${encodeURIComponent(slug)}`;
    navigator.clipboard?.writeText(url).then(() => setCopied(true)).catch(() => setCopied(false));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2A37]/70 p-2 md:p-8" onClick={onClose}>
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="flipbook-title" dir="rtl"
        className="flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl outline-none" onClick={(e) => e.stopPropagation()}>
        {/* top bar */}
        <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 md:px-6">
          <img src="/brand/60online-app-icon.png" alt="شصت‌آنلاین" width={32} height={32} className="h-8 w-8 rounded-lg" />
          <div className="min-w-0 flex-1">
            <h2 id="flipbook-title" className="truncate text-sm font-black text-neutral-900 md:text-base">{catalog?.title_fa ?? title}</h2>
            {catalog && <p className="text-[11px] text-neutral-500">{catalog.season_fa}{catalog.year_label ? ` — ${catalog.year_label}` : ""}</p>}
          </div>
          {catalog && <span className="hidden rounded-full bg-[#7A4B12] px-3 py-1 text-[11px] font-bold text-white sm:inline">{toPersianNum(count)} سبد آماده‌ی منتشرشده</span>}
          <button type="button" onClick={onClose} aria-label="بستن کاتالوگ" className="rounded-xl bg-neutral-100 p-2 hover:bg-neutral-200"><X className="h-5 w-5" /></button>
        </header>

        {/* spread */}
        <div className="relative flex-1 overflow-y-auto bg-[#EAF1F9] px-3 py-4 md:px-16 md:py-8">
          {error && <p role="alert" className="mx-auto max-w-md rounded-xl bg-red-50 p-4 text-center text-sm text-red-800">{error}</p>}
          {!catalog && !error && <p className="py-20 text-center text-sm text-neutral-500">در حال بارگذاری کاتالوگ…</p>}
          {p && (
            <article className="mx-auto grid max-w-5xl overflow-hidden rounded-xl bg-white shadow-lg md:grid-cols-2" aria-live="polite">
              {/* right page (RTL first): image */}
              <div className="flex flex-col border-b border-line p-5 md:border-b-0 md:border-l md:p-8">
                <div className="flex items-center justify-between text-[11px] text-neutral-500">
                  <span className="flex items-center gap-1.5 font-bold text-mm-blue"><span className="h-2 w-2 rounded-full bg-mm-blue" />{p.kind_fa ?? "سبد آماده"}</span>
                  <span>صفحهٔ {toPersianNum(page * 2 + 1)}</span>
                </div>
                <div className="my-4 flex flex-1 items-center justify-center rounded-xl bg-[#F3F7FC] p-4">
                  {p.image_url
                    ? <img src={p.image_url} alt={p.title_fa} className="max-h-72 w-full object-contain" />
                    : <Package className="h-16 w-16 text-neutral-300" aria-hidden />}
                </div>
                {p.packaging_fa && <p className="text-xs text-neutral-500">بسته‌بندی: {p.packaging_fa}</p>}
              </div>
              {/* left page: details */}
              <div className="flex flex-col p-5 md:p-8">
                <div className="flex items-center justify-between text-[11px] text-neutral-500">
                  <span>صفحهٔ {toPersianNum(page * 2 + 2)}</span>
                  {p.tier_fa && <span className="rounded-full bg-mm-blue/10 px-2 py-0.5 font-bold text-mm-blue">{p.tier_fa}</span>}
                </div>
                <h3 className="mt-3 text-xl font-black leading-9 text-neutral-900 md:text-2xl">{p.title_fa}</h3>
                {(p.description_fa || p.purpose_fa) && <p className="mt-1 text-sm leading-7 text-neutral-600">{p.description_fa || p.purpose_fa}</p>}
                <div className="mt-4 rounded-xl bg-[#F3F7FC] p-2">
                  <div className="flex justify-between px-2 py-1 text-[11px] font-bold text-neutral-500"><span>شرح محتویات سبد آماده</span><span>تعداد</span></div>
                  <ul className="space-y-1.5">
                    {(p.items ?? []).map((it, i) => (
                      <li key={i} className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-sm">
                        <span className="min-w-0">{it.slug ? <Link href={`/products/${it.slug}`} className="hover:text-mm-blue">{it.title_fa}</Link> : it.title_fa}
                          {it.variant_label && <span className="text-xs text-neutral-500"> · {it.variant_label}</span>}</span>
                        <span className="whitespace-nowrap text-xs font-bold text-mm-blue">{toPersianNum(it.quantity)} عدد</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-4 rounded-xl bg-[#EEF3F9] p-3 text-sm">
                  <p className="font-bold text-neutral-800">قیمت و موجودی</p>
                  <p className="mt-1 text-xs leading-6 text-neutral-600">
                    {p.price_minor !== null && p.availability === "purchasable"
                      ? <>قیمت فعلی سبد آماده بر اساس پیشنهادهای تأییدشده: <b className="text-mm-blue">{formatPrice(p.price_minor)}</b>. قیمت سازمانی و تیراژ پس از استعلام اعلام می‌شود.</>
                      : "این سبد آماده فعلاً فقط با استعلام قابل سفارش است؛ قیمت پس از استعلام اعلام می‌شود."}
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href={`/packs/${p.slug}`} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#0A2735] px-4 text-sm font-bold text-white">
                    <ExternalLink className="h-4 w-4" aria-hidden />مشاهده و خرید سبد آماده
                  </Link>
                  {p.customizable && (
                    <Link href={`/pack-builder?pack=${encodeURIComponent(p.slug)}`} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#EAF1F9] px-4 text-sm font-bold text-mm-blue">
                      <Wand2 className="h-4 w-4" aria-hidden />شخصی‌سازی در «سبدت رو خودت بچین»
                    </Link>
                  )}
                </div>
              </div>
            </article>
          )}
          {count > 1 && (
            <>
              <button type="button" onClick={() => go(-1)} disabled={page === 0} aria-label="صفحهٔ قبل"
                className="absolute right-2 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white shadow-md disabled:opacity-30 md:flex"><ArrowRight className="h-5 w-5" /></button>
              <button type="button" onClick={() => go(1)} disabled={page >= count - 1} aria-label="صفحهٔ بعد"
                className="absolute left-2 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white shadow-md disabled:opacity-30 md:flex"><ArrowLeft className="h-5 w-5" /></button>
            </>
          )}
        </div>

        {/* bottom bar */}
        {catalog && (
          <footer className="flex flex-col gap-3 border-t border-line px-4 py-3 md:flex-row md:items-center md:px-6">
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={share} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-neutral-100 px-3 text-xs font-bold text-neutral-800">
                <ClipboardCopy className="h-4 w-4" aria-hidden />{copied ? "پیوند کپی شد" : "اشتراک‌گذاری"}
              </button>
              <a href="#catalog-request" onClick={onClose} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-neutral-100 px-3 text-xs font-bold text-neutral-800">
                <Send className="h-4 w-4" aria-hidden />درخواست کاتالوگ برای سازمان
              </a>
            </div>
            {count > 1 && (
              <label className="flex flex-1 items-center gap-2 text-[11px] text-neutral-500">
                <span>سبد آماده‌ی ۱</span>
                <input type="range" min={0} max={count - 1} value={page} onChange={(e) => setPage(Number(e.target.value))}
                  className="flex-1 accent-[#0A2735]" aria-label="رفتن به سبد آماده" dir="rtl" />
                <span>سبد آماده‌ی {toPersianNum(count)}</span>
              </label>
            )}
            <div className="flex items-center gap-1.5">
              <span className="rounded-lg bg-[#EAF1F9] px-3 py-2 text-xs font-bold text-brand-navy">سبد آماده‌ی {toPersianNum(page + 1)} از {toPersianNum(count)}</span>
              <div className="flex gap-1 md:hidden">
                <button type="button" onClick={() => go(-1)} disabled={page === 0} aria-label="صفحهٔ قبل" className="rounded-lg bg-neutral-100 p-2 disabled:opacity-30"><ArrowRight className="h-4 w-4" /></button>
                <button type="button" onClick={() => go(1)} disabled={page >= count - 1} aria-label="صفحهٔ بعد" className="rounded-lg bg-neutral-100 p-2 disabled:opacity-30"><ArrowLeft className="h-4 w-4" /></button>
              </div>
              <div className="hidden gap-1 md:flex">
                {catalog.packs.slice(0, 8).map((x, i) => (
                  <button key={x.slug} type="button" onClick={() => setPage(i)} aria-label={`سبد آماده‌ی ${i + 1}`}
                    className={cn("h-9 w-9 rounded-lg text-xs font-bold", i === page ? "bg-white text-mm-blue ring-2 ring-mm-navy" : "bg-neutral-100 text-neutral-500")}>{toPersianNum(i + 1)}</button>
                ))}
              </div>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}
