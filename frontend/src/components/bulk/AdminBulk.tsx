"use client";

// Staff: one queue for every bulk/inquiry door (GET /admin/bulk-orders/queue) and one case editor
// (PATCH /admin/bulk-orders/<code>): enter prices for «استعلامی» lines, message the customer, move the status.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { faDate, toPersianNum } from "@/lib/utils";
import { CaseExtras } from "@/components/bulk/CaseExtras";
import { BulkCase, CaseTable } from "@/components/bulk/BulkOrderCase";

type QItem = { source: string; source_fa: string; ref: string; title: string; status_fa: string; lines?: number;
  unpriced?: number; need_date?: string | null; created_at: string; href: string };
const NEXT: Record<string, [string, string][]> = {
  submitted: [["reviewing", "شروع قیمت‌گذاری"], ["quoted", "اعلام قیمت"], ["cancelled", "لغو"]],
  reviewing: [["quoted", "اعلام قیمت"], ["cancelled", "لغو"]],
  quoted: [["accepted", "مشتری تأیید کرد"], ["reviewing", "بازگشت به قیمت‌گذاری"], ["cancelled", "لغو"]],
  accepted: [["closed", "بستن پرونده"]],
};
const field = "rounded-lg border p-2 text-sm";

export function AdminBulkQueue() {
  const { token, user } = useAuth();
  const [items, setItems] = useState<QItem[] | null>(null), [err, setErr] = useState("");
  useEffect(() => {
    if (token) apiRequest<{ items: QItem[] }>("/admin/bulk-orders/queue", { token }).then((r) => setItems(r.items)).catch((e) => setErr(e.message));
  }, [token]);
  if (!user) return <p>ورود مدیر لازم است.</p>;
  if (err) return <p role="alert" className="text-red-800">{err}</p>;
  if (!items) return <p>در حال دریافت…</p>;
  return (
    <div dir="rtl" className="space-y-4">
      <h1 className="text-xl font-black">صف سفارش عمده و استعلام‌ها</h1>
      <p className="text-sm text-gray-600">همه‌ی درهای ورودی خرید عمده در یک فهرست. ردیف‌های قدیمی فقط نمایش داده می‌شوند و در صفحه‌ی خودشان پاسخ داده می‌شوند.</p>
      {items.length === 0 ? <p>صف خالی است.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-gray-500"><th className="p-2 text-start">منبع</th><th className="p-2 text-start">عنوان</th>
              <th className="p-2">وضعیت</th><th className="p-2">ردیف بی‌قیمت</th><th className="p-2">تاریخ نیاز</th><th className="p-2">ثبت</th></tr></thead>
            <tbody className="divide-y">
              {items.map((q) => (
                <tr key={q.source + q.ref}>
                  <td className="p-2">{q.source_fa}</td>
                  <td className="p-2"><Link className="text-blue-700" href={q.href}>{q.source === "bulk" ? q.ref + " · " : ""}{q.title}</Link></td>
                  <td className="p-2 text-center">{q.status_fa}</td>
                  <td className="p-2 text-center">{q.unpriced !== undefined ? toPersianNum(q.unpriced) + " از " + toPersianNum(q.lines ?? 0) : "—"}</td>
                  <td className="p-2 text-center">{q.need_date ? faDate(q.need_date) : "—"}</td>
                  <td className="p-2 text-center">{faDate(q.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AdminBulkCase({ code }: { code: string }) {
  const { token, user } = useAuth();
  const [c, setC] = useState<BulkCase | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const [prices, setPrices] = useState<Record<number, string>>({}), [msg, setMsg] = useState("");
  const load = useCallback(() => {
    if (token) apiRequest<{ bulk_order: BulkCase }>("/admin/bulk-orders/" + encodeURIComponent(code), { token })
      .then((r) => { setC(r.bulk_order); setErr(""); }).catch((e) => setErr(e.message));
  }, [token, code]);
  useEffect(load, [load]);
  if (!user) return <p>ورود مدیر لازم است.</p>;
  if (!c) return err ? <p role="alert" className="text-red-800">{err}</p> : <p>در حال دریافت…</p>;
  const editable = c.lines.filter((l) => l.price_source !== "buy_box");
  async function save(status?: string) {
    setBusy(true); setErr("");
    const list = Object.entries(prices).filter(([, v]) => v.trim()).map(([n, v]) => {
      const toman = Number(v.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[,٬\s]/g, ""));
      return { line_no: Number(n), unit_price_minor: Math.round(toman * 10) }; // تومان → ریال (minor)
    });
    if (list.some((p) => !Number.isFinite(p.unit_price_minor) || p.unit_price_minor <= 0)) { setErr("قیمت‌ها باید عدد مثبت به تومان باشند"); setBusy(false); return; }
    try {
      const r = await apiRequest<{ bulk_order: BulkCase }>("/admin/bulk-orders/" + encodeURIComponent(code), {
        token: token!, method: "PATCH", body: JSON.stringify({ prices: list, status, message: msg.trim() || undefined }) });
      setC(r.bulk_order); setPrices({}); setMsg("");
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <div dir="rtl" className="space-y-4 max-w-5xl">
      <Link className="text-blue-700 text-sm" href="/admin/bulk">بازگشت به صف</Link>
      <h1 className="text-xl font-black">پرونده‌ی {c.tracking_code} — {c.status_fa}</h1>
      <div className="card p-4 grid gap-2 sm:grid-cols-2 text-sm">
        <p><b>مشتری:</b> {c.customer?.full_name} {c.customer?.phone ? "· " + c.customer.phone : ""}</p>
        {c.shop && <p><b>درخواست از غرفهٔ:</b> {c.shop.title}</p>}
        <p><b>خریدار:</b> {c.buyer_kind_fa}{c.group_name ? " — " + c.group_name : ""}</p>
        <p><b>مناسبت:</b> {c.occasion_fa}</p>
        <p><b>تاریخ نیاز:</b> {c.need_date ? faDate(c.need_date) : "—"} · <b>شهر:</b> {c.city || "—"}</p>
        {c.note && <p className="sm:col-span-2"><b>توضیحات مشتری:</b> {c.note}</p>}
      </div>
      <section className="card p-4"><CaseTable c={c} /></section>
      {token && <CaseExtras code={code} token={token} staff closed={["closed", "cancelled"].includes(c.status)} />}
      {err && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800 text-sm">{err}</p>}
      {NEXT[c.status] && (
        <section className="card p-4 space-y-3">
          {editable.length > 0 && (
            <>
              <h2 className="font-bold">قیمت ردیف‌های استعلامی (تومان، برای هر واحد، با سود ما)</h2>
              {editable.map((l) => (
                <label key={l.line_no} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="min-w-48">{toPersianNum(l.line_no)}. {l.title_fa} × {toPersianNum(l.quantity)}</span>
                  <input className={field} inputMode="numeric" placeholder={l.unit_price_minor ? String(l.unit_price_minor / 10) : "قیمت واحد"}
                    value={prices[l.line_no] ?? ""} onChange={(e) => setPrices((p) => ({ ...p, [l.line_no]: e.target.value }))} />
                </label>
              ))}
            </>
          )}
          <label className="block text-sm">پیام به مشتری (در پرونده‌اش دیده می‌شود)
            <textarea className={field + " w-full"} rows={2} maxLength={2000} value={msg} onChange={(e) => setMsg(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary-warm" disabled={busy} onClick={() => save()}>ذخیره</button>
            {NEXT[c.status].map(([s, label]) => (
              <button key={s} className={s === "cancelled" ? "text-red-700 px-3" : "btn-warm"} disabled={busy} onClick={() => save(s)}>{label}</button>
            ))}
          </div>
        </section>
      )}
      <section className="card p-4">
        <h2 className="font-bold mb-2">تاریخچه</h2>
        <ol className="space-y-1 text-sm">{c.events.map((e, i) => <li key={i}><span className="text-gray-500">{faDate(e.created_at)}</span> — {e.message}</li>)}</ol>
      </section>
    </div>
  );
}
