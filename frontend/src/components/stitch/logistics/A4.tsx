"use client";
// Printable A4 document frame (Stitch 03/10/31/32/53). On screen: a white 210mm-wide sheet on a neutral background
// with a toolbar. In print: a copy of the sheet is portalled as a direct child of <body> with class `print-doc`;
// globals.css already hides every other body child in print and forces white paper (also in dark mode).
// The browser's «Save as PDF» keeps Persian shaping correct (no JS PDF library).
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowRight, Printer } from "lucide-react";
import { cn, faDate, toPersianNum } from "@/lib/utils";

export const LOGO = "/brand/60online-app-icon.png";

/** Print-only page rules; scoped to the print-doc copy so other pages are unaffected. */
const PAGE_CSS = `@media print{@page{size:A4;margin:10mm}.print-doc .a4-sheet{box-shadow:none!important;border:0!important;margin:0!important;padding:0!important;max-width:none!important;width:auto!important;min-height:0!important}.print-doc .no-print{display:none!important}.print-doc .a4-sheet{font-size:10.5px!important;line-height:1.65!important}.print-doc .a4-sheet th,.print-doc .a4-sheet td{padding:3px 6px!important}.print-doc .a4-sheet header{margin-bottom:10px!important;padding-bottom:8px!important}.print-doc .a4-sheet section,.print-doc .a4-sheet table,.print-doc .a4-sheet footer{break-inside:avoid}.print-doc *{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`;

export function A4Page({ toolbar, children, aside }: { toolbar: ReactNode; children: ReactNode; aside?: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const sheet = (
    <article className="a4-sheet mx-auto w-full max-w-[820px] bg-white p-5 text-[13px] leading-7 text-[#0a2735] shadow-[0_10px_40px_-20px_rgba(10,39,53,0.35)] ring-1 ring-black/5 sm:p-10 md:min-h-[1160px]" dir="rtl">
      {children}
    </article>
  );
  return (
    <div className="min-h-screen bg-neutral-100 pb-16" dir="rtl">
      <div className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3">{toolbar}</div>
      </div>
      <div className={cn("mx-auto max-w-6xl px-2 pt-6 sm:px-4", aside && "grid gap-6 lg:grid-cols-[1fr_300px]")}>
        <div className="min-w-0 overflow-x-auto">{sheet}</div>
        {aside && <aside className="space-y-4 print:hidden">{aside}</aside>}
      </div>
      {mounted && createPortal(<div className="print-doc" dir="rtl" aria-hidden="true"><style>{PAGE_CSS}</style>{children && <article className="a4-sheet">{children}</article>}</div>, document.body)}
    </div>
  );
}

export function Toolbar({ back, backLabel, title, children }: { back: string; backLabel: string; title: string; children?: ReactNode }) {
  return (
    <>
      <div className="flex min-w-0 items-center gap-3">
        <Link href={back} className="inline-flex items-center gap-1 text-xs font-bold text-neutral-500 hover:text-brand-navy"><ArrowRight className="h-4 w-4" aria-hidden />{backLabel}</Link>
        <span className="hidden truncate text-sm font-black text-brand-navy sm:inline">{title}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {children}
        <button type="button" onClick={() => window.print()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-mm-navy px-4 text-sm font-bold text-white hover:bg-mm-deep">
          <Printer className="h-4 w-4" aria-hidden />چاپ A4 / ذخیرهٔ PDF</button>
      </div>
    </>
  );
}

/** Document header: official logo on the right, title in the middle, number/date/barcode on the left. */
export function DocHead({ kicker, title, sub, meta, side }: { kicker?: string; title: string; sub?: string;
  meta: [string, ReactNode][]; side?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-col gap-4 border-b-2 border-[#0a2735] pb-4 sm:flex-row sm:items-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={LOGO} alt="لوگوی رسمی شصت‌آنلاین" className="h-16 w-16 shrink-0 rounded-xl object-contain" />
      <div className="min-w-0 flex-1 text-center">
        {kicker && <p className="text-[11px] text-neutral-500">{kicker}</p>}
        <h1 className="text-lg font-black leading-8 sm:text-xl">{title}</h1>
        {sub && <p className="text-[11px] font-bold text-mm-blue">{sub}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <dl className="space-y-0.5 text-[11px]">
          {meta.map(([k, v]) => <div key={k} className="flex gap-2"><dt className="text-neutral-500">{k}:</dt><dd className="font-bold" dir="auto">{v ?? "—"}</dd></div>)}
        </dl>
        {side}
      </div>
    </header>
  );
}

export function Box({ title, children, badge }: { title: string; children: ReactNode; badge?: ReactNode }) {
  return (
    <section className="rounded-xl border border-[#dcdfe1] p-3">
      <div className="mb-1 flex items-center justify-between gap-2"><h2 className="text-[13px] font-black">{title}</h2>{badge}</div>
      <div className="text-[12px] leading-6 text-neutral-700">{children}</div>
    </section>
  );
}

export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return <div className={cn("mb-4 rounded-xl border px-3 py-2 text-[11.5px] leading-6",
    tone === "warn" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-[#dcdfe1] bg-neutral-50 text-neutral-700")}>{children}</div>;
}

export function Signatures({ boxes }: { boxes: { title: string; lines?: ReactNode[]; extra?: ReactNode }[] }) {
  return (
    <div className="mt-6 grid gap-3" style={{ gridTemplateColumns: `repeat(${boxes.length}, minmax(0,1fr))` }}>
      {boxes.map((b) => (
        <div key={b.title} className="relative flex min-h-[120px] flex-col rounded-xl border border-dashed border-neutral-400 p-3 text-[11px]">
          <b className="text-[12px]">{b.title}</b>
          {(b.lines ?? []).map((l, i) => <span key={i} className="text-neutral-600">{l}</span>)}
          <span className="mt-auto text-neutral-400">نام، امضا، مهر و تاریخ</span>
          {b.extra}
        </div>
      ))}
    </div>
  );
}

// ── formatting helpers (Persian digits; amounts stored in ریال minor units) ──
export const fa = (n: number | string | null | undefined) => (n === null || n === undefined || n === "" ? "—" : toPersianNum(typeof n === "number" ? n.toLocaleString("en-US") : n));
export const rial = (minor: number | null | undefined) => (minor === null || minor === undefined ? "—" : toPersianNum(Math.round(minor).toLocaleString("en-US")));
export const toman = (minor: number | null | undefined) => (minor === null || minor === undefined ? "—" : toPersianNum(Math.round(minor / 10).toLocaleString("en-US")));
export const kg = (g: number | null | undefined) => (g === null || g === undefined ? null : toPersianNum((Math.round(g / 100) / 10).toLocaleString("en-US")) + " کیلوگرم");
export function faDateTime(v: string | null | undefined): string {
  if (!v) return "—";
  const d = new Date(v.includes("T") ? v : v.replace(" ", "T") + "Z");
  if (Number.isNaN(d.getTime())) return "—";
  return `${faDate(v)} | ${d.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })}`;
}
