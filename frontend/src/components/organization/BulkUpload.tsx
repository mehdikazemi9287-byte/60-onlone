"use client";

// Stitch 182 (desktop) / 183 (mobile) «پنل ثبت سفارش عمده با فایل اکسل» — /organization/bulk-upload.
// Rendered only inside the organization PanelShell (purchasing roles of an active organization).
// Data, all real and server-side:
//   POST /bulk-orders/parse-sheet  → lines from the uploaded .xlsx/.csv (read-only, no prices; price columns ignored)
//   POST /bulk-orders/preview      → server price classification (priced / tiered / inquiry) with organization_id;
//                                    the server answers a non-purchasing member like an unknown organization
//   POST /bulk-orders              → the case file (Idempotency-Key), then /bulk/<code>
//   GET  /bulk-orders              → the caller's own cases (filtered here by organization)
// Not built (no backend): stock check per row, «تعدیل به موجودی», VAT and discount lines in the summary (VAT and
// shipping come in the pro-forma), multi-destination delivery from an address file, paying with contract credit.
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Info, Loader2, Receipt, Upload } from "lucide-react";
import { ApiError, apiRequest, newIdempotencyKey } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { faDate, formatPrice, toPersianNum } from "@/lib/utils";
import { useOrganization } from "./Dashboard";

type Opt = { code: string; label_fa: string };
type Meta = { occasions: Opt[]; max_lines: number };
type Parsed = { row: number; slug: string | null; title: string | null; quantity: number; unit: string | null; brand_preference: string | null };
type Row = Parsed;
type Line = { title_fa: string; product_slug: string | null; quantity: number; unit: string | null; brand_preference: string | null;
  price_kind: "priced" | "tiered" | "inquiry"; price_kind_fa: string; unit_price_minor: number | null; line_total_minor: number | null; lead_time_days: number | null };
type Summary = { line_count: number; priced_count: number; inquiry_count: number; all_priced: boolean;
  priced_subtotal_minor: number; total_minor: number | null; max_lead_time_days: number | null; excludes: string };
type Mine = { tracking_code: string; occasion_fa: string; status_fa: string; created_at: string; buyer_kind?: string; organization_id?: number | null };

const card = "rounded-2xl border border-warm-beige bg-white";
const field = "mt-1 min-h-11 w-full rounded-xl border border-warm-beige bg-warm-cream px-3 text-sm outline-none focus:border-cta focus:bg-white";
const KIND: Record<string, string> = { priced: "bg-warm-sage text-petrol", tiered: "bg-warm-peach text-cta", inquiry: "bg-sun-soft text-[#8A6414]" };
const TEMPLATE = "کد کالا,نام کالا,تعداد,واحد,برند دلخواه\r\n";

export default function BulkUpload() {
  const { user } = useAuth();
  return <Body key={user?.id ?? "guest"} />;
}

function Body() {
  const router = useRouter();
  const org = useOrganization();
  const token = org.token;
  const [meta, setMeta] = useState<Meta | null>(null);
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [missing, setMissing] = useState<string[]>([]); // product codes the store did not find → inquiry lines
  const [rowErrors, setRowErrors] = useState<{ row: number; message: string }[]>([]);
  const [occasion, setOccasion] = useState(""), [needDate, setNeedDate] = useState(""), [city, setCity] = useState(""), [note, setNote] = useState("");
  const [priced, setPriced] = useState<{ lines: Line[]; summary: Summary } | null>(null);
  const [mine, setMine] = useState<Mine[] | null>(null);
  const [busy, setBusy] = useState<"" | "parse" | "price" | "submit">("");
  const [error, setError] = useState("");
  const key = useRef("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { apiRequest<Meta>("/bulk-orders/meta").then(setMeta).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    if (!token) return;
    const c = new AbortController();
    apiRequest<{ items: Mine[] }>("/bulk-orders", { token, signal: c.signal }).then((r) => { if (!c.signal.aborted) setMine(r.items); }).catch(() => { if (!c.signal.aborted) setMine([]); });
    return () => c.abort();
  }, [token]);
  // Any change makes the shown prices stale and is a different request.
  useEffect(() => { setPriced(null); key.current = newIdempotencyKey(); }, [rows, occasion, needDate, city, note, org.selected]);

  const orgCases = useMemo(() => (mine ?? []).filter((m) => m.buyer_kind === "organization" && String(m.organization_id) === org.selected), [mine, org.selected]);

  function template() {
    const url = URL.createObjectURL(new Blob(["﻿" + TEMPLATE], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = "60online-bulk-order-template.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  async function upload(f: File) {
    setError(""); setRows([]); setMissing([]); setRowErrors([]); setFile({ name: f.name, size: f.size });
    if (f.size > 1_000_000) { setError("حجم فایل باید کمتر از ۱ مگابایت باشد"); return; }
    setBusy("parse");
    try {
      const fd = new FormData();
      fd.append("file", f);
      const r = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? ""}/api/v1/bulk-orders/parse-sheet`, { method: "POST", body: fd, headers: { Authorization: `Bearer ${token}` } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error?.message ?? "خواندن فایل ناموفق بود");
      setRows(j.lines as Parsed[]); setRowErrors(j.errors ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "خواندن فایل ناموفق بود"); }
    finally { setBusy(""); if (input.current) input.current.value = ""; }
  }

  const payload = (miss: string[]) => ({
    buyer_kind: "organization", organization_id: Number(org.selected), occasion,
    need_date: needDate || null, city: city || null, note: note || null,
    lines: rows.map((r) => ({
      ...(r.slug && !miss.includes(r.slug) ? { slug: r.slug } : { title: (r.title || r.slug || "").slice(0, 160) }),
      quantity: r.quantity, unit: r.unit, brand_preference: r.brand_preference,
      substitution: r.brand_preference ? "same_tier" : "any",
    })),
  });

  async function check() {
    setError(""); setBusy("price");
    let miss = missing;
    try {
      // A product code that is not in the store becomes a free-text (inquiry) line instead of failing the file.
      for (let i = 0; i <= rows.length; i++) {
        try {
          const r = await apiRequest<{ lines: Line[]; summary: Summary }>("/bulk-orders/preview", { token: token!, method: "POST", body: JSON.stringify(payload(miss)) });
          setMissing(miss); setPriced(r);
          return;
        } catch (e) {
          const slug = e instanceof ApiError && e.status === 404 ? e.details?.slug : undefined;
          if (!slug || miss.includes(slug) || !rows.some((x) => x.slug === slug)) throw e;
          miss = [...miss, slug];
        }
      }
    } catch (e) { setMissing(miss); setError(e instanceof Error ? e.message : "بررسی قیمت ناموفق بود"); }
    finally { setBusy(""); }
  }

  async function submit() {
    if (busy) return;
    setError(""); setBusy("submit");
    try {
      const r = await apiRequest<{ bulk_order: { tracking_code: string } }>("/bulk-orders", {
        token: token!, method: "POST", headers: { "Idempotency-Key": key.current }, body: JSON.stringify(payload(missing)) });
      router.push("/bulk/" + r.bulk_order.tracking_code);
    } catch (e) { setError(e instanceof Error ? e.message : "ثبت ناموفق بود"); setBusy(""); }
  }

  const units = rows.reduce((n, r) => n + r.quantity, 0);
  const max = meta?.max_lines ?? 60;

  return (
    <div className="space-y-6" dir="rtl">
      <header className={`${card} flex flex-wrap items-start justify-between gap-4 p-5 md:p-6`}>
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-bold text-petrol"><FileSpreadsheet size={16} aria-hidden />{org.org?.display_name ?? "سازمان"}</p>
          <h1 className="mt-1 text-lg font-extrabold text-mm-text md:text-xl">ثبت سفارش عمده با فایل اکسل</h1>
          <p className="mt-1 text-sm leading-7 text-mm-muted">فهرست کد یا نام کالا و تعداد را بارگذاری کنید؛ قیمت هر ردیف با قیمت سازمانی و پلکانی همان لحظه در سرور حساب می‌شود.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={template} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-warm-beige bg-warm-cream px-4 text-sm font-bold text-mm-navy hover:bg-warm-sand">
            <Download size={16} aria-hidden />دریافت فایل نمونه (CSV)
          </button>
          <a href="#org-bulk-cases" className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold text-petrol hover:underline"><Receipt size={16} aria-hidden />پرونده‌های قبلی</a>
        </div>
      </header>

      {error && <p role="alert" className="flex items-start gap-2 rounded-xl bg-danger-50 p-3 text-sm text-danger-700"><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />{error}</p>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          {/* Upload */}
          <section className={`${card} p-5 md:p-6`} aria-labelledby="bulk-file">
            <h2 id="bulk-file" className="text-base font-extrabold text-mm-text">۱. فایل فهرست</h2>
            <label className="mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-warm-beige bg-warm-cream p-6 text-center transition hover:border-cta/50">
              {busy === "parse" ? <Loader2 className="animate-spin text-cta" aria-hidden /> : <Upload className="text-cta" aria-hidden />}
              <b className="text-sm text-mm-text">{file ? "بارگذاری فایل جدید" : "انتخاب فایل اکسل (.xlsx) یا CSV"}</b>
              <span className="text-xs leading-6 text-mm-muted">ستون‌ها: «کد کالا» (نشانی صفحه‌ی کالا)، «نام کالا»، «تعداد»، «واحد»، «برند دلخواه» · حداکثر {toPersianNum(max)} ردیف و ۱ مگابایت</span>
              <input ref={input} type="file" accept=".xlsx,.csv" className="sr-only" disabled={busy !== "" || !token}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
            </label>
            {file && busy !== "parse" && rows.length > 0 && (
              <p className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-warm-sage p-3 text-sm text-mm-navy" role="status">
                <CheckCircle2 size={16} className="text-petrol" aria-hidden /><b dir="ltr">{file.name}</b>
                <span>· {toPersianNum(rows.length)} ردیف کالا (جمعاً {toPersianNum(units.toLocaleString("en-US"))} عدد)</span>
              </p>
            )}
            {rowErrors.length > 0 && (
              <ul className="mt-3 space-y-1 rounded-xl bg-sun-soft p-3 text-xs leading-6 text-mm-navy" aria-label="ردیف‌های خوانده‌نشده">
                {rowErrors.map((e) => <li key={e.row + e.message}>ردیف {toPersianNum(e.row)}: {e.message}</li>)}
              </ul>
            )}
          </section>

          {/* Rows / priced result */}
          {rows.length > 0 && (
            <section className={`${card} overflow-hidden`} aria-labelledby="bulk-rows">
              <div className="flex flex-wrap items-center justify-between gap-2 p-5 md:p-6">
                <h2 id="bulk-rows" className="text-base font-extrabold text-mm-text">۲. نتیجه‌ی تطبیق اقلام</h2>
                {priced && (
                  <span className="flex flex-wrap gap-2 text-xs font-bold">
                    <span className="rounded-full bg-warm-sage px-3 py-1 text-petrol">{toPersianNum(priced.summary.priced_count)} ردیف قیمت‌دار</span>
                    {priced.summary.inquiry_count > 0 && <span className="rounded-full bg-sun-soft px-3 py-1 text-[#8A6414]">{toPersianNum(priced.summary.inquiry_count)} ردیف استعلامی</span>}
                  </span>
                )}
              </div>
              <ul className="divide-y divide-warm-beige border-t border-warm-beige">
                {rows.map((r, i) => {
                  const l = priced?.lines[i];
                  return (
                    <li key={r.row} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm md:px-6">
                      <div className="min-w-0 flex-1 basis-60">
                        <p className="flex flex-wrap items-center gap-2 text-xs text-mm-muted">
                          <span>ردیف {toPersianNum(r.row)}</span>
                          {r.slug && <span dir="ltr" className="max-w-[180px] truncate rounded bg-warm-sand px-1.5">{r.slug}</span>}
                          {r.slug && missing.includes(r.slug) && <span className="rounded-full bg-sun-soft px-2 py-0.5 font-bold text-[#8A6414]">کد در فروشگاه پیدا نشد؛ استعلامی ثبت می‌شود</span>}
                          {l && <span className={`rounded-full px-2 py-0.5 font-bold ${KIND[l.price_kind] ?? ""}`}>{l.price_kind_fa}</span>}
                        </p>
                        <p className="mt-1 font-bold text-mm-text">{l?.title_fa ?? r.title ?? r.slug}</p>
                        {(r.brand_preference || (l && l.unit_price_minor !== null)) && (
                          <p className="mt-0.5 text-xs text-mm-muted">
                            {r.brand_preference && <>برند دلخواه: {r.brand_preference}{l?.unit_price_minor != null ? " · " : ""}</>}
                            {l && l.unit_price_minor !== null && <>قیمت واحد: {formatPrice(l.unit_price_minor)}{l.lead_time_days != null ? ` · آماده‌سازی حدود ${toPersianNum(l.lead_time_days)} روز` : ""}</>}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-6">
                        <span className="text-center"><small className="block text-xs text-mm-muted">تعداد</small><b>{toPersianNum(r.quantity.toLocaleString("en-US"))} {r.unit ?? ""}</b></span>
                        <span className="min-w-28 text-left"><small className="block text-xs text-mm-muted">جمع ردیف</small>
                          <b className={l?.line_total_minor != null ? "text-mm-text" : "text-mm-muted"}>{l ? (l.line_total_minor !== null ? formatPrice(l.line_total_minor) : "پس از استعلام") : "—"}</b></span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>

        {/* Summary / submit */}
        <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start" aria-label="خلاصه‌ی سفارش">
          <section className={`${card} space-y-3 p-5`}>
            <h2 className="text-base font-extrabold text-mm-text">۳. خلاصه و ثبت</h2>
            <label className="block text-sm font-medium text-mm-text">مناسبت یا موضوع خرید *
              <select className={field} value={occasion} onChange={(e) => setOccasion(e.target.value)}>
                <option value="">انتخاب کنید</option>
                {meta?.occasions.map((o) => <option key={o.code} value={o.code}>{o.label_fa}</option>)}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-medium text-mm-text">تاریخ نیاز<input type="date" className={field} value={needDate} onChange={(e) => setNeedDate(e.target.value)} /></label>
              <label className="block text-sm font-medium text-mm-text">شهر تحویل<input className={field} maxLength={60} value={city} onChange={(e) => setCity(e.target.value)} /></label>
            </div>
            <label className="block text-sm font-medium text-mm-text">توضیحات (بسته‌بندی، نشانی تحویل…)<textarea className={`${field} py-2`} rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></label>

            {priced ? (
              <dl className="space-y-2 rounded-xl bg-warm-cream p-3 text-sm">
                <div className="flex justify-between gap-2"><dt className="text-mm-muted">تعداد کل اقلام</dt><dd className="font-bold">{toPersianNum(units.toLocaleString("en-US"))} ({toPersianNum(rows.length)} ردیف)</dd></div>
                {(priced.summary.all_priced || priced.summary.priced_count > 0) && <div className="flex justify-between gap-2"><dt className="text-mm-muted">{priced.summary.all_priced ? "جمع کالاها" : "جمع ردیف‌های قیمت‌دار"}</dt><dd className="font-extrabold text-mm-text">{formatPrice(priced.summary.all_priced ? priced.summary.total_minor ?? 0 : priced.summary.priced_subtotal_minor)}</dd></div>}
                {!priced.summary.all_priced && <p className="text-xs leading-6 text-[#8A6414]">{toPersianNum(priced.summary.inquiry_count)} ردیف استعلامی است؛ جمع کل پس از اعلام قیمت آن‌ها (تا پایان روز کاری بعد) در پرونده دیده می‌شود.</p>}
                {priced.summary.max_lead_time_days !== null && <div className="flex justify-between gap-2"><dt className="text-mm-muted">آماده‌سازی تأمین‌کننده</dt><dd>حدود {toPersianNum(priced.summary.max_lead_time_days)} روز</dd></div>}
                <p className="flex items-start gap-1.5 text-xs leading-6 text-mm-muted"><Info size={14} className="mt-1 shrink-0" aria-hidden />{priced.summary.excludes}</p>
              </dl>
            ) : (
              <button type="button" disabled={!rows.length || !occasion || busy !== ""} onClick={check}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-mm-deep px-5 text-sm font-bold text-white hover:bg-mm-navy disabled:opacity-50">
                {busy === "price" && <Loader2 size={16} className="animate-spin" aria-hidden />}بررسی قیمت‌ها
              </button>
            )}
            {priced && (
              <button type="button" disabled={busy !== ""} onClick={submit}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-cta px-5 text-sm font-bold text-white hover:bg-cta-hover disabled:opacity-60">
                {busy === "submit" && <Loader2 size={16} className="animate-spin" aria-hidden />}<Receipt size={16} aria-hidden />ثبت پرونده و دریافت پیش‌فاکتور
              </button>
            )}
            <button type="button" disabled aria-disabled className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-warm-beige px-4 text-sm font-bold text-mm-muted">
              ثبت با اعتبار قراردادی <span className="rounded-full bg-sun px-2 py-0.5 text-[11px] text-mm-navy">به‌زودی</span>
            </button>
            {!rows.length && <p className="text-xs leading-6 text-mm-muted">ابتدا فایل را بارگذاری کنید؛ سپس مناسبت را انتخاب و قیمت‌ها را بررسی کنید.</p>}
          </section>
          <p className="rounded-xl bg-sun-soft p-3 text-xs leading-6 text-mm-navy">
            ارسال چندمقصدی با فایل نشانی پرسنل و بررسی موجودی هر ردیف <b>به‌زودی</b>. فعلاً نشانی‌ها را در توضیحات بنویسید یا از «درخواست‌های خرید» استفاده کنید.
          </p>
        </aside>
      </div>

      <section id="org-bulk-cases" className={`${card} scroll-mt-24 p-5 md:p-6`} aria-labelledby="org-bulk-cases-h">
        <h2 id="org-bulk-cases-h" className="text-base font-extrabold text-mm-text">پرونده‌های عمده‌ی شما برای این سازمان</h2>
        <p className="mt-1 text-xs text-mm-muted">فقط پرونده‌هایی که خودتان ثبت کرده‌اید.</p>
        {mine === null ? <p role="status" className="mt-3 text-sm text-mm-muted">در حال دریافت…</p> : !orgCases.length ? (
          <p className="mt-3 rounded-xl bg-warm-cream p-4 text-sm text-mm-muted">هنوز پرونده‌ای برای این سازمان ثبت نکرده‌اید.</p>
        ) : (
          <ul className="mt-3 divide-y divide-warm-beige">
            {orgCases.map((m) => (
              <li key={m.tracking_code} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <Link href={"/bulk/" + m.tracking_code} className="font-bold text-petrol" dir="ltr">{m.tracking_code}</Link>
                <span>{m.occasion_fa}</span><span className="rounded-full bg-warm-sand px-2 py-0.5 text-xs font-bold">{m.status_fa}</span>
                <span className="text-mm-muted">{faDate(m.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
