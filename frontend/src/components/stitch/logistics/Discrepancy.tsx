"use client";
// Stitch 31 (ثبت و گزارش مغایرت تحویل بارنامه + برگهٔ A4)، 37/34 (پروندهٔ مغایرت، موبایل) و 38 (پرونده از داشبورد).
// API (migration 0091): POST /admin/logistics/shipments/{id}/discrepancies (Idempotency-Key),
//   GET /admin/logistics/discrepancies[/{id}], POST /admin/logistics/discrepancies/{id}/resolve.
// Ordered quantity and unit price come from the fulfillment-order item on the server; the form only sends
// delivered/damaged quantities, a reason and notes. Photo of the signed paper waybill: no upload API → «به‌زودی».
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, ClipboardCheck, FileWarning, ImageOff, Search } from "lucide-react";
import { apiRequest, newIdempotencyKey } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { errText } from "@/lib/commerce";
import { cn } from "@/lib/utils";
import { Alert, Chip, EmptyState, OpsButton, OpsHero, OpsSection, Soon, T } from "@/components/stitch/ops/OpsUi";
import { A4Page, Box, DocHead, Notice, Signatures, Toolbar, fa, faDateTime, toman } from "./A4";
import { useShipmentDoc } from "./ShipmentDocs";

export const REASON_FA: Record<string, string> = { none: "تطابق کامل", shortage: "کسری بار", damaged: "آسیب‌دیده حین حمل",
  wrong_item: "اشتباه ارسالی (SKU)", overage: "مازاد تحویل" };
const REASON_TONE: Record<string, "mint" | "danger" | "honey" | "navy"> = { none: "mint", shortage: "danger", damaged: "honey", wrong_item: "danger", overage: "navy" };

type Line = { id: number; fo_item_id: number; product_id: number; title_fa: string; ordered_qty: number; delivered_qty: number;
  damaged_qty: number; unit_price_minor: number; reason: string; note: string; shortage_qty: number; overage_qty: number; loss_value_minor: number };
export type Report = { id: number; report_number: string; shipment_id: number; order_id: number; status: "open" | "resolved"; note: string;
  resolution: string | null; created_at: string; resolved_at: string | null; tracking_number: string; provider_code: string;
  carrier_name_fa: string | null; order_number: string; supplier_name: string; lines?: Line[];
  summary: { matched_lines: number; shortage_units: number; damaged_units: number; overage_units: number; loss_value_minor: number } };

type Row = { delivered: string; damaged: string; reason: string; note: string };

/** Stitch 31 right panel — record a discrepancy for one real shipment. */
export function DiscrepancyForm({ id }: { id: string }) {
  const { token } = useAuth();
  const router = useRouter();
  const { doc, err } = useShipmentDoc("admin", id);
  const [rows, setRows] = useState<Record<number, Row>>({});
  const [note, setNote] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState<string | null>(null);
  const [key] = useState(() => newIdempotencyKey());
  useEffect(() => {
    if (doc) setRows(Object.fromEntries(doc.items.map((i) => [i.fo_item_id, { delivered: String(i.quantity), damaged: "0", reason: "none", note: "" }])));
  }, [doc]);
  if (!doc) return <main className="p-6" dir="rtl">{err ? <Alert>{err}</Alert> : <EmptyState>در حال بارگذاری…</EmptyState>}</main>;
  const set = (fid: number, patch: Partial<Row>) => setRows((r) => ({ ...r, [fid]: { ...r[fid], ...patch } }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (!token) return;
    setBusy(true); setMsg(null);
    try {
      const lines = doc.items.map((i) => ({ fo_item_id: i.fo_item_id, delivered_qty: rows[i.fo_item_id]?.delivered ?? "",
        damaged_qty: rows[i.fo_item_id]?.damaged || "0", reason: rows[i.fo_item_id]?.reason ?? "none", note: rows[i.fo_item_id]?.note ?? "" }));
      const r = await apiRequest<{ report: Report }>(`/admin/logistics/shipments/${doc.shipment.id}/discrepancies`, {
        method: "POST", token, headers: { "Idempotency-Key": key }, body: JSON.stringify({ note, lines }) });
      router.push(`/admin/logistics/discrepancies/${r.report.id}`);
    } catch (e2) { setMsg(errText(e2)); setBusy(false); }
  };
  return (
    <div className="space-y-5" dir="rtl">
      <OpsHero icon={FileWarning} eyebrow="لجستیک | مغایرت بارنامه" title={`ثبت مغایرت تحویل — سفارش ${doc.order.order_number}`}
        desc={<>مرسوله <span dir="ltr">{doc.shipment.tracking_number}</span> | {doc.sender.name} → {doc.receiver.name}. تعداد سفارش و بهای واحد از سفارش ثبت‌شده خوانده می‌شود.</>}
        actions={<OpsButton href={`/admin/logistics/shipments/${doc.shipment.id}/exit-permit`}>حوالهٔ خروج</OpsButton>} />
      {doc.discrepancy_reports.length > 0 && <Alert ok>برای این مرسوله قبلاً صورت‌جلسه ثبت شده است: {doc.discrepancy_reports.map((d) =>
        <Link key={d.id} className="mx-1 font-bold underline" href={`/admin/logistics/discrepancies/${d.id}`}>{d.report_number}</Link>)}</Alert>}
      <form onSubmit={submit} className="space-y-5">
        <OpsSection icon={ClipboardCheck} title="جدول ثبت مغایرت اقلام" desc="برای هر ردیف تعداد تحویل‌شده و آسیب‌دیده را وارد و علت را انتخاب کنید.">
          <div className={T.wrap}><table className={cn(T.table, "min-w-[760px]")}>
            <thead className={T.thead}><tr>{["ردیف", "کالا", "سفارش", "تحویل‌شده", "آسیب‌دیده", "علت", "توضیح"].map((h) => <th key={h} scope="col" className={T.th}>{h}</th>)}</tr></thead>
            <tbody>{doc.items.map((it, i) => { const r = rows[it.fo_item_id]; if (!r) return null; return (
              <tr key={it.fo_item_id} className={T.tr}>
                <td className={T.td}>{fa(i + 1)}</td>
                <td className={cn(T.td, "font-bold")}>{it.title_fa}<span className="block text-[11px] font-normal text-neutral-500" dir="ltr">{it.sku ?? ""}</span></td>
                <td className={T.td}>{fa(it.quantity)}</td>
                <td className={T.td}><input aria-label={`تعداد تحویل‌شده ${it.title_fa}`} inputMode="numeric" value={r.delivered} onChange={(e) => set(it.fo_item_id, { delivered: e.target.value })} className="form-input w-20" required /></td>
                <td className={T.td}><input aria-label={`تعداد آسیب‌دیده ${it.title_fa}`} inputMode="numeric" value={r.damaged} onChange={(e) => set(it.fo_item_id, { damaged: e.target.value })} className="form-input w-20" /></td>
                <td className={T.td}><select aria-label={`علت مغایرت ${it.title_fa}`} value={r.reason} onChange={(e) => set(it.fo_item_id, { reason: e.target.value })} className="form-input">
                  {Object.entries(REASON_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
                <td className={T.td}><input aria-label={`توضیح ${it.title_fa}`} value={r.note} maxLength={500} onChange={(e) => set(it.fo_item_id, { note: e.target.value })} className="form-input w-44" /></td>
              </tr>); })}</tbody></table></div>
          <label className="mt-4 grid gap-1 text-xs font-bold text-neutral-700">شرح کلی (اختیاری)
            <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={3} className="form-input" /></label>
        </OpsSection>
        <Soon icon={ImageOff} title="تصویر بارنامهٔ امضاشده" text="بارگذاری عکس بارنامهٔ کاغذی و بزرگ‌نمایی آن (طرح ۳۴) هنوز API ذخیرهٔ فایل ندارد." />
        {msg && <Alert>{msg}</Alert>}
        <div className="flex justify-end"><OpsButton primary type="submit" disabled={busy}>{busy ? "در حال ثبت…" : "ثبت صورت‌جلسهٔ مغایرت"}</OpsButton></div>
      </form>
    </div>
  );
}

/** Stitch 37 / 38 — list of discrepancy cases (cards on mobile, table on desktop). */
export function DiscrepancyList() {
  const { token } = useAuth();
  const [status, setStatus] = useState("");
  const [rows, setRows] = useState<Report[] | null>(null), [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!token) return;
    setErr(null);
    try { setRows((await apiRequest<{ reports: Report[] }>(`/admin/logistics/discrepancies${status ? `?status=${status}` : ""}`, { token })).reports); }
    catch (e) { setErr(errText(e)); setRows([]); }
  }, [token, status]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-5" dir="rtl">
      <OpsHero icon={FileWarning} eyebrow="لجستیک" title="پرونده‌های مغایرت بارنامه" desc="صورت‌جلسه‌های ثبت‌شده برای کسری، آسیب یا اشتباه ارسال. ثبت تازه از صفحهٔ هر مرسوله انجام می‌شود."
        actions={<><OpsButton href="/admin/logistics/shipments">مرسوله‌ها</OpsButton><OpsButton href="/admin/logistics">داشبورد لجستیک</OpsButton></>} />
      <div className="flex gap-2" role="group" aria-label="فیلتر وضعیت">{[["", "همه"], ["open", "باز"], ["resolved", "بسته‌شده"]].map(([v, l]) =>
        <button key={v} type="button" onClick={() => setStatus(v)} aria-pressed={status === v}
          className={cn("min-h-10 rounded-full px-4 text-sm font-bold", status === v ? "bg-mm-navy text-white" : "border border-line bg-white text-brand-navy")}>{l}</button>)}</div>
      {err && <Alert>{err}</Alert>}
      {rows === null ? <EmptyState>در حال بارگذاری…</EmptyState> : rows.length === 0 ? <EmptyState>هنوز صورت‌جلسهٔ مغایرتی ثبت نشده است.</EmptyState> : (
        <ul className="grid gap-3 md:grid-cols-2">{rows.map((r) => (
          <li key={r.id}><Link href={`/admin/logistics/discrepancies/${r.id}`} className="block rounded-2xl border border-line bg-white p-4 transition hover:border-mm-navy">
            <div className="flex items-start justify-between gap-2">
              <div><p className="font-mono text-sm font-black text-brand-navy" dir="ltr">{r.report_number}</p>
                <p className="text-xs text-neutral-500">سفارش <span dir="ltr">{r.order_number}</span> | {r.carrier_name_fa ?? r.provider_code}</p></div>
              {r.status === "open" ? <Chip tone="honey"><AlertTriangle className="h-3 w-3" aria-hidden />نیازمند بررسی</Chip> : <Chip tone="mint"><CheckCircle2 className="h-3 w-3" aria-hidden />بسته‌شده</Chip>}
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-neutral-50 p-2"><dt className="text-neutral-500">کسری</dt><dd className="font-black">{fa(r.summary.shortage_units)}</dd></div>
              <div className="rounded-xl bg-neutral-50 p-2"><dt className="text-neutral-500">آسیب‌دیده</dt><dd className="font-black">{fa(r.summary.damaged_units)}</dd></div>
              <div className="rounded-xl bg-neutral-50 p-2"><dt className="text-neutral-500">ارزش (تومان)</dt><dd className="font-black">{toman(r.summary.loss_value_minor)}</dd></div>
            </dl>
            <p className="mt-2 text-[11px] text-neutral-500">{faDateTime(r.created_at)} | {r.supplier_name}</p>
          </Link></li>))}</ul>)}
    </div>
  );
}

/** Stitch 31 main view — printable A4 discrepancy minutes + resolve panel (38 modal content as an aside). */
export function DiscrepancyReport({ id }: { id: string }) {
  const { token, loading } = useAuth();
  const [rep, setRep] = useState<Report | null>(null), [err, setErr] = useState<string | null>(null);
  const [resolution, setResolution] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (loading) return;
    if (!token || !/^\d+$/.test(id)) { setErr(token ? "صورت‌جلسه یافت نشد." : "وارد شوید."); return; }
    apiRequest<{ report: Report }>(`/admin/logistics/discrepancies/${id}`, { token }).then((r) => setRep(r.report)).catch((e) => setErr(errText(e)));
  }, [id, token, loading]);
  const lines = useMemo(() => rep?.lines ?? [], [rep]);
  if (!rep) return <main className="p-6" dir="rtl">{err ? <Alert>{err}</Alert> : <EmptyState>در حال بارگذاری…</EmptyState>}</main>;
  const resolve = async (e: React.FormEvent) => {
    e.preventDefault(); if (!token) return;
    setBusy(true); setMsg(null);
    try { setRep((await apiRequest<{ report: Report }>(`/admin/logistics/discrepancies/${rep.id}/resolve`, { method: "POST", token, body: JSON.stringify({ resolution }) })).report); }
    catch (e2) { setMsg(errText(e2)); } finally { setBusy(false); }
  };
  const aside = (
    <>
      <OpsSection title="خلاصهٔ مغایرت اقلام">
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between"><dt>تطابق کامل</dt><dd className="font-black">{fa(rep.summary.matched_lines)} قلم</dd></div>
          <div className="flex justify-between"><dt>کسری</dt><dd className="font-black text-danger-700">{fa(rep.summary.shortage_units)} عدد</dd></div>
          <div className="flex justify-between"><dt>آسیب‌دیده</dt><dd className="font-black text-[#8A6516]">{fa(rep.summary.damaged_units)} عدد</dd></div>
          <div className="flex justify-between"><dt>مازاد</dt><dd className="font-black">{fa(rep.summary.overage_units)} عدد</dd></div>
          <div className="flex justify-between border-t border-line pt-2"><dt>ارزش کسری و آسیب (به بهای فروش)</dt><dd className="font-black">{toman(rep.summary.loss_value_minor)} تومان</dd></div>
        </dl>
      </OpsSection>
      {rep.status === "open" ? (
        <OpsSection title="تصمیم واحد لجستیک">
          <form onSubmit={resolve} className="space-y-2">
            <textarea required value={resolution} onChange={(e) => setResolution(e.target.value)} maxLength={1000} rows={4} className="form-input w-full" aria-label="شرح تصمیم" placeholder="مثلاً: ارسال جایگزین یا صدور بستانکاری" />
            {msg && <Alert>{msg}</Alert>}
            <OpsButton primary type="submit" disabled={busy || !resolution.trim()}>ثبت تصمیم و بستن پرونده</OpsButton>
          </form>
        </OpsSection>) : <Alert ok>پرونده در {faDateTime(rep.resolved_at)} بسته شد.</Alert>}
      <Soon icon={Search} title="تصویر بارنامهٔ امضاشده" text="ضمیمهٔ عکس و ابزار بزرگ‌نمایی (طرح ۳۴) API ذخیرهٔ فایل ندارد." />
    </>
  );
  return (
    <A4Page aside={aside} toolbar={<Toolbar back="/admin/logistics/discrepancies" backLabel="پرونده‌های مغایرت" title={rep.report_number}>
      <Link href={`/admin/logistics/shipments/${rep.shipment_id}/exit-permit`} className="inline-flex min-h-10 items-center rounded-xl border border-line-strong bg-white px-3 text-sm font-bold text-brand-navy">حوالهٔ خروج</Link>
    </Toolbar>}>
      <DocHead kicker="شصت‌آنلاین | واحد لجستیک و کنترل کیفیت" title="صورت‌جلسهٔ رسمی مغایرت تحویل بارنامه"
        sub={rep.status === "open" ? "وضعیت: باز — نیازمند بررسی" : "وضعیت: بسته‌شده"}
        meta={[["شمارهٔ صورت‌جلسه", <span key="n" dir="ltr">{rep.report_number}</span>], ["تاریخ تنظیم", faDateTime(rep.created_at)],
          ["شمارهٔ رهگیری", <span key="t" dir="ltr">{rep.tracking_number}</span>]]} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Box title="فروشنده / فرستنده"><p className="font-bold text-[#0a2735]">{rep.supplier_name}</p></Box>
        <Box title="سفارش و حمل"><p>سفارش: <b dir="ltr">{rep.order_number}</b></p><p>شرکت حمل: {rep.carrier_name_fa ?? rep.provider_code}</p></Box>
      </div>
      <div className="overflow-x-auto">
        <table className="mb-4 w-full min-w-[600px] border-collapse text-right text-[12px]">
          <thead className="bg-[#EEF3F9] text-[11px] font-bold"><tr>{["ردیف", "کالا", "سفارش", "تحویل", "آسیب‌دیده", "وضعیت / علت", "توضیح"].map((h) =>
            <th key={h} scope="col" className="border border-[#dcdfe1] px-2 py-2">{h}</th>)}</tr></thead>
          <tbody>{lines.map((l, i) => (
            <tr key={l.id}>
              <td className="border border-[#dcdfe1] px-2 py-2">{fa(i + 1)}</td>
              <td className="border border-[#dcdfe1] px-2 py-2 font-bold">{l.title_fa}</td>
              <td className="border border-[#dcdfe1] px-2 py-2">{fa(l.ordered_qty)}</td>
              <td className="border border-[#dcdfe1] px-2 py-2">{fa(l.delivered_qty)}</td>
              <td className="border border-[#dcdfe1] px-2 py-2">{fa(l.damaged_qty)}</td>
              <td className="border border-[#dcdfe1] px-2 py-2"><Chip tone={REASON_TONE[l.reason] ?? "navy"}>{REASON_FA[l.reason] ?? l.reason}</Chip></td>
              <td className="border border-[#dcdfe1] px-2 py-2">{l.note || "—"}</td>
            </tr>))}</tbody>
        </table>
      </div>
      {rep.note && <Notice>شرح: {rep.note}</Notice>}
      <Box title="تصمیم واحد کنترل کیفیت و لجستیک شصت‌آنلاین"><p>{rep.resolution ?? "هنوز تصمیمی ثبت نشده است."}</p></Box>
      <Signatures boxes={[{ title: "۱. نماینده و تحویل‌گیرندهٔ خریدار" }, { title: "۲. راننده / نمایندهٔ حمل", lines: [rep.carrier_name_fa ?? rep.provider_code] },
        { title: "۳. سرپرست کنترل کیفیت شصت‌آنلاین" }]} />
    </A4Page>
  );
}
