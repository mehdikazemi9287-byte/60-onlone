"use client";
// 2026-12-08 wave 1: palette aligned to the Stitch 12-07 harmonized customer screens (warm-* / petrol / cta tokens).
// Retail returns on an order: request (items + reason), status timeline, cancel while unreviewed.
// Stitch 77 restyle (2026-11-30): same API calls and rules (GET/POST /orders/:n/returns, POST /returns/:id/cancel);
// Refund method and pickup time (Stitch 018, migration 0111) are the customer's wish; the operator confirms them.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Minus, Plus, RotateCcw } from "lucide-react";
import { apiRequest, newIdempotencyKey } from "@/lib/api";
import { cn, faDate, formatPrice, toPersianNum } from "@/lib/utils";

type Pref = { refund_method: "original" | "wallet" | null; pickup_date: string | null; pickup_slot: string | null };
const METHOD: Record<string, string> = { original: "به همان روش پرداخت", wallet: "به کیف پول شصت‌آنلاین" };
const SLOT: Record<string, string> = { morning: "صبح (۹ تا ۱۲)", afternoon: "بعدازظهر (۱۲ تا ۱۷)", evening: "عصر (۱۷ تا ۲۱)" };
export const preferenceText = (p?: Pref | null) => p ? [p.refund_method && `بازگشت وجه: ${METHOD[p.refund_method]}`,
  p.pickup_date && p.pickup_slot && `جمع‌آوری: ${faDate(p.pickup_date)}، ${SLOT[p.pickup_slot]}`].filter(Boolean).join(" · ") : "";
/** Tomorrow … +7 days on Iran's calendar (the server accepts up to 14). */
const pickupDays = () => { const iran = Date.now() + 3.5 * 3_600_000; return [1, 2, 3, 4, 5, 6, 7].map((n) => new Date(iran + n * 86_400_000).toISOString().slice(0, 10)); };
type Ret = { preference?: Pref | null; id: number; status: string; status_fa: string; reason: string; refund_amount_minor: number | null; refund_reference: string | null;
  items: { product_id: number; title_fa: string; quantity: number }[]; events: { status: string; note: string | null; created_at: string; actor: string }[] };
const STEPS = ["requested", "approved", "received", "refund_pending", "refunded"];
const FA: Record<string, string> = { requested: "ثبت", approved: "تأیید", received: "دریافت کالا", refund_pending: "در انتظار بازپرداخت", refunded: "بازپرداخت" };

export function OrderReturns({ token, orderNumber, status, items }: { token: string; orderNumber: string; status: string;
  items: { product_id: number; title_fa: string; quantity: number }[] }) {
  const [list, setList] = useState<Ret[]>([]), [open, setOpen] = useState(false), [qty, setQty] = useState<Record<number, number>>({});
  const [method, setMethod] = useState<"original" | "wallet">("original"), [day, setDay] = useState(""), [slot, setSlot] = useState("morning");
  const [reason, setReason] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [key] = useState(newIdempotencyKey);
  const load = useCallback(() => apiRequest<{ items: Ret[] }>(`/orders/${orderNumber}/returns`, { token }).then((r) => setList(r.items)).catch(() => {}), [token, orderNumber]);
  useEffect(() => { void load(); }, [load]);
  const eligible = ["paid", "fulfilling", "delivered"].includes(status) && !list.some((r) => ["requested", "approved", "received", "refund_pending"].includes(r.status));
  const pickedCount = Object.values(qty).reduce((a, q) => a + q, 0);
  const setQ = (id: number, max: number, v: number) => setQty({ ...qty, [id]: Math.min(max, Math.max(0, Math.floor(v) || 0)) });
  const submit = async () => {
    setBusy(true); setErr("");
    try {
      await apiRequest(`/orders/${orderNumber}/returns`, { token, method: "POST", headers: { "Idempotency-Key": key },
        body: JSON.stringify({ reason, preference: { refund_method: method, pickup_date: day || null, pickup_slot: day ? slot : null }, items: Object.entries(qty).filter(([, q]) => q > 0).map(([id, q]) => ({ product_id: Number(id), quantity: q })) }) });
      setOpen(false); await load();
    } catch (e) { setErr(e instanceof Error ? e.message : "ثبت ناموفق بود"); } finally { setBusy(false); }
  };
  const cancel = async (id: number) => { await apiRequest(`/returns/${id}/cancel`, { token, method: "POST" }).catch(() => {}); await load(); };
  return (
    <section className="mt-4 rounded-2xl border border-warm-beige bg-white p-4 md:p-5" dir="rtl" aria-label="مرجوعی">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-black text-neutral-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-warm-peach text-petrol"><RotateCcw className="h-4 w-4" aria-hidden /></span>
          مرجوعی و بازپرداخت</h2>
        {eligible && !open && <button type="button" onClick={() => setOpen(true)} className="min-h-10 rounded-xl bg-petrol px-4 text-sm font-bold text-white">درخواست مرجوعی</button>}
      </div>
      <p className="mt-2 text-xs leading-6 text-neutral-500">شرایط رسمی بازگشت کالا: <Link href="/help/returns" className="font-bold text-brand-navy underline-offset-4 hover:underline">راهنمای بازگشت کالا</Link></p>

      {open && <div className="mt-4 space-y-3">
        <p className="flex items-center gap-2 text-sm font-black text-neutral-900"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-petrol text-xs text-white">۱</span>انتخاب اقلام سفارش جهت بازگشت</p>
        {items.map((i) => {
          const q = qty[i.product_id] ?? 0;
          return (
            <div key={i.product_id} className={cn("flex items-center justify-between gap-3 rounded-xl border p-3 text-sm", q > 0 ? "border-mm-blue bg-warm-cream" : "border-warm-beige")}>
              <span className="min-w-0"><span className="block truncate font-bold text-neutral-900">{i.title_fa}</span>
                <span className="text-xs text-neutral-500">تعداد خریداری‌شده: {toPersianNum(i.quantity)}</span></span>
              <span className="flex shrink-0 items-center gap-1 rounded-xl border border-warm-beige bg-white p-1">
                <button type="button" aria-label={`کاهش تعداد مرجوعی ${i.title_fa}`} disabled={q <= 0} onClick={() => setQ(i.product_id, i.quantity, q - 1)} className="flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-30"><Minus className="h-4 w-4" /></button>
                <input type="number" min={0} max={i.quantity} value={q} aria-label={`تعداد مرجوعی ${i.title_fa}`}
                  onChange={(e) => setQ(i.product_id, i.quantity, Number(e.target.value))} className="h-8 w-12 rounded-lg text-center tabular-nums" />
                <button type="button" aria-label={`افزایش تعداد مرجوعی ${i.title_fa}`} disabled={q >= i.quantity} onClick={() => setQ(i.product_id, i.quantity, q + 1)} className="flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-30"><Plus className="h-4 w-4" /></button>
              </span>
            </div>);
        })}
        <p className="flex items-center gap-2 pt-1 text-sm font-black text-neutral-900"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-petrol text-xs text-white">۲</span>علت مرجوعی</p>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="علت مرجوعی را بنویسید (حداقل ۳ حرف)" aria-label="علت مرجوعی" className="w-full rounded-xl border border-warm-beige bg-white p-3 text-sm" rows={3} />
        <p className="flex items-center gap-2 pt-1 text-sm font-black text-neutral-900"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-petrol text-xs text-white">۳</span>بازگشت وجه و جمع‌آوری کالا</p>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="شیوهٔ بازگشت وجه">
          {(["original", "wallet"] as const).map((m) => (
            <label key={m} className={cn("flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-bold", method === m ? "border-mm-blue bg-warm-cream" : "border-warm-beige")}>
              <input type="radio" name="refund-method" checked={method === m} onChange={() => setMethod(m)} className="accent-petrol" />{METHOD[m]}</label>))}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs font-bold text-neutral-700">روز جمع‌آوری
            <select value={day} onChange={(e) => setDay(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-warm-beige bg-white px-3 text-sm">
              <option value="">هماهنگی تلفنی</option>{pickupDays().map((d) => <option key={d} value={d}>{faDate(d)}</option>)}</select></label>
          <label className="text-xs font-bold text-neutral-700">ساعت
            <select value={slot} disabled={!day} onChange={(e) => setSlot(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-warm-beige bg-white px-3 text-sm disabled:opacity-50">
              {Object.entries(SLOT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
        <p className="text-xs leading-6 text-neutral-500">این‌ها پیشنهاد شماست و پس از بررسی درخواست قطعی می‌شود. سفارشی که با درگاه ونداپی پرداخت شده باشد فقط از همان مسیر برمی‌گردد.</p>
        {err && <p role="alert" className="rounded-xl bg-danger-50 p-2 text-sm text-danger-700">{err}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={submit} disabled={busy || reason.trim().length < 3 || pickedCount === 0} className="min-h-11 rounded-xl bg-petrol px-5 text-sm font-bold text-white disabled:opacity-50">ثبت درخواست مرجوعی</button>
          <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-xl border border-warm-beige px-4 text-sm">انصراف</button>
          <span className="text-xs text-neutral-500">{toPersianNum(pickedCount)} قلم انتخاب شده</span>
        </div>
      </div>}

      {!list.length && !open && <p className="mt-3 text-xs text-neutral-500">درخواستی ثبت نشده است.</p>}
      {list.map((r) => {
        const at = STEPS.indexOf(r.status);
        return (
          <div key={r.id} className="mt-3 rounded-xl border border-warm-beige bg-neutral-50 p-3 text-sm">
            <p className="font-black text-neutral-900">{r.status_fa}{r.refund_amount_minor ? ` · ${formatPrice(r.refund_amount_minor)}` : ""}{r.refund_reference ? ` · مرجع ${r.refund_reference}` : ""}</p>
            <p className="mt-1 text-xs leading-6 text-neutral-600">{r.items.map((i) => `${i.title_fa} ×${toPersianNum(i.quantity)}`).join("، ")} — {r.reason}</p>
            {preferenceText(r.preference) && <p className="text-xs leading-6 text-neutral-600">{preferenceText(r.preference)}</p>}
            {!["rejected", "cancelled"].includes(r.status) && <ol className="mt-3 grid grid-cols-5 gap-1 text-center text-[10px]" aria-label="روند مرجوعی">{STEPS.map((s, i) => (
              <li key={s} className="flex flex-col items-center gap-1" aria-current={i === at ? "step" : undefined}>
                <span className={cn("flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold", i <= at ? "bg-petrol text-white" : "bg-white text-neutral-400 ring-1 ring-line")}>
                  {i < at ? <Check className="h-3 w-3" aria-hidden /> : toPersianNum(i + 1)}</span>
                <span className={cn("font-bold", i <= at ? "text-brand-navy" : "text-neutral-500")}>{FA[s]}</span>
              </li>))}</ol>}
            {r.status === "requested" && <button type="button" onClick={() => cancel(r.id)} className="mt-2 text-xs font-bold text-danger-700">لغو درخواست</button>}
          </div>);
      })}
    </section>
  );
}
