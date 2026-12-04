"use client";

// Proforma history + batch export (Stitch 2026-11). Data: GET /me/proformas (owner-scoped) and GET /me/proformas/{n}.
// The ZIP holds one self-contained, printable HTML per proforma (opens in any browser; «Print → Save as PDF»
// keeps Persian text correct) plus summary.csv (Excel-compatible). Built in the browser; nothing is uploaded.
import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Eye, FileArchive, FileSignature, FileText, Landmark, Loader2, Printer, Search, Send } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { jalaliToIso } from "@/lib/jalali";
import { buildZip, downloadBlob } from "@/lib/zip";
import { cn, faDate, formatPrice, toPersianNum } from "@/lib/utils";

type Row = { number: string; organization: string | null; created_at: string; valid_until: string; expired: boolean; used: boolean; total_minor: number; item_count: number };
type Detail = Row & { items: { title_fa: string; sku: string; quantity: number; unit_price_minor: number; line_total_minor: number }[];
  subtotal_minor: number; shipping_fee_minor: number; tax_minor: number };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const state = (r: Row) => (r.used ? "استفاده‌شده" : r.expired ? "منقضی‌شده" : "معتبر");

function proformaHtml(d: Detail, logo: string): string {
  const rows = d.items.map((i, k) => `<tr><td>${toPersianNum(k + 1)}</td><td>${esc(i.title_fa)}</td><td dir="ltr">${esc(i.sku)}</td><td>${toPersianNum(i.quantity)}</td><td>${formatPrice(i.unit_price_minor)}</td><td>${formatPrice(i.line_total_minor)}</td></tr>`).join("");
  const tot = ([["جمع کالاها", d.subtotal_minor], ["ارسال", d.shipping_fee_minor], ["مالیات بر ارزش افزوده", d.tax_minor], ["مبلغ قابل پرداخت", d.total_minor]] as [string, number][])
    .map(([k, v], i, a) => `<tr${i === a.length - 1 ? ' class="b"' : ""}><td colspan="5">${k}</td><td>${formatPrice(v)}</td></tr>`).join("");
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>پیش‌فاکتور ${esc(d.number)}</title><style>
@page{size:A4;margin:16mm 14mm}body{font-family:Vazirmatn,Tahoma,"Segoe UI",sans-serif;color:#0a2735;font-size:11pt;line-height:1.9;margin:24px}
header{display:flex;align-items:center;gap:14px;border-bottom:2px solid #0a2735;padding-bottom:10px;margin-bottom:12px}header img{height:54px}
h1{font-size:17pt;margin:0}p{margin:0}.m{color:#4f5b62;font-size:9.5pt}.no{margin-right:auto;border:1px solid #dcdfe1;border-radius:8px;padding:4px 10px;text-align:left}
table{width:100%;border-collapse:collapse;margin-bottom:14px}th,td{border:1px solid #dcdfe1;padding:6px 9px;text-align:right}th{background:#f1f1ee}.b td{font-weight:800}
.n{border:1px solid #dcdfe1;border-radius:8px;padding:8px 12px;font-size:9.5pt}</style></head><body>
<header><img src="${logo}" alt=""><div><h1>پیش‌فاکتور رسمی</h1><p class="m">شصت‌آنلاین · تاریخ صدور: ${faDate(d.created_at)}</p></div><div class="no"><span class="m">شماره</span><br><b dir="ltr">${esc(d.number)}</b></div></header>
<table><tr><th>خریدار</th><td>${esc(d.organization ?? "خرید شخصی")}</td><th>معتبر تا</th><td>${faDate(d.valid_until)}</td><th>وضعیت</th><td>${state(d)}</td></tr></table>
<table><thead><tr><th>ردیف</th><th>کالا</th><th>کد کالا</th><th>تعداد</th><th>فی</th><th>جمع</th></tr></thead><tbody>${rows}</tbody><tfoot>${tot}</tfoot></table>
<p class="n">اعتبار این پیش‌فاکتور تا تاریخ ذکرشده است. اگر هنگام پرداخت مبلغ سبد از این پیش‌فاکتور بیشتر شده باشد، پرداخت انجام نمی‌شود.</p>
</body></html>`;
}

export default function ProformaListPage() {
  const { token } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null), [err, setErr] = useState<string | null>(null);
  const [from, setFrom] = useState(""), [to, setTo] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fromIso = from.trim() ? jalaliToIso(from) : null, toIso = to.trim() ? jalaliToIso(to) : null;
  const bad = (!!from.trim() && !fromIso) || (!!to.trim() && !toIso);

  useEffect(() => {
    if (!token || bad) return;
    let off = false; setRows(null); setErr(null);
    const q = new URLSearchParams(); if (fromIso) q.set("from", fromIso); if (toIso) q.set("to", toIso);
    apiRequest<{ items: Row[] }>(`/me/proformas${q.toString() ? "?" + q : ""}`, { token })
      .then((r) => { if (!off) { setRows(r.items); setSel(new Set()); } })
      .catch((e) => !off && setErr(e instanceof Error ? e.message : "بارگذاری ناموفق بود"));
    return () => { off = true; };
  }, [token, fromIso, toIso, bad]);

  const toggle = (n: string) => setSel((s) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x; });
  const all = !!rows?.length && sel.size === rows.length;
  const [stf, setStf] = useState<"" | "معتبر" | "منقضی‌شده" | "استفاده‌شده">("");
  const view = rows?.filter((r) => !stf || state(r) === stf) ?? [];
  const selTotal = rows?.reduce((t, r) => (sel.has(r.number) ? t + r.total_minor : t), 0) ?? 0;

  const exportZip = async () => {
    if (!token || !rows || !sel.size) return;
    setMsg(null);
    const picked = rows.filter((r) => sel.has(r.number));
    setBusy({ done: 0, total: picked.length });
    try {
      const logo = await fetch("/brand/60online-mark.png").then((r) => r.blob()).then((b) => new Promise<string>((res) => { const f = new FileReader(); f.onload = () => res(String(f.result)); f.readAsDataURL(b); })).catch(() => "");
      const files: { name: string; data: string }[] = [];
      const csv = [["شماره", "تاریخ صدور", "معتبر تا", "خریدار", "وضعیت", "تعداد قلم", "مبلغ (ریال)"].join(",")];
      for (const [i, r] of picked.entries()) {
        const d = await apiRequest<Detail>(`/me/proformas/${encodeURIComponent(r.number)}`, { token });
        files.push({ name: `${r.number}.html`, data: proformaHtml({ ...r, ...d }, logo) });
        csv.push([r.number, faDate(r.created_at), faDate(r.valid_until), `"${(r.organization ?? "خرید شخصی").replace(/"/g, '""')}"`, state(r), r.item_count, r.total_minor].join(","));
        setBusy({ done: i + 1, total: picked.length });
      }
      files.push({ name: "summary.csv", data: "﻿" + csv.join("\r\n") });
      downloadBlob(buildZip(files), `proformas-${new Date().toISOString().slice(0, 10)}.zip`);
      setMsg({ ok: true, text: `${toPersianNum(picked.length)} پیش‌فاکتور در فایل زیپ آماده شد.` });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : "ساخت فایل زیپ ناموفق بود" }); }
    finally { setBusy(null); }
  };

  const [q, setQ] = useState("");
  const shownRows = view.filter((r) => !q.trim() || [r.number, r.organization ?? ""].join(" ").includes(q.trim()));
  const daysLeft = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
  const printBatch = async () => {
    if (!token || !rows || !sel.size) return;
    const w = window.open("", "_blank");
    if (!w) { setMsg({ ok: false, text: "پنجرهٔ چاپ باز نشد؛ اجازهٔ پنجرهٔ جدید را در مرورگر بدهید." }); return; }
    const picked = rows.filter((r) => sel.has(r.number));
    setBusy({ done: 0, total: picked.length });
    try {
      const pages: string[] = [];
      for (const [i, r] of picked.entries()) {
        const d = await apiRequest<Detail>(`/me/proformas/${encodeURIComponent(r.number)}`, { token });
        const html = proformaHtml({ ...r, ...d }, "/brand/60online-mark.png");
        pages.push(html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>")));
        setBusy({ done: i + 1, total: picked.length });
      }
      const head = proformaHtml({ ...picked[0], items: [], subtotal_minor: 0, shipping_fee_minor: 0, tax_minor: 0 }, "").split("<body>")[0];
      w.document.open();
      w.document.write(`${head}<body>${pages.map((b) => `<section style="page-break-after:always">${b}</section>`).join("")}</body></html>`);
      w.document.close(); w.focus(); setTimeout(() => w.print(), 400);
    } catch (e) { w.close(); setMsg({ ok: false, text: e instanceof Error ? e.message : "آماده‌سازی چاپ ناموفق بود" }); }
    finally { setBusy(null); }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 pb-28 pt-6 md:py-10">
      <nav aria-label="مسیر" className="page-breadcrumb"><Link href="/account">حساب کاربری</Link><ChevronLeft className="h-3 w-3" /><span>اسناد و پیش‌فاکتورهای رسمی</span><ChevronLeft className="h-3 w-3" /><span className="font-bold text-mm-blue">خروجی تجمیعی پیش‌فاکتورها</span></nav>
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-line bg-white p-5">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/60online-app-icon.png" alt="شصت‌آنلاین" className="hidden h-14 w-14 rounded-2xl border border-line bg-white object-contain p-1 md:block" />
          <div><h1 className="text-xl font-extrabold text-ink md:text-2xl">مدیریت و خروجی تجمیعی پیش‌فاکتورهای رسمی</h1>
            <p className="mt-1 text-sm text-ink-muted">پیش‌فاکتورهای رسمی را انتخاب کنید و یکجا در قالب فایل زیپ دریافت یا به‌صورت A4 چاپ کنید.</p></div>
        </div>
        <dl className="flex gap-2">
          <div className="rounded-2xl bg-canvas px-4 py-2"><dt className="text-[11px] text-ink-muted">کل پیش‌فاکتورها</dt><dd className="text-lg font-black text-ink">{rows ? `${toPersianNum(rows.length)} فقره` : "—"}</dd></div>
          <div className="rounded-2xl bg-canvas px-4 py-2"><dt className="text-[11px] text-ink-muted">مبلغ منتخب فعلی</dt><dd className="text-lg font-black text-mm-blue tabular-nums">{formatPrice(selTotal)}</dd></div>
        </dl>
      </header>

      {busy && (
        <section role="status" aria-label="پیشرفت آماده‌سازی" className="mt-4 rounded-3xl border border-line bg-white p-5">
          <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-mm-blue/10 text-mm-blue"><Loader2 className="h-5 w-5 animate-spin" /></span>
            <div><b className="text-sm text-ink">در حال آماده‌سازی پیش‌فاکتورهای رسمی…</b>
              <p className="text-xs text-ink-muted">{toPersianNum(busy.done)} از {toPersianNum(busy.total)} سند · {toPersianNum(Math.round((busy.done * 100) / Math.max(1, busy.total)))}٪</p></div></div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-canvas-sunken"><div className="h-full rounded-full bg-mm-deep transition-all" style={{ width: `${(busy.done * 100) / Math.max(1, busy.total)}%` }} /></div>
          <ol className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
            <li className={cn("rounded-xl border p-3", busy.done >= busy.total ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-mm-blue/30 bg-mm-blue/5 text-mm-blue")}>دریافت اطلاعات هر پیش‌فاکتور از سامانه ({toPersianNum(busy.done)} از {toPersianNum(busy.total)})</li>
            <li className="rounded-xl border border-line p-3 text-ink-muted">ساخت فایل نهایی (زیپ یا صفحهٔ چاپ)</li>
          </ol>
        </section>)}

      {rows && rows.length > 0 && (
        <section aria-label="عملیات گروهی" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-line bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-canvas px-3 text-sm font-bold text-ink">
              <input type="checkbox" className="h-5 w-5" checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map((r) => r.number)))} />انتخاب همه</label>
            <span className="rounded-xl bg-mm-deep px-3 py-2 text-xs font-bold text-white">{toPersianNum(sel.size)} پیش‌فاکتور انتخاب شده</span>
            {sel.size > 0 && <button type="button" onClick={() => setSel(new Set())} className="text-xs text-ink-muted underline">پاک کردن انتخاب‌ها</button>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportZip} disabled={!!busy || !sel.size} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-ink px-5 text-sm font-bold text-white disabled:opacity-50"><FileArchive className="h-4 w-4" />دانلود فایل تجمیعی ZIP ({toPersianNum(sel.size)} سند)</button>
            <button type="button" onClick={printBatch} disabled={!!busy || !sel.size} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-bold text-ink disabled:opacity-50"><Printer className="h-4 w-4" />چاپ تجمیعی A4</button>
            <span className="inline-flex min-h-11 cursor-not-allowed items-center gap-2 rounded-xl bg-mm-blue/10 px-4 text-sm font-bold text-mm-blue/70" aria-disabled title="ارسال به سامانهٔ مؤدیان از سمت شصت‌آنلاین انجام می‌شود"><Send className="h-4 w-4" />ارسال به سامانهٔ مؤدیان <span className="rounded-full bg-honey-tint px-2 py-0.5 text-[10px] text-mm-navy">به‌زودی</span></span>
          </div>
        </section>)}

      <section aria-label="جستجو و فیلتر" className="mt-4 rounded-3xl border border-line bg-white p-4">
        <div role="search" className="grid gap-2 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <label className="relative"><span className="sr-only">جستجو</span><Search className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-ink-faint" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجو بر اساس شمارهٔ پیش‌فاکتور یا نام خریدار" className="form-input w-full pr-9 text-sm" /></label>
          <label className="grid gap-1 text-[11px] font-semibold text-ink-muted"><span className="sr-only">از تاریخ</span><input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="از: ۱۴۰۵/۰۸/۰۱" inputMode="numeric" aria-label="از تاریخ" aria-invalid={!!from.trim() && !fromIso} className="form-input text-sm" /></label>
          <label className="grid gap-1 text-[11px] font-semibold text-ink-muted"><span className="sr-only">تا تاریخ</span><input value={to} onChange={(e) => setTo(e.target.value)} placeholder="تا: ۱۴۰۵/۰۸/۳۰" inputMode="numeric" aria-label="تا تاریخ" aria-invalid={!!to.trim() && !toIso} className="form-input text-sm" /></label>
          {bad && <p role="alert" className="text-xs text-red-700 md:col-span-3">تاریخ را به شکل سال/ماه/روز شمسی بنویسید؛ مثل ۱۴۰۵/۰۸/۰۱</p>}
        </div>
        {rows && rows.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div role="group" aria-label="وضعیت سند" className="flex flex-wrap items-center gap-2">
              <span className="text-ink-muted">وضعیت اسناد:</span>
              {(["", "معتبر", "منقضی‌شده", "استفاده‌شده"] as const).map((k) => (
                <button key={k || "all"} type="button" aria-pressed={stf === k} onClick={() => setStf(k)}
                  className={cn("rounded-full border px-3 py-1 font-bold", stf === k ? "border-mm-blue bg-mm-blue text-white" : "border-line bg-white text-ink-soft")}>
                  {k || "همه"} ({toPersianNum(k ? rows.filter((r) => state(r) === k).length : rows.length)})</button>))}
            </div>
            <span className="text-ink-muted">نمایش {toPersianNum(shownRows.length)} مورد از {toPersianNum(rows.length)} سند</span>
          </div>)}
      </section>

      <section aria-label="فهرست پیش‌فاکتورها" className="mt-4 overflow-hidden rounded-3xl border border-line bg-white">
        {err ? <p role="alert" className="p-6 text-sm text-red-700">{err}</p>
          : rows === null ? <p role="status" className="p-8 text-center text-sm text-ink-faint">در حال بارگذاری…</p>
          : !rows.length ? <p className="p-10 text-center text-sm text-ink-muted">پیش‌فاکتوری در این بازه نیست. از سبد خرید «دریافت پیش‌فاکتور» را بزنید.</p>
          : !shownRows.length ? <p className="p-8 text-center text-sm text-ink-muted">پیش‌فاکتوری با این فیلتر نیست.</p>
          : <>
            <table className="hidden w-full text-sm md:table">
              <thead className="bg-canvas text-right text-xs text-ink-muted"><tr>
                <th className="w-10 p-3"><span className="sr-only">انتخاب</span></th><th className="p-3">شناسهٔ سند رسمی</th><th className="p-3">خریدار حقوقی / شرکت</th>
                <th className="p-3">تاریخ صدور و انقضا</th><th className="p-3">مبلغ کل با مالیات (تومان)</th><th className="p-3">وضعیت</th><th className="p-3">عملیات</th></tr></thead>
              <tbody className="divide-y divide-line">{shownRows.map((r) => { const dl = daysLeft(r.valid_until); return (
                <tr key={r.number} className={cn(sel.has(r.number) && "bg-canvas")}>
                  <td className="p-3"><input type="checkbox" className="h-5 w-5" checked={sel.has(r.number)} onChange={() => toggle(r.number)} aria-label={`انتخاب ${r.number}`} /></td>
                  <td className="p-3"><span className="flex items-center gap-2"><FileText className="h-4 w-4 text-mm-blue" /><b className="font-mono text-[13px]" dir="ltr">{r.number}</b></span><span className="text-xs text-ink-muted">{toPersianNum(r.item_count)} قلم</span></td>
                  <td className="p-3 font-bold text-ink">{r.organization ?? "خرید شخصی"}</td>
                  <td className="p-3"><span className="block">{faDate(r.created_at)}</span>{!r.used && <span className={cn("text-xs", r.expired ? "text-amber-700" : "text-mm-blue")}>{r.expired ? "منقضی شده" : `اعتبار تا ${toPersianNum(Math.max(0, dl))} روز دیگر`}</span>}</td>
                  <td className="p-3 font-black tabular-nums text-ink">{formatPrice(r.total_minor)}</td>
                  <td className="p-3"><span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-bold", r.used ? "bg-canvas-sunken text-ink-muted" : r.expired ? "bg-amber-50 text-amber-800" : "bg-mm-blue/10 text-mm-blue")}>{state(r)}</span></td>
                  <td className="p-3"><span className="flex gap-1">
                    <Link href={`/me/proformas/${encodeURIComponent(r.number)}`} aria-label={`مشاهدهٔ ${r.number}`} title="مشاهده" className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-canvas"><Eye className="h-4 w-4" /></Link>
                    {r.organization && <Link href={`/me/proformas/${encodeURIComponent(r.number)}/contract`} aria-label={`قرارداد ${r.number}`} title="پیش‌نویس قرارداد A4" className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-canvas"><FileSignature className="h-4 w-4" /></Link>}
                    {r.organization && <Link href={`/me/proformas/${encodeURIComponent(r.number)}/setad`} aria-label={`برگهٔ استعلام ستاد ${r.number}`} title="برگهٔ استعلام ستاد" className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-canvas"><Landmark className="h-4 w-4" /></Link>}
                  </span></td>
                </tr>); })}</tbody>
            </table>
            <ul className="divide-y divide-line md:hidden">{shownRows.map((r) => (
              <li key={r.number} className={cn("flex items-center gap-3 px-4 py-3", sel.has(r.number) && "bg-canvas")}>
                <input type="checkbox" className="h-5 w-5 shrink-0" checked={sel.has(r.number)} onChange={() => toggle(r.number)} aria-label={`انتخاب ${r.number}`} />
                <Link href={`/me/proformas/${encodeURIComponent(r.number)}`} className="min-w-0 flex-1">
                  <span className="block font-mono text-[13px] font-bold text-ink" dir="ltr" style={{ textAlign: "right" }}>{r.number}</span>
                  <span className="block text-xs font-semibold text-ink-soft">{r.organization ?? "خرید شخصی"}</span>
                  <span className="text-xs text-ink-muted">صدور {faDate(r.created_at)} · اعتبار تا {faDate(r.valid_until)} · {toPersianNum(r.item_count)} قلم</span>
                </Link>
                <div className="flex flex-col items-end gap-1 text-left"><b className="block text-sm text-ink tabular-nums">{formatPrice(r.total_minor)}</b>
                  <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-bold", r.used ? "bg-canvas-sunken text-ink-muted" : r.expired ? "bg-amber-50 text-amber-800" : "bg-mm-blue/10 text-mm-blue")}>{state(r)}</span></div>
              </li>))}</ul>
          </>}
      </section>
      {msg && <p role={msg.ok ? "status" : "alert"} className={cn("mt-3 rounded-xl p-3 text-sm", msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>{msg.text}</p>}
      <p className="mt-3 text-[11px] text-ink-faint">فایل زیپ برای هر پیش‌فاکتور یک صفحهٔ HTML قابل چاپ (با «چاپ ← ذخیره به PDF» در هر مرورگر) و یک فایل summary.csv برای اکسل دارد.</p>
    </main>
  );
}
