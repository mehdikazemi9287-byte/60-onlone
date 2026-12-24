"use client";
// Stitch 03 (حوالهٔ رسمی خروج انبار و بارنامه، A4) and Stitch 01 (برگهٔ تحویل ناوگان راننده، موبایل).
// Data: GET /admin/logistics/shipments/{id}/document (admin + logistics staff) or
//       GET /supplier/shipments/{id}/document (only the supplier that owns the shipment; 404 otherwise).
// Every value printed comes from that response: the shipment row and its stored label, the fulfillment-order items,
// product logistics specs and applied tracking events. Driver name, vehicle plate, seal number, warehouse keeper
// and delivery PIN have no backend field → printed as blank lines to fill by hand, never invented.
import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckSquare, ClipboardList, Copy, MapPin, Package, Phone, Scale, Square, Truck } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { errText, SHIP_STATUS_FA } from "@/lib/commerce";
import { cn } from "@/lib/utils";
import { Code128 } from "@/components/print/PrintSheet";
import { Alert, Chip, EmptyState, Soon } from "@/components/stitch/ops/OpsUi";
import { A4Page, Box, DocHead, Notice, Signatures, Toolbar, fa, faDateTime, kg } from "./A4";

export type DocItem = { fo_item_id: number; product_id: number; title_fa: string; quantity: number; sku: string | null;
  gtin: string | null; unit_weight_g: number | null; is_fragile: boolean | null };
type Party = { name?: string | null; phone?: string | null; province?: string | null; city?: string | null; address?: string | null; postal_code?: string | null };
export type ShipmentDoc = {
  shipment: { id: number; tracking_number: string; direction: string; status: string; provider_code: string; carrier_name_fa: string | null;
    service_level: string; created_at: string; ship_by_at: string | null; deliver_by_at: string | null; delivered_at: string | null;
    pickup_requested_at: string | null; pickup_window_start: string | null; pickup_window_end: string | null; cod_amount_minor: number;
    billable_weight_g: number | null; parcel_count: number | null };
  order: { id: number; order_number: string; placed_at: string | null };
  fulfillment_order: { id: number; status: string };
  sender: Party; receiver: Party; items: DocItem[];
  totals: { lines: number; units: number; gross_weight_g: number | null };
  events: { status: string; occurred_at: string; location: string }[];
  discrepancy_reports: { id: number; report_number: string; status: string; created_at: string }[];
};
export type Scope = "admin" | "supplier";

export const LEVEL_FA: Record<string, string> = { same_day: "همان‌روز", express: "اکسپرس", economy: "اقتصادی" };
export const place = (p: Party) => [p.province, p.city, p.address].filter(Boolean).join("، ");
const base = (scope: Scope) => (scope === "admin" ? "/admin/logistics/shipments" : "/supplier/shipments");

export function useShipmentDoc(scope: Scope, id: string) {
  const { token, loading } = useAuth();
  const [doc, setDoc] = useState<ShipmentDoc | null>(null), [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (loading) return;
    if (!token) { setErr("برای دیدن این سند وارد شوید."); return; }
    if (!/^\d+$/.test(id)) { setErr("مرسوله یافت نشد."); return; }
    const path = scope === "admin" ? `/admin/logistics/shipments/${id}/document` : `/supplier/shipments/${id}/document`;
    apiRequest<ShipmentDoc>(path, { token }).then(setDoc).catch((e) => setErr(errText(e)));
  }, [scope, id, token, loading]);
  return { doc, err };
}

function Blank({ w = "8rem" }: { w?: string }) {
  return <span className="inline-block border-b border-dotted border-neutral-400 align-bottom" style={{ width: w }} aria-label="جای خالی برای تکمیل دستی">&nbsp;</span>;
}

function Loading({ err }: { err: string | null }) {
  return <main className="mx-auto max-w-xl p-8" dir="rtl">{err ? <Alert>{err}</Alert> : <EmptyState>در حال بارگذاری سند…</EmptyState>}</main>;
}

/** Stitch 03 — official A4 warehouse exit permit + waybill. */
export function ExitPermit({ scope, id }: { scope: Scope; id: string }) {
  const { doc, err } = useShipmentDoc(scope, id);
  if (!doc) return <Loading err={err} />;
  const s = doc.shipment;
  const permitNo = `WH-OUT-${doc.fulfillment_order.id}`;
  return (
    <A4Page toolbar={<Toolbar back={base(scope)} backLabel="فهرست مرسوله‌ها" title={`حوالهٔ خروج ${permitNo}`}>
      <Link href={`${base(scope)}/${s.id}/driver-slip`} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line-strong bg-white px-3 text-sm font-bold text-brand-navy"><Truck className="h-4 w-4" aria-hidden />برگهٔ راننده</Link>
      {scope === "admin" && <Link href={`/admin/logistics/shipments/${s.id}/discrepancy`} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line-strong bg-white px-3 text-sm font-bold text-brand-navy"><AlertTriangle className="h-4 w-4" aria-hidden />ثبت مغایرت</Link>}
    </Toolbar>}>
      <DocHead kicker="شصت‌آنلاین | سامانهٔ زنجیرهٔ تأمین" title="حوالهٔ رسمی خروج انبار و بارنامهٔ حمل"
        sub={`سفارش ${doc.order.order_number} | وضعیت: ${SHIP_STATUS_FA[s.status] ?? s.status}`}
        meta={[["شمارهٔ حواله", <span key="n" dir="ltr">{permitNo}</span>], ["شمارهٔ رهگیری", <span key="t" dir="ltr">{s.tracking_number}</span>],
          ["تاریخ صدور", faDateTime(s.created_at)]]} />
      <div className="mb-4 grid gap-x-6 gap-y-1 rounded-xl bg-neutral-50 px-3 py-2 text-[12px] sm:grid-cols-3">
        <span>شمارهٔ سفارش: <b dir="ltr">{doc.order.order_number}</b></span>
        <span>شرکت حمل: <b>{s.carrier_name_fa ?? s.provider_code}</b> ({LEVEL_FA[s.service_level] ?? s.service_level})</span>
        <span>مهلت ارسال: <b>{faDateTime(s.ship_by_at)}</b></span>
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Box title="مبدأ و انبار صادرکننده" badge={<Chip>تأمین‌کننده</Chip>}>
          <p className="font-bold text-[#0a2735]">{doc.sender.name}</p><p>{place(doc.sender) || "—"}</p></Box>
        <Box title="انباردار مسئول و صادرکننده"><p>نام و سمت: <Blank w="10rem" /></p><p>کد پرسنلی: <Blank /></p></Box>
        <Box title="تحویل‌گیرنده و مقصد نهایی">
          <p className="font-bold text-[#0a2735]">{doc.receiver.name ?? "—"}</p><p>{place(doc.receiver) || "—"}</p>
          <p>کد پستی: <span dir="ltr">{fa(doc.receiver.postal_code || null)}</span> | تلفن: <span dir="ltr">{fa(doc.receiver.phone || null)}</span></p></Box>
        <Box title="مشخصات ناوگان و حامل بار"><p>راننده: <Blank w="9rem" /></p><p>پلاک خودرو: <Blank w="9rem" /></p>
          <p>بازهٔ تحویل به حمل: {s.pickup_window_start ? `${faDateTime(s.pickup_window_start)} تا ${faDateTime(s.pickup_window_end)}` : "—"}</p></Box>
      </div>
      <h2 className="mb-2 flex items-center gap-2 rounded-t-xl bg-[#0a2735] px-3 py-2 text-[13px] font-black text-white"><ClipboardList className="h-4 w-4" aria-hidden />مشخصات اقلام ترخیص‌شده ({fa(doc.totals.lines)} ردیف)</h2>
      <div className="overflow-x-auto">
        <table className="mb-4 w-full min-w-[620px] border-collapse text-right text-[12px]">
          <thead className="bg-[#EEF3F9] text-[11px] font-bold"><tr>{["ردیف", "شرح کالا", "کد SKU", "شناسهٔ GTIN", "تعداد سفارش", "تعداد خروجی", "وزن واحد", "وضعیت بار"].map((h) =>
            <th key={h} scope="col" className="border border-[#dcdfe1] px-2 py-2">{h}</th>)}</tr></thead>
          <tbody>{doc.items.map((it, i) => (
            <tr key={it.fo_item_id}>
              <td className="border border-[#dcdfe1] px-2 py-2">{fa(i + 1)}</td>
              <td className="border border-[#dcdfe1] px-2 py-2 font-bold">{it.title_fa}{it.is_fragile ? <span className="mr-1 text-[10px] font-bold text-amber-700">(شکستنی)</span> : null}</td>
              <td className="border border-[#dcdfe1] px-2 py-2" dir="ltr">{it.sku ?? "—"}</td>
              <td className="border border-[#dcdfe1] px-2 py-2" dir="ltr">{it.gtin ?? "—"}</td>
              <td className="border border-[#dcdfe1] px-2 py-2">{fa(it.quantity)}</td>
              <td className="border border-[#dcdfe1] px-2 py-2"><Blank w="3rem" /></td>
              <td className="border border-[#dcdfe1] px-2 py-2">{kg(it.unit_weight_g) ?? "ثبت نشده"}</td>
              <td className="border border-[#dcdfe1] px-2 py-2"><Blank w="4rem" /></td>
            </tr>))}</tbody>
        </table>
      </div>
      <div className="mb-4 grid gap-3 rounded-xl bg-neutral-50 p-3 text-[12px] sm:grid-cols-3">
        <span className="flex items-center gap-2"><Package className="h-4 w-4 text-mm-blue" aria-hidden />مجموع اقلام: <b>{fa(doc.totals.units)} عدد</b></span>
        <span className="flex items-center gap-2"><Scale className="h-4 w-4 text-mm-blue" aria-hidden />وزن ناخالص: <b>{kg(doc.totals.gross_weight_g) ?? "مشخصات وزنی همهٔ اقلام ثبت نشده"}</b></span>
        <span>وزن قابل‌محاسبهٔ حمل: <b>{kg(s.billable_weight_g) ?? "—"}</b></span>
        <span>شمارهٔ پلمپ: <Blank w="7rem" /></span>
        {s.cod_amount_minor > 0 && <span>مبلغ پرداخت در محل: <b>{fa(Math.round(s.cod_amount_minor / 10))} تومان</b></span>}
      </div>
      <Notice>
        <b>دستورالعمل تحویل و بازرسی:</b> ۱. حامل بار باید شمارهٔ رهگیری روی بسته را با این حواله تطبیق دهد. ۲. در صورت پارگی بسته‌بندی یا کسری، تحویل‌گیرنده مغایرت را در همین برگه یادداشت و امضا کند. ۳. این حواله پس از امضای هر سه طرف معتبر است.
      </Notice>
      <Signatures boxes={[
        { title: "۱. تحویل‌دهنده (انباردار مبدأ)", lines: [doc.sender.name ?? ""] },
        { title: "۲. متصدی حمل و راننده", lines: [s.carrier_name_fa ?? s.provider_code] },
        { title: "۳. تحویل‌گیرندهٔ مقصد", lines: [doc.receiver.name ?? ""] },
      ]} />
      <footer className="mt-5 flex flex-col items-center gap-1 border-t border-[#dcdfe1] pt-3 text-[10px] text-neutral-500">
        <Code128 data={s.tracking_number} height={40} />
        <span dir="ltr" className="font-mono tracking-widest">{s.tracking_number}</span>
        <span>صفحه ۱ از ۱ | سند از دادهٔ ثبت‌شدهٔ سامانه ساخته شده است</span>
      </footer>
    </A4Page>
  );
}

/** Stitch 01 — mobile driver delivery & exit slip (printable as well). */
export function DriverSlip({ scope, id }: { scope: Scope; id: string }) {
  const { doc, err } = useShipmentDoc(scope, id);
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [copied, setCopied] = useState("");
  if (!doc) return <Loading err={err} />;
  const s = doc.shipment, r = doc.receiver;
  const addr = place(r);
  const copy = async (text: string, what: string) => { try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(""), 1800); } catch { /* clipboard blocked */ } };
  const done = doc.items.filter((i) => checked[i.fo_item_id]).length;
  return (
    <main className="mx-auto max-w-md space-y-4 px-4 pb-32 pt-5" dir="rtl">
      <div className="flex items-center justify-between print:hidden">
        <Link href={base(scope)} className="text-xs font-bold text-neutral-500 hover:text-brand-navy">← فهرست مرسوله‌ها</Link>
        <Link href={`${base(scope)}/${s.id}/exit-permit`} className="text-xs font-bold text-mm-blue">حوالهٔ A4</Link>
      </div>
      <section className="rounded-2xl border border-line bg-white p-4">
        <p className="text-[11px] text-neutral-500">حوالهٔ تحویل و خروج انبار</p>
        <h1 className="text-lg font-black text-brand-navy">برگهٔ تحویل ناوگان — سفارش <span dir="ltr">{doc.order.order_number}</span></h1>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-neutral-600"><Truck className="h-4 w-4 text-mm-blue" aria-hidden />{s.carrier_name_fa ?? s.provider_code} | {LEVEL_FA[s.service_level] ?? s.service_level}</p>
        <div className="mt-3 flex items-center justify-between rounded-xl bg-neutral-50 px-3 py-2 text-xs">
          <span>وضعیت: <b>{SHIP_STATUS_FA[s.status] ?? s.status}</b></span>
          <span>مهلت تحویل: <b>{faDateTime(s.deliver_by_at)}</b></span>
        </div>
      </section>
      <section className="rounded-2xl border border-line bg-white p-4" aria-labelledby="bc-t">
        <h2 id="bc-t" className="mb-3 text-sm font-black text-brand-navy">شناسهٔ مرسوله (بارکد رهگیری)</h2>
        <div className="flex justify-center overflow-x-auto rounded-xl border border-line bg-white p-3"><Code128 data={s.tracking_number} height={56} /></div>
        <button type="button" onClick={() => copy(s.tracking_number, "code")} className="mx-auto mt-2 flex items-center gap-1.5 font-mono text-sm tracking-widest text-neutral-700" dir="ltr">
          <Copy className="h-4 w-4" aria-hidden />{s.tracking_number}</button>
        {copied === "code" && <p className="text-center text-xs text-success-700" role="status">کپی شد</p>}
        <p className="mt-2 rounded-xl bg-honey-tint px-3 py-2 text-[11px] leading-6 text-[#8A6516]">کد تأیید تحویل (OTP گیرنده) هنوز در سامانه صادر نمی‌شود — به‌زودی.</p>
      </section>
      <section className="rounded-2xl border border-line bg-white p-4" aria-labelledby="rc-t">
        <h2 id="rc-t" className="mb-2 text-sm font-black text-brand-navy">مشخصات تحویل‌گیرنده و مقصد</h2>
        <p className="font-bold text-neutral-900">{r.name ?? "—"}</p>
        {r.phone && <a href={`tel:${r.phone}`} className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-mm-navy text-sm font-bold text-white"><Phone className="h-4 w-4" aria-hidden />تماس با تحویل‌گیرنده (<span dir="ltr">{fa(r.phone)}</span>)</a>}
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-neutral-50 p-3 text-sm leading-7"><MapPin className="mt-1 h-4 w-4 shrink-0 text-mm-blue" aria-hidden />{addr || "—"}{r.postal_code ? ` | کد پستی ${fa(r.postal_code)}` : ""}</p>
        <div className="mt-2 grid grid-cols-2 gap-2 print:hidden">
          <button type="button" disabled={!addr} onClick={() => copy(addr, "addr")} className="min-h-11 rounded-xl border border-line-strong text-sm font-bold text-brand-navy disabled:opacity-40">{copied === "addr" ? "کپی شد" : "کپی نشانی"}</button>
          <a href={addr ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}` : undefined} target="_blank" rel="noopener noreferrer"
            className={cn("flex min-h-11 items-center justify-center rounded-xl border border-line-strong text-sm font-bold text-brand-navy", !addr && "pointer-events-none opacity-40")}>مسیریابی با نقشه</a>
        </div>
      </section>
      <section className="rounded-2xl border border-line bg-white p-4" aria-labelledby="sum-t">
        <h2 id="sum-t" className="mb-3 text-sm font-black text-brand-navy">خلاصهٔ بار</h2>
        <dl className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-neutral-50 p-2"><dt className="text-[11px] text-neutral-500">تعداد اقلام</dt><dd className="text-lg font-black">{fa(doc.totals.units)}</dd></div>
          <div className="rounded-xl bg-neutral-50 p-2"><dt className="text-[11px] text-neutral-500">وزن ناخالص</dt><dd className="text-sm font-black">{kg(doc.totals.gross_weight_g) ?? "ثبت نشده"}</dd></div>
          <div className="rounded-xl bg-neutral-50 p-2"><dt className="text-[11px] text-neutral-500">شمارهٔ پلمپ</dt><dd className="text-xs text-neutral-500">ثبت نمی‌شود</dd></div>
        </dl>
      </section>
      <section className="rounded-2xl border border-line bg-white p-4" aria-labelledby="ck-t">
        <div className="mb-2 flex items-center justify-between"><h2 id="ck-t" className="text-sm font-black text-brand-navy">چک‌لیست اقلام هنگام تخلیه</h2>
          <Chip>{fa(done)} از {fa(doc.items.length)}</Chip></div>
        <p className="mb-2 text-[11px] text-neutral-500">این تیک‌ها فقط روی همین دستگاه است و در سامانه ثبت نمی‌شود.</p>
        <ul className="space-y-2">{doc.items.map((it) => {
          const on = !!checked[it.fo_item_id];
          return <li key={it.fo_item_id}><button type="button" role="checkbox" aria-checked={on} onClick={() => setChecked((c) => ({ ...c, [it.fo_item_id]: !on }))}
            className={cn("flex min-h-14 w-full items-center gap-3 rounded-xl border p-3 text-right", on ? "border-success-700/40 bg-mm-mint" : "border-line bg-neutral-50")}>
            {on ? <CheckSquare className="h-6 w-6 shrink-0 text-success-700" aria-hidden /> : <Square className="h-6 w-6 shrink-0 text-neutral-400" aria-hidden />}
            <span className="min-w-0"><b className="block text-sm">{it.title_fa}</b><span className="text-[11px] text-neutral-500">{fa(it.quantity)} عدد{it.sku ? ` | ${it.sku}` : ""}</span></span>
          </button></li>;
        })}</ul>
      </section>
      {scope === "admin"
        ? <Link href={`/admin/logistics/shipments/${s.id}/discrepancy`} className="flex min-h-12 items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 text-sm font-bold text-amber-900 print:hidden"><AlertTriangle className="h-5 w-5" aria-hidden />ثبت مغایرت، کسری یا خرابی بسته</Link>
        : <p className="rounded-2xl bg-neutral-50 p-3 text-xs leading-6 text-neutral-600">برای ثبت مغایرت تحویل، با پشتیبانی لجستیک شصت‌آنلاین تماس بگیرید؛ صورت‌جلسه را واحد لجستیک ثبت می‌کند.</p>}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur print:hidden">
        <div className="mx-auto max-w-md"><Soon title="تأیید نهایی و امضای دیجیتال گیرنده" text="وضعیت تحویل فعلاً فقط از رهگیری شرکت حمل ثبت می‌شود؛ تأیید و امضای راننده روی گوشی API ندارد." /></div>
      </div>
    </main>
  );
}
